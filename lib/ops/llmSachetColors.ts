import ExcelJS from 'exceljs';
import { prisma } from '@/lib/prisma/db';
import { downloadFromS3, isS3Configured } from '@/lib/storage/s3';
import { callResponsesApi } from '@/lib/openai/responsesApi';
import { stickerColorLabel } from '@/lib/ops/stickerSkuDisplay';
import { getSkuMaster } from '@/lib/pricing/skuMasterLoader';

/** Latest SKU Master List xlsx backed up to S3 when uploaded via Admin → OpenAI Files. */
async function getLatestSkuMasterS3Key(): Promise<string | null> {
    const rec = await prisma.openAIFile.findFirst({
        where: { fileType: 'SKU_MASTER_LIST', s3Key: { not: null } },
        orderBy: [{ openaiCreatedAt: 'desc' }, { createdAt: 'desc' }],
        select: { s3Key: true },
    });
    return rec?.s3Key ?? null;
}

/** Every worksheet row as a plain object keyed by its column header text. */
async function workbookRowsFromS3(s3Key: string): Promise<Record<string, string>[]> {
    const bytes = await downloadFromS3(s3Key);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes as unknown as ArrayBuffer);

    const rows: Record<string, string>[] = [];
    for (const ws of wb.worksheets) {
        const headerRow = ws.getRow(1);
        const headers: Record<number, string> = {};
        headerRow.eachCell((cell, col) => {
            const key = (cell.text || '').trim();
            if (key) headers[col] = key;
        });
        if (Object.keys(headers).length === 0) continue;

        for (let r = 2; r <= ws.rowCount; r++) {
            const row = ws.getRow(r);
            const obj: Record<string, string> = {};
            let hasData = false;
            row.eachCell((cell, col) => {
                const key = headers[col];
                if (!key) return;
                const text = (cell.text || '').trim();
                if (text) hasData = true;
                obj[key] = text;
            });
            if (hasData) rows.push(obj);
        }
    }
    return rows;
}

function findSkuCodeKey(rows: Record<string, string>[]): string | null {
    if (rows.length === 0) return null;
    const keys = Object.keys(rows[0]);
    return (
        keys.find((k) => k.toLowerCase().includes('sku code')) ??
        keys.find((k) => k.toLowerCase() === 'sku') ??
        null
    );
}

function fallbackColors(skuCodes: string[]): Record<string, string> {
    const master = getSkuMaster();
    const out: Record<string, string> = {};
    for (const code of skuCodes) {
        const sku = master[code];
        out[code] = sku ? stickerColorLabel(sku) : 'White';
    }
    return out;
}

/**
 * Asks OpenAI for the physical color of each given SKU, using the latest SKU Master
 * List xlsx pulled fresh from S3 (converted to JSON rows) as context — not by handing
 * the model a file_id and letting it read the file itself. Falls back to the local
 * SKU master's Color column if OpenAI/S3 aren't available or the call fails.
 */
export async function resolveSachetColorsViaLlm(
    skuCodes: string[],
): Promise<Record<string, string>> {
    const uniqueCodes = [...new Set(skuCodes.filter(Boolean))];
    if (uniqueCodes.length === 0) return {};

    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey || !isS3Configured()) {
        console.log(
            `[llmSachetColors] FALLBACK (local file) — ${!apiKey ? 'OPENAI_API_KEY missing' : 'S3 not configured'}. SKUs: ${uniqueCodes.join(', ')}`,
        );
        return fallbackColors(uniqueCodes);
    }

    try {
        const s3Key = await getLatestSkuMasterS3Key();
        if (!s3Key) {
            console.log(
                `[llmSachetColors] FALLBACK (local file) — no SKU_MASTER_LIST file with an s3Key found in OpenAIFile table. SKUs: ${uniqueCodes.join(', ')}`,
            );
            return fallbackColors(uniqueCodes);
        }
        console.log(`[llmSachetColors] Using latest SKU master from S3: ${s3Key}`);

        const rows = await workbookRowsFromS3(s3Key);
        if (rows.length === 0) {
            console.log(
                `[llmSachetColors] FALLBACK (local file) — parsed 0 rows from S3 workbook ${s3Key}. SKUs: ${uniqueCodes.join(', ')}`,
            );
            return fallbackColors(uniqueCodes);
        }

        const skuCodeKey = findSkuCodeKey(rows);
        const relevantRows = skuCodeKey
            ? rows.filter((r) => uniqueCodes.includes((r[skuCodeKey] || '').trim().toUpperCase()))
            : rows;
        const rowsForPrompt = relevantRows.length > 0 ? relevantRows : rows;
        console.log(
            `[llmSachetColors] Parsed ${rows.length} rows from S3 workbook, sending ${rowsForPrompt.length} row(s) to LLM for SKUs: ${uniqueCodes.join(', ')}`,
        );

        const model = process.env.OPENAI_OPS_MODEL?.trim() || 'gpt-4o-mini';
        const userText = `Here is the SKU master spreadsheet, converted to JSON (one object per row):
${JSON.stringify(rowsForPrompt)}

For each of these SKU codes, tell me the realistic physical color of the tablet / capsule / softgel / sachet powder as it would visually appear on a supplement label: ${uniqueCodes.join(', ')}

Rules:
- Return ONLY valid JSON: { "colors": { "<SKU_CODE>": "<Color Name>", ... } }
- Exactly one entry per SKU code listed above, using that exact code as the key
- If the spreadsheet already lists a real (non-placeholder) color for a SKU, use that value
- Otherwise use your knowledge of that supplement/ingredient's typical real-world pill/capsule/sachet color
- Use simple, common color names (e.g. White, Off-White, Cream, Pale Yellow, Amber, Pink, Orange, Brown, Green)`;

        const raw = await callResponsesApi({
            model,
            instructions:
                'You are a nutraceutical packaging assistant who knows the typical physical appearance (color) of common tablets, capsules, softgels, and powder sachets. Respond with JSON only, no markdown.',
            userText,
            jsonObject: true,
        });

        if (!raw) {
            console.log(
                `[llmSachetColors] FALLBACK (local file) — OpenAI call returned no output. SKUs: ${uniqueCodes.join(', ')}`,
            );
            return fallbackColors(uniqueCodes);
        }

        const parsed = JSON.parse(raw) as { colors?: Record<string, string> };
        const llmColors = parsed.colors ?? {};

        const fallback = fallbackColors(uniqueCodes);
        const out: Record<string, string> = {};
        const usedLlm: string[] = [];
        const usedFallback: string[] = [];
        for (const code of uniqueCodes) {
            const color = llmColors[code];
            if (typeof color === 'string' && color.trim()) {
                out[code] = color.trim();
                usedLlm.push(`${code}=${out[code]}`);
            } else {
                out[code] = fallback[code];
                usedFallback.push(`${code}=${out[code]}`);
            }
        }
        console.log(
            `[llmSachetColors] LLM (${model}) resolved ${usedLlm.length}/${uniqueCodes.length} colors: ${usedLlm.join(', ') || 'none'}` +
                (usedFallback.length ? ` | FALLBACK for ${usedFallback.length}: ${usedFallback.join(', ')}` : ''),
        );
        return out;
    } catch (err) {
        console.error(
            `[llmSachetColors] FALLBACK (local file) — error during LLM color resolution for SKUs: ${uniqueCodes.join(', ')}`,
            err,
        );
        return fallbackColors(uniqueCodes);
    }
}
