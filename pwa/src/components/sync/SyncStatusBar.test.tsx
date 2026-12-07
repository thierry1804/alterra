import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../hooks/useSyncState", () => ({
  useSyncState: () => ({
    online: false,
    isSyncing: false,
    autoSyncEnabled: true,
    pendingCount: 2,
    syncingCount: 0,
    // La file d'envoi contient les deux mêmes pointages.
    queuePendingCount: 2,
    requestsPendingCount: 0,
  }),
}));

import SyncStatusBar from "./SyncStatusBar";

describe("bandeau hors ligne", () => {
  it("ne compte chaque pointage en attente qu'une fois", () => {
    render(
      <MemoryRouter>
        <SyncStatusBar />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link")).toHaveTextContent("Hors ligne · 2 envois en attente");
  });
});
