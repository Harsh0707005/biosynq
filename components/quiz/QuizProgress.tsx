import { Check } from 'lucide-react';

interface QuizProgressProps {
    currentStep: number;
    totalSteps: number;
    progress: number;
    labels?: string[];
}

export default function QuizProgress({ currentStep, totalSteps, progress, labels }: QuizProgressProps) {
    return (
        <div className="rounded-3xl shadow-sm border p-5 md:p-6" style={{ background: '#fff', borderColor: '#d8d1c2' }}>
            {/* Header */}
            <div className="flex justify-between items-center mb-5">
                <span className="text-sm font-semibold" style={{ color: '#3d5244' }}>
                    Step {currentStep} of {totalSteps}
                </span>
                <span className="text-sm font-bold" style={{ color: '#1e4a30' }}>
                    {Math.round(progress)}%
                </span>
            </div>

            {/* Desktop Stepper */}
            <div className="relative">
                <div className="absolute top-4 left-0 w-full h-0.5 hidden md:block" style={{ background: '#efebe1' }} />
                <div
                    className="absolute top-4 left-0 h-0.5 transition-all duration-500 hidden md:block"
                    style={{ width: `${((currentStep - 1) / Math.max(totalSteps - 1, 1)) * 100}%`, background: '#1e4a30' }}
                />

                <div className="flex justify-between overflow-x-auto pb-4 md:pb-0 gap-4 md:gap-0 no-scrollbar">
                    {Array.from({ length: totalSteps }).map((_, index) => {
                        const stepNumber = index + 1;
                        const label = labels?.[index] || `Step ${stepNumber}`;
                        const isCompleted = stepNumber < currentStep;
                        const isCurrent = stepNumber === currentStep;

                        return (
                            <div key={index} className="flex flex-col items-center min-w-[72px] z-10 relative">
                                <div
                                    className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm transition-all duration-300 border-2"
                                    style={
                                        isCurrent
                                            ? { background: '#1e4a30', borderColor: '#1e4a30', color: '#fff', transform: 'scale(1.1)', boxShadow: '0 4px 12px rgba(30,74,48,0.3)' }
                                            : isCompleted
                                            ? { background: '#2d6644', borderColor: '#2d6644', color: '#fff' }
                                            : { background: '#fff', borderColor: '#d8d1c2', color: '#6b7f71' }
                                    }
                                >
                                    {isCompleted ? <Check size={14} strokeWidth={3} /> : stepNumber}
                                </div>
                                <span
                                    className="text-xs mt-2.5 font-semibold text-center leading-tight px-1 transition-colors duration-300"
                                    style={{ color: isCurrent ? '#1e4a30' : isCompleted ? '#3d5244' : '#6b7f71' }}
                                >
                                    {label}
                                </span>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Mobile Progress Bar */}
            <div className="w-full h-1.5 rounded-full overflow-hidden md:hidden mt-3" style={{ background: '#efebe1' }}>
                <div
                    className="h-full transition-all duration-500 rounded-full"
                    style={{ width: `${progress}%`, background: '#1e4a30' }}
                />
            </div>
        </div>
    );
}
