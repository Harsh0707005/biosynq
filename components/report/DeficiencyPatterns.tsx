import { useState } from 'react';
import { AlertTriangle, CheckCircle, ChevronDown, ChevronUp, ShieldAlert } from 'lucide-react';

interface Deficiency {
    name: string;
    severity: 'low' | 'moderate' | 'high';
    description: string;
    explanation?: string;
}

interface DeficiencyPatternsProps {
    deficiencies: Deficiency[];
    overallSummary?: string;
    overallSummaryDetailed?: string;
    detailedByName?: Record<string, string>;
    /** Optional: lazy-load detailed copy (e.g. retry). Not used when parent prefetches. */
    onLoadDetailed?: () => void | Promise<void>;
    detailLoading?: boolean;
    compact?: boolean;
}

export default function DeficiencyPatterns({
    deficiencies,
    overallSummary,
    overallSummaryDetailed,
    detailedByName = {},
    onLoadDetailed,
    detailLoading = false,
    compact = false,
}: DeficiencyPatternsProps) {
    const [overallOpen, setOverallOpen] = useState(false);
    const [defOpen, setDefOpen] = useState<Record<string, boolean>>({});

    const hasDetailFeature =
        Boolean(onLoadDetailed) ||
        Object.keys(detailedByName).length > 0 ||
        Boolean(overallSummaryDetailed);

    const toggleOverall = async () => {
        if (overallOpen) {
            setOverallOpen(false);
            return;
        }
        if (!overallSummaryDetailed && onLoadDetailed) {
            await onLoadDetailed();
        }
        setOverallOpen(true);
    };

    const toggleDef = async (name: string) => {
        const next = !defOpen[name];
        if (!next) {
            setDefOpen((prev) => ({ ...prev, [name]: false }));
            return;
        }
        if (!detailedByName[name] && onLoadDetailed) {
            await onLoadDetailed();
        }
        setDefOpen((prev) => ({ ...prev, [name]: true }));
    };

    if (!deficiencies || deficiencies.length === 0) {
        return (
            <div className="bg-white rounded-2xl md:rounded-3xl shadow-xl p-6 md:p-8 text-center">
                <CheckCircle className="w-12 h-12 md:w-16 md:h-16 text-green-500 mx-auto mb-3 md:mb-4" />
                <h2 className="text-xl md:text-2xl font-bold text-slate-800 mb-2">Great News!</h2>
                <p className="text-sm md:text-base text-slate-600 px-2">
                    We didn&apos;t detect significant deficiency patterns based on your lifestyle inputs.
                </p>
            </div>
        );
    }

    const showOverallMore = hasDetailFeature && (overallSummaryDetailed || onLoadDetailed);

    return (
        <div className={compact ? 'space-y-4' : 'bg-white rounded-2xl md:rounded-3xl shadow-xl p-4 md:p-6 lg:p-8'}>
            {!compact && (
                <h2 className="text-xl md:text-2xl font-bold text-slate-800 mb-4 md:mb-6 text-center">
                    Your Likely Deficiency Patterns
                </h2>
            )}

            {overallSummary && (
                <div className="mb-5 md:mb-6 p-4 md:p-5 bg-linear-to-r from-slate-50 to-slate-100 rounded-xl border border-slate-200">
                    <p className="text-sm md:text-base text-slate-700 leading-relaxed">{overallSummary}</p>
                    {showOverallMore && (
                        <>
                            {overallOpen && overallSummaryDetailed && (
                                <p className="mt-3 text-sm md:text-base text-slate-600 leading-relaxed border-t border-slate-200 pt-3">
                                    {overallSummaryDetailed}
                                </p>
                            )}
                            <button
                                type="button"
                                disabled={detailLoading && !overallSummaryDetailed}
                                onClick={toggleOverall}
                                className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal-600 hover:text-teal-700 disabled:opacity-50"
                            >
                                {detailLoading && !overallSummaryDetailed ? (
                                    'Loading…'
                                ) : overallOpen ? (
                                    <>
                                        Show less <ChevronUp className="w-4 h-4" />
                                    </>
                                ) : (
                                    <>
                                        Show more <ChevronDown className="w-4 h-4" />
                                    </>
                                )}
                            </button>
                        </>
                    )}
                </div>
            )}

            <div className="space-y-3 md:space-y-4">
                {deficiencies.map((deficiency, index) => {
                    const shortText = deficiency.explanation || deficiency.description;
                    const detailed = detailedByName[deficiency.name];
                    const open = defOpen[deficiency.name];
                    const canShowMore =
                        hasDetailFeature && (Boolean(detailed) || Boolean(onLoadDetailed));

                    return (
                        <div
                            key={index}
                            className="flex items-start gap-3 md:gap-4 p-3 md:p-4 rounded-xl bg-slate-50 border border-slate-100"
                        >
                            <div
                                className={`mt-0.5 md:mt-1 p-1.5 md:p-2 rounded-full shrink-0 ${
                                    deficiency.severity === 'high'
                                        ? 'bg-red-100 text-red-600'
                                        : deficiency.severity === 'moderate'
                                          ? 'bg-orange-100 text-orange-600'
                                          : 'bg-yellow-100 text-yellow-600'
                                }`}
                            >
                                <AlertTriangle size={18} className="md:w-5 md:h-5" />
                            </div>

                            <div className="flex-1 min-w-0">
                                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1 sm:gap-2 mb-1">
                                    <h3 className="font-bold text-slate-900 text-base md:text-lg break-words">
                                        {deficiency.name}
                                    </h3>
                                    <span
                                        className={`text-[10px] md:text-xs font-bold px-2 py-1 rounded-full uppercase whitespace-nowrap shrink-0 ${
                                            deficiency.severity === 'high'
                                                ? 'bg-red-100 text-red-700'
                                                : deficiency.severity === 'moderate'
                                                  ? 'bg-orange-100 text-orange-700'
                                                  : 'bg-yellow-100 text-yellow-700'
                                        }`}
                                    >
                                        {deficiency.severity} likelihood
                                    </span>
                                </div>
                                <p className="text-slate-600 text-xs md:text-sm leading-relaxed">{shortText}</p>
                                {canShowMore && (
                                    <>
                                        {open && detailed ? (
                                            <p className="mt-3 text-slate-600 text-xs md:text-sm leading-relaxed border-t border-slate-200 pt-3">
                                                {detailed}
                                            </p>
                                        ) : null}
                                        <button
                                            type="button"
                                            disabled={detailLoading && !detailed}
                                            onClick={() => toggleDef(deficiency.name)}
                                            className="mt-2 inline-flex items-center gap-1 text-xs md:text-sm font-semibold text-teal-600 hover:text-teal-700 disabled:opacity-50"
                                        >
                                            {detailLoading && !detailed ? (
                                                'Loading…'
                                            ) : open ? (
                                                <>
                                                    Show less <ChevronUp className="w-4 h-4" />
                                                </>
                                            ) : (
                                                <>
                                                    Show more <ChevronDown className="w-4 h-4" />
                                                </>
                                            )}
                                        </button>
                                    </>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>

            <div className="mt-5 md:mt-6 p-4 bg-amber-50 border border-amber-200 rounded-xl">
                <div className="flex items-start gap-2.5">
                    <ShieldAlert size={16} className="text-amber-600 shrink-0 mt-0.5" />
                    <p className="text-[11px] md:text-xs text-amber-800 leading-relaxed">
                        <span className="font-semibold">Disclaimer:</span> This report presents preliminary estimates based on your lifestyle and health inputs. It contains only grounding facts and information — it does not provide medical advice, diagnoses, or treatment suggestions. These results are subject to change after clinical analysis, blood work review, and doctor evaluation. Always consult a qualified healthcare professional before making health decisions.
                    </p>
                </div>
            </div>
        </div>
    );
}
