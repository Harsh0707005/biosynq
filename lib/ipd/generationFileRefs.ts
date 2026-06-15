import type { OpenAiFileType } from '@prisma/client';
import { getLatestOpenAiFilesByTypes } from '@/lib/openai/latestFile';
import { prisma } from '@/lib/prisma/db';

export type GenerationFileRole = 'stack' | 'ipd_batch_a' | 'ipd_batch_b' | 'ipd_batch_c';

export interface GenerationFileRefEntry {
    fileType: OpenAiFileType;
    fileId: string;
    name: string;
    source: 'openai' | 'anthropic';
    roles: GenerationFileRole[];
}

export interface IpdGenerationFileRefs {
    provider: 'openai' | 'claude';
    capturedAt: string;
    stackRegenerated: boolean;
    files: GenerationFileRefEntry[];
}

/** File types used by runStackAndPricingEngine */
export const STACK_GENERATION_FILE_TYPES: OpenAiFileType[] = [
    'QUESTIONNAIRE_SCORING_MAP',
    'MASTER_QUESTIONNAIRE',
    'BODY_SCORE_ENGINE',
    'LAB_RULEBOOK',
    'CLINICAL_RULEBOOK',
    'PRICING_RULEBOOK',
    'DIETARY_RULEBOOK',
    'SKU_MASTER_LIST',
    'REPORTING_GOVERNANCE',
];

const IPD_BATCH_A_TYPES: OpenAiFileType[] = [
    'BODY_SCORE_ENGINE',
    'LAB_RULEBOOK',
    'MASTER_QUESTIONNAIRE',
    'QUESTIONNAIRE_SCORING_MAP',
];

const IPD_BATCH_B_TYPES: OpenAiFileType[] = [
    'CLINICAL_RULEBOOK',
    'SKU_MASTER_LIST',
    'DIETARY_RULEBOOK',
];

const IPD_BATCH_C_TYPES: OpenAiFileType[] = [
    'IPD_REPORT_SKILL',
    'PRICING_RULEBOOK',
    'REPORTING_GOVERNANCE',
];

function roleForType(fileType: OpenAiFileType): GenerationFileRole[] {
    const roles: GenerationFileRole[] = [];
    if (STACK_GENERATION_FILE_TYPES.includes(fileType)) roles.push('stack');
    if (IPD_BATCH_A_TYPES.includes(fileType)) roles.push('ipd_batch_a');
    if (IPD_BATCH_B_TYPES.includes(fileType)) roles.push('ipd_batch_b');
    if (IPD_BATCH_C_TYPES.includes(fileType)) roles.push('ipd_batch_c');
    return roles;
}

function mergeFileEntries(
    entries: Array<Omit<GenerationFileRefEntry, 'roles'> & { roles: GenerationFileRole[] }>,
): GenerationFileRefEntry[] {
    const byKey = new Map<string, GenerationFileRefEntry>();
    for (const e of entries) {
        const key = `${e.source}:${e.fileType}:${e.fileId}`;
        const existing = byKey.get(key);
        if (existing) {
            const merged = new Set([...existing.roles, ...e.roles]);
            existing.roles = [...merged].sort();
        } else {
            byKey.set(key, { ...e, roles: [...e.roles].sort() });
        }
    }
    return [...byKey.values()].sort((a, b) => a.fileType.localeCompare(b.fileType));
}

async function getLatestAnthropicFilesByTypes(fileTypes: OpenAiFileType[]) {
    const records = await Promise.all(
        fileTypes.map(async (fileType) => {
            const rec = await prisma.anthropicFile.findFirst({
                where: { fileType },
                orderBy: [{ anthropicCreatedAt: 'desc' }, { createdAt: 'desc' }],
                select: {
                    fileType: true,
                    anthropicFileId: true,
                    name: true,
                },
            });
            return rec;
        }),
    );
    return records.filter((r): r is NonNullable<typeof r> => r != null);
}

/**
 * Snapshot OpenAI / Anthropic file IDs and display names used for stack and IPD LLM calls.
 */
export async function captureIpdGenerationFileRefs(options: {
    provider: 'openai' | 'claude';
    stackRegenerated: boolean;
}): Promise<IpdGenerationFileRefs> {
    const ipdTypes = [...new Set([...IPD_BATCH_A_TYPES, ...IPD_BATCH_B_TYPES, ...IPD_BATCH_C_TYPES])];
    const typesToLoad = options.stackRegenerated
        ? [...new Set([...STACK_GENERATION_FILE_TYPES, ...ipdTypes])]
        : ipdTypes;

    const entries: Array<Omit<GenerationFileRefEntry, 'roles'> & { roles: GenerationFileRole[] }> = [];

    if (options.provider === 'claude') {
        const anthropicRecords = await getLatestAnthropicFilesByTypes(ipdTypes);
        for (const rec of anthropicRecords) {
            entries.push({
                fileType: rec.fileType,
                fileId: rec.anthropicFileId,
                name: rec.name,
                source: 'anthropic',
                roles: roleForType(rec.fileType).filter((r) => r !== 'stack'),
            });
        }
        if (options.stackRegenerated) {
            const openaiStack = await getLatestOpenAiFilesByTypes(STACK_GENERATION_FILE_TYPES);
            for (const rec of openaiStack) {
                entries.push({
                    fileType: rec.fileType,
                    fileId: rec.openaiFileId,
                    name: rec.name,
                    source: 'openai',
                    roles: ['stack'],
                });
            }
        }
    } else {
        const openaiRecords = await getLatestOpenAiFilesByTypes(typesToLoad);
        for (const rec of openaiRecords) {
            const roles = roleForType(rec.fileType);
            const filteredRoles = options.stackRegenerated
                ? roles
                : roles.filter((r) => r !== 'stack');
            if (filteredRoles.length === 0) continue;
            entries.push({
                fileType: rec.fileType,
                fileId: rec.openaiFileId,
                name: rec.name,
                source: 'openai',
                roles: filteredRoles,
            });
        }
    }

    return {
        provider: options.provider,
        capturedAt: new Date().toISOString(),
        stackRegenerated: options.stackRegenerated,
        files: mergeFileEntries(entries),
    };
}
