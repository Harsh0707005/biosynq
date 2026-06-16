import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma/db";
import { normalizeResonanceList } from "@/lib/waitlist-resonance";
import { logAppError } from "@/lib/logging/appErrorLog";
import { getOrCreateConversationByPhone } from "@/lib/whatsapp/journey/getOrCreateConversationByPhone";

const WAITLIST_LIMIT = 200;

export async function GET() {
  const count = await prisma.waitlistUser.count();
  return NextResponse.json({ count, limit: WAITLIST_LIMIT, isFull: count >= WAITLIST_LIMIT });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { name, gender, resonance, age, phoneNumber, email, captchaToken } = body;

  if (!name || !phoneNumber || !email) {
    return NextResponse.json({ error: "All fields are required" }, { status: 400 });
  }

  const resonanceList = normalizeResonanceList(resonance);
  if (resonanceList === null) {
    return NextResponse.json({ error: "Invalid resonance selections." }, { status: 400 });
  }
  if (resonanceList.length === 0) {
    return NextResponse.json({ error: "Select at least one option under “what resonates with you most.”" }, { status: 400 });
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return NextResponse.json({ error: "Invalid email address" }, { status: 400 });
  }

  const secretKey = process.env.RECAPTCHA_SECRET_KEY;
  if (secretKey) {
    if (!captchaToken) {
      return NextResponse.json({ error: "Please complete the captcha." }, { status: 400 });
    }
    const verifyRes = await fetch("https://www.google.com/recaptcha/api/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `secret=${secretKey}&response=${captchaToken}`,
    });
    const verifyData = await verifyRes.json();
    if (!verifyData.success) {
      return NextResponse.json({ error: "Captcha verification failed. Please try again." }, { status: 400 });
    }
  }

  const phone = phoneNumber.replace(/\D/g, "");
  if (phone.length < 10) {
    return NextResponse.json({ error: "Invalid phone number" }, { status: 400 });
  }

  const count = await prisma.waitlistUser.count();
  if (count >= WAITLIST_LIMIT) {
    return NextResponse.json({ error: "Waitlist is full. We've reached our 200 founding member limit." }, { status: 409 });
  }

  const existingPhone = await prisma.waitlistUser.findUnique({ where: { phoneNumber: phone } });
  if (existingPhone) {
    return NextResponse.json({ error: "You're already on the waitlist!" }, { status: 409 });
  }

  const existingEmail = await prisma.waitlistUser.findUnique({ where: { email: email.toLowerCase() } });
  if (existingEmail) {
    return NextResponse.json({ error: "This email is already on the waitlist!" }, { status: 409 });
  }

  const parsedAge = age != null && age !== "" ? parseInt(String(age), 10) : null;
  if (parsedAge != null && Number.isNaN(parsedAge)) {
    return NextResponse.json({ error: "Invalid age" }, { status: 400 });
  }

  const user = await prisma.waitlistUser.create({
    data: {
      name,
      gender: gender || null,
      resonance: resonanceList,
      age: parsedAge,
      phoneNumber: phone,
      email: email.toLowerCase(),
    },
  });

  // New lead -> Phase 1 of the WhatsApp journey. T1 itself goes out via the automation
  // tick, not synchronously here.
  try {
    await getOrCreateConversationByPhone(phone, { state: "sales_chat" });
  } catch (err) {
    logAppError("whatsapp.journey.waitlist_lead", err, { phone });
  }

  return NextResponse.json({ success: true, user: { id: user.id, name: user.name } });
}
