import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma/db";

const WAITLIST_LIMIT = 200;

export async function GET() {
  const count = await prisma.waitlistUser.count();
  return NextResponse.json({ count, limit: WAITLIST_LIMIT, isFull: count >= WAITLIST_LIMIT });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { name, gender, age, phoneNumber } = body;

  if (!name || !gender || !age || !phoneNumber) {
    return NextResponse.json({ error: "All fields are required" }, { status: 400 });
  }

  const phone = phoneNumber.replace(/\D/g, "");
  if (phone.length < 10) {
    return NextResponse.json({ error: "Invalid phone number" }, { status: 400 });
  }

  const count = await prisma.waitlistUser.count();
  if (count >= WAITLIST_LIMIT) {
    return NextResponse.json({ error: "Waitlist is full. We've reached our 200 founding member limit." }, { status: 409 });
  }

  const existing = await prisma.waitlistUser.findUnique({ where: { phoneNumber: phone } });
  if (existing) {
    return NextResponse.json({ error: "You're already on the waitlist!" }, { status: 409 });
  }

  const user = await prisma.waitlistUser.create({
    data: { name, gender, age: parseInt(age), phoneNumber: phone },
  });

  const newCount = await prisma.waitlistUser.count();
  return NextResponse.json({ success: true, spotsLeft: WAITLIST_LIMIT - newCount, user: { id: user.id, name: user.name } });
}
