import { AlertTriangle, Info, CheckCircle } from 'lucide-react';

interface Deficiency {
    name: string;
    severity: 'low' | 'moderate' | 'high';
    description: string;
}

interface DeficiencyPatternsProps {
    deficiencies: Deficiency[];
    compact?: boolean;
}

export default function DeficiencyPatterns({ deficiencies, compact = false }: DeficiencyPatternsProps) {
    if (!deficiencies || deficiencies.length === 0) {
        return (
            <div className="bg-white rounded-2xl md:rounded-3xl shadow-xl p-6 md:p-8 text-center">
                <CheckCircle className="w-12 h-12 md:w-16 md:h-16 text-green-500 mx-auto mb-3 md:mb-4" />
                <h2 className="text-xl md:text-2xl font-bold text-slate-800 mb-2">Great News!</h2>
                <p className="text-sm md:text-base text-slate-600 px-2">
                    We didn't detect significant deficiency patterns based on your lifestyle inputs.
                </p>
            </div>
        );
    }

    return (
        <div className={compact ? "space-y-3" : "bg-white rounded-2xl md:rounded-3xl shadow-xl p-4 md:p-6 lg:p-8"}>
            {!compact && (
                <h2 className="text-xl md:text-2xl font-bold text-slate-800 mb-4 md:mb-6 text-center">
                    Your Likely Deficiency Patterns
                </h2>
            )}

            <div className="space-y-3 md:space-y-4">
                {deficiencies.map((deficiency, index) => (
                    <div key={index} className="flex items-start gap-3 md:gap-4 p-3 md:p-4 rounded-xl bg-slate-50 border border-slate-100">
                        <div className={`mt-0.5 md:mt-1 p-1.5 md:p-2 rounded-full shrink-0 ${deficiency.severity === 'high' ? 'bg-red-100 text-red-600' :
                                deficiency.severity === 'moderate' ? 'bg-orange-100 text-orange-600' :
                                    'bg-yellow-100 text-yellow-600'
                            }`}>
                            <AlertTriangle size={18} className="md:w-5 md:h-5" />
                        </div>

                        <div className="flex-1 min-w-0">
                            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-1 sm:gap-2 mb-1">
                                <h3 className="font-bold text-slate-900 text-base md:text-lg break-words">
                                    {deficiency.name}
                                </h3>
                                <span className={`text-[10px] md:text-xs font-bold px-2 py-1 rounded-full uppercase whitespace-nowrap shrink-0 ${deficiency.severity === 'high' ? 'bg-red-100 text-red-700' :
                                        deficiency.severity === 'moderate' ? 'bg-orange-100 text-orange-700' :
                                            'bg-yellow-100 text-yellow-700'
                                    }`}>
                                    {deficiency.severity} likelihood
                                </span>
                            </div>
                            <p className="text-slate-600 text-xs md:text-sm">
                                {deficiency.description}
                            </p>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
