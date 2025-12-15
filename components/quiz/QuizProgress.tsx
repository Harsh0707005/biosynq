interface QuizProgressProps {
    currentStep: number;
    totalSteps: number;
    progress: number;
}

export default function QuizProgress({ currentStep, totalSteps, progress }: QuizProgressProps) {
    return (
        <div className="bg-white rounded-2xl shadow-md p-6">
            <div className="flex justify-between items-center mb-3">
                <span className="text-sm font-medium text-slate-600">
                    Question {currentStep} of {totalSteps}
                </span>
                <span className="text-sm font-medium text-teal-600">
                    {Math.round(progress)}%
                </span>
            </div>
            <div className="w-full h-3 bg-slate-200 rounded-full overflow-hidden">
                <div
                    className="h-full bg-gradient-to-r from-teal-500 to-cyan-500 transition-all duration-500 ease-out"
                    style={{ width: `${progress}%` }}
                />
            </div>
        </div>
    );
}
