import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildTransitions,
  moveStep,
  readRoutes,
  removeRoute,
  type ProcessOverview,
  type ProcessStep,
} from "../lib/process";

const api = vi.hoisted(() => ({
  overview: vi.fn(),
  saveDraft: vi.fn(),
  publish: vi.fn(),
  createDraft: vi.fn(),
  discardDraft: vi.fn(),
}));

vi.mock("../lib/process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/process")>();
  return { ...actual, processApi: api };
});
// React Flow mesure le DOM : jsdom ne sait pas le faire, le schéma est vérifié dans un navigateur.
vi.mock("../components/process/ProcessCanvas", () => ({ default: () => <div>schéma</div> }));

import { Toaster } from "../components/ui/toaster";
import ValidationProcessPage from "./ValidationProcess";

const step = (key: string, label: string, requiredPermission: string | null): ProcessStep => ({
  key,
  label,
  mode: "UNIT",
  requiredPermission,
  roleIds: [],
});
const site = step("SITE", "Validation site", "pointage:valider_site");
const technical = step("TECHNICAL", "Validation technique", "pointage:valider_technique");

function overview(extra: Partial<ProcessOverview> = {}): ProcessOverview {
  const definition = {
    id: "v1",
    version: 1,
    status: "PUBLISHED" as const,
    publishedAt: null,
    steps: [site, technical],
    transitions: buildTransitions([site, technical]),
    actions: [{ key: "DG" as const, label: "Validation DG", decides: true, roleIds: [] }],
  };
  return {
    published: definition,
    draft: { ...definition, id: "v2", version: 2, status: "DRAFT" },
    problems: [],
    anomalies: [],
    roles: [
      { id: "agro", name: "Agronome", activeUsers: 2, canRead: true, canReadBordereaux: true },
    ],
    sites: [{ id: "amb", name: "Ambanja", active: true }],
    categories: [{ id: "soil", label: "Préparation du sol", active: true }],
    ...extra,
  };
}

function renderPage() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <ValidationProcessPage />
      <Toaster />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

describe("process helpers", () => {
  it("links the steps from entry to the end", () => {
    expect(buildTransitions([site, technical])).toEqual([
      { from: null, to: "SITE" },
      { from: "SITE", to: "TECHNICAL" },
      { from: "TECHNICAL", to: null },
    ]);
  });

  it("never moves the site validation nor puts a step before it", () => {
    const steps = [site, technical];

    expect(moveStep(steps, "SITE", 1)).toBe(steps);
    expect(moveStep(steps, "TECHNICAL", 0).map((entry) => entry.key)).toEqual([
      "SITE",
      "TECHNICAL",
    ]);
  });
});

describe("process branches", () => {
  const extra = step("STEP_A", "Agronome", null);
  const steps = [site, extra, technical];
  const transitions = [
    { from: null, to: "SITE" },
    { from: "SITE", to: "STEP_A", siteId: "amb", categoryId: null },
    { from: "SITE", to: "TECHNICAL" },
    { from: "STEP_A", to: "TECHNICAL" },
    { from: "TECHNICAL", to: null },
  ];

  it("reads the branches and writes them back with the default last", () => {
    const routes = readRoutes(steps, transitions);

    expect(routes).toEqual({
      SITE: {
        branches: [{ siteId: "amb", categoryId: null, to: "STEP_A" }],
        otherwise: "TECHNICAL",
      },
    });
    expect(buildTransitions(steps, routes)).toEqual(transitions);
  });

  it("drops the conditions that led to a removed step", () => {
    const routes = removeRoute(readRoutes(steps, transitions), "STEP_A");

    expect(routes.SITE).toEqual({ branches: [], otherwise: "TECHNICAL" });
  });
});

describe("validation process editor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.overview.mockResolvedValue(overview());
    api.saveDraft.mockResolvedValue(overview());
  });

  it("adds a step given to a role and saves it before publication", async () => {
    const user = renderPage();

    await user.click(await screen.findByRole("button", { name: "Ajouter une étape" }));
    const name = screen.getByLabelText("Nom de l'étape");
    await user.clear(name);
    await user.type(name, "Contrôle agronome");
    await user.click(screen.getByRole("checkbox", { name: /Agronome/ }));
    expect(screen.getByRole("button", { name: "Publier" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Enregistrer" }));

    await waitFor(() => expect(api.saveDraft).toHaveBeenCalled());
    expect(api.saveDraft.mock.calls[0][0][2]).toMatchObject({
      label: "Contrôle agronome",
      roleIds: ["agro"],
    });
  });

  it("locks the site validation", async () => {
    const user = renderPage();

    await user.click(await screen.findByRole("button", { name: "1. Validation site" }));

    expect(screen.getByLabelText("Nom de l'étape")).toBeDisabled();
    expect(screen.getByLabelText("Validation")).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Retirer/ })).not.toBeInTheDocument();
  });

  it("shows why the draft cannot be published", async () => {
    api.overview.mockResolvedValue(overview({ problems: ["Aucun compte actif."] }));
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("Aucun compte actif.");
    expect(screen.getByRole("button", { name: "Publier" })).toBeDisabled();
  });

  it("sets a condition on the site validation and saves it before the default", async () => {
    const user = renderPage();

    await user.click(await screen.findByRole("button", { name: "1. Validation site" }));
    await user.click(screen.getByRole("button", { name: "Ajouter une condition" }));
    // Une condition vide ferait un second « autres cas » : elle ne s'enregistre pas.
    expect(screen.getByRole("button", { name: "Enregistrer" })).toBeDisabled();

    await user.selectOptions(screen.getByLabelText("Si le site est"), "Ambanja");
    await user.selectOptions(
      screen.getByLabelText("alors aller à"),
      "Terminé (éligible au bordereau)",
    );
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));

    await waitFor(() => expect(api.saveDraft).toHaveBeenCalled());
    expect(api.saveDraft.mock.calls[0][1].slice(1, 3)).toEqual([
      { from: "SITE", siteId: "amb", categoryId: null, to: null },
      { from: "SITE", to: "TECHNICAL" },
    ]);
  });

  it("shows the conditions of the published version without letting them change", async () => {
    const published = overview().published!;
    api.overview.mockResolvedValue(
      overview({
        draft: null,
        published: {
          ...published,
          transitions: [
            { from: null, to: "SITE" },
            { from: "SITE", to: null, categoryId: "soil" },
            { from: "SITE", to: "TECHNICAL" },
            { from: "TECHNICAL", to: null },
          ],
        },
      }),
    );
    const user = renderPage();

    await user.click(await screen.findByRole("button", { name: "1. Validation site" }));

    expect(
      screen.getByText("Activité Préparation du sol : Terminé (éligible au bordereau)"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ajouter une condition" })).not.toBeInTheDocument();
  });
});

describe("acteurs des actions fixes", () => {
  it("enregistre les rôles désignés pour la validation DG", async () => {
    api.overview.mockResolvedValue(overview());
    api.saveDraft.mockResolvedValue(overview());
    const user = renderPage();

    await user.click(await screen.findByRole("button", { name: /Validation DG/ }));
    await user.click(screen.getByRole("checkbox", { name: /Agronome/ }));
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));

    expect(api.saveDraft).toHaveBeenCalledWith(expect.anything(), expect.anything(), [
      expect.objectContaining({ key: "DG", roleIds: ["agro"] }),
    ]);
  });
});
