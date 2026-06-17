import { NextResponse } from 'next/server';

// Meta hits this base URL (without a token) during template review.
// Must return a clean 2xx — not a 500 — so the template passes approval.
export async function GET() {
    return NextResponse.json({ ok: true }, { status: 200 });
}
