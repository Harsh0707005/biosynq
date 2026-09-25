-- Records whether an uploaded blood report covers the markers the plan needs.
ALTER TABLE "BloodReport" ADD COLUMN "markerCheck" JSONB;
