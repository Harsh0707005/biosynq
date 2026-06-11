'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
    Copy,
    FileText,
    Film,
    Image as ImageIcon,
    RefreshCw,
    Trash2,
    Upload,
} from 'lucide-react';

interface MediaItem {
    key: string;
    filename: string;
    size: number;
    lastModified: string;
    type: 'image' | 'video' | 'file';
    url: string;
}

function formatBytes(b: number): string {
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

function TypeIcon({ type }: { type: MediaItem['type'] }) {
    if (type === 'image') return <ImageIcon size={16} className="text-blue-400 shrink-0" />;
    if (type === 'video') return <Film size={16} className="text-purple-400 shrink-0" />;
    return <FileText size={16} className="text-slate-400 shrink-0" />;
}

export default function MediaLibraryPage() {
    const [items, setItems] = useState<MediaItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [uploading, setUploading] = useState(false);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
    const [deletingKey, setDeletingKey] = useState<string | null>(null);
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const [dragOver, setDragOver] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const fetchItems = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch('/api/admin/media');
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Failed to load media');
            setItems(data.items ?? []);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load media');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { fetchItems(); }, [fetchItems]);

    async function uploadFile(file: File) {
        setUploading(true);
        setUploadError(null);
        setUploadSuccess(null);
        try {
            const fd = new FormData();
            fd.append('file', file);
            const res = await fetch('/api/admin/media/upload', { method: 'POST', body: fd });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Upload failed');
            setUploadSuccess(`Uploaded: ${data.filename}`);
            await fetchItems();
        } catch (err) {
            setUploadError(err instanceof Error ? err.message : 'Upload failed');
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    }

    async function handleDelete(item: MediaItem) {
        if (!confirm(`Delete "${item.filename}"?`)) return;
        setDeletingKey(item.key);
        try {
            const res = await fetch('/api/admin/media', {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ key: item.key }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Delete failed');
            setItems((prev) => prev.filter((i) => i.key !== item.key));
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Delete failed');
        } finally {
            setDeletingKey(null);
        }
    }

    async function handleCopy(item: MediaItem) {
        await navigator.clipboard.writeText(item.url);
        setCopiedKey(item.key);
        setTimeout(() => setCopiedKey(null), 2000);
    }

    const images = items.filter((i) => i.type === 'image');
    const videos = items.filter((i) => i.type === 'video');
    const files = items.filter((i) => i.type === 'file');

    return (
        <div className="space-y-5 w-full max-w-none min-h-full">
            {/* Header */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">Media Library</h1>
                    <p className="text-slate-400 text-sm mt-0.5">{items.length} file{items.length !== 1 ? 's' : ''} in S3 media folder</p>
                </div>
                <button
                    onClick={() => fetchItems()}
                    className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors"
                    title="Refresh"
                >
                    <RefreshCw size={14} />
                </button>
            </div>

            {error && (
                <div className="bg-red-50 border border-red-100 text-red-700 rounded-xl px-4 py-3 text-sm">{error}</div>
            )}

            {/* Upload zone */}
            <div
                className={`bg-white rounded-2xl border-2 border-dashed transition-colors p-6 text-center ${dragOver ? 'border-teal-400 bg-teal-50/30' : 'border-slate-200'}`}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const file = e.dataTransfer.files[0];
                    if (file) uploadFile(file);
                }}
            >
                <Upload size={24} className="mx-auto text-slate-300 mb-2" />
                <p className="text-sm text-slate-500 mb-3">Drag & drop a file here, or</p>
                <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                    className="px-4 py-2 text-sm font-medium bg-teal-500 hover:bg-teal-600 text-white rounded-xl transition-colors disabled:opacity-50"
                >
                    {uploading ? 'Uploading…' : 'Choose file'}
                </button>
                <input
                    ref={fileInputRef}
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) uploadFile(file);
                    }}
                />
                <p className="text-xs text-slate-400 mt-2">Max 50 MB</p>
                {uploadError && (
                    <p className="mt-3 text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{uploadError}</p>
                )}
                {uploadSuccess && (
                    <p className="mt-3 text-sm text-teal-700 bg-teal-50 rounded-lg px-3 py-2">{uploadSuccess}</p>
                )}
            </div>

            {loading ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                    {Array.from({ length: 12 }).map((_, i) => (
                        <div key={i} className="aspect-square bg-slate-100 rounded-xl animate-pulse" />
                    ))}
                </div>
            ) : items.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-100 py-16 flex flex-col items-center gap-3">
                    <ImageIcon size={32} className="text-slate-200" />
                    <p className="text-sm text-slate-400">No media files yet. Upload one above.</p>
                </div>
            ) : (
                <div className="space-y-6">
                    {/* Images grid */}
                    {images.length > 0 && (
                        <section>
                            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
                                <ImageIcon size={12} /> Images ({images.length})
                            </h2>
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                                {images.map((item) => (
                                    <MediaCard
                                        key={item.key}
                                        item={item}
                                        onDelete={handleDelete}
                                        onCopy={handleCopy}
                                        deleting={deletingKey === item.key}
                                        copied={copiedKey === item.key}
                                    />
                                ))}
                            </div>
                        </section>
                    )}

                    {/* Videos grid */}
                    {videos.length > 0 && (
                        <section>
                            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
                                <Film size={12} /> Videos ({videos.length})
                            </h2>
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                                {videos.map((item) => (
                                    <MediaCard
                                        key={item.key}
                                        item={item}
                                        onDelete={handleDelete}
                                        onCopy={handleCopy}
                                        deleting={deletingKey === item.key}
                                        copied={copiedKey === item.key}
                                    />
                                ))}
                            </div>
                        </section>
                    )}

                    {/* Other files list */}
                    {files.length > 0 && (
                        <section>
                            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3 flex items-center gap-1.5">
                                <FileText size={12} /> Files ({files.length})
                            </h2>
                            <div className="bg-white rounded-2xl border border-slate-100 divide-y divide-slate-50">
                                {files.map((item) => (
                                    <div key={item.key} className="flex items-center gap-3 px-4 py-3">
                                        <TypeIcon type={item.type} />
                                        <div className="flex-1 min-w-0">
                                            <p className="text-sm font-medium text-slate-800 truncate">{item.filename}</p>
                                            <p className="text-xs text-slate-400">{formatBytes(item.size)} · {formatDate(item.lastModified)}</p>
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <button
                                                type="button"
                                                onClick={() => handleCopy(item)}
                                                className="p-1.5 rounded-lg text-slate-400 hover:text-teal-600 hover:bg-teal-50 transition-colors"
                                                title="Copy URL"
                                            >
                                                <Copy size={13} />
                                            </button>
                                            {copiedKey === item.key && (
                                                <span className="text-xs text-teal-600">Copied!</span>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => handleDelete(item)}
                                                disabled={deletingKey === item.key}
                                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors disabled:opacity-40"
                                                title="Delete"
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </section>
                    )}
                </div>
            )}
        </div>
    );
}

function MediaCard({
    item,
    onDelete,
    onCopy,
    deleting,
    copied,
}: {
    item: MediaItem;
    onDelete: (i: MediaItem) => void;
    onCopy: (i: MediaItem) => void;
    deleting: boolean;
    copied: boolean;
}) {
    return (
        <div className="group relative bg-slate-100 rounded-xl overflow-hidden aspect-square flex items-center justify-center">
            {item.type === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                    src={item.url}
                    alt={item.filename}
                    className="w-full h-full object-cover"
                    loading="lazy"
                />
            ) : (
                <video
                    src={item.url}
                    className="w-full h-full object-cover"
                    muted
                    playsInline
                    onMouseEnter={(e) => (e.currentTarget as HTMLVideoElement).play()}
                    onMouseLeave={(e) => {
                        const v = e.currentTarget as HTMLVideoElement;
                        v.pause();
                        v.currentTime = 0;
                    }}
                />
            )}

            {/* Hover overlay */}
            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2 p-2">
                <p className="text-white text-[10px] text-center font-medium leading-tight line-clamp-2 w-full">{item.filename}</p>
                <p className="text-white/60 text-[10px]">{formatBytes(item.size)}</p>
                <div className="flex gap-2 mt-1">
                    <button
                        type="button"
                        onClick={() => onCopy(item)}
                        className="flex items-center gap-1 px-2 py-1 bg-white/20 hover:bg-white/30 text-white text-[11px] font-medium rounded-lg transition-colors"
                        title="Copy URL"
                    >
                        <Copy size={11} />
                        {copied ? 'Copied!' : 'Copy link'}
                    </button>
                    <button
                        type="button"
                        onClick={() => onDelete(item)}
                        disabled={deleting}
                        className="p-1 bg-red-500/70 hover:bg-red-500 text-white rounded-lg transition-colors disabled:opacity-40"
                        title="Delete"
                    >
                        <Trash2 size={11} />
                    </button>
                </div>
            </div>
        </div>
    );
}
