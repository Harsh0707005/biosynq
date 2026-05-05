-- CreateTable
CREATE TABLE "AnthropicFile" (
    "id" TEXT NOT NULL,
    "anthropicFileId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fileType" "OpenAiFileType" NOT NULL,
    "bytes" INTEGER,
    "anthropicCreatedAt" TIMESTAMP(3),
    "status" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnthropicFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AnthropicFile_anthropicFileId_key" ON "AnthropicFile"("anthropicFileId");

-- CreateIndex
CREATE INDEX "AnthropicFile_fileType_idx" ON "AnthropicFile"("fileType");

-- CreateIndex
CREATE INDEX "AnthropicFile_anthropicCreatedAt_idx" ON "AnthropicFile"("anthropicCreatedAt");
