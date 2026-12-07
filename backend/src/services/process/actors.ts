/**
 * Acteurs de la chaîne, de la saisie à l'export MVola. Le processus publié désigne les rôles de
 * chaque action ; leurs droits en découlent. Tant qu'aucune version publiée ne désigne d'acteurs,
 * les groupes de permissions font foi.
 */

export const CHAIN_ACTIONS = [
  {
    key: "ENTRY",
    label: "Saisie des pointages",
    permission: "pointage:saisie",
    reads: "pointage:lecture",
    decides: false,
  },
  {
    key: "BORDEREAU",
    label: "Création du bordereau",
    permission: "bordereau:generation",
    reads: "bordereau:lecture",
    decides: false,
  },
  {
    key: "FINANCE",
    label: "Validation finance",
    permission: "bordereau:valider_finance",
    reads: "bordereau:lecture",
    decides: true,
  },
  {
    key: "DG",
    label: "Validation DG",
    permission: "bordereau:valider_dg",
    reads: "bordereau:lecture",
    decides: true,
  },
  {
    key: "EXPORT",
    label: "Export MVola",
    permission: "paiement:export",
    reads: "bordereau:lecture",
    decides: false,
  },
] as const;

export type ChainActionKey = (typeof CHAIN_ACTIONS)[number]["key"];

export const CHAIN_ACTION_KEYS = CHAIN_ACTIONS.map((action) => action.key) as [
  ChainActionKey,
  ...ChainActionKey[],
];

/** Droits décidés par le processus : les actions de la chaîne et les deux validations de pointage. */
export const GOVERNED_PERMISSIONS: readonly string[] = [
  ...CHAIN_ACTIONS.map((action) => action.permission),
  "pointage:valider_site",
  "pointage:valider_technique",
];

export interface ActorRow {
  permissionKey: string;
  roleId: string;
}

/** Droits effectifs d'un rôle. Sans aucun acteur désigné, ceux des groupes ne changent pas. */
export function applyActors(
  groupPermissions: Iterable<string>,
  roleId: string,
  actors: readonly ActorRow[],
): Set<string> {
  const permissions = new Set(groupPermissions);
  if (actors.length === 0) return permissions;
  for (const key of GOVERNED_PERMISSIONS) permissions.delete(key);
  for (const actor of actors) {
    if (actor.roleId === roleId) permissions.add(actor.permissionKey);
  }
  return permissions;
}

export const PUBLISHED_ACTORS = {
  where: { process: { status: "PUBLISHED" as const } },
  select: { permissionKey: true, roleId: true },
};
