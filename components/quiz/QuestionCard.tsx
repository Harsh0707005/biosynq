import { useState } from 'react';
import { QuizQuestion } from '@/lib/types/quiz';
import { normalizeMultiSelectAnswer } from '@/lib/quiz/formatAnswer';
import { Check, Info } from 'lucide-react';
import CustomDropdown from './CustomDropdown';

interface QuestionCardProps {
    question: QuizQuestion;
    value: any;
    onChange: (value: any) => void;
}

export default function QuestionCard({ question, value, onChange }: QuestionCardProps) {
    const TAG_INPUT_QUESTION_IDS = ['medicationDetails', 'allergyDetails'];
    const isTagInputQuestion = question.type === 'text' && TAG_INPUT_QUESTION_IDS.includes(question.id);
    const [tagDraft, setTagDraft] = useState('');

    const handleSingleSelect = (option: string) => {
        onChange(option);
    };

    const handleMultiSelect = (option: string) => {
        const currentValues = normalizeMultiSelectAnswer(value);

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

    const handleTagDraftChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setTagDraft(e.target.value);
    };

    const addTag = () => {
        const nextTag = tagDraft.trim();
        if (!nextTag) return;

        const existingTags = Array.isArray(value)
            ? value
            : typeof value === 'string' && value.trim().length > 0
                ? [value.trim()]
                : [];

        if (existingTags.some((t) => String(t).toLowerCase() === nextTag.toLowerCase())) {
            setTagDraft('');
            return;
        }

        onChange([...existingTags, nextTag]);
        setTagDraft('');
    };

    const removeTag = (tagToRemove: string) => {
        const existingTags = Array.isArray(value) ? value : [];
        onChange(existingTags.filter((tag) => tag !== tagToRemove));
    };

    const handleTagInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            addTag();
            return;
        }
        if (e.key === ',' || e.key === ';') {
            e.preventDefault();
            addTag();
        }
    };

    // Phone number handler - only allows numbers
    const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        // Only allow numbers
        const sanitized = e.target.value.replace(/\D/g, '');
        // Limit to 10 digits
        const limited = sanitized.slice(0, 10);
        e.target.value = limited;
        onChange(limited);
    };

    const handlePhoneKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        // Allow: backspace, delete, tab, escape, enter, and arrow keys
        const allowedKeys = [
            'Backspace', 'Delete', 'Tab', 'Escape', 'Enter',
            'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
            'Home', 'End'
        ];
        
        // Allow numbers
        if (e.key >= '0' && e.key <= '9') {
            return;
        }
        
        // Allow Ctrl/Cmd + A, C, V, X, Z
        if ((e.ctrlKey || e.metaKey) && ['a', 'c', 'v', 'x', 'z'].includes(e.key.toLowerCase())) {
            return;
        }
        
        // Allow allowed keys
        if (allowedKeys.includes(e.key)) {
            return;
        }
        
        // Prevent all other keys
        e.preventDefault();
    };

    const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        // Only allow numbers and decimal point
        const inputValue = e.target.value;
        // Remove any non-numeric characters except decimal point
        const sanitized = inputValue.replace(/[^0-9.]/g, '');
        // Prevent multiple decimal points
        const parts = sanitized.split('.');
        const finalValue = parts.length > 2 
            ? parts[0] + '.' + parts.slice(1).join('') 
            : sanitized;
        
        // Update the input with sanitized value
        e.target.value = finalValue;
        
        if (finalValue === '' || finalValue === '.') {
            onChange('');
            return;
        }
        
        const num = parseFloat(finalValue);
        onChange(isNaN(num) ? '' : num);
    };

    const handleNumberKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        // Allow: backspace, delete, tab, escape, enter, decimal point, and numbers
        const allowedKeys = [
            'Backspace', 'Delete', 'Tab', 'Escape', 'Enter',
            'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
            'Home', 'End'
        ];
        
        // Allow decimal point only if not already present
        if (e.key === '.' && e.currentTarget.value.includes('.')) {
            e.preventDefault();
            return;
        }
        
        // Allow numbers and decimal point
        if ((e.key >= '0' && e.key <= '9') || e.key === '.' || allowedKeys.includes(e.key)) {
            return;
        }
        
        // Allow Ctrl/Cmd + A, C, V, X, Z
        if ((e.ctrlKey || e.metaKey) && ['a', 'c', 'v', 'x', 'z'].includes(e.key.toLowerCase())) {
            return;
        }
        
        // Prevent all other keys
        e.preventDefault();
    };

    // Height input handler - stores value in cm
    const handleHeightChange = (inputValue: string, unit: 'cm' | 'inch', inputElement?: HTMLInputElement) => {
        // Only allow numbers and decimal point
        const sanitized = inputValue.replace(/[^0-9.]/g, '');
        // Prevent multiple decimal points
        const parts = sanitized.split('.');
        const finalValue = parts.length > 2 
            ? parts[0] + '.' + parts.slice(1).join('') 
            : sanitized;
        
        // Update the input with sanitized value if element provided
        if (inputElement) {
            inputElement.value = finalValue;
        }
        
        if (finalValue === '' || finalValue === '.') {
            onChange({ value: '', unit });
            return;
        }
        
        const num = parseFloat(finalValue);
        if (isNaN(num)) {
            onChange({ value: '', unit });
            return;
        }
        // Convert to cm for storage
        const heightInCm = unit === 'inch' ? num * 2.54 : num;
        onChange({ value: num, unit, heightInCm });
    };

    // Feet + inches handler - stores normalized values plus cm conversion
    const handleHeightFeetInchChange = (
        feetInput: string,
        inchesInput: string,
        feetElement?: HTMLInputElement,
        inchesElement?: HTMLInputElement
    ) => {
        const sanitizeNumeric = (raw: string) => raw.replace(/[^0-9]/g, '');
        const sanitizedFeet = sanitizeNumeric(feetInput);
        const sanitizedInches = sanitizeNumeric(inchesInput);

        if (feetElement) feetElement.value = sanitizedFeet;
        if (inchesElement) inchesElement.value = sanitizedInches;

        const feet = sanitizedFeet === '' ? 0 : parseInt(sanitizedFeet, 10);
        const inches = sanitizedInches === '' ? 0 : parseInt(sanitizedInches, 10);
        const clampedInches = Number.isFinite(inches) ? Math.min(Math.max(inches, 0), 11) : 0;
        if (inchesElement) inchesElement.value = String(clampedInches);

        const totalInches = (Number.isFinite(feet) ? feet : 0) * 12 + clampedInches;
        const heightInCm = totalInches > 0 ? totalInches * 2.54 : '';

        onChange({
            value: totalInches > 0 ? totalInches : '',
            unit: 'ft_in',
            feet: Number.isFinite(feet) ? feet : 0,
            inches: clampedInches,
            heightInCm,
        });
    };

    const handleHeightKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        // Allow: backspace, delete, tab, escape, enter, decimal point, and numbers
        const allowedKeys = [
            'Backspace', 'Delete', 'Tab', 'Escape', 'Enter',
            'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
            'Home', 'End'
        ];
        
        // Allow decimal point only if not already present
        if (e.key === '.' && e.currentTarget.value.includes('.')) {
            e.preventDefault();
            return;
        }
        
        // Allow numbers and decimal point
        if ((e.key >= '0' && e.key <= '9') || e.key === '.' || allowedKeys.includes(e.key)) {
            return;
        }
        
        // Allow Ctrl/Cmd + A, C, V, X, Z
        if ((e.ctrlKey || e.metaKey) && ['a', 'c', 'v', 'x', 'z'].includes(e.key.toLowerCase())) {
            return;
        }
        
        // Prevent all other keys
        e.preventDefault();
    };

    const handlePrimaryGoalToggle = (goal: string) => {
        const currentValue = value || { primary_goals: [], secondary_goals: [] };
        const primaryGoals = Array.isArray(currentValue.primary_goals) ? currentValue.primary_goals : [];
        const secondaryGoals = Array.isArray(currentValue.secondary_goals) ? currentValue.secondary_goals : [];

        if (primaryGoals.includes(goal)) {
            // Remove from primary
            const newPrimaryGoals = primaryGoals.filter((g: string) => g !== goal);
            onChange({
                primary_goals: newPrimaryGoals,
                secondary_goals: secondaryGoals,
            });
        } else if (primaryGoals.length < 2) {
            // Add to primary (max 2)
            // Remove from secondary if it's there
            const newSecondaryGoals = secondaryGoals.filter((g: string) => g !== goal);
            onChange({
                primary_goals: [...primaryGoals, goal],
                secondary_goals: newSecondaryGoals,
            });
        }
    };

    const handleSecondaryGoalToggle = (goal: string) => {
        const currentValue = value || { primary_goals: [], secondary_goals: [] };
        const primaryGoals = Array.isArray(currentValue.primary_goals) ? currentValue.primary_goals : [];
        const secondaryGoals = Array.isArray(currentValue.secondary_goals) ? currentValue.secondary_goals : [];

        // Can't select primary goals as secondary
        if (primaryGoals.includes(goal)) {
            return;
        }

        if (secondaryGoals.includes(goal)) {
            // Remove from secondary
            onChange({
                primary_goals: primaryGoals,
                secondary_goals: secondaryGoals.filter((g: string) => g !== goal),
            });
        } else {
            // Add to secondary
            onChange({
                primary_goals: primaryGoals,
                secondary_goals: [...secondaryGoals, goal],
            });
        }
    };

    return (
        <div>
            <h3 className="text-lg font-semibold mb-4" style={{ color: '#1c2b1f' }}>
                {question.question}
                {!question.optional && <span className="text-red-500 ml-1">*</span>}
            </h3>

            {/* Question-level Micro Prompt */}
            {question.microPrompt && (
                <div className="mb-4 p-4 rounded-r-xl border-l-4" style={{ background: '#f5e9e2', borderColor: '#b85c35' }}>
                    <div className="flex items-start gap-3">
                        <Info className="w-5 h-5 shrink-0 mt-0.5" style={{ color: '#b85c35' }} />
                        <div className="text-sm whitespace-pre-line" style={{ color: '#7a3d22' }}>
                            {question.microPrompt.replace(/\\n/g, '\n')}
                        </div>
                    </div>
                </div>
            )}

            {question.type === 'height' && (
                <div className="space-y-3">
                    <div className="flex gap-2 md:gap-3">
                        {(value?.unit || 'cm') === 'ft_in' ? (
                            <div className="flex flex-1 min-w-0 gap-2 md:gap-3">
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    value={value?.feet !== undefined && value?.feet !== null ? String(value.feet) : ''}
                                    onChange={(e) => handleHeightFeetInchChange(e.target.value, String(value?.inches ?? 0), e.target)}
                                    onKeyDown={handleHeightKeyDown}
                                    placeholder="Feet"
                                    className="w-1/2 min-w-0 px-3 md:px-4 py-2.5 md:py-3 border-2 rounded-xl focus:outline-none transition text-sm md:text-base bg-white"
                                    style={{ borderColor: '#d8d1c2' }}
                                    onFocus={e => (e.currentTarget.style.borderColor = '#1e4a30')}
                                    onBlur={e => (e.currentTarget.style.borderColor = '#d8d1c2')}
                                />
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    value={value?.inches !== undefined && value?.inches !== null ? String(value.inches) : ''}
                                    onChange={(e) => handleHeightFeetInchChange(String(value?.feet ?? 0), e.target.value, undefined, e.target)}
                                    onKeyDown={handleHeightKeyDown}
                                    placeholder="Inches"
                                    className="w-1/2 min-w-0 px-3 md:px-4 py-2.5 md:py-3 border-2 rounded-xl focus:outline-none transition text-sm md:text-base bg-white"
                                    style={{ borderColor: '#d8d1c2' }}
                                    onFocus={e => (e.currentTarget.style.borderColor = '#1e4a30')}
                                    onBlur={e => (e.currentTarget.style.borderColor = '#d8d1c2')}
                                />
                            </div>
                        ) : (
                            <input
                                type="text"
                                inputMode="numeric"
                                value={value?.value !== undefined && value?.value !== null && value?.value !== '' ? String(value.value) : ''}
                                onChange={(e) => handleHeightChange(e.target.value, value?.unit || 'cm', e.target)}
                                onKeyDown={handleHeightKeyDown}
                                placeholder={question.placeholder}
                                className="flex-1 min-w-0 px-3 md:px-4 py-2.5 md:py-3 border-2 rounded-xl focus:outline-none transition text-sm md:text-base bg-white"
                                style={{ borderColor: '#d8d1c2' }}
                                onFocus={e => (e.currentTarget.style.borderColor = '#1e4a30')}
                                onBlur={e => (e.currentTarget.style.borderColor = '#d8d1c2')}
                            />
                        )}
                        <CustomDropdown
                            value={value?.unit || 'cm'}
                            onChange={(unit) => {
                                if (unit === 'ft_in') {
                                    onChange({
                                        unit: 'ft_in',
                                        feet: value?.feet ?? 0,
                                        inches: value?.inches ?? 0,
                                        value: value?.value ?? '',
                                        heightInCm: value?.heightInCm ?? '',
                                    });
                                    return;
                                }

                                if (value?.heightInCm) {
                                    const cm = Number(value.heightInCm);
                                    const converted = unit === 'cm' ? cm : cm / 2.54;
                                    handleHeightChange(String(converted), unit);
                                } else if (value?.value) {
                                    handleHeightChange(String(value.value), unit);
                                } else {
                                    onChange({ value: '', unit });
                                }
                            }}
                            options={[
                                { value: 'cm', label: 'cm' },
                                { value: 'inch', label: 'inch' },
                                { value: 'ft_in', label: 'ft + in' },
                            ]}
                        />
                    </div>
                    <p className="text-xs text-slate-500">
                        Enter height in cm, inch, or feet + inches
                    </p>
                </div>
            )}

            {question.type === 'single' && question.options && (
                <div className="grid grid-cols-1 gap-3">
                    {question.options.map(option => (
                        <button
                            key={option}
                            onClick={() => handleSingleSelect(option)}
                            className="p-4 rounded-xl border-2 text-left transition-all"
                            style={value === option
                                ? { borderColor: '#1e4a30', background: '#e4ede7', color: '#1c2b1f' }
                                : { borderColor: '#d8d1c2', background: '#fff' }}
                        >
                            <div className="flex items-center justify-between">
                                <span className="font-medium" style={{ color: value === option ? '#1c2b1f' : '#3d5244' }}>{option}</span>
                                {value === option && (
                                    <div className="w-6 h-6 rounded-full flex items-center justify-center" style={{ background: '#1e4a30' }}>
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
                        const isSelected = normalizeMultiSelectAnswer(value).includes(option);
                        return (
                            <button
                                key={option}
                                onClick={() => handleMultiSelect(option)}
                                className="p-4 rounded-xl border-2 text-left transition-all"
                                style={isSelected
                                    ? { borderColor: '#1e4a30', background: '#e4ede7' }
                                    : { borderColor: '#d8d1c2', background: '#fff' }}
                            >
                                <div className="flex items-center justify-between">
                                    <span className="font-medium" style={{ color: isSelected ? '#1c2b1f' : '#3d5244' }}>{option}</span>
                                    {isSelected && (
                                        <div className="w-6 h-6 rounded-full flex items-center justify-center" style={{ background: '#1e4a30' }}>
                                            <Check className="w-4 h-4 text-white" />
                                        </div>
                                    )}
                                </div>
                            </button>
                        );
                    })}
                </div>
            )}

            {question.type === 'text' && question.id === 'whatsapp' && (
                <div className="flex gap-2">
                    <div className="flex items-center px-3 md:px-4 py-2.5 md:py-3 border-2 rounded-xl font-medium text-sm md:text-base shrink-0" style={{ borderColor: '#d8d1c2', background: '#efebe1', color: '#3d5244' }}>
                        +91
                    </div>
                    <input
                        type="tel"
                        inputMode="numeric"
                        value={value || ''}
                        onChange={handlePhoneChange}
                        onKeyDown={handlePhoneKeyDown}
                        placeholder="Enter 10-digit phone number"
                        maxLength={10}
                        className="flex-1 min-w-0 px-3 md:px-4 py-2.5 md:py-3 border-2 rounded-xl focus:outline-none transition text-sm md:text-base bg-white"
                        style={{ borderColor: '#d8d1c2' }}
                        onFocus={e => (e.currentTarget.style.borderColor = '#1e4a30')}
                        onBlur={e => (e.currentTarget.style.borderColor = '#d8d1c2')}
                    />
                </div>
            )}

            {question.type === 'text' && question.id !== 'whatsapp' && (
                isTagInputQuestion ? (
                    <div className="space-y-3">
                        <div className="flex gap-2">
                            <input
                                type="text"
                                value={tagDraft}
                                onChange={handleTagDraftChange}
                                onKeyDown={handleTagInputKeyDown}
                                placeholder={question.placeholder || 'Type and press Enter'}
                                className="flex-1 px-4 py-3 border-2 rounded-xl focus:outline-none transition bg-white"
                                style={{ borderColor: '#d8d1c2' }}
                                onFocus={e => (e.currentTarget.style.borderColor = '#1e4a30')}
                                onBlur={e => (e.currentTarget.style.borderColor = '#d8d1c2')}
                            />
                            <button
                                type="button"
                                onClick={addTag}
                                className="px-4 py-3 rounded-xl text-white font-semibold transition"
                                style={{ background: '#1e4a30' }}
                                aria-label="Add item"
                            >
                                +
                            </button>
                        </div>

                        {Array.isArray(value) && value.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                                {value.map((tag) => (
                                    <span
                                        key={String(tag)}
                                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm border"
                                        style={{ background: '#e4ede7', borderColor: '#c5d5ca', color: '#1c2b1f' }}
                                    >
                                        {String(tag)}
                                        <button
                                            type="button"
                                            onClick={() => removeTag(String(tag))}
                                            className="w-4 h-4 rounded-full flex items-center justify-center text-xs"
                                            style={{ background: '#1e4a30', color: '#fff' }}
                                            aria-label={`Remove ${String(tag)}`}
                                        >
                                            ×
                                        </button>
                                    </span>
                                ))}
                            </div>
                        )}
                    </div>
                ) : (
                    <input
                        type="text"
                        value={value || ''}
                        onChange={handleTextChange}
                        placeholder={question.placeholder}
                        className="w-full px-4 py-3 border-2 rounded-xl focus:outline-none transition bg-white"
                        style={{ borderColor: '#d8d1c2' }}
                        onFocus={e => (e.currentTarget.style.borderColor = '#1e4a30')}
                        onBlur={e => (e.currentTarget.style.borderColor = '#d8d1c2')}
                    />
                )
            )}

            {question.type === 'number' && (
                <input
                    type="text"
                    inputMode="numeric"
                    value={value !== undefined && value !== null && value !== '' ? String(value) : ''}
                    onChange={handleNumberChange}
                    onKeyDown={handleNumberKeyDown}
                    placeholder={question.placeholder}
                    className="w-full px-3 md:px-4 py-2.5 md:py-3 border-2 rounded-xl focus:outline-none transition text-sm md:text-base bg-white"
                    style={{ borderColor: '#d8d1c2' }}
                    onFocus={e => (e.currentTarget.style.borderColor = '#1e4a30')}
                    onBlur={e => (e.currentTarget.style.borderColor = '#d8d1c2')}
                />
            )}

            {question.type === 'goals' && question.options && (
                <div className="overflow-x-auto">
                    <table className="w-full border-collapse">
                        <thead>
                            <tr className="border-b-2" style={{ borderColor: '#d8d1c2', background: '#efebe1' }}>
                                <th className="text-left py-3 px-4 font-semibold" style={{ color: '#3d5244' }}>Goal</th>
                                <th className="text-center py-3 px-4 font-semibold" style={{ color: '#3d5244' }}>
                                    Primary Goal
                                    <span className="block text-xs font-normal mt-1" style={{ color: '#6b7f71' }}>(Max 2 selection)</span>
                                </th>
                                <th className="text-center py-3 px-4 font-semibold" style={{ color: '#3d5244' }}>Secondary Goal</th>
                            </tr>
                        </thead>
                        <tbody>
                            {question.options.map((goal, index) => {
                                const currentValue = value || { primary_goals: [], secondary_goals: [] };
                                const primaryGoals = Array.isArray(currentValue.primary_goals) ? currentValue.primary_goals : [];
                                const secondaryGoals = Array.isArray(currentValue.secondary_goals) ? currentValue.secondary_goals : [];
                                const isPrimarySelected = primaryGoals.includes(goal);
                                const isSecondarySelected = secondaryGoals.includes(goal);
                                const isPrimaryDisabled = !isPrimarySelected && primaryGoals.length >= 2;
                                const isSecondaryDisabled = primaryGoals.includes(goal);

                                return (
                                    <tr key={goal} className="border-b transition" style={{ borderColor: '#efebe1' }}>
                                        <td className="py-4 px-4 font-medium" style={{ color: '#1c2b1f' }}>
                                            {index + 1}. {goal}
                                        </td>
                                        <td className="py-4 px-4 text-center">
                                            <button
                                                type="button"
                                                onClick={() => handlePrimaryGoalToggle(goal)}
                                                disabled={isPrimaryDisabled}
                                                className="w-6 h-6 rounded border-2 flex items-center justify-center transition"
                                                style={isPrimarySelected ? { background: '#1e4a30', borderColor: '#1e4a30' } : isPrimaryDisabled ? { borderColor: '#d8d1c2', background: '#efebe1', cursor: 'not-allowed', opacity: 0.5 } : { borderColor: '#d8d1c2', background: '#fff' }}
                                            >
                                                {isPrimarySelected && (
                                                    <Check className="w-4 h-4 text-white" />
                                                )}
                                            </button>
                                        </td>
                                        <td className="py-4 px-4 text-center">
                                            <button
                                                type="button"
                                                onClick={() => handleSecondaryGoalToggle(goal)}
                                                disabled={isSecondaryDisabled}
                                                className="w-6 h-6 rounded border-2 flex items-center justify-center transition"
                                                style={isSecondarySelected ? { background: '#2d6644', borderColor: '#2d6644' } : isSecondaryDisabled ? { borderColor: '#d8d1c2', background: '#efebe1', cursor: 'not-allowed', opacity: 0.5 } : { borderColor: '#d8d1c2', background: '#fff' }}
                                            >
                                                {isSecondarySelected && (
                                                    <Check className="w-4 h-4 text-white" />
                                                )}
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
