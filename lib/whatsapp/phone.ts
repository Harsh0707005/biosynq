const DEFAULT_COUNTRY_CODE = process.env.WHATSAPP_DEFAULT_COUNTRY_CODE || '91';

const unique = <T>(values: T[]): T[] => {
    return [...new Set(values)];
};

export const extractDigits = (value: string): string => {
    return value.replace(/\D/g, '');
};

export const normalizePhoneToE164 = (input: string): string | null => {
    const digits = extractDigits(input);
    if (!digits) {
        return null;
    }

    if (digits.length >= 8 && digits.length <= 15) {
        if (digits.length === 10) {
            return `+${DEFAULT_COUNTRY_CODE}${digits}`;
        }
        return `+${digits}`;
    }

    return null;
};

export const buildPhoneCandidates = (input: string): string[] => {
    const digits = extractDigits(input);
    const e164 = normalizePhoneToE164(input);

    if (!digits) {
        return [];
    }

    if (digits.length === 10) {
        const prefixed = `${DEFAULT_COUNTRY_CODE}${digits}`;
        return unique([digits, `+${digits}`, prefixed, `+${prefixed}`, e164 || ''].filter(Boolean));
    }

    return unique([digits, `+${digits}`, e164 || ''].filter(Boolean));
};

export const isLikelyValidPhone = (input: string): boolean => {
    return normalizePhoneToE164(input) !== null;
};
