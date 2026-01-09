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
            <div className="bg-white rounded-3xl shadow-xl p-8 text-center">
                <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
                <h2 className="text-2xl font-bold text-slate-800 mb-2">Great News!</h2>
                <p className="text-slate-600">
                    We didn't detect significant deficiency patterns based on your lifestyle inputs.
                </p>
            </div>
        );
    }

    return (
        <div className={compact ? "space-y-3" : "bg-white rounded-3xl shadow-xl p-8"}>
            {!compact && (
                <h2 className="text-2xl font-bold text-slate-800 mb-6 text-center">
                    Your Likely Deficiency Patterns
                </h2>
            )}

            <div className="space-y-4">
                {deficiencies.map((deficiency, index) => (
                    <div key={index} className="flex items-start gap-4 p-4 rounded-xl bg-slate-50 border border-slate-100">
                        <div className={`mt-1 p-2 rounded-full ${deficiency.severity === 'high' ? 'bg-red-100 text-red-600' :
                                deficiency.severity === 'moderate' ? 'bg-orange-100 text-orange-600' :
                                    'bg-yellow-100 text-yellow-600'
                            }`}>
                            <AlertTriangle size={20} />
                        </div>

                        <div className="flex-1">
                            <div className="flex justify-between items-center mb-1">
                                <h3 className="font-bold text-slate-900 text-lg">
                                    {deficiency.name}
                                </h3>
                                <span className={`text-xs font-bold px-2 py-1 rounded-full uppercase ${deficiency.severity === 'high' ? 'bg-red-100 text-red-700' :
                                        deficiency.severity === 'moderate' ? 'bg-orange-100 text-orange-700' :
                                            'bg-yellow-100 text-yellow-700'
                                    }`}>
                                    {deficiency.severity} likelihood
                                </span>
                            </div>
                            <p className="text-slate-600 text-sm">
                                {deficiency.description}
                            </p>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
