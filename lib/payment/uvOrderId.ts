import { prisma } from '@/lib/prisma/db';

/** Generate UV-ORD1113-XXXX — sequential across all orders, starting at 0200 */
export async function generateUvOrderId(): Promise<string> {
    const count = await prisma.order.count({ where: { uvOrderId: { not: null } } });
    const seq = String(200 + count).padStart(4, '0');
    return `UV-ORD1113-${seq}`;
}
