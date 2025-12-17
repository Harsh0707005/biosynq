import { Check } from 'lucide-react';

interface QuizProgressProps {
    currentStep: number;
    totalSteps: number;
    progress: number;
    labels?: string[];
}

export default function QuizProgress({ currentStep, totalSteps, progress, labels }: QuizProgressProps) {
    return (
        <div className="bg-white rounded-3xl shadow-md p-6">
            {/* Header / Mobile Progress Text */}
            <div className="flex justify-between items-center mb-6 md:hidden">
                <span className="text-sm font-bold text-slate-700">
                    Step {currentStep} of {totalSteps}
                </span>
                <span className="text-sm font-bold text-teal-600">
                    {Math.round(progress)}%
                </span>
            </div>

            {/* Desktop / Scrollable Stepper */}
            <div className="relative">
                {/* Connecting Line */}
                <div className="absolute top-4 left-0 w-full h-0.5 bg-slate-100 hidden md:block" />
                <div
                    className="absolute top-4 left-0 h-0.5 bg-teal-500 transition-all duration-500 hidden md:block"
                    style={{ width: `${((currentStep - 1) / (totalSteps - 1)) * 100}%` }}
                />

                <div className="flex justify-between overflow-x-auto pb-4 md:pb-0 gap-4 md:gap-0 no-scrollbar">
                    {Array.from({ length: totalSteps }).map((_, index) => {
                        const stepNumber = index + 1;
                        const label = labels?.[index] || `Step ${stepNumber}`;
                        const isCompleted = stepNumber < currentStep;
                        const isCurrent = stepNumber === currentStep;

                        return (
                            <div key={index} className="flex flex-col items-center min-w-[80px] z-10 relative group">
                                <div
                                    className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm transition-all duration-300 border-2 ${isCurrent ? 'bg-teal-600 border-teal-600 text-white scale-110 shadow-lg' :
                                            isCompleted ? 'bg-green-500 border-green-500 text-white' :
                                                'bg-white border-slate-200 text-slate-400'
                                        }`}
                                >
                                    {isCompleted ? <Check size={14} strokeWidth={3} /> : stepNumber}
                                </div>
                                <span
                                    className={`text-xs mt-3 font-bold text-center leading-tight px-1 transition-colors duration-300 ${isCurrent ? 'text-teal-700' :
                                            isCompleted ? 'text-slate-600' :
                                                'text-slate-400'
                                        }`}
                                >
                                    {label}
                                </span>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Mobile Progress Bar (Visible only on small screens) */}
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden md:hidden mt-2">
                <div
                    className="h-full bg-teal-500 transition-all duration-500"
                    style={{ width: `${progress}%` }}
                />
            </div>
        </div>
    );
}
