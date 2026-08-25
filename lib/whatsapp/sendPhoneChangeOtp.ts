import { createOtpForPhone, maskPhoneNumber } from '@/lib/whatsapp/otp';
import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { normalizePhoneToE164 } from '@/lib/whatsapp/phone';
import { prisma } from '@/lib/prisma/db';
import { logAppError } from '@/lib/logging/appErrorLog';

const LOGIN_OTP_TEMPLATE_NAME =
    process.env.WHATSAPP_LOGIN_OTP_TEMPLATE_NAME || 'uveraa_login_otp';
const LOGIN_OTP_TEMPLATE_LANG =
    process.env.WHATSAPP_LOGIN_OTP_TEMPLATE_LANG || 'en_US';

export type SendPhoneChangeOtpResult =
    | {
          ok: true;
          phoneNumber: string;
          maskedPhone: string;
          expiresAt: Date;
      }
    | {
          ok: false;
          error: string;
          status?: number;
      };

/**
 * Create a hashed AuthOtp row for phone change and deliver the code via Meta AUTHENTICATION template.
 * Same delivery mechanism as signup/login OTP — never returns the plaintext code.
 */
export async function sendWhatsAppPhoneChangeOtp(
    rawPhone: string,
    currentUserId: string,
): Promise<SendPhoneChangeOtpResult> {
    const phoneNumber = normalizePhoneToE164(rawPhone);
    if (!phoneNumber) {
        return { ok: false, error: 'Invalid phone number', status: 400 };
    }

    const currentUser = await prisma.user.findUnique({
        where: { id: currentUserId },
        select: { phoneNumber: true, whatsappNumber: true },
    });
    if (!currentUser) {
        return { ok: false, error: 'Not authenticated', status: 401 };
    }

    if (phoneNumber === currentUser.phoneNumber || phoneNumber === currentUser.whatsappNumber) {
        return {
            ok: false,
            error: 'This is already your phone number.',
            status: 400,
        };
    }

    const existingOwner = await prisma.user.findUnique({
        where: { phoneNumber },
        select: { id: true },
    });
    if (existingOwner && existingOwner.id !== currentUserId) {
        return {
            ok: false,
            error: 'This phone number is already registered.',
            status: 409,
        };
    }

    await prisma.authOtp.deleteMany({
        where: {
            phoneNumber,
            verifiedAt: null,
            purpose: 'phone_change',
        },
    });

    const { code, expiresAt } = await createOtpForPhone({
        phoneNumber,
        purpose: 'phone_change',
    });

    const sendRes = await sendWhatsAppTemplateMessage(phoneNumber, {
        templateName: LOGIN_OTP_TEMPLATE_NAME,
        languageCode: LOGIN_OTP_TEMPLATE_LANG,
        bypassAutomationPause: true,
        components: [
            {
                type: 'body',
                parameters: [{ type: 'text', text: code }],
            },
            {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: code }],
            },
        ],
    });

    if (!sendRes.success) {
        logAppError('whatsapp.phone_change_otp.send', sendRes.error, { phoneNumber });
        return {
            ok: false,
            error: 'Failed to send WhatsApp OTP. Please try again.',
            status: 502,
        };
    }

    return {
        ok: true,
        phoneNumber,
        maskedPhone: maskPhoneNumber(phoneNumber),
        expiresAt,
    };
}
