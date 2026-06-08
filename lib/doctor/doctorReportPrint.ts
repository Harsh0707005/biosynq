/**
 * Build a static HTML snapshot from a live report DOM node for print / PDF export.
 * React controlled inputs are not included in innerHTML — sync values first.
 */
export function cloneElementForPrint(source: HTMLElement): HTMLElement {
    const clone = source.cloneNode(true) as HTMLElement;

    const sourceFields = source.querySelectorAll('input, textarea, select');
    const cloneFields = clone.querySelectorAll('input, textarea, select');

    sourceFields.forEach((src, index) => {
        const field = cloneFields[index];
        if (!field) return;

        const value =
            src instanceof HTMLInputElement ||
            src instanceof HTMLTextAreaElement ||
            src instanceof HTMLSelectElement
                ? src.value.trim()
                : '';

        const staticEl = document.createElement('div');
        staticEl.className = 'print-value';
        staticEl.textContent = value || '—';

        if (field instanceof HTMLTextAreaElement) {
            staticEl.style.cssText =
                'font-size:12px;line-height:1.5;color:#2E2E2E;white-space:pre-wrap;';
        } else if (
            field instanceof HTMLInputElement &&
            (field.placeholder?.includes('Dr.') ||
                field.placeholder?.includes('MCI') ||
                field.placeholder?.includes('DD'))
        ) {
            staticEl.style.cssText =
                'font-family:Georgia,serif;font-size:12.5px;color:#0D0D0D;line-height:1.4;';
        } else if (field instanceof HTMLInputElement && field.style.fontFamily?.includes('monospace')) {
            staticEl.style.cssText = 'font-family:monospace;font-size:11px;color:#2E2E2E;';
        } else {
            staticEl.style.cssText = 'font-size:11.5px;color:#2E2E2E;line-height:1.45;';
        }

        field.replaceWith(staticEl);
    });

    clone.querySelectorAll('button').forEach((btn) => btn.remove());

    return clone;
}

export function openPrintableHtmlDocument({
    title,
    css,
    bodyHtml,
}: {
    title: string;
    css: string;
    bodyHtml: string;
}) {
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Serif:ital,wght@0,400;0,500;0,600;1,400&family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@300;400;500;600&display=swap" rel="stylesheet">
<style>${css}</style>
</head>
<body>
<div class="page">
${bodyHtml}
</div>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);

    const triggerPrint = (win: Window) => {
        win.onload = () => {
            setTimeout(() => {
                win.print();
                URL.revokeObjectURL(url);
            }, 500);
        };
    };

    const popup = window.open(url, '_blank');
    if (popup) {
        triggerPrint(popup);
        return;
    }

    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(iframe);
    const frameWin = iframe.contentWindow;
    if (!frameWin) {
        document.body.removeChild(iframe);
        URL.revokeObjectURL(url);
        return;
    }
    frameWin.document.open();
    frameWin.document.write(html);
    frameWin.document.close();
    setTimeout(() => {
        frameWin.print();
        document.body.removeChild(iframe);
        URL.revokeObjectURL(url);
    }, 600);
}
