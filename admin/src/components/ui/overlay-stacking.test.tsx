import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "./dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "./sheet";

function MenuThenSheet() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger>Actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setOpen(true)}>Ouvrir le détail</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {open && (
        <Sheet open onOpenChange={setOpen}>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>Détail</SheetTitle>
              <SheetDescription>Rôle</SheetDescription>
            </SheetHeader>
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}

describe("panneau ouvert depuis un menu", () => {
  // Menu et panneau doivent partager la même gestion des calques : sinon la page reste
  // insensible aux clics après la fermeture du panneau.
  it("rend la page cliquable après la fermeture", async () => {
    render(<MenuThenSheet />);
    fireEvent.keyDown(screen.getByText("Actions"), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Ouvrir le détail" }));
    fireEvent.click(await screen.findByRole("button", { name: "Fermer" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(document.body.style.pointerEvents).not.toBe("none"));
  });
});
