import { useState } from 'react';

/**
 * Whether to focus a text field as soon as its question appears.
 *
 * With a mouse that saves a click. On a phone it opens the keyboard on every text question, which
 * shrinks the screen, moves everything and hides half the page before the person has even read the
 * question, so touch screens wait to be tapped.
 */
function useAutoFocusInputs(): boolean {
    const [fine] = useState(
        () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches === true,
    );
    return fine;
}
import { QuizQuestion } from '@/lib/types/quiz';
import { normalizeMultiSelectAnswer } from '@/lib/quiz/formatAnswer';
import { Check, Plus, X } from 'lucide-react';
import { toTenDigitMobile } from '@/lib/phone/indianMobile';

interface QuestionCardProps {
    question: QuizQuestion;
    value: any;
    onChange: (value: any) => void;
    error?: boolean;
    /** Friendlier full-page heading for questions authored as a terse label ("Height"). */
    displayQuestion?: string;
    /** Screen-level context, shown when the question has no micro prompt of its own. */
    note?: string | null;
    /** Enter in a typed field advances, the way Continue would. */
    onSubmitEnter?: () => void;
}

/** Unit shown inside the field for typed numeric answers. */
const NUMBER_SUFFIX: Record<string, string> = {
    age: 'years',
    weight: 'kg',
};

/** `quiz-field` carries the placeholder colour, set light enough that a hint never reads as an answer. */
export const fieldClass =
    'quiz-field w-full min-w-0 rounded-[14px] px-5 text-[18px] outline-none transition focus:ring-2 focus:ring-[var(--q-primary)] focus:ring-offset-0';

export const fieldStyle = (hasError?: boolean): React.CSSProperties => ({
    height: 60,
    background: 'var(--q-paper)',
    border: `1.5px solid ${hasError ? 'var(--q-danger)' : 'var(--q-hairline)'}`,
    color: 'var(--q-ink)',
    fontFamily: 'var(--q-sans)',
});

export default function QuestionCard({
    question,
    value,
    onChange,
    error,
    displayQuestion,
    note,
    onSubmitEnter,
}: QuestionCardProps) {
    const TAG_INPUT_QUESTION_IDS = ['medicationDetails', 'allergyDetails'];
    const isTagInputQuestion = question.type === 'text' && TAG_INPUT_QUESTION_IDS.includes(question.id);
    const [tagDraft, setTagDraft] = useState('');
    const autoFocusInputs = useAutoFocusInputs();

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
        // Ten digits, whether they typed them or the browser filled in a +91 number.
        const limited = toTenDigitMobile(e.target.value);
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


    const enterAdvances = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter' && onSubmitEnter) {
            e.preventDefault();
            onSubmitEnter();
        }
    };

    // Multi-selects already carry a "Select all that apply" label above their options, so the
    // authored "(Select all that apply)" suffix would say it twice.
    const heading = (displayQuestion ?? question.question).replace(/\s*\(select all that apply\)\s*$/i, '');
    const why = question.microPrompt?.replace(/\\n/g, '\n') ?? note ?? null;

    return (
        <div id={`question-${question.id}`} className="quiz-step-enter">
            <h1
                className="text-[28px] leading-[1.15] tracking-[-0.02em] sm:text-[34px]"
                style={{ color: 'var(--q-ink)', fontFamily: 'var(--q-serif)', fontWeight: 500 }}
            >
                {heading}
            </h1>

            {question.optional && (
                <span
                    className="mt-3 inline-block rounded-full px-2.5 py-1 text-[11px] uppercase tracking-[0.12em]"
                    style={{ background: 'var(--q-cream-2)', color: 'var(--q-muted)', fontFamily: 'var(--q-mono)' }}
                >
                    Optional
                </span>
            )}

            {why && (
                <p
                    className="mt-3 whitespace-pre-line text-[15px] leading-relaxed"
                    style={{ color: 'var(--q-ink-2)', fontFamily: 'var(--q-sans)' }}
                >
                    {why}
                </p>
            )}

            {error && (
                <p
                    className="mt-3 text-[14px] font-medium"
                    role="alert"
                    style={{ color: 'var(--q-danger)', fontFamily: 'var(--q-sans)' }}
                >
                    {question.type === 'multi' ? 'Pick at least one to continue' : 'Please answer to continue'}
                </p>
            )}

            <div className="mt-7">
                {question.type === 'height' && (
                    <div className="space-y-4">
                        <UnitToggle
                            value={heightUnit}
                            options={[
                                { value: 'ft_in', label: 'ft + in' },
                                { value: 'cm', label: 'cm' },
                                { value: 'inch', label: 'inch' },
                            ]}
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
                                    handleHeightChange(String(converted), unit as 'cm' | 'inch');
                                } else if (value?.value) {
                                    handleHeightChange(String(value.value), unit as 'cm' | 'inch');
                                } else {
                                    onChange({ value: '', unit });
                                }
                            }}
                        />
                        {heightUnit === 'ft_in' ? (
                            <div className="flex gap-3">
                                <SuffixField suffix={(value?.feet !== undefined && value?.feet !== null && String(value?.feet) !== '') ? 'ft' : undefined}>
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        autoFocus={autoFocusInputs}
                                        aria-label="Feet"
                                        value={value?.feet !== undefined && value?.feet !== null ? String(value.feet) : ''}
                                        onChange={(e) => handleHeightFeetInchChange(e.target.value, String(value?.inches ?? 0), e.target)}
                                        onKeyDown={(e) => { handleHeightKeyDown(e); enterAdvances(e); }}
                                        placeholder="Feet"
                                        className={fieldClass}
                                        style={fieldStyle(error)}
                                    />
                                </SuffixField>
                                <SuffixField suffix={(value?.inches !== undefined && value?.inches !== null && String(value?.inches) !== '') ? 'in' : undefined}>
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        aria-label="Inches"
                                        value={value?.inches !== undefined && value?.inches !== null ? String(value.inches) : ''}
                                        onChange={(e) => handleHeightFeetInchChange(String(value?.feet ?? 0), e.target.value, undefined, e.target)}
                                        onKeyDown={(e) => { handleHeightKeyDown(e); enterAdvances(e); }}
                                        placeholder="Inches"
                                        className={fieldClass}
                                        style={fieldStyle(error)}
                                    />
                                </SuffixField>
                            </div>
                        ) : (
                            <SuffixField suffix={(value?.value !== undefined && value?.value !== null && String(value?.value) !== '') ? (heightUnit === 'inch' ? 'inch' : 'cm') : undefined}>
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    autoFocus={autoFocusInputs}
                                    value={value?.value !== undefined && value?.value !== null && value?.value !== '' ? String(value.value) : ''}
                                    onChange={(e) => handleHeightChange(e.target.value, heightUnit === 'inch' ? 'inch' : 'cm', e.target)}
                                    onKeyDown={(e) => { handleHeightKeyDown(e); enterAdvances(e); }}
                                    placeholder={heightUnit === 'inch' ? 'Height in inches' : 'Height in cm'}
                                    className={fieldClass}
                                    style={fieldStyle(error)}
                                />
                            </SuffixField>
                        )}
                    </div>
                )}

                {question.type === 'waist' && (
                    <div className="space-y-4">
                        <UnitToggle
                            value={waistUnit}
                            options={[
                                { value: 'inch', label: 'inch' },
                                { value: 'cm', label: 'cm' },
                            ]}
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
                        />
                        <SuffixField suffix={(typeof value === 'number' || (value?.value !== undefined && value?.value !== null && String(value?.value) !== '')) ? waistUnit : undefined}>
                            <input
                                type="text"
                                inputMode="numeric"
                                autoFocus={autoFocusInputs}
                                value={
                                    typeof value === 'number'
                                        ? String(value)
                                        : value?.value !== undefined && value?.value !== null && value?.value !== ''
                                            ? String(value.value)
                                            : ''
                                }
                                onChange={(e) => handleWaistChange(e.target.value, waistUnit, e.target)}
                                onKeyDown={(e) => { handleHeightKeyDown(e); enterAdvances(e); }}
                                placeholder={waistUnit === 'inch' ? 'Waist in inches' : 'Waist in cm'}
                                className={fieldClass}
                                style={fieldStyle(error)}
                            />
                        </SuffixField>
                    </div>
                )}

                {question.type === 'single' && question.options && (
                    <div className="flex flex-col gap-2.5" role="radiogroup" aria-label={heading}>
                        {question.options.map((option) => (
                            <OptionCard
                                key={option}
                                label={option}
                                selected={value === option}
                                shape="radio"
                                hasError={error}
                                onClick={() => handleSingleSelect(option)}
                            />
                        ))}
                    </div>
                )}

                {question.type === 'multi' && question.options && (
                    <div>
                        <p
                            className="mb-3 text-[12px] uppercase tracking-[0.12em]"
                            style={{ color: 'var(--q-muted)', fontFamily: 'var(--q-mono)' }}
                        >
                            Select all that apply
                        </p>
                        <div className="flex flex-col gap-2.5" role="group" aria-label={heading}>
                            {question.options.map((option) => (
                                <OptionCard
                                    key={option}
                                    label={option}
                                    selected={normalizeMultiSelectAnswer(value).includes(option)}
                                    shape="check"
                                    hasError={error}
                                    onClick={() => handleMultiSelect(option)}
                                />
                            ))}
                        </div>
                    </div>
                )}

                {question.type === 'text' && question.id === 'whatsapp' && (
                    <div className="flex gap-2.5">
                        <div
                            className="flex shrink-0 items-center rounded-[14px] px-4 text-[18px]"
                            style={{ ...fieldStyle(), background: 'var(--q-cream-2)', color: 'var(--q-ink-2)' }}
                        >
                            +91
                        </div>
                        <input
                            type="tel"
                            inputMode="numeric"
                            autoFocus={autoFocusInputs}
                            value={value || ''}
                            onChange={handlePhoneChange}
                            onKeyDown={(e) => { handlePhoneKeyDown(e); enterAdvances(e); }}
                            placeholder="10-digit number"
                            maxLength={10}
                            className={fieldClass}
                            style={fieldStyle(error)}
                        />
                    </div>
                )}

                {question.type === 'text' && question.id !== 'whatsapp' && (
                    isTagInputQuestion ? (
                        <div className="space-y-3">
                            <div className="flex gap-2.5">
                                <input
                                    type="text"
                                    autoFocus={autoFocusInputs}
                                    value={tagDraft}
                                    onChange={handleTagDraftChange}
                                    onKeyDown={handleTagInputKeyDown}
                                    placeholder={question.placeholder || 'Type and press Enter'}
                                    className={fieldClass}
                                    style={fieldStyle(error)}
                                />
                                <button
                                    type="button"
                                    onClick={addTag}
                                    className="flex shrink-0 items-center justify-center rounded-[14px] text-white transition active:scale-95"
                                    style={{ width: 60, height: 60, background: 'var(--q-ink)' }}
                                    aria-label="Add item"
                                >
                                    <Plus size={22} />
                                </button>
                            </div>
                            {Array.isArray(value) && value.length > 0 && (
                                <div className="flex flex-wrap gap-2">
                                    {value.map((tag) => (
                                        <span
                                            key={String(tag)}
                                            className="inline-flex items-center gap-1.5 rounded-full py-1.5 pl-3.5 pr-1.5 text-[14px]"
                                            style={{ background: 'var(--q-paper)', border: '1px solid var(--q-hairline)', color: 'var(--q-ink)', fontFamily: 'var(--q-sans)' }}
                                        >
                                            {String(tag)}
                                            <button
                                                type="button"
                                                onClick={() => removeTag(String(tag))}
                                                className="flex h-6 w-6 items-center justify-center rounded-full transition"
                                                style={{ background: 'var(--q-cream-2)', color: 'var(--q-ink-2)' }}
                                                aria-label={`Remove ${String(tag)}`}
                                            >
                                                <X size={13} />
                                            </button>
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>
                    ) : (
                        <input
                            type="text"
                            autoFocus={autoFocusInputs}
                            value={value || ''}
                            onChange={handleTextChange}
                            onKeyDown={enterAdvances}
                            placeholder={question.placeholder}
                            className={fieldClass}
                            style={fieldStyle(error)}
                        />
                    )
                )}

                {question.type === 'number' && (
                    <SuffixField suffix={(value !== undefined && value !== null && String(value) !== '') ? NUMBER_SUFFIX[question.id] : undefined}>
                        <input
                            type="text"
                            inputMode="numeric"
                            autoFocus={autoFocusInputs}
                            value={value !== undefined && value !== null && value !== '' ? String(value) : ''}
                            onChange={handleNumberChange}
                            onKeyDown={(e) => { handleNumberKeyDown(e); enterAdvances(e); }}
                            placeholder={question.placeholder}
                            className={fieldClass}
                            style={fieldStyle(error)}
                        />
                    </SuffixField>
                )}

                {question.type === 'goals' && question.options && (
                    <div className="space-y-2.5">
                        <p
                            className="text-[12px] uppercase tracking-[0.12em]"
                            style={{ color: 'var(--q-muted)', fontFamily: 'var(--q-mono)' }}
                        >
                            Tap once for primary (up to 2), again for secondary
                        </p>
                        {question.options.map((goal) => {
                            const currentValue = value || { primary_goals: [], secondary_goals: [] };
                            const primaryGoals: string[] = Array.isArray(currentValue.primary_goals) ? currentValue.primary_goals : [];
                            const secondaryGoals: string[] = Array.isArray(currentValue.secondary_goals) ? currentValue.secondary_goals : [];
                            const isPrimary = primaryGoals.includes(goal);
                            const isSecondary = secondaryGoals.includes(goal);
                            const primaryFull = !isPrimary && primaryGoals.length >= 2;
                            return (
                                <div
                                    key={goal}
                                    className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3"
                                    style={{
                                        background: isPrimary || isSecondary ? 'var(--q-primary-soft)' : 'var(--q-paper)',
                                        border: `1.5px solid ${isPrimary ? 'var(--q-primary)' : 'var(--q-hairline)'}`,
                                    }}
                                >
                                    <span className="text-[16px]" style={{ color: 'var(--q-ink)', fontFamily: 'var(--q-sans)' }}>{goal}</span>
                                    <span className="flex shrink-0 gap-1.5">
                                        <GoalPill label="Primary" active={isPrimary} disabled={primaryFull} onClick={() => handlePrimaryGoalToggle(goal)} />
                                        <GoalPill label="Secondary" active={isSecondary} disabled={isPrimary} onClick={() => handleSecondaryGoalToggle(goal)} />
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}

export function OptionCard({
    label,
    selected,
    shape,
    hasError,
    onClick,
}: {
    label: string;
    selected: boolean;
    shape: 'radio' | 'check';
    hasError?: boolean;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            role={shape === 'radio' ? 'radio' : 'checkbox'}
            aria-checked={selected}
            className="group flex min-h-[60px] w-full items-center justify-between gap-3 rounded-2xl px-5 py-3.5 text-left transition duration-150 active:scale-[0.99]"
            style={{
                background: selected ? 'var(--q-primary-soft)' : 'var(--q-paper)',
                border: `1.5px solid ${selected ? 'var(--q-primary)' : hasError ? 'var(--q-danger)' : 'var(--q-hairline)'}`,
                boxShadow: selected ? '0 1px 0 0 var(--q-primary)' : 'none',
            }}
        >
            <span
                className="text-[16px] leading-snug"
                style={{ color: 'var(--q-ink)', fontFamily: 'var(--q-sans)', fontWeight: selected ? 500 : 400 }}
            >
                {label}
            </span>
            <span
                className="flex h-6 w-6 shrink-0 items-center justify-center transition"
                style={{
                    borderRadius: shape === 'radio' ? 999 : 7,
                    background: selected ? 'var(--q-primary)' : 'transparent',
                    border: selected ? 'none' : '1.5px solid var(--q-hairline)',
                }}
            >
                {selected && <Check size={14} color="white" strokeWidth={3} />}
            </span>
        </button>
    );
}

function UnitToggle<T extends string>({
    value,
    options,
    onChange,
}: {
    value: T;
    options: { value: T; label: string }[];
    onChange: (value: T) => void;
}) {
    return (
        <div
            className="inline-flex rounded-full p-1"
            role="tablist"
            aria-label="Unit"
            style={{ background: 'var(--q-cream-2)' }}
        >
            {options.map((opt) => {
                const active = opt.value === value;
                return (
                    <button
                        key={opt.value}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => onChange(opt.value)}
                        className="rounded-full px-4 py-1.5 text-[14px] transition"
                        style={{
                            background: active ? 'var(--q-paper)' : 'transparent',
                            color: active ? 'var(--q-ink)' : 'var(--q-muted)',
                            fontFamily: 'var(--q-sans)',
                            fontWeight: active ? 500 : 400,
                            boxShadow: active ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                        }}
                    >
                        {opt.label}
                    </button>
                );
            })}
        </div>
    );
}

function SuffixField({ suffix, children }: { suffix?: string; children: React.ReactNode }) {
    return (
        <div className="relative flex-1">
            {children}
            {suffix && (
                <span
                    className="pointer-events-none absolute right-5 top-1/2 -translate-y-1/2 text-[15px]"
                    style={{ color: 'var(--q-muted)', fontFamily: 'var(--q-sans)' }}
                >
                    {suffix}
                </span>
            )}
        </div>
    );
}

function GoalPill({ label, active, disabled, onClick }: { label: string; active: boolean; disabled?: boolean; onClick: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-pressed={active}
            className="rounded-full px-3 py-1.5 text-[12px] transition disabled:cursor-not-allowed disabled:opacity-40"
            style={{
                background: active ? 'var(--q-primary)' : 'var(--q-cream-2)',
                color: active ? 'white' : 'var(--q-ink-2)',
                fontFamily: 'var(--q-sans)',
                fontWeight: 500,
            }}
        >
            {label}
        </button>
    );
}
