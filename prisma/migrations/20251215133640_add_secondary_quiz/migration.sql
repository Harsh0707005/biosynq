-- CreateTable
CREATE TABLE "SecondaryQuizResponse" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "answer" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SecondaryQuizResponse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SecondaryQuizResponse_userId_category_idx" ON "SecondaryQuizResponse"("userId", "category");

-- AddForeignKey
ALTER TABLE "SecondaryQuizResponse" ADD CONSTRAINT "SecondaryQuizResponse_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
