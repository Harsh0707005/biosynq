import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { getQuestionnaireConfig, setQuestionnaireConfig } from '@/lib/settings/questionnaireConfig';
import type { QuizScreen } from '@/lib/types/quiz';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
  if (!token) return false;
  const expected = createHash('sha256')
    .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
    .digest('hex');
  return token === expected;
}

async function assertAdmin() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  return isAdminAuthed(token);
}

export async function GET() {
  if (!(await assertAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const screens = await getQuestionnaireConfig();
    return NextResponse.json({ screens });
  } catch (error) {
    console.error('Error loading admin questionnaire config:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!(await assertAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const screens = body?.screens as QuizScreen[] | undefined;
    if (!screens) {
      return NextResponse.json({ error: 'Missing screens payload' }, { status: 400 });
    }

    await setQuestionnaireConfig(screens);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error saving questionnaire config:', error);
    return NextResponse.json({ error: 'Invalid questionnaire payload' }, { status: 400 });
  }
}

