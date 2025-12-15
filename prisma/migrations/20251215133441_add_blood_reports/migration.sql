-- CreateTable
CREATE TABLE "BloodReport" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "reportType" TEXT NOT NULL,
    "fileUrl" TEXT,
    "status" TEXT NOT NULL,
    "appointmentId" TEXT,
    "appointmentDate" TIMESTAMP(3),
    "results" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BloodReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BloodReport_userId_status_idx" ON "BloodReport"("userId", "status");

-- AddForeignKey
ALTER TABLE "BloodReport" ADD CONSTRAINT "BloodReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
