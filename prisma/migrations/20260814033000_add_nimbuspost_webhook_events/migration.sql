-- CreateTable
CREATE TABLE "NimbusPostWebhookEvent" (
    "id" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "nimbusStatus" TEXT,
    "awbNumber" TEXT,
    "orderNumber" TEXT,
    "nimbusOrderId" TEXT,
    "rawPayload" JSONB NOT NULL,
    "orderId" TEXT,
    "mappedStatus" TEXT,
    "processingResult" TEXT NOT NULL,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "NimbusPostWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NimbusPostWebhookEvent_deliveryId_key" ON "NimbusPostWebhookEvent"("deliveryId");

-- CreateIndex
CREATE INDEX "NimbusPostWebhookEvent_awbNumber_idx" ON "NimbusPostWebhookEvent"("awbNumber");

-- CreateIndex
CREATE INDEX "NimbusPostWebhookEvent_orderId_idx" ON "NimbusPostWebhookEvent"("orderId");

-- CreateIndex
CREATE INDEX "NimbusPostWebhookEvent_createdAt_idx" ON "NimbusPostWebhookEvent"("createdAt");

-- CreateIndex
CREATE INDEX "NimbusPostWebhookEvent_processingResult_idx" ON "NimbusPostWebhookEvent"("processingResult");

-- CreateIndex
CREATE INDEX "Order_trackingNumber_idx" ON "Order"("trackingNumber");

-- CreateIndex
CREATE INDEX "Order_nimbuspostOrderId_idx" ON "Order"("nimbuspostOrderId");

-- AddForeignKey
ALTER TABLE "NimbusPostWebhookEvent" ADD CONSTRAINT "NimbusPostWebhookEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
