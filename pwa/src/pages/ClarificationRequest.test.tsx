import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const cachedFetch = vi.hoisted(() => vi.fn());

vi.mock("../lib/offline-cache", () => ({ STALE_AFTER_MS: 10_000, cachedFetch }));
vi.mock("../lib/api", () => ({ api: { get: vi.fn() } }));
vi.mock("../hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("../lib/permissions", () => ({ hasPermission: () => true }));
vi.mock("../hooks/useQueuedRequests", () => ({ useQueuedRequests: () => [] }));
vi.mock("../lib/unsaved-work", () => ({ useUnsavedWork: () => undefined }));
vi.mock("../lib/requests-outbox", () => ({
  newClientUuid: () => "uuid",
  submitOrQueue: vi.fn(),
  discardQueuedRequest: vi.fn(),
}));
vi.mock("../components/pointage/PhotoCapture", () => ({ default: () => null }));
vi.mock("../components/clarification/ClarificationAnswerPhotoViewer", () => ({
  default: () => null,
}));

import ClarificationRequest from "./ClarificationRequest";

const EMPTY = { clarifications: [], pending: [], workers: [], activities: [] };

function renderPage() {
  return render(
    <MemoryRouter>
      <ClarificationRequest />
    </MemoryRouter>,
  );
}

describe("ClarificationRequest loading states", () => {
  beforeEach(() => {
    cachedFetch.mockReset();
  });
  afterEach(cleanup);

  it("shows the error and a retry, never the empty message, when loading fails", async () => {
    cachedFetch.mockRejectedValue(new Error("boom"));

    renderPage();

    expect(await screen.findByRole("button", { name: "Réessayer" })).toBeTruthy();
    expect(screen.queryByText("Aucune demande de précisions.")).toBeNull();
    expect(screen.queryByText("Aucune demande ouverte.")).toBeNull();
  });

  it("shows the empty message once data has really loaded", async () => {
    cachedFetch.mockResolvedValue({ data: EMPTY, stale: false });

    renderPage();

    expect(await screen.findByText("Aucune demande de précisions.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Réessayer" })).toBeNull();
  });

  it("shows the empty message from an offline copy, with the offline notice", async () => {
    cachedFetch.mockResolvedValue({ data: EMPTY, stale: true });

    renderPage();

    expect(await screen.findByText("Aucune demande de précisions.")).toBeTruthy();
    expect(screen.getByText("Hors ligne : données du dernier chargement.")).toBeTruthy();
  });

  it("recovers after a retry succeeds", async () => {
    cachedFetch.mockRejectedValueOnce(new Error("boom"));
    cachedFetch.mockResolvedValueOnce({ data: EMPTY, stale: false });

    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Réessayer" }));

    await waitFor(() => expect(screen.queryByRole("button", { name: "Réessayer" })).toBeNull());
    expect(await screen.findByText("Aucune demande de précisions.")).toBeTruthy();
  });
});
