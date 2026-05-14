import { Resend } from 'resend';

const resend = new Resend(process.env.RESEND_API_KEY);

interface SendEmailOptions {
  to: string | string[];
  subject: string;
  text?: string;
  html?: string;
  from?: string;
}

export async function sendEmail({
  to,
  subject,
  text,
  html,
  from = 'info@uveraa.com',
}: SendEmailOptions) {
  try {
    const toArray = Array.isArray(to) ? to : [to];

    // Build payload with only defined fields
    const payload: any = {
      from,
      to: toArray,
      subject,
    };

    if (html) {
      payload.html = html;
    }
    if (text) {
      payload.text = text;
    }

    const response = await resend.emails.send(payload);

    if (response.error) {
      throw new Error(`Resend error: ${response.error.message}`);
    }

    return { success: true, id: response.data?.id };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('Email send failed:', errorMessage);
    throw error;
  }
}
