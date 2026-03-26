-- CreateEnum
CREATE TYPE "OpenAiFileType" AS ENUM ('QUESTIONNAIRE_SCORING_MAP', 'BODY_SCORE_ENGINE', 'LAB_RULEBOOK', 'CLINICAL_RULEBOOK', 'PRICING_RULEBOOK', 'DIETARY_RULEBOOK', 'SKU_MASTER_LIST', 'MASTER_QUESTIONNAIRE', 'REPORTING_GOVERNANCE', 'IPD_REPORT_SKILL', 'DOCTOR_REPORT_SKILL');

-- CreateTable
CREATE TABLE "OpenAIFile" (
    "id" TEXT NOT NULL,
    "openaiFileId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fileType" "OpenAiFileType" NOT NULL,
    "purpose" TEXT,
    "bytes" INTEGER,
    "openaiCreatedAt" TIMESTAMP(3),
    "status" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OpenAIFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OpenAIFile_openaiFileId_key" ON "OpenAIFile"("openaiFileId");

-- CreateIndex
CREATE INDEX "OpenAIFile_fileType_idx" ON "OpenAIFile"("fileType");

-- CreateIndex
CREATE INDEX "OpenAIFile_openaiCreatedAt_idx" ON "OpenAIFile"("openaiCreatedAt");
