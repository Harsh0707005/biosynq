/**
 * Markdown to WhatsApp text formatting.
 *
 * LLM-generated replies come back as Markdown (**bold**, ## headings, - bullets,
 * [text](url), `code`). WhatsApp does not understand any of that. Sent raw it reaches
 * the customer with literal asterisks, hashes and bracket-paren link syntax, which is
 * exactly what "raw text is sent" looked like in the reported chats.
 *
 * WhatsApp's own markup is: *bold*, _italic_, ~strike~, ```mono```.
 *
 * This runs on every outgoing text message, so it must be conservative: text that
 * contains no Markdown has to come through byte-identical.
 */

/** Stands in for a finished bold marker while single-asterisk italics are converted. */
const BOLD_SLOT = '@@WA_BOLD@@';

function convertLinks(text: string): string {
    // [label](https://x) -> "label: https://x"; a bare or self-titled link -> just the url.
    return text.replace(/\[([^\]\n]*)\]\(\s*<?([^)\s>]+)>?[^)]*\)/g, (_m, label: string, url: string) => {
        const clean = label.trim();
        if (!clean || clean === url) return url;
        return `${clean}: ${url}`;
    });
}

function convertCodeFences(text: string): string {
    // ```lang\ncode\n``` -> ```code```   (WhatsApp has no language hint)
    return text.replace(/```[a-zA-Z0-9+#-]*\n([\s\S]*?)```/g, (_m, code: string) => '```' + code.trim() + '```');
}

function convertInlineCode(text: string): string {
    // Single backticks render literally on WhatsApp. Drop them, keep the content.
    return text.replace(/(^|[^`])`([^`\n]+)`(?!`)/g, (_m, pre: string, code: string) => `${pre}${code}`);
}

function convertHeadings(text: string): string {
    return text.replace(
        /^[ \t]{0,3}#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/gm,
        (_m, body: string) => `${BOLD_SLOT}${body.trim()}${BOLD_SLOT}`
    );
}

function convertBold(text: string): string {
    return text
        .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, `${BOLD_SLOT}$1${BOLD_SLOT}`)
        .replace(/__(?=\S)([\s\S]*?\S)__/g, `${BOLD_SLOT}$1${BOLD_SLOT}`);
}

function convertItalic(text: string): string {
    // Only asterisk pairs that survived bold conversion. Underscore italics are already
    // WhatsApp's own syntax, so they are left alone.
    return text.replace(
        /(^|[^\w*])\*(?=\S)([^*\n]*?\S)\*(?!\w)/g,
        (_m, pre: string, body: string) => `${pre}_${body}_`
    );
}

function convertBullets(text: string): string {
    // "- item" / "* item" / "+ item" -> "• item", preserving indent.
    return text.replace(/^([ \t]*)[-*+][ \t]+(?=\S)/gm, (_m, indent: string) => `${indent}• `);
}

function stripBlockDecoration(text: string): string {
    return text
        // Horizontal rules carry no meaning in chat.
        .replace(/^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/gm, '')
        // Blockquote markers.
        .replace(/^[ \t]*>[ \t]?/gm, '');
}

function tidyWhitespace(text: string): string {
    return text
        .replace(/[ \t]+$/gm, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

/** Convert Markdown to WhatsApp formatting. Text without Markdown passes through unchanged. */
export function formatForWhatsApp(message: string): string {
    if (!message) return message;

    let out = message.replace(/\r\n?/g, '\n');

    out = convertCodeFences(out);
    out = convertLinks(out);
    out = convertHeadings(out);
    out = convertBold(out);
    out = convertItalic(out);
    out = convertInlineCode(out);
    out = convertBullets(out);
    out = stripBlockDecoration(out);

    out = out.split(BOLD_SLOT).join('*');

    return tidyWhitespace(out);
}
