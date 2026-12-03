import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search } from "lucide-react";
import { cn } from "../../lib/cn";
import { searchOptions, type SearchOption } from "../../lib/search-options";
import { IconClose } from "../icons";

const MAX_RESULTS = 50;
/** En deçà, la liste tient à l'écran : le champ de recherche ne ferait que gêner. */
const SEARCH_THRESHOLD = 8;

interface SearchPickerProps {
  label: string;
  /** Texte du champ tant que rien n'est choisi, et titre du panneau. */
  placeholder: string;
  options: SearchOption[];
  value: string;
  onChange: (id: string) => void;
  recentIds?: string[];
  searchPlaceholder?: string;
  disabled?: boolean;
}

export default function SearchPicker({
  label,
  placeholder,
  options,
  value,
  onChange,
  recentIds = [],
  searchPlaceholder = "Rechercher…",
  disabled = false,
}: SearchPickerProps) {
  const [open, setOpen] = useState(false);
  const labelId = useId();
  const valueId = useId();
  const selected = options.find((option) => option.id === value);

  return (
    <div className="space-y-1">
      <p id={labelId} className="text-xs font-semibold text-zinc-600">
        {label}
      </p>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-labelledby={`${labelId} ${valueId}`}
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="alterra-focus flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-zinc-300 bg-white px-3 text-left text-base disabled:bg-zinc-50 disabled:text-zinc-400"
      >
        <span id={valueId} className="truncate">
          {selected?.label ?? placeholder}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
      </button>
      {open && (
        <PickerPanel
          title={placeholder}
          options={options}
          value={value}
          recentIds={recentIds}
          searchPlaceholder={searchPlaceholder}
          onClose={() => setOpen(false)}
          onSelect={(id) => {
            setOpen(false);
            onChange(id);
          }}
        />
      )}
    </div>
  );
}

interface PickerPanelProps {
  title: string;
  options: SearchOption[];
  value: string;
  recentIds: string[];
  searchPlaceholder: string;
  onSelect: (id: string) => void;
  onClose: () => void;
}

function PickerPanel({
  title,
  options,
  value,
  recentIds,
  searchPlaceholder,
  onSelect,
  onClose,
}: PickerPanelProps) {
  const [query, setQuery] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const searchable = options.length > SEARCH_THRESHOLD;

  useEffect(() => {
    const restoreTo = document.activeElement as HTMLElement | null;
    const focusables = () =>
      Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>("button:not([disabled]), input") ?? [],
      );
    (searchRef.current ?? focusables()[0])?.focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusables();
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }

    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      restoreTo?.focus();
    };
  }, []);

  const searching = query.trim().length > 0;
  const matches = searchOptions(options, query);
  const visible = matches.slice(0, MAX_RESULTS);
  const hidden = matches.length - visible.length;
  const recents =
    searchable && !searching
      ? recentIds.flatMap((id) => options.filter((option) => option.id === id))
      : [];

  const renderOption = (option: SearchOption) => {
    const isSelected = option.id === value;
    return (
      <li key={option.id}>
        <button
          type="button"
          aria-current={isSelected ? "true" : undefined}
          onClick={() => onSelect(option.id)}
          className={cn(
            "alterra-focus flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2 text-left text-base",
            isSelected ? "bg-brand-tint font-semibold" : "active:bg-zinc-100",
          )}
        >
          <span className="min-w-0 break-words">{option.label}</span>
          {isSelected && <Check className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />}
        </button>
      </li>
    );
  };

  const heading = "bg-zinc-50 px-4 py-1.5 text-xs font-semibold uppercase text-zinc-500";

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex h-dvh flex-col bg-white"
    >
      <div className="flex items-center justify-between gap-3 border-b border-zinc-200 px-4 py-2">
        <h2 className="text-base font-semibold text-zinc-900">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          className="alterra-focus -mr-2 grid h-11 w-11 place-items-center rounded-full text-zinc-500 active:bg-zinc-100"
        >
          <IconClose className="h-5 w-5" />
        </button>
      </div>

      {searchable && (
        <div className="relative border-b border-zinc-200 p-3">
          <Search
            className="pointer-events-none absolute left-6 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
            aria-hidden="true"
          />
          <input
            ref={searchRef}
            type="search"
            aria-label={searchPlaceholder}
            placeholder={searchPlaceholder}
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="min-h-11 w-full rounded-xl border border-zinc-300 py-2 pl-9 pr-3 text-base"
          />
        </div>
      )}

      <div
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
        style={{ paddingBottom: "var(--safe-area-bottom)" }}
      >
        {recents.length > 0 && (
          <>
            <p className={heading}>Récentes</p>
            <ul className="divide-y divide-zinc-100">{recents.map(renderOption)}</ul>
          </>
        )}
        {searchable && (
          <p className={heading} aria-live="polite">
            {searching ? `${matches.length} résultat(s)` : "Toute la liste"}
          </p>
        )}
        {matches.length === 0 ? (
          <p className="px-4 py-3 text-sm text-zinc-500">Aucun résultat.</p>
        ) : (
          <ul className="divide-y divide-zinc-100">{visible.map(renderOption)}</ul>
        )}
        {hidden > 0 && (
          <p className="px-4 py-3 text-sm text-zinc-500">
            {hidden} autre(s) : affinez la recherche.
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}
