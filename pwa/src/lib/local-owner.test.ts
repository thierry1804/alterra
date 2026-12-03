import { beforeEach, describe, expect, it, vi } from "vitest";

const user = vi.hoisted(() => ({ current: null as { id: string } | null }));
vi.mock("./session", () => ({ getMemoryUser: () => user.current }));

import { currentUserId, isOwnedByCurrentUser } from "./local-owner";

describe("local-owner", () => {
  beforeEach(() => {
    user.current = { id: "u1" };
  });

  it("reconnaît les saisies de l'utilisateur connecté", () => {
    expect(currentUserId()).toBe("u1");
    expect(isOwnedByCurrentUser({ userId: "u1" })).toBe(true);
  });

  it("écarte les saisies d'un autre compte", () => {
    expect(isOwnedByCurrentUser({ userId: "u2" })).toBe(false);
  });

  it("garde les anciennes lignes sans auteur pour ne rien perdre", () => {
    expect(isOwnedByCurrentUser({})).toBe(true);
  });

  it("n'envoie rien sans session", () => {
    user.current = null;
    expect(isOwnedByCurrentUser({ userId: "u1" })).toBe(false);
    expect(isOwnedByCurrentUser({})).toBe(false);
  });
});
