import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { isAxiosError } from "axios";
import { api } from "../lib/api";
import FilterChips from "../components/ui/FilterChips";
import type { Site } from "../lib/referentials";
import PageHeader from "../components/shared/PageHeader";
import {
  Pencil,
  Power,
  PowerOff,
  Download,
  MapPin,
  Search,
  ChevronLeft,
  ChevronRight,
  Plus,
  Save,
  X,
} from "lucide-react";
import { Button } from "../components/ui/button";
import { IconButton, RowActions } from "../components/ui/IconButton";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Badge } from "../components/ui/badge";
import { Checkbox } from "../components/ui/checkbox";
import { useRowSelection } from "../components/ui/data-table/useRowSelection";
import { useClientSort } from "../components/ui/data-table/useClientSort";
import { SortableHead } from "../components/ui/data-table/SortableHead";
import { BulkActionBar } from "../components/ui/data-table/BulkActionBar";
import { exportToExcel } from "../components/ui/data-table/exportToExcel";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "../components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import { toast } from "../hooks/use-toast";
import { useConfirm } from "../hooks/useConfirm";
import { TableQueryError } from "../components/ui/QueryError";
import { EmptyState } from "../components/ui/EmptyState";
import SitePickerMap from "../components/sites/SitePickerMap";
import { geocodeLocationText, reverseGeocodeCityName } from "../lib/reverse-geocode";

const PAGE_SIZE = 10;

interface SiteForm {
  name: string;
  shortCode: string;
  location: string;
  geoLat: number | null;
  geoLng: number | null;
}

const emptyForm: SiteForm = {
  name: "",
  shortCode: "",
  location: "",
  geoLat: null,
  geoLng: null,
};

/** 3 premières lettres du nom de ville, en majuscules — conforme au pattern [A-Z]{2,3} du code site. */
function codeFromCityName(name: string): string {
  const lettersOnly = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z]/g, "");
  return lettersOnly.slice(0, 3).toUpperCase();
}

export default function SitesPage() {
  const queryClient = useQueryClient();
  const { confirm, dialog } = useConfirm();
  const [page, setPage] = useState(0);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Site | null>(null);
  const [form, setForm] = useState<SiteForm>(emptyForm);
  const [geocoding, setGeocoding] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"" | "active" | "inactive">("");

  const {
    data: sites = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["sites"],
    queryFn: () => api.get<{ data: Site[] }>("/sites").then((r) => r.data.data),
  });

  const visibleSites = useMemo(
    () =>
      sites.filter((site) =>
        statusFilter === "" ? true : statusFilter === "active" ? site.active : !site.active,
      ),
    [sites, statusFilter],
  );
  const { sorted, sortKey, sortDir, toggleSort } = useClientSort<Site>(visibleSites, "name");

  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const pagedSites = useMemo(
    () => sorted.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE),
    [sorted, page],
  );

  const selection = useRowSelection(pagedSites.map((s) => s.id));

  const bulkStatusMutation = useMutation({
    mutationFn: (active: boolean) =>
      api.post<{ results: Array<{ id: string; status: string; error?: string }> }>(
        "/sites/bulk-status",
        { ids: [...selection.selectedIds], active },
      ),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ["sites"] });
      const failed = res.data.results.filter((r) => r.status === "error");
      selection.clear();
      toast({
        title: failed.length
          ? `${res.data.results.length - failed.length} traité(s), ${failed.length} échec(s)`
          : "Statut mis à jour",
        description: failed[0]?.error,
        variant: failed.length ? "destructive" : undefined,
      });
    },
  });

  function handleExport() {
    const rows =
      selection.selectedCount > 0 ? sorted.filter((s) => selection.isSelected(s.id)) : sorted;
    void exportToExcel(
      rows,
      [
        { header: "Nom", accessor: (s) => s.name },
        { header: "Code", accessor: (s) => s.shortCode },
        { header: "Localisation", accessor: (s) => s.location ?? "" },
        { header: "Statut", accessor: (s) => (s.active ? "Actif" : "Inactif") },
      ],
      "sites",
    );
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: form.name.trim(),
        shortCode: form.shortCode.trim().toUpperCase(),
        location: form.location.trim() || undefined,
        geoLat: form.geoLat ?? undefined,
        geoLng: form.geoLng ?? undefined,
      };
      if (editing) {
        return api.patch<Site>(`/sites/${editing.id}`, {
          name: payload.name,
          location: payload.location ?? null,
          geoLat: form.geoLat,
          geoLng: form.geoLng,
        });
      }
      return api.post<Site>("/sites", payload);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["sites"] });
      setDialogOpen(false);
      toast({ title: editing ? "Site mis à jour" : "Site créé" });
    },
    onError: (err) => {
      const message = isAxiosError(err) ? err.response?.data?.message : "Erreur";
      toast({ title: "Échec", description: String(message), variant: "destructive" });
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: (site: Site) => api.delete<Site>(`/sites/${site.id}`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["sites"] });
      toast({ title: "Site désactivé" });
    },
  });

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  }

  function openEdit(site: Site) {
    setEditing(site);
    setForm({
      name: site.name,
      shortCode: site.shortCode,
      location: site.location ?? "",
      geoLat: site.geoLat,
      geoLng: site.geoLng,
    });
    setDialogOpen(true);
  }

  async function handleMapPick(lat: number, lng: number) {
    setForm((f) => ({ ...f, geoLat: lat, geoLng: lng }));
    setGeocoding(true);
    try {
      const city = await reverseGeocodeCityName(lat, lng);
      if (city) {
        setForm((f) => ({
          ...f,
          location: city,
          name: f.name.trim() ? f.name : city,
          shortCode: f.shortCode.trim() ? f.shortCode : codeFromCityName(city),
        }));
      }
    } catch {
      toast({
        title: "Géolocalisation indisponible",
        description: "Les coordonnées ont été enregistrées, saisis la localisation manuellement.",
        variant: "destructive",
      });
    } finally {
      setGeocoding(false);
    }
  }

  async function handleLocationSearch() {
    const query = form.location.trim();
    if (!query) return;
    setGeocoding(true);
    try {
      const result = await geocodeLocationText(query);
      if (result) {
        setForm((f) => ({ ...f, geoLat: result.lat, geoLng: result.lng }));
      } else {
        toast({
          title: "Localisation introuvable",
          description: `Aucun résultat pour « ${query} » à Madagascar.`,
          variant: "destructive",
        });
      }
    } catch {
      toast({ title: "Recherche indisponible", variant: "destructive" });
    } finally {
      setGeocoding(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Sites"
        description={`${sites.filter((site) => site.active).length} actif(s) · ${sites.filter((site) => !site.active).length} inactif(s)`}
        action={
          <div className="flex items-center gap-2">
            <IconButton icon={Download} label="Exporter" onClick={handleExport} />
            <Button type="button" onClick={openCreate}>
              <Plus className="h-4 w-4 shrink-0" aria-hidden />
              Nouveau site
            </Button>
          </div>
        }
      />

      <FilterChips
        label="Statut"
        value={statusFilter}
        onChange={(value) => {
          setStatusFilter(value);
          setPage(0);
        }}
        options={[
          { value: "", label: "Tous" },
          { value: "active", label: "Actifs" },
          { value: "inactive", label: "Inactifs" },
        ]}
      />

      <BulkActionBar count={selection.selectedCount} onClear={selection.clear}>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={bulkStatusMutation.isPending}
          onClick={() => bulkStatusMutation.mutate(true)}
        >
          <Power className="h-3.5 w-3.5" aria-hidden />
          Activer
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={bulkStatusMutation.isPending}
          onClick={() =>
            confirm(
              {
                title: `Désactiver ${selection.selectedCount} site(s) ?`,
                description: "La désactivation s'applique à toute la sélection.",
                confirmLabel: "Désactiver",
              },
              () => bulkStatusMutation.mutate(false),
            )
          }
        >
          <PowerOff className="h-3.5 w-3.5" aria-hidden />
          Désactiver
        </Button>
      </BulkActionBar>

      <div className="rounded-lg border border-zinc-200">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-9">
                <Checkbox
                  checked={
                    selection.allVisibleSelected
                      ? true
                      : selection.someVisibleSelected
                        ? "indeterminate"
                        : false
                  }
                  onChange={selection.toggleAllVisible}
                  aria-label="Tout sélectionner"
                />
              </TableHead>
              <SortableHead
                sortKey="name"
                label="Nom"
                currentKey={sortKey}
                currentDir={sortDir}
                onSort={toggleSort}
              />
              <SortableHead
                sortKey="shortCode"
                label="Code"
                currentKey={sortKey}
                currentDir={sortDir}
                onSort={toggleSort}
              />
              <SortableHead
                sortKey="location"
                label="Localisation"
                currentKey={sortKey}
                currentDir={sortDir}
                onSort={toggleSort}
              />
              <SortableHead
                sortKey="active"
                label="Statut"
                currentKey={sortKey}
                currentDir={sortDir}
                onSort={toggleSort}
              />
              <TableHead className="w-40">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading && (
              <TableRow>
                <TableCell colSpan={6} className="text-zinc-500">
                  Chargement…
                </TableCell>
              </TableRow>
            )}
            {isError && (
              <TableQueryError colSpan={6} what="les sites" onRetry={() => void refetch()} />
            )}
            {!isLoading && !isError && sorted.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={6} className="p-0">
                  <EmptyState
                    icon={MapPin}
                    title="Aucun site pour le moment"
                    hint="Créez le premier site pour y rattacher des équipes et des MOC."
                  />
                </TableCell>
              </TableRow>
            )}
            {!isLoading &&
              pagedSites.map((site) => (
                <TableRow
                  key={site.id}
                  className="cursor-pointer"
                  data-state={selection.isSelected(site.id) ? "selected" : undefined}
                  onClick={() => openEdit(site)}
                >
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={selection.isSelected(site.id)}
                      onChange={() => selection.toggle(site.id)}
                      aria-label={`Sélectionner ${site.name}`}
                    />
                  </TableCell>
                  <TableCell>{site.name}</TableCell>
                  <TableCell>{site.shortCode}</TableCell>
                  <TableCell>{site.location ?? "-"}</TableCell>
                  <TableCell>
                    <Badge variant={site.active ? "success" : "danger"}>
                      {site.active ? "Actif" : "Inactif"}
                    </Badge>
                  </TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <RowActions>
                      <IconButton
                        icon={Pencil}
                        label="Modifier"
                        variant="brand"
                        onClick={() => openEdit(site)}
                      />
                      {site.active && (
                        <IconButton
                          icon={Power}
                          label="Désactiver"
                          variant="destructive"
                          onClick={() =>
                            confirm(
                              {
                                title: `Désactiver le site ${site.name} ?`,
                                description: "Il ne sera plus proposé à la saisie.",
                                confirmLabel: "Désactiver",
                              },
                              () => deactivateMutation.mutate(site),
                            )
                          }
                        />
                      )}
                    </RowActions>
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </div>

      {pageCount > 1 && (
        <div className="flex items-center justify-end gap-1.5">
          <IconButton
            icon={ChevronLeft}
            label="Page précédente"
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
          />
          <span className="text-sm text-zinc-500">
            Page {page + 1} / {pageCount}
          </span>
          <IconButton
            icon={ChevronRight}
            label="Page suivante"
            disabled={page >= pageCount - 1}
            onClick={() => setPage((p) => p + 1)}
          />
        </div>
      )}

      <Sheet open={dialogOpen} onOpenChange={setDialogOpen}>
        <SheetContent className="max-w-2xl">
          <SheetHeader>
            <SheetTitle>{editing ? "Modifier le site" : "Nouveau site"}</SheetTitle>
            <SheetDescription>Code site : 2 à 3 lettres majuscules (ex. MNK).</SheetDescription>
          </SheetHeader>
          <form
            className="contents"
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
          >
            <SheetBody>
              <div className="grid gap-6 sm:grid-cols-2">
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="site-name">Nom</Label>
                    <Input
                      id="site-name"
                      value={form.name}
                      onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="site-code">Code</Label>
                    <Input
                      id="site-code"
                      value={form.shortCode}
                      onChange={(e) =>
                        setForm((f) => ({ ...f, shortCode: e.target.value.toUpperCase() }))
                      }
                      disabled={!!editing}
                      pattern="[A-Z]{2,3}"
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="site-location">
                      Localisation{" "}
                      {geocoding && <span className="text-zinc-400">(recherche…)</span>}
                    </Label>
                    <div className="relative">
                      <Input
                        id="site-location"
                        value={form.location}
                        onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void handleLocationSearch();
                          }
                        }}
                        className="pr-9"
                      />
                      <button
                        type="button"
                        className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-zinc-500 hover:text-zinc-700 disabled:opacity-50"
                        onClick={() => void handleLocationSearch()}
                        disabled={geocoding || !form.location.trim()}
                        aria-label="Chercher cette localisation sur la carte"
                      >
                        <Search className="h-4 w-4" aria-hidden />
                      </button>
                    </div>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Position (cliquer sur la carte pour choisir)</Label>
                  <SitePickerMap
                    value={
                      form.geoLat != null && form.geoLng != null
                        ? { lat: form.geoLat, lng: form.geoLng }
                        : null
                    }
                    onPick={(lat, lng) => void handleMapPick(lat, lng)}
                    className="h-72"
                  />
                </div>
              </div>
            </SheetBody>
            <SheetFooter>
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={() => setDialogOpen(false)}
              >
                <X className="h-4 w-4 shrink-0" aria-hidden />
                Annuler
              </Button>
              <Button type="submit" className="flex-1" disabled={saveMutation.isPending}>
                <Save className="h-4 w-4 shrink-0" aria-hidden />
                Enregistrer
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>
      {dialog}
    </div>
  );
}
