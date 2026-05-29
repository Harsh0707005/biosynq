'use client';

import type { GenerationFileRefEntry, IpdGenerationFileRefs } from '@/lib/ipd/generationFileRefs';

const ROLE_LABELS: Record<string, string> = {
    stack: 'Stack & pricing',
    ipd_batch_a: 'IPD §01–04',
    ipd_batch_b: 'IPD §05–09',
    ipd_batch_c: 'IPD §07–17',
};

function isGenerationFileRefs(value: unknown): value is IpdGenerationFileRefs {
    if (!value || typeof value !== 'object') return false;
    const o = value as Record<string, unknown>;
    return Array.isArray(o.files);
}

export function parseGenerationFileRefs(value: unknown): IpdGenerationFileRefs | null {
    if (!isGenerationFileRefs(value)) return null;
    const files = value.files.filter(
        (f) =>
            typeof f.fileId === 'string' &&
            f.fileId.length > 0 &&
            typeof f.fileType === 'string' &&
            typeof f.name === 'string',
    );
    if (files.length === 0) return null;
    return { ...value, files };
}

/** Omit file snapshot from change-log JSON so old/missing refs never leak IDs in the raw block. */
export function changeLogDiffForDisplay(diff: unknown): unknown {
    if (!diff || typeof diff !== 'object' || Array.isArray(diff)) return diff;
    const { generationFileRefs: _omit, ...rest } = diff as Record<string, unknown>;
    return rest;
}

function formatRoles(roles: GenerationFileRefEntry['roles']): string {
    return roles.map((r) => ROLE_LABELS[r] ?? r).join(', ');
}

export default function GenerationFilesTable({
    refs,
    compact,
}: {
    refs: IpdGenerationFileRefs | null;
    compact?: boolean;
}) {
    if (!refs || refs.files.length === 0) {
        return null;
    }

    return (
        <div className="space-y-2">
            <div className={`flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 ${compact ? '' : 'pb-1 border-b border-slate-100'}`}>
                <span>
                    Provider: <span className="font-medium text-slate-700 capitalize">{refs.provider}</span>
                </span>
                <span>
                    Stack re-run: <span className="font-medium text-slate-700">{refs.stackRegenerated ? 'Yes' : 'No'}</span>
                </span>
                <span>
                    Captured:{' '}
                    <span className="font-medium text-slate-700">
                        {new Date(refs.capturedAt).toLocaleString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                        })}
                    </span>
                </span>
            </div>
            <div className="overflow-x-auto rounded-lg border border-slate-100">
                <table className="w-full text-xs">
                    <thead>
                        <tr className="bg-slate-50 text-left text-slate-500">
                            <th className="px-3 py-2 font-medium">File type</th>
                            <th className="px-3 py-2 font-medium">Name</th>
                            <th className="px-3 py-2 font-medium">File ID</th>
                            <th className="px-3 py-2 font-medium">Source</th>
                            <th className="px-3 py-2 font-medium">Used for</th>
                        </tr>
                    </thead>
                    <tbody>
                        {refs.files.map((f) => (
                            <tr key={`${f.source}-${f.fileType}-${f.fileId}`} className="border-t border-slate-50">
                                <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">{f.fileType}</td>
                                <td className="px-3 py-2 text-slate-700 max-w-[200px] truncate" title={f.name}>
                                    {f.name}
                                </td>
                                <td className="px-3 py-2 font-mono text-slate-800 break-all">{f.fileId}</td>
                                <td className="px-3 py-2 capitalize text-slate-600">{f.source}</td>
                                <td className="px-3 py-2 text-slate-600">{formatRoles(f.roles)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
