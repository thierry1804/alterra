import type { AuthUser } from "../access/auth-user.js";
import { approveStepLot, type ActionMeta, type LotFilters } from "../process/execution.service.js";
import { STEP_KEYS } from "../process/engine.js";

export type TechnicalValidationInput = LotFilters;

/** Validation technique d'une semaine : l'étape `TECHNICAL` du processus, en lot. */
export function validateTechnical(
  input: TechnicalValidationInput,
  actor: AuthUser,
  meta: ActionMeta = {},
): Promise<{ validated: number }> {
  return approveStepLot(actor, STEP_KEYS.technical, input, meta);
}
