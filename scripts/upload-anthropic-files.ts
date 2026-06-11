import path from 'node:path';
import { mkdtemp, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createReadStream } from 'node:fs';

import Anthropic, { toFile } from '@anthropic-ai/sdk';

import { anthropicBaseUrl, createAnthropicClient } from './lib/anthropic-env';
import { convertSourceFileToPdf, pdfMimeType } from './lib/convert-to-pdf';

const FILES_TO_UPLOAD = [
  'UVERAA_WHATSAPP_CONVERSATIONAL_AI_RULEBOOK.md',
  'UVERAA_DOCTOR_REPORT_SKILL.md',
  'UVERAA_IPD_REPORT_SKILL.md',
  'UVERAA_-_REPORTING_GOVERNANCE_V1_1.docx',
  'UVERAA_MASTER_QUESTIONNAIRE_V2.docx',
  'Uveraa_SKU_Master_List.xlsx',
  'UVERAA_-_DIETARY_RULEBOOK_V1_1.docx',
  'UVERAA_PRICING_RULEBOOK_V11.docx',
  'UVERAA_CLINICAL_RULEBOOK_V1_2.docx',
  'UVERAA LAB INTERPRETATION & NORMALIZATION RULEBOOK.docx',
  'UVERAA_-_BODY_SCORE_ENGINE_V1_1.docx',
  'UVERAA_QUESTIONNAIRE_SCORING_MAP_V2_1.docx',
] as const;

async function assertMessagesAuth(client: Anthropic): Promise<void> {
  const model =
    process.env.ANTHROPIC_PREFLIGHT_MODEL?.trim() || 'claude-haiku-4-5-20251001';

  await client.messages.create({
    model,
    max_tokens: 1,
    messages: [{ role: 'user', content: 'ping' }],
  });
}

async function main(): Promise<void> {
  const repoRoot = process.cwd();
  const client = createAnthropicClient(repoRoot);

  const baseUrl = anthropicBaseUrl();
  console.log(`Preflight: Messages API (${baseUrl}) …`);
  try {
    await assertMessagesAuth(client);
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string };
    throw new Error(
      `Messages preflight failed (${e?.status ?? '?'}): ${e?.message ?? String(err)}\n\n` +
        'If you export ANTHROPIC_API_KEY in your shell, it overrides `.env`. Unset it to use `.env`.',
    );
  }
  console.log('Preflight OK.\n');

  const docsDir = path.join(repoRoot, 'docs');
  const workDir = await mkdtemp(path.join(tmpdir(), 'anthropic-upload-'));

  try {
    const uploads: Anthropic.Beta.Files.FileMetadata[] = [];

    for (const filename of FILES_TO_UPLOAD) {
      const sourcePath = path.join(docsDir, filename);
      await access(sourcePath);

      process.stdout.write(`Converting ${filename} → PDF … `);
      const pdfPath = await convertSourceFileToPdf(sourcePath, workDir);
      console.log('done');

      const pdfName = path.basename(pdfPath);
      process.stdout.write(`Uploading ${pdfName} … `);

      const uploadable = await toFile(createReadStream(pdfPath), pdfName, {
        type: pdfMimeType(),
      });

      const meta = await client.beta.files.upload({ file: uploadable });
      uploads.push(meta);
      console.log(`done (${meta.id})`);
    }

    console.log('\nUpload complete. Anthropic file IDs (PDFs):');
    for (const item of uploads) {
      console.log(`${item.filename}: ${item.id}`);
    }

    console.log('\nJSON mapping:');
    console.log(
      JSON.stringify(
        uploads.map((u) => ({ filename: u.filename, file_id: u.id })),
        null,
        2,
      ),
    );
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\nError: ${message}`);
  process.exit(1);
});
