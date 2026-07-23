-- CreateTable
CREATE TABLE "RapidShypBookingLog" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "requestBody" JSONB,
    "responseBody" JSONB,
    "httpStatus" INTEGER,
    "success" BOOLEAN NOT NULL,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RapidShypBookingLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RapidShypBookingLog_orderId_idx" ON "RapidShypBookingLog"("orderId");

-- CreateIndex
CREATE INDEX "RapidShypBookingLog_createdAt_idx" ON "RapidShypBookingLog"("createdAt");

-- AddForeignKey
ALTER TABLE "RapidShypBookingLog" ADD CONSTRAINT "RapidShypBookingLog_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
