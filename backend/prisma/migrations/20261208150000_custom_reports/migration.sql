-- CreateTable
CREATE TABLE "CustomReport" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "definition" JSONB NOT NULL,
    "ownerId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomReportShare" (
    "reportId" UUID NOT NULL,
    "roleId" UUID NOT NULL,

    CONSTRAINT "CustomReportShare_pkey" PRIMARY KEY ("reportId","roleId")
);

-- CreateIndex
CREATE INDEX "CustomReport_ownerId_idx" ON "CustomReport"("ownerId");

-- CreateIndex
CREATE INDEX "CustomReportShare_roleId_idx" ON "CustomReportShare"("roleId");

-- AddForeignKey
ALTER TABLE "CustomReportShare" ADD CONSTRAINT "CustomReportShare_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "CustomReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomReportShare" ADD CONSTRAINT "CustomReportShare_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "AccessRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Droit de concevoir des rapports : à l'Administrateur et au rôle « Opération », qui reçoit aussi les
-- montants des pointages.
INSERT INTO "PermissionGroup" ("id", "name", "isSystem", "createdAt", "updatedAt")
VALUES ('00000000-0000-0000-000a-000000000042', 'Rapports — conception', true, NOW(), NOW())
ON CONFLICT DO NOTHING;

INSERT INTO "GroupPermission" ("groupId", "permissionKey")
VALUES ('00000000-0000-0000-000a-000000000042', 'rapport:concevoir')
ON CONFLICT DO NOTHING;

INSERT INTO "AccessRoleGroup" ("roleId", "groupId")
SELECT r."id", g."id"
FROM "AccessRole" r
JOIN "PermissionGroup" g ON
  (g."id" = '00000000-0000-0000-000a-000000000042'
    AND (r."id" = '00000000-0000-0000-000b-000000000001' OR r."name" = 'Opération'))
  OR (g."id" = '00000000-0000-0000-000a-000000000040' AND r."name" = 'Opération')
ON CONFLICT DO NOTHING;
