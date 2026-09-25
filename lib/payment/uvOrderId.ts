import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma/db';

const PREFIX = 'UV-ORD1113-';
/** The series started here when it was first issued by hand. */
const FIRST_SEQ = 200;

/**
 * The next free UV order id.
 *
 * Reads the highest id rather than counting rows: a count is only right while the series has
 * no gaps, and one deleted or skipped order makes every later checkout collide with an id that
 * already exists. Ordering by the id string holds while the sequence is four digits wide.
 */
async function nextUvOrderId(): Promise<string> {
    const latest = await prisma.order.findFirst({
        where: { uvOrderId: { startsWith: PREFIX } },
        orderBy: { uvOrderId: 'desc' },
        select: { uvOrderId: true },
    });

    const highest = latest?.uvOrderId
        ? parseInt(latest.uvOrderId.slice(PREFIX.length), 10) || 0
        : 0;

    return `${PREFIX}${String(Math.max(FIRST_SEQ, highest + 1)).padStart(4, '0')}`;
}

export async function generateUvOrderId(): Promise<string> {
    return nextUvOrderId();
}

function isUvOrderIdTaken(error: unknown): boolean {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
        return false;
    }
    const target = error.meta?.target;
    const fields = Array.isArray(target) ? target.map(String) : [String(target ?? '')];
    return fields.some((f) => f.includes('uvOrderId'));
}

/**
 * Run a write that stores a freshly allocated UV order id, retrying if another checkout claims
 * the same id first. Two people paying at once would otherwise leave one of them with a failed
 * payment verification after their money had already been taken.
 */
export async function withUvOrderId<T>(write: (uvOrderId: string) => Promise<T>): Promise<T> {
    let lastError: unknown = null;
    for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = await nextUvOrderId();
        try {
            return await write(candidate);
        } catch (error) {
            if (!isUvOrderIdTaken(error)) throw error;
            lastError = error;
        }
    }
    throw lastError ?? new Error('Could not allocate a UV order id');
}
