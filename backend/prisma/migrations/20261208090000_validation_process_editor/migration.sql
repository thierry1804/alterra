-- Étapes ajoutées dans l'éditeur : confiées à des rôles, sans droit du catalogue.
ALTER TABLE "ProcessStep" ALTER COLUMN "requiredPermission" DROP NOT NULL;

-- Ordre d'évaluation des liens partant d'une même étape (embranchements).
ALTER TABLE "ProcessTransition" ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "ProcessStepRole" (
    "stepId" UUID NOT NULL,
    "roleId" UUID NOT NULL,

    CONSTRAINT "ProcessStepRole_pkey" PRIMARY KEY ("stepId", "roleId")
);

CREATE INDEX "ProcessStepRole_roleId_idx" ON "ProcessStepRole"("roleId");

ALTER TABLE "ProcessStepRole" ADD CONSTRAINT "ProcessStepRole_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "ProcessStep"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProcessStepRole" ADD CONSTRAINT "ProcessStepRole_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "AccessRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Un seul brouillon à la fois (index partiel, non descriptible par Prisma).
CREATE UNIQUE INDEX "ValidationProcess_one_draft" ON "ValidationProcess" ("status") WHERE "status" = 'DRAFT';

CREATE INDEX "Pointage_status_processCompletedAt_date_idx" ON "Pointage"("status", "processCompletedAt", "date");

-- L'éligibilité au bordereau passe sur "processCompletedAt" : avant de basculer, l'état du processus
-- de la version 1 est réaligné sur les champs qui faisaient foi jusqu'ici (écritures faites entre la
-- migration du lot 1 et le redémarrage de l'API, précisions demandées après validation).
UPDATE "Pointage" SET "processId" = '00000000-0000-0000-000c-000000000001' WHERE "processId" IS NULL;

WITH expected AS (
  SELECT
    "id",
    CASE
      WHEN "status" IN ('PENDING', 'NEEDS_CLARIFICATION') THEN '00000000-0000-0000-000c-000000000011'::uuid
      WHEN "status" = 'VALIDATED' AND "technicalValidatedAt" IS NULL THEN '00000000-0000-0000-000c-000000000012'::uuid
    END AS step_id,
    CASE WHEN "status" = 'VALIDATED' THEN "technicalValidatedAt" END AS completed_at
  FROM "Pointage"
  WHERE "processId" = '00000000-0000-0000-000c-000000000001'
)
UPDATE "Pointage" p SET
  "currentStepId" = e.step_id,
  "processCompletedAt" = e.completed_at
FROM expected e
WHERE p."id" = e."id"
  AND (
    p."currentStepId" IS DISTINCT FROM e.step_id
    OR (p."processCompletedAt" IS NULL) <> (e.completed_at IS NULL)
  );
