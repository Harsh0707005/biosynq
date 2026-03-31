interface BodyScores {
    energyScore: number;
    sleepScore: number;
    stressScore: number;
    gutScore: number;
    skinHairScore: number;
    hormonalScore: number;
    immunityScore?: number;
    metabolicScore?: number;
    overallScore: number;
}

interface BodyScoreOverviewProps {
    scores: BodyScores;
}

export default function BodyScoreOverview({ scores }: BodyScoreOverviewProps) {
    const getScoreColor = (score: number) => {
        if (score >= 80) return 'text-green-500';
        if (score >= 60) return 'text-yellow-500';
        return 'text-red-500';
    };

    const getProgressBarColor = (score: number) => {
        if (score >= 80) return 'bg-green-500';
        if (score >= 60) return 'bg-yellow-500';
        return 'bg-red-500';
    };

    return (
        <div className="bg-white rounded-3xl shadow-xl overflow-hidden">
            {/* Overall Score Header */}
            <div className="bg-gradient-to-r from-slate-800 to-slate-900 p-8 text-center text-white relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-white opacity-5 rounded-full blur-2xl -mt-10 -mr-10"></div>
                <div className="absolute bottom-0 left-0 w-32 h-32 bg-teal-500 opacity-10 rounded-full blur-2xl -mb-10 -ml-10"></div>

                <h2 className="text-xl font-medium opacity-80 mb-2">Overall Body Score</h2>
                <div className="text-7xl font-bold mb-2 tracking-tighter">
                    {scores.overallScore}
                    <span className="text-2xl text-slate-400 font-normal">/100</span>
                </div>

                <div className="inline-block px-4 py-1 rounded-full bg-white/10 text-sm backdrop-blur-sm">
                    {scores.overallScore >= 80 ? 'Excellent' :
                        scores.overallScore >= 60 ? 'Good' : 'Needs Attention'}
                </div>
            </div>

            {/* Detailed Scores */}
            <div className="p-8 space-y-6">
                <ScoreRow label="Energy Score" score={scores.energyScore} getProgressBarColor={getProgressBarColor} getScoreColor={getScoreColor} />
                <ScoreRow label="Sleep Score" score={scores.sleepScore} getProgressBarColor={getProgressBarColor} getScoreColor={getScoreColor} />
                <ScoreRow label="Stress Score" score={scores.stressScore} getProgressBarColor={getProgressBarColor} getScoreColor={getScoreColor} />
                <ScoreRow label="Gut Score" score={scores.gutScore} getProgressBarColor={getProgressBarColor} getScoreColor={getScoreColor} />
                <ScoreRow label="Skin & Hair Score" score={scores.skinHairScore} getProgressBarColor={getProgressBarColor} getScoreColor={getScoreColor} />
                {scores.immunityScore !== undefined && (
                    <ScoreRow label="Immunity Score" score={scores.immunityScore} getProgressBarColor={getProgressBarColor} getScoreColor={getScoreColor} />
                )}
                {scores.metabolicScore !== undefined && (
                    <ScoreRow label="Metabolic Score" score={scores.metabolicScore} getProgressBarColor={getProgressBarColor} getScoreColor={getScoreColor} />
                )}

                <div className="pt-4 border-t border-slate-100">
                    <div className="flex justify-between items-center mb-2">
                        <span className="font-medium text-slate-700">Hormonal Balance Indicator</span>
                        <span className={`font-bold ${getScoreColor(scores.hormonalScore)}`}>
                            {scores.hormonalScore >= 80 ? 'Optimal' : scores.hormonalScore >= 60 ? 'Moderate' : 'Imbalanced'}
                        </span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-2">
                        <div
                            className={`h-2 rounded-full transition-all duration-1000 ${getProgressBarColor(scores.hormonalScore)}`}
                            style={{ width: `${scores.hormonalScore}%` }}
                        ></div>
                    </div>
                </div>
            </div>
        </div>
    );
}

function ScoreRow({ label, score, getProgressBarColor, getScoreColor }: any) {
    return (
        <div>
            <div className="flex justify-between items-center mb-2">
                <span className="font-medium text-slate-700">{label}</span>
                <span className={`font-bold ${getScoreColor(score)}`}>
                    {score}/100
                </span>
            </div>
            <div className="w-full bg-slate-100 rounded-full h-2">
                <div
                    className={`h-2 rounded-full transition-all duration-1000 ${getProgressBarColor(score)}`}
                    style={{ width: `${score}%` }}
                ></div>
            </div>
        </div>
    );
}
