-- CreateTable
CREATE TABLE "IPD" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "state" TEXT NOT NULL,
    "reportType" TEXT NOT NULL,
    "questionnaire" JSONB,
    "secondaryQuestionnaire" JSONB,
    "labs" JSONB,
    "bodyScores" JSONB,
    "clinicalEvaluation" JSONB,
    "nutrientPlan" JSONB,
    "pricing" JSONB,
    "rulebookVersions" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IPD_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IPD_userId_version_idx" ON "IPD"("userId", "version");

-- AddForeignKey
ALTER TABLE "IPD" ADD CONSTRAINT "IPD_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
