import { getMemoryUser } from "./session";

/**
 * Propriétaire d'une saisie locale. Sur un téléphone partagé, les saisies en attente d'envoi survivent à la
 * déconnexion (voir `purgeLocalData`) : seul leur auteur peut les voir et les envoyer, avec son propre jeton.
 * Une ligne sans `userId` date d'avant ce contrôle : elle reste visible et envoyable pour ne rien perdre.
 */
export interface LocalOwned {
  userId?: string;
}

export function currentUserId(): string | undefined {
  return getMemoryUser()?.id;
}

export function isOwnedByCurrentUser(record: LocalOwned): boolean {
  const userId = currentUserId();
  if (!userId) return false;
  return record.userId === undefined || record.userId === userId;
}
