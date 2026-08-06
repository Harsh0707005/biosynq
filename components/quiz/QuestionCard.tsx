import { useState } from 'react';
import { QuizQuestion } from '@/lib/types/quiz';
import { normalizeMultiSelectAnswer } from '@/lib/quiz/formatAnswer';
import { Check, Info } from 'lucide-react';
import CustomDropdown from './CustomDropdown';

interface QuestionCardProps {
    question: QuizQuestion;
    value: any;
    onChange: (value: any) => void;
    error?: boolean;
}

export default function QuestionCard({ question, value, onChange, error }: QuestionCardProps) {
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

    // Waist input handler - stores value in cm
    const handleWaistChange = (inputValue: string, unit: 'cm' | 'inch', inputElement?: HTMLInputElement) => {
        const sanitized = inputValue.replace(/[^0-9.]/g, '');
        const parts = sanitized.split('.');
        const finalValue = parts.length > 2
            ? parts[0] + '.' + parts.slice(1).join('')
            : sanitized;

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

        const waistInCm = unit === 'inch' ? num * 2.54 : num;
        onChange({ value: num, unit, waistInCm });
    };

    // Unit currently shown for height/waist. Legacy answers stored as a bare number are cm;
    // otherwise honour the saved unit, falling back to the defaults (ft + in / inch).
    const heightUnit: 'cm' | 'inch' | 'ft_in' =
        typeof value === 'number' ? 'cm' : (value?.unit || 'ft_in');
    const waistUnit: 'cm' | 'inch' =
        typeof value === 'number' ? 'cm' : (value?.unit === 'cm' ? 'cm' : 'inch');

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
        <div
            id={`question-${question.id}`}
            style={{
                scrollMarginTop: '120px',
                ...(error
                    ? {
                        border: '1.5px solid #DC2626',
                        borderRadius: '8px',
                        background: '#FEF2F2',
                        padding: '12px',
                        margin: '-12px',
                    }
                    : {}),
            }}
        >
            <h3 className="text-base font-semibold mb-4" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>
                {question.question}
                {!question.optional && <span className="ml-1" style={{ color: '#FF4800' }}>*</span>}
            </h3>
            {error && (
                <p className="text-xs font-medium mb-3 -mt-2" style={{ color: '#DC2626', fontFamily: 'DM Sans, sans-serif' }}>
                    Please answer this question to continue
                </p>
            )}

            {/* Question-level Micro Prompt */}
            {question.microPrompt && (
                <div className="mb-4 p-4" style={{ background: '#FFF5F0', borderLeft: '4px solid #FF4800' }}>
                    <div className="flex items-start gap-3">
                        <Info className="w-4 h-4 shrink-0 mt-0.5" style={{ color: '#FF4800' }} />
                        <div className="text-sm whitespace-pre-line" style={{ fontFamily: 'DM Sans, sans-serif', color: '#666' }}>
                            {question.microPrompt.replace(/\\n/g, '\n')}
                        </div>
                    </div>
                </div>
            )}

            {question.type === 'height' && (
                <div className="space-y-3">
                    <div className="flex gap-2 md:gap-3">
                        {heightUnit === 'ft_in' ? (
                            <div className="flex flex-1 min-w-0 gap-2 md:gap-3">
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    value={value?.feet !== undefined && value?.feet !== null ? String(value.feet) : ''}
                                    onChange={(e) => handleHeightFeetInchChange(e.target.value, String(value?.inches ?? 0), e.target)}
                                    onKeyDown={handleHeightKeyDown}
                                    placeholder="Feet"
                                    className="w-1/2 min-w-0 px-4 py-3 focus:outline-none transition text-sm bg-white"
                                    style={{ border: '2px solid #CCC', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                                    onFocus={e => (e.currentTarget.style.borderColor = '#FF4800')}
                                    onBlur={e => (e.currentTarget.style.borderColor = '#CCC')}
                                />
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    value={value?.inches !== undefined && value?.inches !== null ? String(value.inches) : ''}
                                    onChange={(e) => handleHeightFeetInchChange(String(value?.feet ?? 0), e.target.value, undefined, e.target)}
                                    onKeyDown={handleHeightKeyDown}
                                    placeholder="Inches"
                                    className="w-1/2 min-w-0 px-4 py-3 focus:outline-none transition text-sm bg-white"
                                    style={{ border: '2px solid #CCC', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                                    onFocus={e => (e.currentTarget.style.borderColor = '#FF4800')}
                                    onBlur={e => (e.currentTarget.style.borderColor = '#CCC')}
                                />
                            </div>
                        ) : (
                            <input
                                type="text"
                                inputMode="numeric"
                                value={value?.value !== undefined && value?.value !== null && value?.value !== '' ? String(value.value) : ''}
                                onChange={(e) => handleHeightChange(e.target.value, heightUnit === 'inch' ? 'inch' : 'cm', e.target)}
                                onKeyDown={handleHeightKeyDown}
                                placeholder={question.placeholder}
                                className="flex-1 min-w-0 px-4 py-3 focus:outline-none transition text-sm bg-white"
                                style={{ border: '2px solid #CCC', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                                onFocus={e => (e.currentTarget.style.borderColor = '#FF4800')}
                                onBlur={e => (e.currentTarget.style.borderColor = '#CCC')}
                            />
                        )}
                        <CustomDropdown
                            value={heightUnit}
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
                    <p className="text-xs" style={{ fontFamily: 'DM Sans, sans-serif', color: '#999' }}>
                        Enter height in cm, inch, or feet + inches
                    </p>
                </div>
            )}

            {question.type === 'waist' && (
                <div className="space-y-3">
                    <div className="flex gap-2 md:gap-3">
                        <input
                            type="text"
                            inputMode="numeric"
                            value={
                                typeof value === 'number'
                                    ? String(value)
                                    : value?.value !== undefined && value?.value !== null && value?.value !== ''
                                        ? String(value.value)
                                        : ''
                            }
                            onChange={(e) => handleWaistChange(e.target.value, waistUnit, e.target)}
                            onKeyDown={handleHeightKeyDown}
                            placeholder={question.placeholder}
                            className="flex-1 min-w-0 px-4 py-3 focus:outline-none transition text-sm bg-white"
                            style={{ border: '2px solid #CCC', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                            onFocus={e => (e.currentTarget.style.borderColor = '#FF4800')}
                            onBlur={e => (e.currentTarget.style.borderColor = '#CCC')}
                        />
                        <CustomDropdown
                            value={waistUnit}
                            onChange={(unit) => {
                                const nextUnit: 'cm' | 'inch' = unit === 'inch' ? 'inch' : 'cm';
                                const waistCm = typeof value === 'number'
                                    ? value
                                    : value?.waistInCm
                                        ? Number(value.waistInCm)
                                        : null;

                                if (waistCm) {
                                    const converted = nextUnit === 'cm' ? waistCm : waistCm / 2.54;
                                    handleWaistChange(String(converted), nextUnit);
                                } else if (value?.value) {
                                    handleWaistChange(String(value.value), nextUnit);
                                } else {
                                    onChange({ value: '', unit: nextUnit });
                                }
                            }}
                            options={[
                                { value: 'cm', label: 'cm' },
                                { value: 'inch', label: 'inch' },
                            ]}
                        />
                    </div>
                    <p className="text-xs" style={{ fontFamily: 'DM Sans, sans-serif', color: '#999' }}>
                        Enter waist circumference in cm or inch
                    </p>
                </div>
            )}

            {question.type === 'single' && question.options && (
                <div className="flex flex-col gap-2">
                    {question.options.map(option => (
                        <button
                            key={option}
                            onClick={() => handleSingleSelect(option)}
                            className="px-4 py-3 text-left transition-all bg-white"
                            style={value === option
                                ? { border: '2px solid #FF4800', borderRadius: '6px', background: '#FFF5F0' }
                                : { border: '2px solid #CCC', borderRadius: '6px' }}
                        >
                            <div className="flex items-center justify-between">
                                <span className="text-sm font-medium" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>{option}</span>
                                {value === option && (
                                    <div className="w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: '#FF4800' }}>
                                        <Check className="w-3 h-3 text-white" />
                                    </div>
                                )}
                            </div>
                        </button>
                    ))}
                </div>
            )}

            {question.type === 'multi' && question.options && (
                <div className="flex flex-col gap-2">
                    {question.options.map(option => {
                        const isSelected = normalizeMultiSelectAnswer(value).includes(option);
                        return (
                            <button
                                key={option}
                                onClick={() => handleMultiSelect(option)}
                                className="px-4 py-3 text-left transition-all bg-white"
                                style={isSelected
                                    ? { border: '2px solid #FF4800', borderRadius: '6px', background: '#FFF5F0' }
                                    : { border: '2px solid #CCC', borderRadius: '6px' }}
                            >
                                <div className="flex items-center justify-between">
                                    <span className="text-sm font-medium" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>{option}</span>
                                    {isSelected && (
                                        <div className="w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: '#FF4800' }}>
                                            <Check className="w-3 h-3 text-white" />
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
                    <div className="flex items-center px-3 py-3 font-medium text-sm shrink-0" style={{ border: '2px solid #CCC', borderRadius: '6px', background: '#F4F4F4', color: '#666', fontFamily: 'DM Sans, sans-serif' }}>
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
                        className="flex-1 min-w-0 px-4 py-3 focus:outline-none transition text-sm bg-white"
                        style={{ border: '2px solid #CCC', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                        onFocus={e => (e.currentTarget.style.borderColor = '#FF4800')}
                        onBlur={e => (e.currentTarget.style.borderColor = '#CCC')}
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
                                className="flex-1 px-4 py-3 focus:outline-none transition bg-white"
                                style={{ border: '2px solid #CCC', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                                onFocus={e => (e.currentTarget.style.borderColor = '#FF4800')}
                                onBlur={e => (e.currentTarget.style.borderColor = '#CCC')}
                            />
                            <button
                                type="button"
                                onClick={addTag}
                                className="px-4 py-3 text-white font-semibold transition"
                                style={{ background: '#111111', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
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
                                        className="inline-flex items-center gap-2 px-3 py-1.5 text-sm"
                                        style={{ background: '#F4F4F4', border: '1px solid #DDD', borderRadius: '4px', color: '#111111', fontFamily: 'DM Sans, sans-serif' }}
                                    >
                                        {String(tag)}
                                        <button
                                            type="button"
                                            onClick={() => removeTag(String(tag))}
                                            className="w-4 h-4 rounded-full flex items-center justify-center text-xs"
                                            style={{ background: '#111111', color: '#fff' }}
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
                        className="w-full px-4 py-3 focus:outline-none transition bg-white"
                        style={{ border: '2px solid #CCC', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                        onFocus={e => (e.currentTarget.style.borderColor = '#FF4800')}
                        onBlur={e => (e.currentTarget.style.borderColor = '#CCC')}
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
                    className="w-full px-4 py-3 focus:outline-none transition text-sm bg-white"
                    style={{ border: '2px solid #CCC', borderRadius: '6px', fontFamily: 'DM Sans, sans-serif' }}
                    onFocus={e => (e.currentTarget.style.borderColor = '#FF4800')}
                    onBlur={e => (e.currentTarget.style.borderColor = '#CCC')}
                />
            )}

            {question.type === 'goals' && question.options && (
                <div className="overflow-x-auto">
                    <table className="w-full" style={{ borderCollapse: 'collapse' }}>
                        <thead>
                            <tr style={{ background: '#F4F4F4', borderBottom: '1px solid #DDD' }}>
                                <th className="text-left py-3 px-4 font-semibold text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>Goal</th>
                                <th className="text-center py-3 px-4 font-semibold text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>
                                    Primary
                                    <span className="block text-xs font-normal mt-0.5" style={{ color: '#999' }}>(max 2)</span>
                                </th>
                                <th className="text-center py-3 px-4 font-semibold text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>Secondary</th>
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
                                    <tr key={goal} style={{ borderBottom: '1px solid #DDD' }}>
                                        <td className="py-3 px-4 text-sm" style={{ fontFamily: 'DM Sans, sans-serif', color: '#111111' }}>
                                            {index + 1}. {goal}
                                        </td>
                                        <td className="py-3 px-4 text-center">
                                            <button
                                                type="button"
                                                onClick={() => handlePrimaryGoalToggle(goal)}
                                                disabled={isPrimaryDisabled}
                                                className="w-5 h-5 rounded flex items-center justify-center mx-auto transition"
                                                style={isPrimarySelected
                                                    ? { background: '#FF4800', border: '2px solid #FF4800', accentColor: '#FF4800' }
                                                    : isPrimaryDisabled
                                                        ? { border: '2px solid #CCC', background: '#F4F4F4', cursor: 'not-allowed', opacity: 0.5 }
                                                        : { border: '2px solid #CCC', background: '#fff', cursor: 'pointer' }}
                                            >
                                                {isPrimarySelected && (
                                                    <Check className="w-3 h-3 text-white" />
                                                )}
                                            </button>
                                        </td>
                                        <td className="py-3 px-4 text-center">
                                            <button
                                                type="button"
                                                onClick={() => handleSecondaryGoalToggle(goal)}
                                                disabled={isSecondaryDisabled}
                                                className="w-5 h-5 rounded flex items-center justify-center mx-auto transition"
                                                style={isSecondarySelected
                                                    ? { background: '#FF4800', border: '2px solid #FF4800' }
                                                    : isSecondaryDisabled
                                                        ? { border: '2px solid #CCC', background: '#F4F4F4', cursor: 'not-allowed', opacity: 0.5 }
                                                        : { border: '2px solid #CCC', background: '#fff', cursor: 'pointer' }}
                                            >
                                                {isSecondarySelected && (
                                                    <Check className="w-3 h-3 text-white" />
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
