import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ProcessCanvasProps } from "../components/process/ProcessCanvas";
import type { AccessRole, PermissionGroup, PermissionResource } from "../lib/access";
import type { ProcessOverview } from "../lib/process";

const resources: PermissionResource[] = [
  { resource: "badge", label: "Badges", actions: [{ action: "ecriture", label: "Gérer" }] },
];
const groups: PermissionGroup[] = [
  {
    id: "g1",
    name: "Badges — gestion",
    description: null,
    isSystem: true,
    permissions: ["badge:ecriture"],
    roleCount: 1,
  },
];
const roleFixture = (overrides: Partial<AccessRole> = {}): AccessRole => ({
  id: "r1",
  name: "Finance",
  description: null,
  isSystem: false,
  scope: "SITE",
  mfaRequired: true,
  groupIds: [],
  permissions: [],
  userCount: 4,
  version: "v1",
  ...overrides,
});

const api = vi.hoisted(() => ({
  catalog: vi.fn(),
  groups: vi.fn(),
  roles: vi.fn(),
  bulkUpdateRoles: vi.fn(),
  overview: vi.fn(),
}));

vi.mock("../lib/access", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/access")>();
  return { ...actual, accessApi: { ...actual.accessApi, ...api } };
});
vi.mock("../lib/process", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/process")>();
  return { ...actual, processApi: { ...actual.processApi, overview: api.overview } };
});
// React Flow mesure le DOM : jsdom ne sait pas le faire, le schéma est vérifié dans un navigateur.
vi.mock("../components/process/ProcessCanvas", () => ({
  default: ({ steps, actors }: ProcessCanvasProps) => (
    <ul aria-label="Schéma">
      {steps.map((step) => (
        <li key={step.key}>
          {step.label} : {actors(step)}
        </li>
      ))}
    </ul>
  ),
}));
vi.mock("../hooks/useAuth", () => ({ useAuth: () => ({ user: { permissions: ["role:gerer"] } }) }));

import { Toaster } from "../components/ui/toaster";
import AccessRolesPage from "./AccessRoles";

function renderPage() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <AccessRolesPage />
        <Toaster />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const processFixture = (overrides: Partial<ProcessOverview> = {}): ProcessOverview => ({
  published: {
    id: "v2",
    version: 2,
    status: "PUBLISHED",
    publishedAt: null,
    steps: [
      {
        key: "SITE",
        label: "Validation site",
        mode: "UNIT",
        requiredPermission: "pointage:valider_site",
        roleIds: ["chef"],
      },
      {
        key: "STEP_A",
        label: "Contrôle",
        mode: "UNIT",
        requiredPermission: null,
        roleIds: ["agro"],
      },
    ],
    transitions: [],
    actions: [],
  },
  draft: null,
  problems: [],
  anomalies: [],
  sites: [],
  categories: [],
  roles: [
    {
      id: "chef",
      name: "Chef de site",
      activeUsers: 2,
      canRead: true,
      canReadBordereaux: false,
    },
    { id: "agro", name: "Agronome", activeUsers: 0, canRead: true, canReadBordereaux: false },
  ],
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  api.overview.mockResolvedValue(processFixture());
  api.catalog.mockResolvedValue(resources);
  api.groups.mockResolvedValue(groups);
  api.roles.mockResolvedValue([roleFixture()]);
  api.bulkUpdateRoles.mockResolvedValue({
    data: [roleFixture({ mfaRequired: false, version: "v2" })],
    before: [roleFixture()],
  });
});

const mfaSwitch = () =>
  screen.findByRole("switch", { name: "Double authentification exigée pour le rôle Finance" });

describe("page Rôles : brouillon et enregistrement groupé", () => {
  it("garde les modifications en local, avec une barre de compte, jusqu'à l'enregistrement", async () => {
    const user = renderPage();
    await user.click(await mfaSwitch());

    expect(await screen.findByRole("status")).toHaveTextContent("1 modification non enregistrée");
    expect(await mfaSwitch()).toHaveAttribute("aria-checked", "false");
    expect(api.bulkUpdateRoles).not.toHaveBeenCalled();
  });

  it("annule le brouillon et restaure l'état enregistré", async () => {
    const user = renderPage();
    await user.click(await mfaSwitch());
    await user.click(
      within(screen.getByRole("region", { name: /non enregistrées/ })).getByRole("button", {
        name: "Annuler",
      }),
    );

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(await mfaSwitch()).toHaveAttribute("aria-checked", "true");
  });

  it("revenir à la valeur d'origine retire la modification", async () => {
    const user = renderPage();
    await user.click(await mfaSwitch());
    await user.click(await mfaSwitch());
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("résume, demande la confirmation du retrait du MFA puis envoie une seule requête avec la version", async () => {
    const user = renderPage();
    await user.click(await mfaSwitch());
    await user.click(screen.getByRole("button", { name: /Enregistrer…/ }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("MFA : exigée → non exigée")).toBeInTheDocument();
    expect(
      within(dialog).getByText("4 utilisateurs concernés · changement sensible"),
    ).toBeInTheDocument();

    const confirm = within(dialog).getByRole("button", { name: "Enregistrer" });
    expect(confirm).toBeDisabled();
    await user.click(within(dialog).getByRole("checkbox"));
    await user.click(confirm);

    await waitFor(() => expect(api.bulkUpdateRoles).toHaveBeenCalledTimes(1));
    expect(api.bulkUpdateRoles).toHaveBeenCalledWith([
      { roleId: "r1", expectedVersion: "v1", mfaRequired: false },
    ]);
    await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument());
  });

  it("garde le brouillon quand le serveur refuse", async () => {
    api.bulkUpdateRoles.mockRejectedValueOnce(
      Object.assign(new Error("409"), {
        isAxiosError: true,
        response: { data: { message: "Rôle modifié entre-temps" } },
      }),
    );
    const user = renderPage();
    await user.click(await mfaSwitch());
    await user.click(screen.getByRole("button", { name: /Enregistrer…/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("checkbox"));
    await user.click(within(dialog).getByRole("button", { name: "Enregistrer" }));

    await waitFor(() => expect(api.bulkUpdateRoles).toHaveBeenCalled());
    expect(await screen.findByRole("status")).toHaveTextContent("1 modification non enregistrée");
  });

  it("avertit en quittant l'onglet avec des modifications non enregistrées", async () => {
    const user = renderPage();
    await user.click(await mfaSwitch());
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("ne bloque pas la fermeture quand il n'y a rien à perdre", async () => {
    renderPage();
    await mfaSwitch();
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it("propose d'annuler après l'enregistrement et renvoie les valeurs d'avant", async () => {
    const user = renderPage();
    await user.click(await mfaSwitch());
    await user.click(screen.getByRole("button", { name: /Enregistrer…/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("checkbox"));
    await user.click(within(dialog).getByRole("button", { name: "Enregistrer" }));

    await waitFor(() =>
      expect(screen.getAllByText("Modifications enregistrées").length).toBeGreaterThan(0),
    );
    // Les toasts sont globaux : le plus récent est le premier.
    await user.click(screen.getAllByRole("button", { name: "Annuler" })[0]);
    await waitFor(() => expect(api.bulkUpdateRoles).toHaveBeenCalledTimes(2));
    expect(api.bulkUpdateRoles).toHaveBeenLastCalledWith([
      { roleId: "r1", expectedVersion: "v2", mfaRequired: true },
    ]);
  });

  it("affiche un squelette pendant le chargement", async () => {
    api.roles.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(await screen.findByRole("status", { name: "Chargement des rôles" })).toBeInTheDocument();
  });

  it("propose de recharger quand le chargement échoue, puis affiche les rôles", async () => {
    api.roles.mockRejectedValueOnce(new Error("réseau"));
    const user = renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Impossible de charger les rôles et les groupes",
    );
    await user.click(screen.getByRole("button", { name: "Recharger" }));
    expect(await mfaSwitch()).toBeInTheDocument();
  });

  it("guide l'utilisateur quand aucun rôle n'existe", async () => {
    api.roles.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText("Aucun rôle pour l'instant")).toBeInTheDocument();
  });

  it("ouvre la comparaison depuis la barre d'outils", async () => {
    api.roles.mockResolvedValue([roleFixture(), roleFixture({ id: "r2", name: "Consultation" })]);
    const user = renderPage();
    await screen.findByRole("switch", { name: /rôle Consultation/ });
    await user.click(screen.getByRole("button", { name: "Comparer" }));
    expect(await screen.findByRole("dialog", { name: "Comparer deux rôles" })).toBeInTheDocument();
  });

  it("explique qu'une coupure réseau n'a rien enregistré et garde le brouillon", async () => {
    api.bulkUpdateRoles.mockRejectedValueOnce(
      Object.assign(new Error("Network Error"), { isAxiosError: true }),
    );
    const user = renderPage();
    await user.click(await mfaSwitch());
    await user.click(screen.getByRole("button", { name: /Enregistrer…/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("checkbox"));
    await user.click(within(dialog).getByRole("button", { name: "Enregistrer" }));

    expect(
      await screen.findByText(/Le serveur ne répond pas : vérifiez la connexion/),
    ).toBeInTheDocument();
    expect(screen.getByText("1 modification non enregistrée")).toBeInTheDocument();
  });
});

describe("page Rôles : processus de validation publié", () => {
  it("montre sous chaque étape les rôles autorisés, avant la grille", async () => {
    renderPage();
    const schema = await screen.findByRole("list", { name: "Schéma" });
    expect(schema).toHaveTextContent("Validation site : Chef de site");
    expect(schema).toHaveTextContent("Contrôle : Agronome (aucun compte)");
    expect(schema.compareDocumentPosition(await mfaSwitch())).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(screen.getByText("Aucune anomalie.")).toBeInTheDocument();
  });

  it("liste les anomalies, qui restent visibles quand le schéma est masqué", async () => {
    api.overview.mockResolvedValue(
      processFixture({ anomalies: ["Aucun compte actif ne peut faire l'étape « Contrôle »."] }),
    );
    const user = renderPage();
    const list = await screen.findByRole("list", { name: "Anomalies du processus" });
    expect(list).toHaveTextContent("Aucun compte actif ne peut faire l'étape « Contrôle ».");

    await user.click(screen.getByRole("button", { name: "Masquer le schéma" }));
    expect(screen.queryByRole("list", { name: "Schéma" })).not.toBeInTheDocument();
    expect(list).toBeInTheDocument();
  });

  it("recalcule le processus après un changement de droits", async () => {
    const user = renderPage();
    await user.click(await mfaSwitch());
    await user.click(screen.getByRole("button", { name: /Enregistrer…/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("checkbox"));
    await user.click(within(dialog).getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(api.overview).toHaveBeenCalledTimes(2));
  });

  it("laisse la grille utilisable quand le processus ne se charge pas", async () => {
    api.overview.mockRejectedValue(new Error("réseau"));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Impossible de charger le processus",
    );
    expect(await mfaSwitch()).toBeInTheDocument();
  });
});
