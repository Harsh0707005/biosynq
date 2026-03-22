-- AlterTable
ALTER TABLE "WaitlistUser" ADD COLUMN "email" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "WaitlistUser_email_key" ON "WaitlistUser"("email");
