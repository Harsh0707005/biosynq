import { createHash } from 'crypto';
import { cookies } from 'next/headers';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'uveraa-admin-2024';
const COOKIE_NAME = 'admin_session';

function computeToken(password: string): string {
    return createHash('sha256')
        .update(password + (process.env.NEXTAUTH_SECRET || 'uveraa-secret'))
        .digest('hex');
}

/** Returns true if the request carries a valid admin session cookie. */
export async function getAdminSession(): Promise<boolean> {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    const expected = computeToken(ADMIN_PASSWORD);
    return !!token && token === expected;
}
