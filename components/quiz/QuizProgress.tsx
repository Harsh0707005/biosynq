interface QuizProgressProps {
    currentStep: number;
    totalSteps: number;
    progress: number;
    masterGroupLabels: string[];
    activeMasterGroupIndex: number;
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
    return (
        <div
            className="sticky z-30 -mx-4 sm:-mx-6 px-4 sm:px-6 pt-3 pb-4 mb-2 border-b"
            style={{
                top: 'var(--header-h)',
                background: 'rgba(255,255,255,0.95)',
                borderColor: '#EEE',
                backdropFilter: 'blur(8px)',
            }}
        >
            {/* Step counter + percentage */}
            <div className="flex justify-between items-center mb-3" style={{ fontFamily: 'DM Sans, sans-serif' }}>
                <span className="text-xs font-medium" style={{ color: '#999' }}>
                    Step {currentStep} of {totalSteps}
                </span>
                <span className="text-lg font-bold tabular-nums" style={{ color: '#FF4800' }}>
                    {Math.round(progress)}%
                </span>
            </div>

            {/* Main progress bar */}
            <div className="w-full rounded-full overflow-hidden" style={{ background: '#DDD', height: '4px' }}>
                <div
                    className="h-full transition-all duration-300 rounded-full"
                    style={{ width: `${progress}%`, background: '#FF4800' }}
                />
            </div>

            {/* Section indicator pills */}
            <div className="flex gap-1.5 mt-3">
                {masterGroupLabels.map((label, index) => {
                    const isCompleted = index < activeMasterGroupIndex;
                    const isCurrent = index === activeMasterGroupIndex;
                    const interactive = typeof onMasterGroupClick === 'function';

                    return (
                        <button
                            key={label}
                            type="button"
                            disabled={!interactive}
                            onClick={() => onMasterGroupClick?.(index)}
                            title={label}
                            className="flex-1 transition-all duration-200 disabled:cursor-default"
                            style={{
                                height: '4px',
                                borderRadius: '2px',
                                border: 'none',
                                padding: 0,
                                background: isCompleted || isCurrent ? '#FF4800' : '#DDD',
                                cursor: interactive ? 'pointer' : 'default',
                                opacity: isCurrent ? 1 : isCompleted ? 0.7 : 1,
                            }}
                            aria-label={`Go to ${label} section`}
                        />
                    );
                })}
            </div>

            {/* Section labels */}
            <div className="flex mt-2 overflow-x-auto no-scrollbar">
                {masterGroupLabels.map((label, index) => {
                    const isCompleted = index < activeMasterGroupIndex;
                    const isCurrent = index === activeMasterGroupIndex;
                    const interactive = typeof onMasterGroupClick === 'function';

                    return (
                        <button
                            key={label}
                            type="button"
                            disabled={!interactive}
                            onClick={() => onMasterGroupClick?.(index)}
                            className="flex-1 min-w-[60px] text-center disabled:cursor-default bg-transparent border-0 p-0"
                            style={{ cursor: interactive ? 'pointer' : 'default' }}
                        >
                            <span
                                className="text-[10px] font-semibold truncate block"
                                style={{
                                    fontFamily: 'DM Sans, sans-serif',
                                    color: isCurrent ? '#111111' : isCompleted ? '#666' : '#BABABA',
                                }}
                            >
                                {label}
                            </span>
                        </button>
                    );
                })}
            </div>
        </div>
    );
}
