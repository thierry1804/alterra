import { cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useUnsavedWork } from "../lib/unsaved-work";
import UpdateBanner from "./UpdateBanner";

const installUpdate = vi.fn(() => Promise.resolve());
let available = true;
vi.mock("../lib/app-update", () => ({
  installUpdate: () => installUpdate(),
  useUpdateAvailable: () => available,
}));

describe("UpdateBanner", () => {
  afterEach(() => {
    cleanup();
    installUpdate.mockClear();
    available = true;
  });

  it("stays hidden without a new version", () => {
    available = false;
    render(<UpdateBanner />);
    expect(screen.queryByText("Mettre à jour")).toBeNull();
  });

  it("updates at once when nothing is being typed", () => {
    render(<UpdateBanner />);
    fireEvent.click(screen.getByRole("button", { name: "Mettre à jour" }));
    expect(installUpdate).toHaveBeenCalledTimes(1);
  });

  it("asks first when an entry is not saved yet", () => {
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
    };
    const entry = renderHook(() => useUnsavedWork(true));
    render(<UpdateBanner />);
    fireEvent.click(screen.getByRole("button", { name: "Mettre à jour" }));
    expect(installUpdate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Mettre à jour quand même" }));
    expect(installUpdate).toHaveBeenCalledTimes(1);
    entry.unmount();
  });
});
