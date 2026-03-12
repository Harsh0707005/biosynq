-- CreateTable
CREATE TABLE "UserAssessment" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "answersJson" JSONB NOT NULL,
    "severityIndices" JSONB,
    "domainScores" JSONB,
    "bodyScore" INTEGER,
    "deficiencies" JSONB,
    "planCategories" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attachedAt" TIMESTAMP(3),

    CONSTRAINT "UserAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UserAssessment_userId_idx" ON "UserAssessment"("userId");

-- AddForeignKey
ALTER TABLE "UserAssessment" ADD CONSTRAINT "UserAssessment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
