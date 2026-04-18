-- CreateTable
CREATE TABLE IF NOT EXISTS "IPDGenerationJob" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ipdId" TEXT,
    "status" TEXT NOT NULL,
    "triggeredBy" TEXT NOT NULL,
    "error" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "IPDGenerationJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "IPDGenerationJob_userId_status_idx" ON "IPDGenerationJob"("userId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "IPDGenerationJob_status_idx" ON "IPDGenerationJob"("status");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'IPDGenerationJob_userId_fkey'
    ) THEN
        ALTER TABLE "IPDGenerationJob"
            ADD CONSTRAINT "IPDGenerationJob_userId_fkey"
            FOREIGN KEY ("userId") REFERENCES "User"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END
$$;
