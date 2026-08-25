import { createHash, randomInt, timingSafeEqual } from 'crypto';
import { prisma } from '@/lib/prisma/db';

const OTP_DIGITS = 6;
const OTP_EXPIRY_MINUTES = Number(process.env.WHATSAPP_OTP_EXPIRY_MINUTES || '10');
const OTP_MAX_ATTEMPTS = Number(process.env.WHATSAPP_OTP_MAX_ATTEMPTS || '5');
const OTP_HASH_SECRET = process.env.WHATSAPP_OTP_HASH_SECRET || 'uveraa_whatsapp_otp_secret';

const padOtp = (value: number): string => value.toString().padStart(OTP_DIGITS, '0');

const hashOtpCode = (phoneNumber: string, code: string): string => {
    return createHash('sha256')
        .update(`${OTP_HASH_SECRET}:${phoneNumber}:${code}`)
        .digest('hex');
};

const safeCompare = (a: string, b: string): boolean => {
    const left = Buffer.from(a);
    const right = Buffer.from(b);
    if (left.length !== right.length) {
        return false;
    }
    return timingSafeEqual(left, right);
};

export const generateOtpCode = (): string => {
    const min = 10 ** (OTP_DIGITS - 1);
    const max = 10 ** OTP_DIGITS;
    return padOtp(randomInt(min, max));
};

export type AuthOtpPurpose = 'signup' | 'login' | 'phone_change';

export const createOtpForPhone = async (options: {
    phoneNumber: string;
    purpose: AuthOtpPurpose;
    conversationId?: string;
}) => {
    const code = generateOtpCode();
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

    await prisma.authOtp.create({
        data: {
            phoneNumber: options.phoneNumber,
            codeHash: hashOtpCode(options.phoneNumber, code),
            purpose: options.purpose,
            conversationId: options.conversationId,
            expiresAt,
        },
    });

    return {
        code,
        expiresAt,
    };
};

export const verifyOtpForPhone = async (options: {
    phoneNumber: string;
    code: string;
    conversationId?: string;
    purposes?: AuthOtpPurpose[];
}) => {
    const purposes = options.purposes ?? (['signup', 'login'] as AuthOtpPurpose[]);
    const latestOtp = await prisma.authOtp.findFirst({
        where: {
            phoneNumber: options.phoneNumber,
            verifiedAt: null,
            purpose: {
                in: purposes,
            },
        },
        orderBy: {
            createdAt: 'desc',
        },
    });

    if (!latestOtp) {
        return {
            valid: false as const,
            reason: 'missing',
            message: 'No active OTP found. Please request a new OTP.',
        };
    }

    if (options.conversationId && latestOtp.conversationId && latestOtp.conversationId !== options.conversationId) {
        return {
            valid: false as const,
            reason: 'invalid_context',
            message: 'OTP does not match this chat session. Please request a new OTP.',
        };
    }

    if (latestOtp.expiresAt.getTime() <= Date.now()) {
        return {
            valid: false as const,
            reason: 'expired',
            message: 'OTP has expired. Please request a new OTP.',
        };
    }

    if (latestOtp.attempts >= OTP_MAX_ATTEMPTS) {
        return {
            valid: false as const,
            reason: 'locked',
            message: 'Too many incorrect OTP attempts. Please request a new OTP.',
        };
    }

    const providedHash = hashOtpCode(options.phoneNumber, options.code);
    const isValid = safeCompare(providedHash, latestOtp.codeHash);

    if (!isValid) {
        await prisma.authOtp.update({
            where: { id: latestOtp.id },
            data: {
                attempts: {
                    increment: 1,
                },
            },
        });

        return {
            valid: false as const,
            reason: 'invalid',
            message: 'Invalid OTP. Please enter the 6-digit code again.',
        };
    }

    await prisma.authOtp.update({
        where: { id: latestOtp.id },
        data: {
            verifiedAt: new Date(),
        },
    });

    return {
        valid: true as const,
    };
};

export const maskPhoneNumber = (phoneNumber: string): string => {
    const digits = phoneNumber.replace(/\D/g, '');
    if (digits.length <= 4) {
        return digits;
    }
    return `${digits.slice(0, 2)}******${digits.slice(-2)}`;
};
