import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';

export async function GET() {
  const faqs = await prisma.faq.findMany({
    where: { isActive: true },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, question: true, answer: true },
  });
  return NextResponse.json({ faqs });
}
