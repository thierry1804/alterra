-- Acteurs de la chaîne, de la saisie à l'export. Aucune ligne n'est créée ici : les droits des
-- groupes restent en vigueur jusqu'à la première publication qui désigne des acteurs.
CREATE TABLE "ProcessActor" (
    "processId" UUID NOT NULL,
    "permissionKey" TEXT NOT NULL,
    "roleId" UUID NOT NULL,

    CONSTRAINT "ProcessActor_pkey" PRIMARY KEY ("processId", "permissionKey", "roleId")
);

ALTER TABLE "ProcessActor" ADD CONSTRAINT "ProcessActor_processId_fkey" FOREIGN KEY ("processId") REFERENCES "ValidationProcess"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProcessActor" ADD CONSTRAINT "ProcessActor_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "AccessRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;
