export async function register() {
    if (process.env.NEXT_RUNTIME === 'edge') {
        return;
    }

    const { resetAppErrorLogFile, registerProcessErrorHandlers } = await import('@/lib/logging/appErrorLog');
    resetAppErrorLogFile('next_server_boot');
    registerProcessErrorHandlers();

    // Tells the team on WhatsApp if OpenAI or Anthropic credits run out.
    const { installAiCreditWatcher } = await import('@/lib/ops/aiCreditAlert');
    installAiCreditWatcher();

    try {
        const { ensureSkuMasterLoaded, getSkuMasterSourcePath } = await import('@/lib/pricing/skuMasterServer');
        const master = await ensureSkuMasterLoaded();
        console.log(
            `[SKU Master] Loaded ${Object.keys(master).length} SKUs from ${getSkuMasterSourcePath()}`,
        );
    } catch (err) {
        console.error('[SKU Master] Failed to load at startup:', err);
    }

    try {
        const { ensureIngredientMasterLoaded, getIngredientMasterSourcePath } = await import(
            '@/lib/ops/ingredientMasterLoader'
        );
        const ingredientMaster = await ensureIngredientMasterLoaded();
        const count = Object.keys(ingredientMaster).length;
        if (count > 0) {
            console.log(
                `[Ingredient Master] Loaded ${count} rows from ${getIngredientMasterSourcePath()}`,
            );
        } else {
            console.log('[Ingredient Master] No local file — box insert will fall back to SKU master');
        }
    } catch (err) {
        console.error('[Ingredient Master] Failed to load at startup:', err);
    }
}
