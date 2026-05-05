import { createAnthropicClient } from './lib/anthropic-env';

function wantsConfirm(): boolean {
  const argv = process.argv.slice(2);
  return argv.includes('--yes') || argv.includes('-y');
}

async function main(): Promise<void> {
  if (!wantsConfirm()) {
    console.error(
      'Refusing to delete every Anthropic Files upload without confirmation.\n' +
        'Run: npx tsx scripts/delete-all-anthropic-files.ts --yes\n\n' +
        'Uses ANTHROPIC_API_KEY (and optional ANTHROPIC_BASE_URL) from `.env` or your shell.',
    );
    process.exit(1);
  }

  const repoRoot = process.cwd();
  const client = createAnthropicClient(repoRoot);

  let deleted = 0;
  for await (const file of client.beta.files.list({ limit: 100 })) {
    await client.beta.files.delete(file.id);
    deleted += 1;
    console.log(`Deleted ${file.id} (${file.filename})`);
  }

  console.log(`\nDone. Removed ${deleted} file(s).`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\nError: ${message}`);
  process.exit(1);
});
