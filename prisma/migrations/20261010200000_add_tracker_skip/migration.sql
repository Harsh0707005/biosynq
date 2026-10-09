-- Days a person skipped on their tracker; they do not count as a tracker day.
CREATE TABLE "TrackerSkip" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dateKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrackerSkip_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TrackerSkip_userId_dateKey_key" ON "TrackerSkip"("userId", "dateKey");
CREATE INDEX "TrackerSkip_userId_idx" ON "TrackerSkip"("userId");

ALTER TABLE "TrackerSkip" ADD CONSTRAINT "TrackerSkip_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
