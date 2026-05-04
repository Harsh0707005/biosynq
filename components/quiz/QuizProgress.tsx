import { Check } from 'lucide-react';

interface QuizProgressProps {
    /** Screen-level step (unchanged flow). */
    currentStep: number;
    totalSteps: number;
    /** Overall completion percentage (all screens). */
    progress: number;
    /** Six master questionnaire parts — labels for the top stepper only. */
    masterGroupLabels: string[];
    /** 0-based index of the master group for the current screen. */
    activeMasterGroupIndex: number;
    /** Jump to the first screen in a master group (section navigation). */
    onMasterGroupClick?: (groupIndex: number) => void;
}

export default function QuizProgress({
    currentStep,
    totalSteps,
    progress,
    masterGroupLabels,
    activeMasterGroupIndex,
    onMasterGroupClick,
}: QuizProgressProps) {
    const groupCount = masterGroupLabels.length;
    const linePct =
        groupCount <= 1 ? 0 : (activeMasterGroupIndex / Math.max(groupCount - 1, 1)) * 100;

    return (
        <div className="rounded-3xl shadow-sm border p-5 md:p-6" style={{ background: '#fff', borderColor: '#d8d1c2' }}>
            {/* Header — screen progress + overall % */}
            <div className="flex justify-between items-center mb-5">
                <span className="text-sm font-semibold" style={{ color: '#3d5244' }}>
                    Step {currentStep} of {totalSteps}
                </span>
                <span className="text-sm font-bold" style={{ color: '#1e4a30' }}>
                    {Math.round(progress)}%
                </span>
            </div>

            {/* Desktop Stepper — 6 master groups */}
            <div className="relative">
                <div className="absolute top-4 left-0 w-full h-0.5 hidden md:block" style={{ background: '#efebe1' }} />
                <div
                    className="absolute top-4 left-0 h-0.5 transition-all duration-500 hidden md:block"
                    style={{ width: `${linePct}%`, background: '#1e4a30' }}
                />

                <div className="flex justify-between overflow-x-auto pb-4 md:pb-0 gap-2 md:gap-1 no-scrollbar">
                    {masterGroupLabels.map((label, index) => {
                        const stepNumber = index + 1;
                        const isCompleted = index < activeMasterGroupIndex;
                        const isCurrent = index === activeMasterGroupIndex;
                        const interactive = typeof onMasterGroupClick === 'function';

                        return (
                            <button
                                key={label}
                                type="button"
                                disabled={!interactive}
                                onClick={() => onMasterGroupClick?.(index)}
                                className="flex flex-col items-center min-w-[64px] md:min-w-[80px] z-10 relative shrink-0 bg-transparent border-0 p-0 disabled:cursor-default"
                                style={interactive ? { cursor: 'pointer' } : undefined}
                                aria-label={`Go to ${label} section`}
                            >
                                <div
                                    className="w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm transition-all duration-300 border-2"
                                    style={
                                        isCurrent
                                            ? {
                                                  background: '#1e4a30',
                                                  borderColor: '#1e4a30',
                                                  color: '#fff',
                                                  transform: 'scale(1.1)',
                                                  boxShadow: '0 4px 12px rgba(30,74,48,0.3)',
                                              }
                                            : isCompleted
                                              ? { background: '#2d6644', borderColor: '#2d6644', color: '#fff' }
                                              : { background: '#fff', borderColor: '#d8d1c2', color: '#6b7f71' }
                                    }
                                >
                                    {isCompleted ? <Check size={14} strokeWidth={3} /> : stepNumber}
                                </div>
                                <span
                                    className="text-[10px] sm:text-xs mt-2.5 font-semibold text-center leading-tight px-0.5 transition-colors duration-300 max-w-[100px] md:max-w-[120px]"
                                    style={{
                                        color: isCurrent ? '#1e4a30' : isCompleted ? '#3d5244' : '#6b7f71',
                                    }}
                                >
                                    {label}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Mobile Progress Bar — overall screen completion */}
            <div className="w-full h-1.5 rounded-full overflow-hidden md:hidden mt-3" style={{ background: '#efebe1' }}>
                <div
                    className="h-full transition-all duration-500 rounded-full"
                    style={{ width: `${progress}%`, background: '#1e4a30' }}
                />
            </div>
        </div>
    );
}
