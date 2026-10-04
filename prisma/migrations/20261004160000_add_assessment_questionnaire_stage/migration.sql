-- Which half of the split questionnaire an assessment was scored from.
ALTER TABLE "UserAssessment" ADD COLUMN "questionnaireStage" INTEGER;

-- Everything scored before the split flow came from a questionnaire answered in one sitting.
UPDATE "UserAssessment" SET "questionnaireStage" = 2;
