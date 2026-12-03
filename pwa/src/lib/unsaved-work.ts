import { useEffect } from "react";

/** Saisies présentes à l'écran mais pas encore enregistrées : un rechargement les ferait disparaître. */
const dirty = new Set<symbol>();

export function hasUnsavedWork(): boolean {
  return dirty.size > 0;
}

export function useUnsavedWork(isDirty: boolean): void {
  useEffect(() => {
    if (!isDirty) return;
    const token = Symbol("unsaved");
    dirty.add(token);
    return () => {
      dirty.delete(token);
    };
  }, [isDirty]);
}
