-- CreateTable
CREATE TABLE "RecipientMessagePreference" (
    "id" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "orderLifecycle" BOOLEAN NOT NULL DEFAULT true,
    "bloodTest" BOOLEAN NOT NULL DEFAULT true,
    "medicineReminder" BOOLEAN NOT NULL DEFAULT true,
    "ipd" BOOLEAN NOT NULL DEFAULT true,
    "ops" BOOLEAN NOT NULL DEFAULT true,
    "adminAlert" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecipientMessagePreference_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RecipientMessagePreference_recipient_channel_key" ON "RecipientMessagePreference"("recipient", "channel");
