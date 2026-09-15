import { createOtpForPhone, maskPhoneNumber } from '@/lib/whatsapp/otp';
import { sendWhatsAppTemplateMessage } from '@/lib/whatsapp/sendWhatsapp';
import { normalizePhoneToE164 } from '@/lib/whatsapp/phone';
import { prisma } from '@/lib/prisma/db';
import { logAppError } from '@/lib/logging/appErrorLog';
import { isDevAllowedPhone, logDevSafeModeBlock } from '@/lib/env/devSafeMode';

const LOGIN_OTP_TEMPLATE_NAME =
    process.env.WHATSAPP_LOGIN_OTP_TEMPLATE_NAME || 'uveraa_login_otp';
const LOGIN_OTP_TEMPLATE_LANG =
    process.env.WHATSAPP_LOGIN_OTP_TEMPLATE_LANG || 'en_US';

export type SendLoginOtpResult =
    | {
          ok: true;
          phoneNumber: string;
          maskedPhone: string;
          expiresAt: Date;
          purpose: 'signup' | 'login';
      }
    | {
          ok: false;
          error: string;
          status?: number;
      };

/**
 * Create a hashed AuthOtp row and deliver the code via Meta AUTHENTICATION template.
 * Never returns the plaintext code to callers outside this module.
 */
export async function sendWhatsAppLoginOtp(rawPhone: string): Promise<SendLoginOtpResult> {
    const phoneNumber = normalizePhoneToE164(rawPhone);
    if (!phoneNumber) {
        return { ok: false, error: 'Invalid phone number', status: 400 };
    }

    // On dev the code would never arrive (sends to non-team numbers are simulated), so
    // refuse up front rather than leave someone waiting for an OTP.
    if (!isDevAllowedPhone(phoneNumber)) {
        logDevSafeModeBlock('login_otp', { phoneNumber });
        return {
            ok: false,
            error: 'This is the Uveraa dev site. Only team test numbers can log in here.',
            status: 403,
        };
    }

    const existing = await prisma.user.findUnique({
        where: { phoneNumber },
        select: { id: true },
    });
    const purpose: 'signup' | 'login' = existing ? 'login' : 'signup';

    // Invalidate prior unused OTPs for this number so only the latest code works.
    await prisma.authOtp.deleteMany({
        where: {
            phoneNumber,
            verifiedAt: null,
            purpose: { in: ['signup', 'login'] },
        },
    });

    const { code, expiresAt } = await createOtpForPhone({ phoneNumber, purpose });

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
        logAppError('whatsapp.login_otp.send', sendRes.error, { phoneNumber, purpose });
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
        purpose,
    };
}
