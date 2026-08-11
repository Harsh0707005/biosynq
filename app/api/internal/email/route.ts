import { NextRequest, NextResponse } from 'next/server';
import { sendEmail } from '@/lib/email/resend';

interface EmailRequest {
  to: string | string[];
  subject: string;
  text?: string;
  html?: string;
  from?: string;
}

export async function POST(req: NextRequest) {
  try {
    // Internal API only - should only be called from deploy script or internal services
    const body: EmailRequest = await req.json();

    const { to, subject, text, html, from } = body;

    if (!to || !subject) {
      return NextResponse.json(
        { error: 'Missing required fields: to, subject' },
        { status: 400 }
      );
    }

    if (!text && !html) {
      return NextResponse.json(
        { error: 'Either text or html content is required' },
        { status: 400 }
      );
    }

    const result = await sendEmail({
      to,
      subject,
      text,
      html,
      from,
      templateKey: 'internal',
    });

    return NextResponse.json(
      { success: true, id: result.id },
      { status: 200 }
    );
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    console.error('Internal email API error:', errorMessage);
    return NextResponse.json(
      { error: 'Failed to send email' },
      { status: 500 }
    );
  }
}
