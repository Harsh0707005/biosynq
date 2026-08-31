'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ChevronDown,
    ChevronUp,
    Download,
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
    | 'DOCTOR_REPORT_SKILL'
    | 'WHATSAPP_SALES_RULEBOOK';

type ReferenceFileTypeValue = 'INGREDIENT_MASTER_LIST';

type UploadCategory = 'llm' | 'reference';

type AnyFileTypeValue = FileTypeValue | ReferenceFileTypeValue;

interface DbOpenAiFile {
    id: string;
    openaiFileId: string;
    name: string;
    fileType: FileTypeValue;
    purpose: string | null;
    bytes: number | null;
    openaiCreatedAt: string | null;
    status: string | null;
    s3Key: string | null;
    s3DownloadAvailable: boolean;
    createdAt: string;
}

interface DbAnthropicFile {
    id: string;
    anthropicFileId: string;
    name: string;
    fileType: FileTypeValue;
    bytes: number | null;
    anthropicCreatedAt: string | null;
    status: string | null;
    s3Key: string | null;
    s3DownloadAvailable: boolean;
    createdAt: string;
}

interface FileTypeOption {
    value: AnyFileTypeValue;
    label: string;
    category: UploadCategory;
}

const LLM_FILE_TYPE_OPTIONS: FileTypeOption[] = [
    { value: 'QUESTIONNAIRE_SCORING_MAP', label: 'Questionnaire Scoring Map', category: 'llm' },
    { value: 'BODY_SCORE_ENGINE', label: 'Body Score Engine', category: 'llm' },
    { value: 'LAB_RULEBOOK', label: 'Lab Rulebook', category: 'llm' },
    { value: 'CLINICAL_RULEBOOK', label: 'Clinical Rulebook', category: 'llm' },
    { value: 'PRICING_RULEBOOK', label: 'Pricing Rulebook', category: 'llm' },
    { value: 'DIETARY_RULEBOOK', label: 'Dietary Rulebook', category: 'llm' },
    { value: 'SKU_MASTER_LIST', label: 'SKU Master List', category: 'llm' },
    { value: 'MASTER_QUESTIONNAIRE', label: 'Master Questionnaire', category: 'llm' },
    { value: 'REPORTING_GOVERNANCE', label: 'Reporting Governance', category: 'llm' },
    { value: 'IPD_REPORT_SKILL', label: 'IPD Report Skill', category: 'llm' },
    { value: 'DOCTOR_REPORT_SKILL', label: 'Doctor Report Skill', category: 'llm' },
    { value: 'WHATSAPP_SALES_RULEBOOK', label: 'WhatsApp Sales Rulebook', category: 'llm' },
];

const REFERENCE_FILE_TYPE_OPTIONS: FileTypeOption[] = [
    { value: 'INGREDIENT_MASTER_LIST', label: 'Ingredient Master List', category: 'reference' },
];

const FILE_TYPE_OPTIONS: FileTypeOption[] = [
    ...LLM_FILE_TYPE_OPTIONS,
    ...REFERENCE_FILE_TYPE_OPTIONS,
];

interface DbReferenceFile {
    id: string;
    name: string;
    fileType: ReferenceFileTypeValue;
    bytes: number | null;
    s3Key: string | null;
    s3DownloadAvailable: boolean;
    createdAt: string;
}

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

function fileTypeLabel(value: AnyFileTypeValue): string {
    return FILE_TYPE_OPTIONS.find((o) => o.value === value)?.label ?? value;
}

function uploadCategoryForType(value: AnyFileTypeValue): UploadCategory {
    return FILE_TYPE_OPTIONS.find((o) => o.value === value)?.category ?? 'llm';
}

// ─── Unified file entry ───────────────────────────────────────────────────────

interface UnifiedFile {
    key: string;
    dbId: string;
    provider: 'openai' | 'anthropic' | 'reference';
    fileId: string;
    name: string;
    fileType: AnyFileTypeValue;
    bytes: number | null;
    providerCreatedAt: string | null;
    status: string | null;
    s3Key: string | null;
    s3DownloadAvailable: boolean;
    createdAt: string;
}

function toUnifiedOpenAi(f: DbOpenAiFile): UnifiedFile {
    return {
        key: `openai-${f.id}`,
        dbId: f.id,
        provider: 'openai',
        fileId: f.openaiFileId,
        name: f.name,
        fileType: f.fileType,
        bytes: f.bytes,
        providerCreatedAt: f.openaiCreatedAt,
        status: f.status,
        s3Key: f.s3Key,
        s3DownloadAvailable: f.s3DownloadAvailable,
        createdAt: f.createdAt,
    };
}

function toUnifiedAnthropic(f: DbAnthropicFile): UnifiedFile {
    return {
        key: `anthropic-${f.id}`,
        dbId: f.id,
        provider: 'anthropic',
        fileId: f.anthropicFileId,
        name: f.name,
        fileType: f.fileType,
        bytes: f.bytes,
        providerCreatedAt: f.anthropicCreatedAt,
        status: f.status,
        s3Key: f.s3Key,
        s3DownloadAvailable: f.s3DownloadAvailable,
        createdAt: f.createdAt,
    };
}

function toUnifiedReference(f: DbReferenceFile): UnifiedFile {
    return {
        key: `reference-${f.id}`,
        dbId: f.id,
        provider: 'reference',
        fileId: f.id,
        name: f.name,
        fileType: f.fileType,
        bytes: f.bytes,
        providerCreatedAt: f.createdAt,
        status: null,
        s3Key: f.s3Key,
        s3DownloadAvailable: f.s3DownloadAvailable,
        createdAt: f.createdAt,
    };
}

function ProviderBadge({ provider }: { provider: UnifiedFile['provider'] }) {
    if (provider === 'openai') {
        return (
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-green-50 text-green-700 border border-green-100 shrink-0">
                OpenAI
            </span>
        );
    }
    if (provider === 'reference') {
        return (
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                Reference
            </span>
        );
    }
    return (
        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-100 shrink-0">
            Anthropic
        </span>
    );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function AdminOpenAiFilesPage() {
    const [allFiles, setAllFiles] = useState<UnifiedFile[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [expandedType, setExpandedType] = useState<AnyFileTypeValue | null>(null);

    const [uploading, setUploading] = useState(false);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const [uploadMessage, setUploadMessage] = useState<string | null>(null);
    const [selectedType, setSelectedType] = useState<AnyFileTypeValue>(FILE_TYPE_OPTIONS[0]!.value);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [fileInputResetKey, setFileInputResetKey] = useState(0);
    const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

    const fetchAll = useCallback(async (sync = false) => {
        setLoading(true);
        setError(null);
        try {
            const qs = sync ? '?sync=1' : '';
            const [resOai, resAnt, resRef] = await Promise.all([
                fetch(`/api/admin/openai-files${qs}`),
                fetch(`/api/admin/anthropic-files${qs}`),
                fetch('/api/admin/reference-files'),
            ]);

            const [dataOai, dataAnt, dataRef] = await Promise.all([
                resOai.json(),
                resAnt.json(),
                resRef.json(),
            ]);

            if (!resOai.ok) throw new Error(dataOai?.error || 'Failed to load OpenAI files');
            if (!resAnt.ok) throw new Error(dataAnt?.error || 'Failed to load Anthropic files');
            if (!resRef.ok) throw new Error(dataRef?.error || 'Failed to load reference files');

            const openaiFiles = ((dataOai.files || []) as DbOpenAiFile[]).map(toUnifiedOpenAi);
            const anthropicFiles = ((dataAnt.files || []) as DbAnthropicFile[]).map(toUnifiedAnthropic);
            const referenceFiles = ((dataRef.files || []) as DbReferenceFile[]).map(toUnifiedReference);

            setAllFiles([...openaiFiles, ...anthropicFiles, ...referenceFiles]);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load files');
            setAllFiles([]);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchAll(true);
    }, [fetchAll]);

    // Group by fileType, sorted by latest
    const groups = useMemo(() => {
        const map = new Map<AnyFileTypeValue, UnifiedFile[]>();
        for (const f of allFiles) {
            const arr = map.get(f.fileType) ?? [];
            arr.push(f);
            map.set(f.fileType, arr);
        }

        function millis(f: UnifiedFile) {
            const d = f.providerCreatedAt ?? f.createdAt ?? null;
            return d ? new Date(d).getTime() : 0;
        }

        const result = Array.from(map.entries()).map(([fileType, items]) => {
            const sorted = [...items].sort((a, b) => millis(b) - millis(a));
            return { fileType, items: sorted, latest: sorted[0] };
        });

        result.sort((a, b) => (a.latest ? millis(a.latest) : 0) - (b.latest ? millis(b.latest) : 0)).reverse();
        return result;
    }, [allFiles]);

    const selectedUploadCategory = uploadCategoryForType(selectedType);

    async function handleUpload() {
        setUploading(true);
        setUploadError(null);
        setUploadMessage(null);

        try {
            if (!selectedFile) throw new Error('Choose a file to upload');

            const fd = new FormData();
            fd.append('fileType', selectedType);
            fd.append('file', selectedFile);

            const uploadUrl =
                selectedUploadCategory === 'reference'
                    ? '/api/admin/reference-files/upload'
                    : '/api/admin/openai-files/upload';

            const res = await fetch(uploadUrl, { method: 'POST', body: fd });
            const data = await res.json();
            if (!res.ok) throw new Error(data?.error || 'Upload failed');

            if (selectedUploadCategory === 'reference') {
                setUploadMessage(
                    data.s3Key
                        ? `Stored on server and S3 (${data.rowCount ?? 0} ingredient rows). Not sent to any LLM.`
                        : `Stored on server (${data.rowCount ?? 0} ingredient rows). S3 backup skipped.`,
                );
            } else if (selectedType === 'SKU_MASTER_LIST') {
                setUploadMessage(
                    data.s3Key
                        ? `Uploaded to OpenAI, Anthropic, and S3. Replaced server SKU master (${data.rowCount ?? 0} SKUs).`
                        : `Uploaded to OpenAI and Anthropic (S3 backup skipped). Replaced server SKU master (${data.rowCount ?? 0} SKUs).`,
                );
            } else {
                setUploadMessage(
                    data.s3Key
                        ? 'Uploaded to OpenAI, Anthropic, and S3.'
                        : 'Uploaded to OpenAI and Anthropic (S3 backup skipped).',
                );
            }
            setSelectedFile(null);
            setFileInputResetKey((k) => k + 1);
            await fetchAll();
        } catch (err) {
            setUploadError(err instanceof Error ? err.message : 'Upload failed');
        } finally {
            setUploading(false);
        }
    }

    async function handleDownload(item: UnifiedFile) {
        if (!item.s3Key || !item.s3DownloadAvailable) return;

        setDownloadingKey(item.key);
        try {
            const params = new URLSearchParams({ s3Key: item.s3Key });
            const res = await fetch(`/api/admin/storage/download?${params.toString()}`);
            const data = await res.json();
            if (!res.ok || !data?.url) {
                throw new Error(data?.error || 'Download not available for this version');
            }
            window.open(data.url, '_blank', 'noopener,noreferrer');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Download failed');
        } finally {
            setDownloadingKey(null);
        }
    }

    return (
        <div className="space-y-5 w-full max-w-none min-h-full">
            <div className="flex items-center justify-between gap-4 flex-wrap">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">Files</h1>
                    <p className="text-slate-400 text-sm mt-0.5">{allFiles.length} stored files</p>
                </div>
                <button
                    onClick={() => fetchAll(true)}
                    className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors"
                    title="Sync files from OpenAI and Anthropic"
                >
                    <RefreshCw size={14} />
                </button>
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
                            <p className="text-xs text-slate-500 mt-1">
                                {selectedUploadCategory === 'reference'
                                    ? 'Reference files are stored on the server and S3 only — never sent to LLMs'
                                    : selectedType === 'SKU_MASTER_LIST'
                                      ? 'Uploads to OpenAI, Anthropic, and S3, and replaces the live SKU master Excel on the server'
                                      : 'Uploads to both OpenAI and Anthropic'}
                            </p>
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
                                onChange={(value) => setSelectedType(value as AnyFileTypeValue)}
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
                                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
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

                {/* Unified file list */}
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 w-full">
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
                                const oaiCount = g.items.filter(f => f.provider === 'openai').length;
                                const antCount = g.items.filter(f => f.provider === 'anthropic').length;
                                const refCount = g.items.filter(f => f.provider === 'reference').length;
                                return (
                                    <div key={g.fileType} className="border border-slate-100 rounded-xl overflow-hidden">
                                        <button
                                            type="button"
                                            onClick={() => setExpandedType(expanded ? null : g.fileType)}
                                            className="w-full px-4 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors text-left"
                                        >
                                            <div className="min-w-0 flex-1">
                                                <p className="text-sm font-semibold text-slate-900 truncate">{label}</p>
                                                <div className="flex items-center gap-1.5 mt-1">
                                                    {oaiCount > 0 && (
                                                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-green-50 text-green-700 border border-green-100">
                                                            OpenAI ×{oaiCount}
                                                        </span>
                                                    )}
                                                    {antCount > 0 && (
                                                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 border border-violet-100">
                                                            Anthropic ×{antCount}
                                                        </span>
                                                    )}
                                                    {refCount > 0 && (
                                                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                                                            Reference ×{refCount}
                                                        </span>
                                                    )}
                                                </div>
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
                                                            key={item.key}
                                                            className="pl-4 border-l-2 border-slate-100 flex items-start gap-2"
                                                        >
                                                            <div className="flex-1 min-w-0">
                                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                                    <ProviderBadge provider={item.provider} />
                                                                    <p className="text-sm text-slate-700 font-medium truncate">{item.name}</p>
                                                                </div>
                                                                <p className="text-xs font-mono text-slate-400 mt-0.5 truncate">{item.fileId}</p>
                                                                <p className="text-xs text-slate-500 mt-0.5">
                                                                    {formatDate(item.providerCreatedAt ?? item.createdAt)} · {formatBytes(item.bytes)}
                                                                </p>
                                                                {item.s3Key && item.s3DownloadAvailable && (
                                                                    <p className="text-[10px] font-mono text-slate-400 mt-0.5 truncate" title={item.s3Key}>
                                                                        S3: {item.s3Key}
                                                                    </p>
                                                                )}
                                                                {!item.s3DownloadAvailable && (
                                                                    <p className="text-[10px] text-slate-400 mt-0.5">
                                                                        No S3 archive for this version
                                                                    </p>
                                                                )}
                                                            </div>
                                                            {item.s3DownloadAvailable && item.s3Key ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleDownload(item)}
                                                                    disabled={downloadingKey === item.key}
                                                                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-100 rounded-lg transition-colors disabled:opacity-50"
                                                                    title="Download this version from S3"
                                                                >
                                                                    <Download size={12} />
                                                                    {downloadingKey === item.key ? '…' : 'Download'}
                                                                </button>
                                                            ) : null}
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
