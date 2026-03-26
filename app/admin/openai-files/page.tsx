'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Files, Search, Copy, Check } from 'lucide-react';

interface OpenAiFile {
    id: string;
    filename: string;
    bytes: number;
    purpose: string;
    created_at: number;
    status?: string;
}

function formatBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let value = bytes / 1024;
    let unitIndex = 0;
    while (value >= 1024 && unitIndex < units.length - 1) {
        value /= 1024;
        unitIndex += 1;
    }
    return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unitIndex]}`;
}

function formatDate(unixSeconds: number): string {
    return new Date(unixSeconds * 1000).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

export default function AdminOpenAiFilesPage() {
    const [files, setFiles] = useState<OpenAiFile[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState('');
    const [copiedId, setCopiedId] = useState<string | null>(null);

    const fetchFiles = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch('/api/admin/openai-files');
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data?.error || 'Failed to load files');
            }
            setFiles((data.files || []) as OpenAiFile[]);
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Failed to load files';
            setError(msg);
            setFiles([]);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchFiles();
    }, [fetchFiles]);

    const filteredFiles = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return files;
        return files.filter((file) =>
            file.filename.toLowerCase().includes(q)
            || file.id.toLowerCase().includes(q)
            || file.purpose.toLowerCase().includes(q),
        );
    }, [files, search]);

    async function copyFileId(fileId: string) {
        await navigator.clipboard.writeText(fileId);
        setCopiedId(fileId);
        window.setTimeout(() => {
            setCopiedId((current) => (current === fileId ? null : current));
        }, 1200);
    }

    return (
        <div className="space-y-5 max-w-7xl">
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">Files</h1>
                    <p className="text-slate-400 text-sm mt-0.5">{files.length} total files</p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    <div className="relative">
                        <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search filename, file id, purpose..."
                            className="pl-8 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-400/10 w-72"
                        />
                    </div>
                    <button
                        onClick={fetchFiles}
                        className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors"
                        title="Refresh files"
                    >
                        <RefreshCw size={14} />
                    </button>
                </div>
            </div>

            {error && (
                <div className="bg-red-50 border border-red-100 text-red-700 rounded-xl px-4 py-3 text-sm">
                    {error}
                </div>
            )}

            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-slate-100 bg-slate-50/60">
                                <th className="text-left px-5 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Filename</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">File ID</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Purpose</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Size</th>
                                <th className="text-left px-4 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wider">Created</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                            {loading ? (
                                Array.from({ length: 8 }).map((_, i) => (
                                    <tr key={i}>
                                        {Array.from({ length: 5 }).map((__, j) => (
                                            <td key={j} className="px-5 py-4"><div className="h-4 bg-slate-100 rounded animate-pulse" /></td>
                                        ))}
                                    </tr>
                                ))
                            ) : filteredFiles.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="text-center py-16">
                                        <div className="flex flex-col items-center gap-2 text-slate-300">
                                            <Files size={28} />
                                            <p className="text-sm">No files found.</p>
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                filteredFiles.map((file) => (
                                    <tr key={file.id} className="hover:bg-slate-50/40 transition-colors">
                                        <td className="px-5 py-3.5 text-slate-700 font-medium">{file.filename}</td>
                                        <td className="px-4 py-3.5">
                                            <div className="flex items-center gap-2">
                                                <span className="font-mono text-xs text-slate-500">{file.id}</span>
                                                <button
                                                    onClick={() => copyFileId(file.id)}
                                                    className="p-1 rounded-md text-slate-400 hover:text-teal-600 hover:bg-teal-50 transition-colors"
                                                    title="Copy file id"
                                                >
                                                    {copiedId === file.id ? <Check size={12} /> : <Copy size={12} />}
                                                </button>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium border bg-slate-50 text-slate-600 border-slate-200">
                                                {file.purpose}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3.5 text-xs text-slate-500">{formatBytes(file.bytes)}</td>
                                        <td className="px-4 py-3.5 text-xs text-slate-400 whitespace-nowrap">{formatDate(file.created_at)}</td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
