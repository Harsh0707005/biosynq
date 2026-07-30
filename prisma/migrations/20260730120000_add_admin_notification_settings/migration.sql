-- CreateTable
CREATE TABLE "AdminNotificationSettings" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "emails" JSONB NOT NULL DEFAULT '[]',
    "phones" JSONB NOT NULL DEFAULT '[]',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminNotificationSettings_pkey" PRIMARY KEY ("id")
);
