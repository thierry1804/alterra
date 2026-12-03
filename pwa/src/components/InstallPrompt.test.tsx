import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { initInstallPrompt } from "../lib/install-prompt";
import { InstallBanner, InstallCard } from "./InstallPrompt";

function offerInstall(outcome: "accepted" | "dismissed") {
  const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
    prompt: vi.fn(() => Promise.resolve()),
    userChoice: Promise.resolve({ outcome }),
  });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

// Les tests s'enchaînent : l'état d'installation vit dans le module, comme dans l'application.
describe("installation", () => {
  beforeAll(() => initInstallPrompt());
  afterEach(cleanup);

  it("shows no banner until the browser offers to install, but keeps manual help", () => {
    render(
      <>
        <InstallBanner />
        <InstallCard />
      </>,
    );
    expect(screen.queryByRole("region", { name: /Installation/ })).toBeNull();
    expect(screen.getByText(/menu du navigateur/)).toBeTruthy();
  });

  it("opens the browser prompt, and snoozes the banner when declined", async () => {
    render(<InstallBanner />);
    const event = offerInstall("dismissed");
    expect(event.defaultPrevented).toBe(true);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Installer" }));
    });
    expect(event.prompt).toHaveBeenCalledTimes(1);
    offerInstall("accepted");
    expect(screen.queryByRole("region", { name: /Installation/ })).toBeNull();
  });

  it("hides everything once installed", () => {
    render(<InstallCard />);
    act(() => {
      window.dispatchEvent(new Event("appinstalled"));
    });
    expect(screen.queryByText("Installer l'application")).toBeNull();
  });
});
