import { PrismaClient } from '@prisma/client';

/** Bump when Prisma schema changes so dev HMR does not keep a stale client. */
const PRISMA_CLIENT_VERSION = '20260811153000_email_log';

const globalForPrisma = global as unknown as {
    prisma?: PrismaClient;
    prismaClientVersion?: string;
};

function createPrismaClient(): PrismaClient {
    return new PrismaClient({
        log: process.env.NODE_ENV === 'development' ? ['query'] : [],
    });
}

export const prisma =
    globalForPrisma.prismaClientVersion === PRISMA_CLIENT_VERSION && globalForPrisma.prisma
        ? globalForPrisma.prisma
        : createPrismaClient();

if (process.env.NODE_ENV !== 'production') {
    globalForPrisma.prisma = prisma;
    globalForPrisma.prismaClientVersion = PRISMA_CLIENT_VERSION;
}
