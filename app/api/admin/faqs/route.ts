import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';
import { createHash } from 'crypto';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function isAdminAuthed(token: string | undefined): boolean {
  if (!token) return false;
  const expected = createHash('sha256')
    .update(ADMIN_PASSWORD + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
    .digest('hex');
  return token === expected;
}

type Placement = 'home' | 'contact';
const asPlacement = (value: unknown): Placement => (value === 'contact' ? 'contact' : 'home');

/** The Contact page is built ahead of time and refreshed on a timer; an edit should show at once. */
function refreshPublicPages() {
  revalidatePath('/contact');
}

async function authed(): Promise<boolean> {
  const cookieStore = await cookies();
  return isAdminAuthed(cookieStore.get(COOKIE_NAME)?.value);
}

export async function GET(req: NextRequest) {
  if (!(await authed())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const placement = asPlacement(req.nextUrl.searchParams.get('placement'));
  const faqs = await prisma.faq.findMany({
    where: { placement },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
  });
  return NextResponse.json({ faqs });
}

export async function POST(req: NextRequest) {
  if (!(await authed())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { question, answer, order, isActive, placement } = await req.json();
  if (!question?.trim() || !answer?.trim())
    return NextResponse.json({ error: 'question and answer are required' }, { status: 400 });

  const faq = await prisma.faq.create({
    data: {
      question: question.trim(),
      answer: answer.trim(),
      order: order ?? 0,
      isActive: isActive ?? true,
      placement: asPlacement(placement),
    },
  });
  refreshPublicPages();
  return NextResponse.json({ faq }, { status: 201 });
}

export async function PUT(req: NextRequest) {
  if (!(await authed())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id, question, answer, order, isActive } = await req.json();
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });

  const faq = await prisma.faq.update({
    where: { id },
    data: {
      ...(question !== undefined && { question: question.trim() }),
      ...(answer !== undefined && { answer: answer.trim() }),
      ...(order !== undefined && { order }),
      ...(isActive !== undefined && { isActive }),
    },
  });
  refreshPublicPages();
  return NextResponse.json({ faq });
}

export async function DELETE(req: NextRequest) {
  if (!(await authed())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });

  await prisma.faq.delete({ where: { id } });
  refreshPublicPages();
  return NextResponse.json({ success: true });
}
