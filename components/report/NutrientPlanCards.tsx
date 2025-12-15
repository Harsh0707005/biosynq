import { Clock } from 'lucide-react';

interface NutrientRecommendation {
    category: string;
    supplements: string[];
    why: string;
    timeline: string;
    icon: string;
}

interface NutrientPlanCardsProps {
    plan: NutrientRecommendation[];
}

export default function NutrientPlanCards({ plan }: NutrientPlanCardsProps) {
    if (!plan || plan.length === 0) return null;

    return (
        <div className="overflow-x-auto pb-6 -mx-4 px-4 snap-x">
            <div className="flex gap-4 w-max">
                {plan.map((item, index) => (
                    <div
                        key={index}
                        className="w-80 bg-white rounded-3xl shadow-lg border border-slate-100 p-6 flex flex-col snap-center flex-shrink-0"
                    >
                        <div className="flex items-center gap-3 mb-4">
                            <span className="text-3xl bg-slate-50 p-3 rounded-2xl">{item.icon}</span>
                            <h3 className="font-bold text-slate-900 leading-tight">
                                {item.category}
                            </h3>
                        </div>

                        <div className="mb-4 bg-teal-50 rounded-xl p-3 border border-teal-100">
                            <p className="text-xs font-bold text-teal-800 uppercase mb-1">Supplements</p>
                            <p className="font-semibold text-teal-900">
                                {item.supplements.join(', ')}
                            </p>
                        </div>

                        <div className="mb-4 flex-1">
                            <p className="text-xs font-bold text-slate-500 uppercase mb-1">Why</p>
                            <p className="text-slate-700 text-sm">
                                {item.why}
                            </p>
                        </div>

                        <div className="flex items-center gap-2 text-slate-500 bg-slate-50 py-2 px-3 rounded-lg text-xs font-medium mt-auto">
                            <Clock size={14} />
                            <span>{item.timeline}</span>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}
