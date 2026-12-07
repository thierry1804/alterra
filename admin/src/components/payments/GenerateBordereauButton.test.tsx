import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const post = vi.hoisted(() => vi.fn());
vi.mock("../../lib/api", () => ({ api: { post } }));

import { Toaster } from "../ui/toaster";
import GenerateBordereauButton from "./GenerateBordereauButton";

describe("création de bordereau", () => {
  it("envoie la semaine choisie et dit quand rien n'a été créé", async () => {
    post.mockResolvedValue({ data: { bordereaux: [], skippedSites: [], created: 0 } });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <GenerateBordereauButton periodIso="2026-W50" siteId="" />
        <Toaster />
      </QueryClientProvider>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Générer pour tous les sites" }));

    expect(post).toHaveBeenCalledWith("/payments/generate", {
      periodIso: "2026-W50",
      referenceYear: 2026,
      siteId: undefined,
      force: undefined,
    });
    expect(await screen.findByText("Aucun bordereau créé")).toBeInTheDocument();
  });
});
