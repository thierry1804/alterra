import type { Prisma } from "@prisma/client";
import { prisma } from "../../../lib/prisma.js";
import { ApiError } from "../../../middleware/error-handler.js";
import { can } from "../../../middleware/rbac.js";
import type { AuthUser } from "../../access/auth-user.js";
import { definitionSchema, type ReportDefinition } from "./definition.js";

/** Rapports enregistrés : privés tant qu'ils ne sont pas partagés avec des rôles. */

export interface ReportInput {
  name: string;
  description?: string | null;
  definition: ReportDefinition;
  roleIds: string[];
}

const INCLUDE = { shares: { select: { roleId: true } } } satisfies Prisma.CustomReportInclude;
type Row = Prisma.CustomReportGetPayload<{ include: typeof INCLUDE }>;

function serialize(report: Row, user: AuthUser) {
  const mine = report.ownerId === user.sub;
  return {
    id: report.id,
    name: report.name,
    description: report.description,
    definition: definitionSchema.parse(report.definition),
    mine,
    canEdit: mine && can(user, "rapport:concevoir"),
    roleIds: mine ? report.shares.map((share) => share.roleId) : [],
    updatedAt: report.updatedAt.toISOString(),
  };
}

function visibleTo(user: AuthUser): Prisma.CustomReportWhereInput {
  return { OR: [{ ownerId: user.sub }, { shares: { some: { roleId: user.roleId } } }] };
}

export async function listReports(user: AuthUser) {
  const reports = await prisma.customReport.findMany({
    where: visibleTo(user),
    include: INCLUDE,
    orderBy: { name: "asc" },
  });
  return reports.map((report) => serialize(report, user));
}

/** 404 aussi pour un rapport d'autrui non partagé : on ne révèle pas son existence. */
export async function getReport(user: AuthUser, id: string) {
  const report = await prisma.customReport.findFirst({
    where: { id, ...visibleTo(user) },
    include: INCLUDE,
  });
  if (!report) throw new ApiError(404, "NOT_FOUND", "Rapport introuvable");
  return serialize(report, user);
}

async function assertRoles(roleIds: string[]) {
  if (roleIds.length === 0) return;
  const found = await prisma.accessRole.count({ where: { id: { in: roleIds } } });
  if (found !== roleIds.length) throw new ApiError(422, "ROLE_NOT_FOUND", "Rôle introuvable");
}

export async function createReport(user: AuthUser, input: ReportInput) {
  const roleIds = [...new Set(input.roleIds)];
  await assertRoles(roleIds);
  const report = await prisma.customReport.create({
    data: {
      name: input.name.trim(),
      description: input.description?.trim() || null,
      definition: input.definition as Prisma.InputJsonValue,
      ownerId: user.sub,
      shares: { create: roleIds.map((roleId) => ({ roleId })) },
    },
    include: INCLUDE,
  });
  return serialize(report, user);
}

async function assertOwner(user: AuthUser, id: string) {
  const report = await getReport(user, id);
  if (!report.mine) {
    throw new ApiError(403, "FORBIDDEN", "Seul l'auteur peut modifier ce rapport");
  }
}

export async function updateReport(user: AuthUser, id: string, input: ReportInput) {
  await assertOwner(user, id);
  const roleIds = [...new Set(input.roleIds)];
  await assertRoles(roleIds);
  const report = await prisma.customReport.update({
    where: { id },
    data: {
      name: input.name.trim(),
      description: input.description?.trim() || null,
      definition: input.definition as Prisma.InputJsonValue,
      shares: { deleteMany: {}, create: roleIds.map((roleId) => ({ roleId })) },
    },
    include: INCLUDE,
  });
  return serialize(report, user);
}

export async function deleteReport(user: AuthUser, id: string) {
  await assertOwner(user, id);
  await prisma.customReport.delete({ where: { id } });
}
