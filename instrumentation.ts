export async function register() {
    if (process.env.NEXT_RUNTIME === 'edge') {
        return;
    }

    const { resetAppErrorLogFile, registerProcessErrorHandlers } = await import('@/lib/logging/appErrorLog');
    resetAppErrorLogFile('next_server_boot');
    registerProcessErrorHandlers();
}
