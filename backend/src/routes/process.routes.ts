import { Router } from "express";
import type { Request } from "express";
import { z } from "zod";
import { ProcessStepMode } from "@prisma/client";
import { requireAuth } from "../middleware/auth.js";
import { can, requirePermission } from "../middleware/rbac.js";
import { validate } from "../middleware/validate.js";
import {
  createDraft,
  discardDraft,
  getProcessOverview,
  publishDraft,
  saveDraft,
} from "../services/process/editor.service.js";
import {
  approveStep,
  approveStepLot,
  listAssignedSteps,
  listStepLots,
  rejectStep,
} from "../services/process/execution.service.js";
import { CHAIN_ACTION_KEYS } from "../services/process/actors.js";
import { invalidateRoleAccess } from "../services/access/access.service.js";
import type { PermissionKey } from "../services/access/permissions.catalog.js";
import { notifyPointagesRejected } from "../services/notifications/notify-helpers.js";

export const processRouter = Router();

const stepKey = z.string().regex(/^[A-Z0-9_]{2,40}$/);
const stepKeyParams = z.object({ key: stepKey });
const pointageIdParams = z.object({ id: z.guid() });

const draftSchema = z.object({
  steps: z
    .array(
      z.object({
        key: stepKey,
        label: z.string().trim().min(2).max(60),
        mode: z.enum(ProcessStepMode),
        roleIds: z.array(z.guid()).max(50),
      }),
    )
    .min(1)
    .max(20),
  transitions: z
    .array(
      z.object({
        from: stepKey.nullable(),
        to: stepKey.nullable(),
        siteId: z.guid().nullable().optional(),
        categoryId: z.guid().nullable().optional(),
      }),
    )
    .max(100),
  actions: z
    .array(z.object({ key: z.enum(CHAIN_ACTION_KEYS), roleIds: z.array(z.guid()).max(50) }))
    .length(CHAIN_ACTION_KEYS.length),
});

const publishSchema = z.object({ draftId: z.guid() });
const lotSchema = z.object({
  weekIso: z.string().regex(/^\d{4}-W\d{2}$/),
  siteId: z.guid().optional(),
  subActivityId: z.guid().optional(),
});
const approveSchema = z.object({ stepId: z.guid() });
const rejectSchema = z.object({ stepId: z.guid(), rejectionReason: z.string().min(3).max(500) });

function meta(req: Request) {
  const userAgent = req.headers["user-agent"];
  return { ip: req.ip, userAgent: typeof userAgent === "string" ? userAgent : undefined };
}

processRouter.get(
  "/process",
  requireAuth,
  requirePermission("role:gerer"),
  async (_req, res, next) => {
    try {
      res.json(await getProcessOverview());
    } catch (err) {
      next(err);
    }
  },
);

processRouter.post(
  "/process/draft",
  requireAuth,
  requirePermission("role:gerer"),
  async (_req, res, next) => {
    try {
      await createDraft();
      res.status(201).json(await getProcessOverview());
    } catch (err) {
      next(err);
    }
  },
);

processRouter.put(
  "/process/draft",
  requireAuth,
  requirePermission("role:gerer"),
  validate(draftSchema),
  async (req, res, next) => {
    try {
      await saveDraft(req.body as z.infer<typeof draftSchema>);
      res.json(await getProcessOverview());
    } catch (err) {
      next(err);
    }
  },
);

processRouter.delete(
  "/process/draft",
  requireAuth,
  requirePermission("role:gerer"),
  async (_req, res, next) => {
    try {
      await discardDraft();
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  },
);

processRouter.post(
  "/process/draft/publish",
  requireAuth,
  requirePermission("role:gerer"),
  validate(publishSchema),
  async (req, res, next) => {
    try {
      const { draftId } = req.body as z.infer<typeof publishSchema>;
      await publishDraft(draftId, {
        userId: req.user!.sub,
        roleId: req.user!.roleId,
        holds: (permission) => can(req.user, permission as PermissionKey),
        ...meta(req),
      });
      // Les droits des acteurs suivent la version publiée, sans attendre l'expiration du cache.
      invalidateRoleAccess();
      res.json(await getProcessOverview());
    } catch (err) {
      next(err);
    }
  },
);

// Exécution : `pointage:lecture` ouvre la route, le service vérifie que l'étape revient au rôle.

processRouter.get(
  "/validation-steps",
  requireAuth,
  requirePermission("pointage:lecture"),
  async (req, res, next) => {
    try {
      res.json({ data: await listAssignedSteps(req.user!) });
    } catch (err) {
      next(err);
    }
  },
);

processRouter.get(
  "/validation-steps/:key/lots",
  requireAuth,
  requirePermission("pointage:lecture"),
  validate(stepKeyParams, "params"),
  async (req, res, next) => {
    try {
      const lots = await listStepLots(req.user!, req.params.key as string);
      res.json({
        data: can(req.user, "pointage:voir_montants")
          ? lots
          : lots.map(({ cost: _cost, ...lot }) => lot),
      });
    } catch (err) {
      next(err);
    }
  },
);

processRouter.post(
  "/validation-steps/:key/validate-lot",
  requireAuth,
  requirePermission("pointage:lecture"),
  validate(stepKeyParams, "params"),
  validate(lotSchema),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof lotSchema>;
      res.json(await approveStepLot(req.user!, req.params.key as string, body, meta(req)));
    } catch (err) {
      next(err);
    }
  },
);

processRouter.post(
  "/pointages/:id/step-approve",
  requireAuth,
  requirePermission("pointage:lecture"),
  validate(pointageIdParams, "params"),
  validate(approveSchema),
  async (req, res, next) => {
    try {
      const { stepId } = req.body as z.infer<typeof approveSchema>;
      const pointage = await approveStep(req.user!, req.params.id as string, stepId);
      res.json({ id: pointage.id, currentStepId: pointage.currentStepId });
    } catch (err) {
      next(err);
    }
  },
);

processRouter.post(
  "/pointages/:id/step-reject",
  requireAuth,
  requirePermission("pointage:lecture"),
  validate(pointageIdParams, "params"),
  validate(rejectSchema),
  async (req, res, next) => {
    try {
      const { stepId, rejectionReason } = req.body as z.infer<typeof rejectSchema>;
      const pointage = await rejectStep(
        req.user!,
        req.params.id as string,
        stepId,
        rejectionReason,
      );
      await notifyPointagesRejected([pointage.id], rejectionReason, {
        actorUserId: req.user!.sub,
        ip: req.ip,
        userAgent: meta(req).userAgent ?? null,
      });
      res.json({ id: pointage.id, status: pointage.status });
    } catch (err) {
      next(err);
    }
  },
);
