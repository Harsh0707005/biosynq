import { QuizQuestion } from '@/lib/types/quiz';
import { Check } from 'lucide-react';

interface QuestionCardProps {
    question: QuizQuestion;
    value: any;
    onChange: (value: any) => void;
}

export default function QuestionCard({ question, value, onChange }: QuestionCardProps) {
    const handleSingleSelect = (option: string) => {
        onChange(option);
    };

    const handleMultiSelect = (option: string) => {
        const currentValues = Array.isArray(value) ? value : [];

        if (option === 'None of the above' || option === 'None of these') {
            // Clear all other selections
            onChange([option]);
        } else {
            // Remove "None" options if selecting something else
            const filteredValues = currentValues.filter(
                v => v !== 'None of the above' && v !== 'None of these'
            );

            if (filteredValues.includes(option)) {
                onChange(filteredValues.filter(v => v !== option));
            } else {
                onChange([...filteredValues, option]);
            }
        }
    };

    const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        onChange(e.target.value);
    };

    const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const num = parseFloat(e.target.value);
        onChange(isNaN(num) ? '' : num);
    };

    return (
        <div>
            <h3 className="text-lg font-semibold text-slate-900 mb-4">
                {question.question}
            </h3>

            {question.type === 'single' && question.options && (
                <div className="grid grid-cols-1 gap-3">
                    {question.options.map(option => (
                        <button
                            key={option}
                            onClick={() => handleSingleSelect(option)}
                            className={`p-4 rounded-xl border-2 text-left transition-all ${value === option
                                    ? 'border-teal-500 bg-teal-50 text-teal-900'
                                    : 'border-slate-200 hover:border-teal-300 hover:bg-slate-50'
                                }`}
                        >
                            <div className="flex items-center justify-between">
                                <span className="font-medium">{option}</span>
                                {value === option && (
                                    <div className="w-6 h-6 bg-teal-500 rounded-full flex items-center justify-center">
                                        <Check className="w-4 h-4 text-white" />
                                    </div>
                                )}
                            </div>
                        </button>
                    ))}
                </div>
            )}

            {question.type === 'multi' && question.options && (
                <div className="grid grid-cols-1 gap-3">
                    {question.options.map(option => {
                        const isSelected = Array.isArray(value) && value.includes(option);
                        return (
                            <button
                                key={option}
                                onClick={() => handleMultiSelect(option)}
                                className={`p-4 rounded-xl border-2 text-left transition-all ${isSelected
                                        ? 'border-teal-500 bg-teal-50 text-teal-900'
                                        : 'border-slate-200 hover:border-teal-300 hover:bg-slate-50'
                                    }`}
                            >
                                <div className="flex items-center justify-between">
                                    <span className="font-medium">{option}</span>
                                    {isSelected && (
                                        <div className="w-6 h-6 bg-teal-500 rounded-full flex items-center justify-center">
                                            <Check className="w-4 h-4 text-white" />
                                        </div>
                                    )}
                                </div>
                            </button>
                        );
                    })}
                </div>
            )}

            {question.type === 'text' && (
                <input
                    type="text"
                    value={value || ''}
                    onChange={handleTextChange}
                    placeholder={question.placeholder}
                    className="w-full px-4 py-3 border-2 border-slate-200 rounded-xl focus:border-teal-500 focus:outline-none transition"
                />
            )}

            {question.type === 'number' && (
                <input
                    type="number"
                    value={value || ''}
                    onChange={handleNumberChange}
                    placeholder={question.placeholder}
                    className="w-full px-4 py-3 border-2 border-slate-200 rounded-xl focus:border-teal-500 focus:outline-none transition"
                />
            )}
        </div>
    );
}
