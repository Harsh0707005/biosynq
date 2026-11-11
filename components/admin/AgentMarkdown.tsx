import React from 'react';

/**
 * The small slice of Markdown the agent actually writes, rendered.
 *
 * Purpose-built rather than `react-markdown` + `remark-gfm`: those are two dependencies and a
 * sizeable bundle for answers that only ever use bold, lists, inline code, the occasional table
 * and a blockquote. It also removes a whole class of worry — nothing here ever interprets raw
 * HTML, so there is no `dangerouslySetInnerHTML` and nothing to sanitise. Every node below is a
 * React element built from matched text, which means a customer's ops note quoted back into an
 * answer cannot become markup.
 *
 * What it understands: headings, bullet and numbered lists, fenced and inline code, blockquotes,
 * pipe tables, horizontal rules, links, bold and italic. Anything else renders as plain text,
 * which is the right failure: an unrecognised construct should look unstyled, never disappear.
 */

/** Only schemes that cannot execute. A `javascript:` href would otherwise survive the renderer. */
function safeHref(url: string): string | null {
    const trimmed = url.trim();
    if (/^(https?:|mailto:)/i.test(trimmed)) return trimmed;
    if (trimmed.startsWith('/')) return trimmed;
    return null;
}

const INLINE = [
    { kind: 'code' as const, re: /`([^`]+)`/ },
    { kind: 'strong' as const, re: /\*\*([^*]+)\*\*/ },
    { kind: 'link' as const, re: /\[([^\]]+)\]\(([^)\s]+)\)/ },
    // Asterisks only, and never around whitespace. Underscore emphasis is deliberately not
    // supported: almost every status in this domain is SCREAMING_SNAKE, so `_..._` would
    // italicise the middle of MONTH_2_RENEWAL_PENDING. Requiring non-space at both ends keeps
    // arithmetic like "2 * 3 * 4" out of it too.
    { kind: 'em' as const, re: /\*(?!\s)([^*\n]+?)(?<!\s)\*/ },
];

/** Bold, italic, code and links, resolved left to right so the earliest match wins. */
function inline(text: string, keyPrefix = 'i'): React.ReactNode[] {
    const nodes: React.ReactNode[] = [];
    let rest = text;
    let n = 0;

    while (rest) {
        let best: { index: number; length: number; kind: string; groups: string[] } | null = null;

        for (const { kind, re } of INLINE) {
            const match = re.exec(rest);
            if (!match) continue;
            if (!best || match.index < best.index) {
                best = {
                    index: match.index,
                    length: match[0].length,
                    kind,
                    groups: match.slice(1).filter((g): g is string => g != null),
                };
            }
        }

        if (!best) {
            nodes.push(rest);
            break;
        }

        if (best.index > 0) nodes.push(rest.slice(0, best.index));
        const key = `${keyPrefix}-${n++}`;
        const [first, second] = best.groups;

        if (best.kind === 'code') {
            nodes.push(
                <code
                    key={key}
                    className="font-mono text-[0.92em] bg-slate-100 text-slate-700 rounded px-1 py-[1px]"
                >
                    {first}
                </code>,
            );
        } else if (best.kind === 'strong') {
            nodes.push(
                <strong key={key} className="font-semibold text-slate-900">
                    {inline(first, key)}
                </strong>,
            );
        } else if (best.kind === 'em') {
            nodes.push(<em key={key}>{inline(first, key)}</em>);
        } else {
            const href = safeHref(second ?? '');
            nodes.push(
                href ? (
                    <a
                        key={key}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-teal-700 underline underline-offset-2 hover:text-teal-800"
                    >
                        {inline(first, key)}
                    </a>
                ) : (
                    <span key={key}>{inline(first, key)}</span>
                ),
            );
        }

        rest = rest.slice(best.index + best.length);
    }

    return nodes;
}

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*(\d+)[.)]\s+(.*)$/;
const HEADING = /^(#{1,4})\s+(.*)$/;
const QUOTE = /^>\s?(.*)$/;
const RULE = /^\s*(?:---+|\*\*\*+|___+)\s*$/;
const TABLE_DIVIDER = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/;

const cells = (row: string) =>
    row
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());

export default function AgentMarkdown({ text }: { text: string }) {
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    const blocks: React.ReactNode[] = [];
    let i = 0;
    let key = 0;

    while (i < lines.length) {
        const line = lines[i];

        if (!line.trim()) {
            i++;
            continue;
        }

        // Fenced code
        if (/^\s*```/.test(line)) {
            const body: string[] = [];
            i++;
            while (i < lines.length && !/^\s*```/.test(lines[i])) body.push(lines[i++]);
            i++; // closing fence
            blocks.push(
                <pre
                    key={key++}
                    className="bg-slate-900 text-slate-100 text-[12px] font-mono rounded-lg px-3 py-2.5 overflow-x-auto"
                >
                    <code>{body.join('\n')}</code>
                </pre>,
            );
            continue;
        }

        if (RULE.test(line)) {
            blocks.push(<hr key={key++} className="border-slate-200" />);
            i++;
            continue;
        }

        const heading = HEADING.exec(line);
        if (heading) {
            const level = heading[1].length;
            const size = level <= 1 ? 'text-[15px]' : level === 2 ? 'text-[14px]' : 'text-[13.5px]';
            blocks.push(
                <p key={key++} className={`${size} font-semibold text-slate-900`}>
                    {inline(heading[2], `h${key}`)}
                </p>,
            );
            i++;
            continue;
        }

        // Table: a header row followed by a |---|---| divider
        if (line.includes('|') && i + 1 < lines.length && TABLE_DIVIDER.test(lines[i + 1])) {
            const header = cells(line);
            i += 2;
            const rows: string[][] = [];
            while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
                rows.push(cells(lines[i++]));
            }
            blocks.push(
                <div key={key++} className="overflow-x-auto">
                    <table className="w-full text-[12.5px] border-collapse">
                        <thead>
                            <tr>
                                {header.map((cell, index) => (
                                    <th
                                        key={index}
                                        className="text-left font-semibold text-slate-700 border-b border-slate-200 py-1.5 pr-3"
                                    >
                                        {inline(cell, `th${key}-${index}`)}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row, r) => (
                                <tr key={r}>
                                    {row.map((cell, c) => (
                                        <td
                                            key={c}
                                            className="align-top border-b border-slate-100 py-1.5 pr-3 text-slate-600"
                                        >
                                            {inline(cell, `td${key}-${r}-${c}`)}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>,
            );
            continue;
        }

        if (QUOTE.test(line)) {
            const body: string[] = [];
            while (i < lines.length && QUOTE.test(lines[i])) {
                body.push(QUOTE.exec(lines[i++])![1]);
            }
            blocks.push(
                <blockquote
                    key={key++}
                    className="border-l-2 border-slate-200 pl-3 text-slate-500 italic"
                >
                    {inline(body.join(' '), `q${key}`)}
                </blockquote>,
            );
            continue;
        }

        if (BULLET.test(line) || NUMBERED.test(line)) {
            const ordered = !BULLET.test(line) && NUMBERED.test(line);
            const items: string[] = [];
            while (i < lines.length && (BULLET.test(lines[i]) || NUMBERED.test(lines[i]))) {
                const bullet = BULLET.exec(lines[i]);
                const numbered = NUMBERED.exec(lines[i]);
                items.push(bullet ? bullet[1] : numbered![2]);
                i++;
            }
            const ListTag = ordered ? 'ol' : 'ul';
            blocks.push(
                <ListTag
                    key={key++}
                    className={`space-y-1 pl-5 ${ordered ? 'list-decimal' : 'list-disc'} marker:text-slate-300`}
                >
                    {items.map((item, index) => (
                        <li key={index} className="pl-0.5">
                            {inline(item, `li${key}-${index}`)}
                        </li>
                    ))}
                </ListTag>,
            );
            continue;
        }

        // Paragraph: consecutive plain lines, joined as one flowing block.
        const para: string[] = [];
        while (
            i < lines.length &&
            lines[i].trim() &&
            !BULLET.test(lines[i]) &&
            !NUMBERED.test(lines[i]) &&
            !HEADING.test(lines[i]) &&
            !QUOTE.test(lines[i]) &&
            !RULE.test(lines[i]) &&
            !/^\s*```/.test(lines[i])
        ) {
            para.push(lines[i++]);
        }
        blocks.push(<p key={key++}>{inline(para.join(' '), `p${key}`)}</p>);
    }

    return <div className="space-y-2.5">{blocks}</div>;
}
