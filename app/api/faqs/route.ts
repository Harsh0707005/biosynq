import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma/db';

/** Active FAQs for one page. The landing page asks with no argument and gets its own, as before. */
export async function GET(req: NextRequest) {
  const placement = req.nextUrl.searchParams.get('placement') === 'contact' ? 'contact' : 'home';
  const faqs = await prisma.faq.findMany({
    where: { isActive: true, placement },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, question: true, answer: true },
  });
  return NextResponse.json({ faqs });
}
