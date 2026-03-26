'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ChevronDown,
    ChevronUp,
    Files,
    RefreshCw,
    Upload,
} from 'lucide-react';
import Dropdown from '@/components/admin/Dropdown';

type FileTypeValue =
    | 'QUESTIONNAIRE_SCORING_MAP'
    | 'BODY_SCORE_ENGINE'
    | 'LAB_RULEBOOK'
    | 'CLINICAL_RULEBOOK'
    | 'PRICING_RULEBOOK'
    | 'DIETARY_RULEBOOK'
    | 'SKU_MASTER_LIST'
    | 'MASTER_QUESTIONNAIRE'
    | 'REPORTING_GOVERNANCE'
    | 'IPD_REPORT_SKILL'
    | 'DOCTOR_REPORT_SKILL';

interface DbOpenAiFile {
    id: string; // db primary key
    openaiFileId: string;
    name: string;
    fileType: FileTypeValue;
    purpose: string | null;
    bytes: number | null;
    openaiCreatedAt: string | null; // serialized DateTime
    status: string | null;
    createdAt: string; // serialized DateTime
}

interface FileTypeOption {
    value: FileTypeValue;
    label: string;
}

const FILE_TYPE_OPTIONS: FileTypeOption[] = [
    { value: 'QUESTIONNAIRE_SCORING_MAP', label: 'Questionnaire Scoring Map' },
    { value: 'BODY_SCORE_ENGINE', label: 'Body Score Engine' },
    { value: 'LAB_RULEBOOK', label: 'Lab Rulebook' },
    { value: 'CLINICAL_RULEBOOK', label: 'Clinical Rulebook' },
    { value: 'PRICING_RULEBOOK', label: 'Pricing Rulebook' },
    { value: 'DIETARY_RULEBOOK', label: 'Dietary Rulebook' },
    { value: 'SKU_MASTER_LIST', label: 'SKU Master List' },
    { value: 'MASTER_QUESTIONNAIRE', label: 'Master Questionnaire' },
    { value: 'REPORTING_GOVERNANCE', label: 'Reporting Governance' },
    { value: 'IPD_REPORT_SKILL', label: 'IPD Report Skill' },
    { value: 'DOCTOR_REPORT_SKILL', label: 'Doctor Report Skill' },
];

function formatBytes(bytes: number | null | undefined): string {
    if (!Number.isFinite(bytes) || (bytes ?? 0) < 0) return '0 B';
    if ((bytes ?? 0) < 1024) return `${bytes} B`;
    const units = ['KB', 'MB', 'GB', 'TB'];
    let value = (bytes ?? 0) / 1024;
    let unitIndex = 0;
    while (value >= 1024 && unitIndex < units.length - 1) {
        value /= 1024;
        unitIndex += 1;
    }
    return `${value.toFixed(value >= 100 ? 0 : 1)} ${units[unitIndex]}`;
}

function formatDate(isoOrNull: string | null | undefined): string {
    if (!isoOrNull) return '—';
    return new Date(isoOrNull).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
}

export default function AdminOpenAiFilesPage() {
    const [files, setFiles] = useState<DbOpenAiFile[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [expandedType, setExpandedType] = useState<FileTypeValue | null>(null);

    const [uploading, setUploading] = useState(false);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const [uploadMessage, setUploadMessage] = useState<string | null>(null);
    const [selectedType, setSelectedType] = useState<FileTypeValue>(FILE_TYPE_OPTIONS[0]!.value);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [fileInputResetKey, setFileInputResetKey] = useState(0);

    const fetchFiles = useCallback(async (sync = false) => {
        setLoading(true);
        setError(null);
        try {
            const endpoint = sync ? '/api/admin/openai-files?sync=1' : '/api/admin/openai-files';
            const res = await fetch(endpoint);
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data?.error || 'Failed to load files');
            }
            setFiles((data.files || []) as DbOpenAiFile[]);
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Failed to load files';
            setError(msg);
            setFiles([]);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        // Whenever this tab opens, trigger a sync from OpenAI into DB.
        fetchFiles(true);
    }, [fetchFiles]);

    const fileTypeLabel = useCallback((value: FileTypeValue) => {
        return FILE_TYPE_OPTIONS.find((o) => o.value === value)?.label ?? value;
    }, []);

    const groups = useMemo(() => {
        const map = new Map<FileTypeValue, DbOpenAiFile[]>();
        for (const f of files) {
            const arr = map.get(f.fileType) ?? [];
            arr.push(f);
            map.set(f.fileType, arr);
        }

        function millis(f: DbOpenAiFile) {
            const d = f.openaiCreatedAt ?? f.createdAt ?? null;
            return d ? new Date(d).getTime() : 0;
        }

        const result = Array.from(map.entries()).map(([fileType, items]) => {
            const sorted = [...items].sort((a, b) => millis(b) - millis(a));
            const latest = sorted[0];
            return { fileType, items: sorted, latest };
        });

        // Order file type groups by latest upload/creation date desc
        result.sort((a, b) => (a.latest ? millis(a.latest) : 0) - (b.latest ? millis(b.latest) : 0)).reverse();
        return result;
    }, [files]);

    async function handleUpload() {
        setUploading(true);
        setUploadError(null);
        setUploadMessage(null);

        try {
            if (!selectedFile) {
                throw new Error('Choose a file to upload');
            }

            const fd = new FormData();
            fd.append('fileType', selectedType);
            fd.append('file', selectedFile);

            const res = await fetch('/api/admin/openai-files/upload', {
                method: 'POST',
                body: fd,
            });
            const data = await res.json();

            if (!res.ok) {
                throw new Error(data?.error || 'Upload failed');
            }

            setUploadMessage('Upload complete.');
            setSelectedFile(null);
            setFileInputResetKey((k) => k + 1);
            await fetchFiles();
        } catch (err) {
            const msg = err instanceof Error ? err.message : 'Upload failed';
            setUploadError(msg);
        } finally {
            setUploading(false);
        }
    }

    return (
        <div className="space-y-5 w-full max-w-none min-h-full">
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">Files</h1>
                    <p className="text-slate-400 text-sm mt-0.5">{files.length} stored files</p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    <button
                        onClick={() => fetchFiles(true)}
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

            <div className="grid grid-cols-1 gap-4">
                {/* Upload */}
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-3 w-full">
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <h2 className="text-sm font-semibold text-slate-900">Upload</h2>
                            <p className="text-xs text-slate-500 mt-1">Store a new file id</p>
                        </div>
                        <Upload size={18} className="text-teal-500" />
                    </div>

                    {uploadError && (
                        <div className="bg-red-50 border border-red-100 text-red-700 rounded-xl px-4 py-3 text-sm">
                            {uploadError}
                        </div>
                    )}
                    {uploadMessage && (
                        <div className="bg-teal-50 border border-teal-100 text-teal-700 rounded-xl px-4 py-3 text-sm">
                            {uploadMessage}
                        </div>
                    )}

                    <div className="space-y-3">
                        <div className="space-y-1">
                            <label className="text-xs text-slate-500 font-medium">File type</label>
                            <Dropdown
                                value={selectedType}
                                onChange={(value) => setSelectedType(value as FileTypeValue)}
                                options={FILE_TYPE_OPTIONS}
                                className={uploading ? 'pointer-events-none opacity-60' : 'w-full'}
                            />
                        </div>

                        <div className="space-y-1">
                            <label className="text-xs text-slate-500 font-medium">Choose file</label>
                            <input
                                key={fileInputResetKey}
                                type="file"
                                disabled={uploading}
                                onChange={(e) => {
                                    const f = e.target.files?.[0] ?? null;
                                    setSelectedFile(f);
                                }}
                                className="w-full text-sm text-slate-600"
                            />
                            {selectedFile && (
                                <p className="text-xs text-slate-500">{selectedFile.name}</p>
                            )}
                        </div>

                        <button
                            onClick={handleUpload}
                            disabled={uploading}
                            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium bg-teal-500 hover:bg-teal-600 text-white rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {uploading ? 'Uploading…' : 'Upload'}
                        </button>
                    </div>
                </div>

                {/* List */}
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 lg:col-span-1 col-span-1 w-full">
                    {loading ? (
                        <div className="space-y-3">
                            {Array.from({ length: 6 }).map((_, i) => (
                                <div key={i} className="h-10 bg-slate-100 rounded animate-pulse" />
                            ))}
                        </div>
                    ) : groups.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-3 py-10">
                            <Files size={28} className="text-slate-300" />
                            <p className="text-sm text-slate-400">No files stored yet.</p>
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {groups.map((g) => {
                                const expanded = expandedType === g.fileType;
                                const label = fileTypeLabel(g.fileType);
                                return (
                                    <div key={g.fileType} className="border border-slate-100 rounded-xl overflow-hidden">
                                        <button
                                            type="button"
                                            onClick={() => setExpandedType(expanded ? null : g.fileType)}
                                            className="w-full px-4 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors text-left"
                                        >
                                            <div className="min-w-0">
                                                <p className="text-sm font-semibold text-slate-900 truncate">{label}</p>
                                                <p className="text-xs text-slate-500 mt-1">
                                                    Latest: {g.latest?.name ?? '—'} · {g.items.length} version(s)
                                                </p>
                                            </div>
                                            <div className="shrink-0 text-slate-400">
                                                {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                                            </div>
                                        </button>

                                        {expanded && (
                                            <div className="px-4 py-3 border-t border-slate-100 bg-white">
                                                <div className="space-y-2">
                                                    {g.items.map((item) => (
                                                        <div
                                                            key={item.openaiFileId}
                                                            className="pl-5 border-l border-slate-100"
                                                        >
                                                            <p className="text-sm text-slate-700 font-medium truncate">{item.name}</p>
                                                            <p className="text-xs text-slate-500 mt-0.5">
                                                                {formatDate(item.openaiCreatedAt ?? item.createdAt)} · {formatBytes(item.bytes)}
                                                            </p>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
