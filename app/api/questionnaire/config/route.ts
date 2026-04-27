import { NextResponse } from 'next/server';
import { getQuestionnaireConfig } from '@/lib/settings/questionnaireConfig';

export async function GET() {
  try {
    const screens = await getQuestionnaireConfig();
    return NextResponse.json({ screens });
  } catch (error) {
    console.error('Error loading questionnaire config:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

