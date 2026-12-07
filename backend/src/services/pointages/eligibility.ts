import type { Prisma } from "@prisma/client";

// Payable : première étape faite et toutes les étapes du processus suivi terminées.
export const BORDEREAU_ELIGIBLE: Prisma.PointageWhereInput = {
  status: "VALIDATED",
  processCompletedAt: { not: null },
  currentStepId: null,
};
