-- CreateEnum
CREATE TYPE "ProcessStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "ProcessStepMode" AS ENUM ('UNIT', 'LOT');

-- CreateEnum
CREATE TYPE "StepDecisionType" AS ENUM ('APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "Pointage" ADD COLUMN     "currentStepId" UUID,
ADD COLUMN     "processCompletedAt" TIMESTAMP(3),
ADD COLUMN     "processId" UUID;

-- CreateTable
CREATE TABLE "ValidationProcess" (
    "id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "ProcessStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "publishedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ValidationProcess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProcessStep" (
    "id" UUID NOT NULL,
    "processId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "requiredPermission" TEXT NOT NULL,
    "mode" "ProcessStepMode" NOT NULL DEFAULT 'UNIT',
    "requiresBio" BOOLEAN NOT NULL DEFAULT false,
    "onPwa" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ProcessStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProcessTransition" (
    "id" UUID NOT NULL,
    "processId" UUID NOT NULL,
    "fromStepId" UUID,
    "toStepId" UUID,
    "siteId" UUID,
    "categoryId" UUID,

    CONSTRAINT "ProcessTransition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PointageStepDecision" (
    "id" UUID NOT NULL,
    "pointageId" UUID NOT NULL,
    "stepId" UUID NOT NULL,
    "decision" "StepDecisionType" NOT NULL,
    "userId" UUID,
    "comment" TEXT,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PointageStepDecision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ValidationProcess_version_key" ON "ValidationProcess"("version");

-- CreateIndex
CREATE UNIQUE INDEX "ProcessStep_processId_key_key" ON "ProcessStep"("processId", "key");

-- CreateIndex
CREATE INDEX "ProcessTransition_processId_idx" ON "ProcessTransition"("processId");

-- CreateIndex
CREATE INDEX "PointageStepDecision_pointageId_idx" ON "PointageStepDecision"("pointageId");

-- CreateIndex
CREATE INDEX "Pointage_currentStepId_idx" ON "Pointage"("currentStepId");

-- AddForeignKey
ALTER TABLE "Pointage" ADD CONSTRAINT "Pointage_processId_fkey" FOREIGN KEY ("processId") REFERENCES "ValidationProcess"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Pointage" ADD CONSTRAINT "Pointage_currentStepId_fkey" FOREIGN KEY ("currentStepId") REFERENCES "ProcessStep"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcessStep" ADD CONSTRAINT "ProcessStep_processId_fkey" FOREIGN KEY ("processId") REFERENCES "ValidationProcess"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcessTransition" ADD CONSTRAINT "ProcessTransition_processId_fkey" FOREIGN KEY ("processId") REFERENCES "ValidationProcess"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcessTransition" ADD CONSTRAINT "ProcessTransition_fromStepId_fkey" FOREIGN KEY ("fromStepId") REFERENCES "ProcessStep"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcessTransition" ADD CONSTRAINT "ProcessTransition_toStepId_fkey" FOREIGN KEY ("toStepId") REFERENCES "ProcessStep"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointageStepDecision" ADD CONSTRAINT "PointageStepDecision_pointageId_fkey" FOREIGN KEY ("pointageId") REFERENCES "Pointage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PointageStepDecision" ADD CONSTRAINT "PointageStepDecision_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "ProcessStep"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Une seule version publiée à la fois (Prisma ne sait pas décrire un index partiel).
CREATE UNIQUE INDEX "ValidationProcess_one_published" ON "ValidationProcess" ("status") WHERE "status" = 'PUBLISHED';

-- Version 1 : la chaîne en place, validation site puis validation technique.
INSERT INTO "ValidationProcess" ("id", "version", "status", "publishedAt")
VALUES ('00000000-0000-0000-000c-000000000001', 1, 'PUBLISHED', NOW());

INSERT INTO "ProcessStep" ("id", "processId", "key", "label", "requiredPermission", "mode", "requiresBio", "onPwa")
VALUES
  ('00000000-0000-0000-000c-000000000011', '00000000-0000-0000-000c-000000000001', 'SITE', 'Validation site', 'pointage:valider_site', 'UNIT', true, true),
  ('00000000-0000-0000-000c-000000000012', '00000000-0000-0000-000c-000000000001', 'TECHNICAL', 'Validation technique', 'pointage:valider_technique', 'LOT', false, false);

INSERT INTO "ProcessTransition" ("id", "processId", "fromStepId", "toStepId")
VALUES
  ('00000000-0000-0000-000c-000000000021', '00000000-0000-0000-000c-000000000001', NULL, '00000000-0000-0000-000c-000000000011'),
  ('00000000-0000-0000-000c-000000000022', '00000000-0000-0000-000c-000000000001', '00000000-0000-0000-000c-000000000011', '00000000-0000-0000-000c-000000000012'),
  ('00000000-0000-0000-000c-000000000023', '00000000-0000-0000-000c-000000000001', '00000000-0000-0000-000c-000000000012', NULL);

-- Reprise des pointages existants d'après leur état.
UPDATE "Pointage" SET
  "processId" = '00000000-0000-0000-000c-000000000001',
  "currentStepId" = CASE
    WHEN "status" IN ('PENDING', 'NEEDS_CLARIFICATION') THEN '00000000-0000-0000-000c-000000000011'::uuid
    WHEN "status" = 'VALIDATED' AND "technicalValidatedAt" IS NULL THEN '00000000-0000-0000-000c-000000000012'::uuid
  END,
  "processCompletedAt" = CASE WHEN "status" = 'VALIDATED' THEN "technicalValidatedAt" END;
