import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { requirePermission } from "../middleware/rbac.js";
import { validate } from "../middleware/validate.js";
import { writeAuditLog } from "../services/audit/audit.service.js";
import type { AuthUser } from "../services/access/auth-user.js";
import {
  DIMENSION_KEYS,
  DIMENSION_LABELS,
  FILTER_LABELS,
  SOURCES,
  SOURCE_KEYS,
  VALUE_LABELS,
} from "../services/reports/custom/catalog.js";
import { definitionSchema, type ReportDefinition } from "../services/reports/custom/definition.js";
import { canMeasure, runReport } from "../services/reports/custom/engine.js";
import { exportRun } from "../services/reports/custom/export.js";
import {
  createReport,
  deleteReport,
  getReport,
  listReports,
  updateReport,
} from "../services/reports/custom/store.service.js";
import { REPORT_TEMPLATES } from "../services/reports/custom/templates.js";

export const customReportsRouter = Router();

const idParams = z.object({ id: z.guid() });
const reportSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).nullable().optional(),
  definition: definitionSchema,
  roleIds: z.array(z.guid()).max(50),
});
const previewSchema = z.object({ definition: definitionSchema });
const exportQuery = z.object({ format: z.enum(["csv", "xlsx", "pdf"]) });

/** Listes des filtres, limitées au périmètre de l'utilisateur. */
async function filterChoices(user: AuthUser) {
  const sites = await prisma.site.findMany({
    where:
      user.scope === "TOUS" ? {} : { id: user.siteId ?? "00000000-0000-0000-0000-000000000000" },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
  const teams = await prisma.team.findMany({
    select: { id: true, name: true, siteId: true },
    orderBy: { name: "asc" },
  });
  const categories = await prisma.activityCategory.findMany({
    select: { id: true, label: true },
    orderBy: { label: "asc" },
  });
  const activities = await prisma.activitySubActivity.findMany({
    where: { active: true, validTo: null, siteId: null },
    select: { id: true, label: true, categoryId: true },
    orderBy: { label: "asc" },
  });
  return { sites, teams, categories, activities };
}

async function filterLabels(user: AuthUser, filters: ReportDefinition["filters"]) {
  const choices = await filterChoices(user);
  const named = (list: Array<{ id: string; name?: string; label?: string }>, id: string) =>
    list.find((item) => item.id === id)?.name ?? list.find((item) => item.id === id)?.label ?? "?";
  return [
    filters.siteId && `${FILTER_LABELS.siteId} ${named(choices.sites, filters.siteId)}`,
    filters.teamId && `${FILTER_LABELS.teamId} ${named(choices.teams, filters.teamId)}`,
    filters.categoryId &&
      `${FILTER_LABELS.categoryId} ${named(choices.categories, filters.categoryId)}`,
    filters.subActivityId &&
      `${FILTER_LABELS.subActivityId} ${named(choices.activities, filters.subActivityId)}`,
    filters.pointageStatus &&
      `${FILTER_LABELS.pointageStatus} ${VALUE_LABELS.pointageStatus![filters.pointageStatus]}`,
  ].filter((entry): entry is string => !!entry);
}

customReportsRouter.get(
  "/custom-reports/catalog",
  requireAuth,
  requirePermission("rapport:concevoir"),
  async (req, res, next) => {
    try {
      const user = req.user!;
      const sources = SOURCE_KEYS.map((key) => {
        const source = SOURCES[key];
        return {
          key,
          label: source.label,
          dated: !!source.date,
          dimensions: DIMENSION_KEYS.filter((dimension) => dimension in source.dimensions),
          filters: Object.keys(source.filters),
          measures: Object.entries(source.measures)
            .filter(([measure]) => canMeasure(user, measure))
            .map(([measure, definition]) => ({
              key: measure,
              label: definition.label,
              perUnit: !!definition.perUnit,
            })),
        };
      }).filter((source) => source.measures.length > 0);
      const roles = await prisma.accessRole.findMany({
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      });
      res.json({
        sources,
        dimensions: DIMENSION_LABELS,
        filters: await filterChoices(user),
        roles,
        templates: REPORT_TEMPLATES,
      });
    } catch (err) {
      next(err);
    }
  },
);

customReportsRouter.get("/custom-reports", requireAuth, async (req, res, next) => {
  try {
    res.json({ data: await listReports(req.user!) });
  } catch (err) {
    next(err);
  }
});

customReportsRouter.post(
  "/custom-reports",
  requireAuth,
  requirePermission("rapport:concevoir"),
  validate(reportSchema),
  async (req, res, next) => {
    try {
      res.status(201).json(await createReport(req.user!, req.body as z.infer<typeof reportSchema>));
    } catch (err) {
      next(err);
    }
  },
);

customReportsRouter.post(
  "/custom-reports/preview",
  requireAuth,
  requirePermission("rapport:concevoir"),
  validate(previewSchema),
  async (req, res, next) => {
    try {
      res.json(await runReport(req.user!, (req.body as z.infer<typeof previewSchema>).definition));
    } catch (err) {
      next(err);
    }
  },
);

customReportsRouter.put(
  "/custom-reports/:id",
  requireAuth,
  requirePermission("rapport:concevoir"),
  validate(idParams, "params"),
  validate(reportSchema),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof reportSchema>;
      res.json(await updateReport(req.user!, req.params.id as string, body));
    } catch (err) {
      next(err);
    }
  },
);

customReportsRouter.delete(
  "/custom-reports/:id",
  requireAuth,
  requirePermission("rapport:concevoir"),
  validate(idParams, "params"),
  async (req, res, next) => {
    try {
      await deleteReport(req.user!, req.params.id as string);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  },
);

// Ouvrir et exporter : l'auteur ou un rôle destinataire. Les données suivent leurs propres droits.

customReportsRouter.get(
  "/custom-reports/:id/run",
  requireAuth,
  validate(idParams, "params"),
  async (req, res, next) => {
    try {
      const report = await getReport(req.user!, req.params.id as string);
      res.json(await runReport(req.user!, report.definition));
    } catch (err) {
      next(err);
    }
  },
);

customReportsRouter.get(
  "/custom-reports/:id/export",
  requireAuth,
  validate(idParams, "params"),
  validate(exportQuery, "query"),
  async (req, res, next) => {
    try {
      const user = req.user!;
      const { format } = req.query as z.infer<typeof exportQuery>;
      const report = await getReport(user, req.params.id as string);
      const account = await prisma.user.findUnique({
        where: { id: user.sub },
        select: { firstName: true, lastName: true },
      });
      const exported = await exportRun(
        await runReport(user, report.definition),
        {
          name: report.name,
          filters: await filterLabels(user, report.definition.filters),
          exportedBy: account ? `${account.firstName} ${account.lastName}` : "—",
          exportedAt: new Date(),
        },
        format,
      );
      await writeAuditLog({
        userId: user.sub,
        action: "EXPORT",
        entityType: "Report",
        entityId: report.id,
        after: { type: "custom", name: report.name, format, filename: exported.filename },
        ip: req.ip,
        userAgent:
          typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : undefined,
      });
      res.setHeader("Content-Type", exported.contentType);
      res.setHeader("Content-Disposition", `attachment; filename="${exported.filename}"`);
      res.send(exported.buffer);
    } catch (err) {
      next(err);
    }
  },
);
