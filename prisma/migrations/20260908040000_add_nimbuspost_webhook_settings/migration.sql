-- CreateTable
CREATE TABLE "NimbusPostWebhookSettings" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "subscriptionId" TEXT,
    "name" TEXT,
    "url" TEXT,
    "events" JSONB,
    "status" TEXT,
    "registeredAt" TIMESTAMP(3),
    "lastError" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NimbusPostWebhookSettings_pkey" PRIMARY KEY ("id")
);
