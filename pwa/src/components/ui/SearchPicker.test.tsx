import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SearchPicker from "./SearchPicker";

const many = Array.from({ length: 60 }, (_, i) => ({
  id: `p${i}`,
  label: `Parcelle P${1000 + i}`,
}));

function open(options = many, recentIds: string[] = [], onChange = vi.fn()) {
  render(
    <SearchPicker
      label="Parcelle"
      placeholder="Choisir la parcelle"
      options={options}
      value=""
      recentIds={recentIds}
      onChange={onChange}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /Choisir la parcelle/ }));
  return onChange;
}

describe("SearchPicker", () => {
  afterEach(cleanup);

  it("caps the list and filters it as the user types", () => {
    const onChange = open();
    expect(screen.getByText("10 autre(s) : affinez la recherche.")).toBeTruthy();

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "1059" } });
    fireEvent.click(screen.getByRole("button", { name: "Parcelle P1059" }));

    expect(onChange).toHaveBeenCalledWith("p59");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows recent entries first and hides them while searching", () => {
    open(many, ["p55"]);
    expect(screen.getByText("Récentes")).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });
    expect(screen.queryByText("Récentes")).toBeNull();
    expect(screen.getByText("Aucun résultat.")).toBeTruthy();
  });

  it("omits the search field for a short list and closes on Escape", () => {
    open(many.slice(0, 3));
    expect(screen.queryByRole("searchbox")).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
