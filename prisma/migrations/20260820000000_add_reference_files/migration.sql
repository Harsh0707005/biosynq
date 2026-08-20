-- CreateEnum
CREATE TYPE "ReferenceFileType" AS ENUM ('INGREDIENT_MASTER_LIST');

-- CreateTable
CREATE TABLE "ReferenceFile" (
    "id" TEXT NOT NULL,
    "fileType" "ReferenceFileType" NOT NULL,
    "name" TEXT NOT NULL,
    "bytes" INTEGER,
    "s3Key" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReferenceFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ReferenceFile_fileType_idx" ON "ReferenceFile"("fileType");

-- CreateIndex
CREATE INDEX "ReferenceFile_createdAt_idx" ON "ReferenceFile"("createdAt");
