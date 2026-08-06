/**
 * Render the admin IPD health-report HTML (same document as
 * `/api/admin/ipd/[id]/user-report/download`) to a PDF buffer.
 *
 * That endpoint stores HTML; WhatsApp DOCUMENT templates only accept PDF,
 * so we print the HTML through Chromium once at send/download time.
 */

export async function htmlToPdfBuffer(html: string): Promise<Buffer> {
    // Dynamic require keeps this off the critical import path when unused.
    // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any
    const puppeteer: any = require('puppeteer');

    const browser = await puppeteer.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });

    try {
        const page = await browser.newPage();
        await page.setContent(html, { waitUntil: 'load', timeout: 60_000 });
        // Give webfonts (Google Fonts linked in the report HTML) a moment to settle.
        await new Promise((r) => setTimeout(r, 1500));
        const pdf = await page.pdf({
            format: 'A4',
            printBackground: true,
            margin: { top: '10mm', right: '8mm', bottom: '10mm', left: '8mm' },
        });
        return Buffer.from(pdf);
    } finally {
        await browser.close();
    }
}
