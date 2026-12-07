import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { chartGroups, commonDimensions, type Catalog } from "../lib/custom-reports";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  catalog: vi.fn(),
  preview: vi.fn(),
  run: vi.fn(),
  create: vi.fn(),
  download: vi.fn(),
}));
const auth = vi.hoisted(() => ({ permissions: [] as string[] }));

vi.mock("../lib/custom-reports", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/custom-reports")>()),
  customReportApi: api,
}));
vi.mock("../hooks/useAuth", () => ({ useAuth: () => ({ user: auth }) }));

import CustomReportsPage from "./CustomReports";

const catalog: Catalog = {
  sources: [
    {
      key: "pointages",
      label: "Pointages",
      dimensions: ["site", "activity"],
      filters: [],
      measures: [{ key: "pointages", label: "Pointages", perUnit: false }],
    },
    {
      key: "payments",
      label: "Paiements",
      dimensions: ["site"],
      filters: [],
      measures: [{ key: "net", label: "Montant net", perUnit: false }],
    },
  ],
  dimensions: { site: "Site", activity: "Activité" },
  filters: { sites: [], teams: [], categories: [], activities: [] },
  roles: [{ id: "chef", name: "Chef de service" }],
  templates: [
    {
      key: "t",
      name: "Production",
      description: "Modèle",
      definition: {
        period: { kind: "WEEK" },
        filters: {},
        blocks: [
          {
            title: "P",
            visual: "TABLE",
            rows: ["site"],
            column: null,
            measures: ["pointages"],
            calculations: [],
          },
        ],
      },
    },
  ],
};

function renderPage() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <CustomReportsPage />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

describe("rapports personnalisés", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.permissions = ["rapport:concevoir"];
    api.list.mockResolvedValue([]);
    api.catalog.mockResolvedValue(catalog);
    api.preview.mockResolvedValue({ period: { from: "2026-01-01", to: "2026-01-07" }, blocks: [] });
  });

  it("crée un rapport depuis un modèle et le partage avec un rôle", async () => {
    api.create.mockResolvedValue({ id: "1", name: "Production", mine: true, canEdit: true });
    const user = renderPage();

    await user.click(await screen.findByRole("button", { name: "Utiliser le modèle Production" }));
    await user.click(await screen.findByRole("checkbox", { name: "Chef de service" }));
    await user.click(screen.getByRole("button", { name: "Enregistrer" }));

    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Production", roleIds: ["chef"] }),
    );
  });

  it("ne propose pas de composer à un destinataire", async () => {
    auth.permissions = [];
    renderPage();

    expect(await screen.findByText("Aucun rapport pour l'instant")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nouveau rapport" })).not.toBeInTheDocument();
    expect(api.catalog).not.toHaveBeenCalled();
  });

  it("ne propose que les regroupements communs aux sources choisies", () => {
    expect(commonDimensions(catalog, ["pointages"])).toEqual(["site", "activity"]);
    expect(commonDimensions(catalog, ["pointages", "net"])).toEqual(["site"]);
  });

  it("sépare les graphiques par unité et par échelle", () => {
    const charts = chartGroups({
      title: "t",
      visual: "BAR",
      hidden: [],
      headers: [
        { id: "site", label: "Site", numeric: false, money: false },
        { id: "unit", label: "Unité", numeric: false, money: false },
        { id: "quantity", label: "Quantité", numeric: true, money: false },
        { id: "cost", label: "Coût saisi", numeric: true, money: true },
      ],
      rows: [
        { kind: "row", cells: ["A", "Ha", 2, 100] },
        { kind: "row", cells: ["A", "Trou", 30, 50] },
        { kind: "total", cells: ["Total", "Ha", 2, 100] },
      ],
    });

    expect(charts.map((chart) => chart.title)).toEqual([
      "Coût saisi (Ha)",
      "Quantité (Ha)",
      "Coût saisi (Trou)",
      "Quantité (Trou)",
    ]);
    expect(charts[0].data).toHaveLength(1);
  });
});
