import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { isAxiosError } from "axios";
import { Camera, ClipboardList, Eye, Check, X as XIcon, Download, RotateCcw } from "lucide-react";
import { api } from "../lib/api";
import { useCan } from "../hooks/useCan";
import { cn } from "../lib/utils";
import { useSiteScope } from "../lib/site-scope";
import type { Pointage, PointageStatus } from "../lib/pointages";
import {
  POINTAGE_STATUS_LABELS,
  formatPointageAmount,
  pointageStatusVariant,
  parcelleLabel,
} from "../lib/pointages";
import type { ActivitySubActivity, Worker } from "../lib/referentials";
import { formatDate } from "../lib/referentials";
import PageHeader, { LoadMoreButton } from "../components/shared/PageHeader";
import PointageDetailDrawer from "../components/pointages/PointageDetailDrawer";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { IconButton, RowActions } from "../components/ui/IconButton";
import { Input } from "../components/ui/input";
import { EmptyState } from "../components/ui/EmptyState";
import { TableRowsSkeleton } from "../components/ui/skeleton";
import { Checkbox } from "../components/ui/checkbox";
import { useRowSelection } from "../components/ui/data-table/useRowSelection";
import { useServerSort } from "../components/ui/data-table/useServerSort";
import { SortableHead } from "../components/ui/data-table/SortableHead";
import { BulkActionBar } from "../components/ui/data-table/BulkActionBar";
import { exportToExcel } from "../components/ui/data-table/exportToExcel";
import { fetchAllCursorPages } from "../components/ui/data-table/fetchAllPages";
import { toast } from "../hooks/use-toast";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../components/ui/table";
import { TableQueryError } from "../components/ui/QueryError";

export default function PointagesPage() {
  const can = useCan();
  const canSeeAmounts = can("pointage:voir_montants");
  const columnCount = canSeeAmounts ? 10 : 9;
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [siteId] = useSiteScope();
  const [statusFilter, setStatusFilter] = useState<PointageStatus | "">("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selected, setSelected] = useState<Pointage | null>(null);

  useEffect(() => {
    const state = location.state as { openPointage?: Pointage } | null;
    if (!state?.openPointage) return;
    setSelected(state.openPointage);
    navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  const { data: subActivities = [] } = useQuery({
    queryKey: ["sub-activities", "all"],
    queryFn: () =>
      fetchAllCursorPages<ActivitySubActivity>((cursor) =>
        api
          .get<{ data: ActivitySubActivity[]; nextCursor: string | null; hasMore: boolean }>(
            "/sub-activities",
            { params: { cursor, take: 100 } },
          )
          .then((r) => r.data),
      ),
  });

  const { sortKey, sortDir, toggleSort } = useServerSort(null);
  const [bulkRejectReason, setBulkRejectReason] = useState("");

  const pointagesQuery = useInfiniteQuery({
    queryKey: ["pointages", siteId, statusFilter, dateFrom, dateTo, sortKey, sortDir],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api
        .get<{ data: Pointage[]; nextCursor: string | null; hasMore: boolean }>("/pointages", {
          params: {
            status: statusFilter || undefined,
            siteId: siteId || undefined,
            dateFrom: dateFrom || undefined,
            dateTo: dateTo || undefined,
            cursor: pageParam,
            orderBy: sortKey ?? undefined,
            dir: sortKey ? sortDir : undefined,
          },
        })
        .then((r) => r.data),
    getNextPageParam: (last) => (last.hasMore ? (last.nextCursor ?? undefined) : undefined),
    // Pas de websocket/push : on repolle pour refléter vite les rejets corrigés/renvoyés par le CDE.
    refetchInterval: 15000,
  });

  const pointages = useMemo(
    () => pointagesQuery.data?.pages.flatMap((page) => page.data) ?? [],
    [pointagesQuery.data],
  );

  const selection = useRowSelection(pointages.map((p) => p.id));
  const { clear: clearSelection } = selection;

  // Une sélection faite sous un filtre ne doit pas survivre à son changement : sinon une
  // action en masse peut porter sur des lignes qui ne sont plus affichées à l'écran.
  useEffect(() => {
    clearSelection();
  }, [statusFilter, dateFrom, dateTo, siteId, clearSelection]);

  function bulkErrorToast(title: string) {
    return (err: unknown) => {
      const message = isAxiosError(err) ? err.response?.data?.message : undefined;
      toast({
        title,
        description: typeof message === "string" ? message : "Erreur inattendue",
        variant: "destructive",
      });
    };
  }

  function invalidateAfterBulk(res: {
    data: { results: Array<{ id: string; status: string; error?: string }> };
  }) {
    void queryClient.invalidateQueries({ queryKey: ["pointages"] });
    const failed = res.data.results.filter((r) => r.status === "error");
    selection.clear();
    toast({
      title: failed.length
        ? `${res.data.results.length - failed.length} traité(s), ${failed.length} échec(s)`
        : "Pointages mis à jour",
      description: failed[0]?.error,
      variant: failed.length ? "destructive" : undefined,
    });
  }

  const bulkValidateMutation = useMutation({
    mutationFn: () =>
      api.post<{ results: Array<{ id: string; status: string; error?: string }> }>(
        "/pointages/bulk-validate",
        { ids: [...selection.selectedIds] },
      ),
    onSuccess: invalidateAfterBulk,
    onError: bulkErrorToast("Échec de la validation"),
  });

  const bulkRejectMutation = useMutation({
    mutationFn: () =>
      api.post<{ results: Array<{ id: string; status: string; error?: string }> }>(
        "/pointages/bulk-reject",
        { ids: [...selection.selectedIds], rejectionReason: bulkRejectReason.trim() },
      ),
    onSuccess: (res) => {
      setBulkRejectReason("");
      invalidateAfterBulk(res);
    },
    onError: bulkErrorToast("Échec du rejet"),
  });

  const [exporting, setExporting] = useState(false);

  async function handleExport() {
    setExporting(true);
    try {
      const rows =
        selection.selectedCount > 0
          ? pointages.filter((p) => selection.isSelected(p.id))
          : await fetchAllCursorPages<Pointage>((cursor) =>
              api
                .get<{ data: Pointage[]; nextCursor: string | null; hasMore: boolean }>(
                  "/pointages",
                  {
                    params: {
                      status: statusFilter || undefined,
                      siteId: siteId || undefined,
                      dateFrom: dateFrom || undefined,
                      dateTo: dateTo || undefined,
                      cursor,
                    },
                  },
                )
                .then((r) => r.data),
            );
      await exportToExcel(
        rows,
        [
          { header: "Date", accessor: (p) => formatDate(p.date) },
          { header: "MOC", accessor: (p) => workerLabel(p.workerId) },
          { header: "Activité", accessor: (p) => activityLabel(p.subActivityId) },
          { header: "Zone / parcelle", accessor: (p) => parcelleLabel(p.parcelle) },
          { header: "Quantité", accessor: (p) => Number(p.quantity) },
          ...(canSeeAmounts
            ? [{ header: "Montant (Ar)", accessor: (p: Pointage) => Number(p.amount) }]
            : []),
          { header: "Statut", accessor: (p) => POINTAGE_STATUS_LABELS[p.status] },
        ],
        "pointages",
      );
    } finally {
      setExporting(false);
    }
  }

  const workersMap = useMemo(() => {
    const map = new Map<string, Worker>();
    pointages.forEach((p) => {
      if (p.worker) map.set(p.workerId, p.worker);
    });
    return map;
  }, [pointages]);

  const subActivitiesMap = useMemo(() => {
    const map = new Map<string, ActivitySubActivity>();
    subActivities.forEach((subActivity) => map.set(subActivity.id, subActivity));
    return map;
  }, [subActivities]);

  const selectedIndex = selected ? pointages.findIndex((p) => p.id === selected.id) : -1;
  const hasPrev = selectedIndex > 0;
  const hasNext = selectedIndex >= 0 && selectedIndex < pointages.length - 1;

  function navigateSelected(direction: "prev" | "next") {
    if (selectedIndex < 0) return;
    const nextIndex = direction === "prev" ? selectedIndex - 1 : selectedIndex + 1;
    const next = pointages[nextIndex];
    if (next) setSelected(next);
  }

  const selectedWorker = selected
    ? (workersMap.get(selected.workerId) ?? selected.worker ?? null)
    : null;
  const selectedSubActivity = selected
    ? (subActivitiesMap.get(selected.subActivityId) ?? null)
    : null;

  function workerLabel(workerId: string): string {
    const worker = workersMap.get(workerId);
    return worker ? `${worker.firstName} ${worker.lastName}` : workerId.slice(0, 8);
  }

  function activityLabel(subActivityId: string): string {
    return subActivitiesMap.get(subActivityId)?.label ?? subActivityId.slice(0, 8);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Pointages"
        description={
          <>
            <span className="alterra-num font-semibold text-zinc-900">{pointages.length}</span>{" "}
            pointage(s) affiché(s)
            {canSeeAmounts && (
              <>
                {" · "}
                <span className="alterra-num font-semibold text-zinc-900">
                  {formatPointageAmount(
                    pointages.reduce((sum, row) => sum + Number(row.amount), 0),
                  )}
                </span>
              </>
            )}
          </>
        }
        action={
          <IconButton
            icon={Download}
            label="Exporter"
            loading={exporting}
            onClick={() => void handleExport()}
          />
        }
      />

      <div className="flex flex-wrap items-end gap-3">
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filtrer par statut"
        >
          {(
            [["", "Tous"], ...Object.entries(POINTAGE_STATUS_LABELS)] as Array<
              [PointageStatus | "", string]
            >
          ).map(([value, label]) => (
            <button
              key={value || "all"}
              type="button"
              aria-pressed={statusFilter === value}
              onClick={() => setStatusFilter(value)}
              className={cn(
                "alterra-focus rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                statusFilter === value
                  ? "border-zinc-900 bg-zinc-900 text-white"
                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted">Du</span>
          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-40"
            aria-label="Date début"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted">Au</span>
          <Input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-40"
            aria-label="Date fin"
          />
        </label>
        {(statusFilter || dateFrom || dateTo) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setStatusFilter("");
              setDateFrom("");
              setDateTo("");
            }}
          >
            <RotateCcw className="h-4 w-4 shrink-0" aria-hidden />
            Réinitialiser
          </Button>
        )}
      </div>

      <BulkActionBar count={selection.selectedCount} onClear={selection.clear}>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={bulkValidateMutation.isPending}
          onClick={() => bulkValidateMutation.mutate()}
        >
          <Check className="h-3.5 w-3.5" aria-hidden />
          Valider
        </Button>
        <Input
          placeholder="Motif de rejet"
          value={bulkRejectReason}
          onChange={(e) => setBulkRejectReason(e.target.value)}
          className="h-8 w-48 text-xs"
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={bulkRejectMutation.isPending || bulkRejectReason.trim().length < 3}
          onClick={() => bulkRejectMutation.mutate()}
        >
          <XIcon className="h-3.5 w-3.5" aria-hidden />
          Rejeter
        </Button>
      </BulkActionBar>

      <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-xs">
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
              <TableHead className="w-12" />
              <SortableHead
                sortKey="date"
                label="Date"
                currentKey={sortKey}
                currentDir={sortDir}
                onSort={toggleSort}
              />
              <SortableHead
                sortKey="workerName"
                label="MOC"
                currentKey={sortKey}
                currentDir={sortDir}
                onSort={toggleSort}
              />
              <SortableHead
                sortKey="activityLabel"
                label="Activité"
                currentKey={sortKey}
                currentDir={sortDir}
                onSort={toggleSort}
              />
              <SortableHead
                sortKey="quantity"
                label="Qté"
                numeric
                currentKey={sortKey}
                currentDir={sortDir}
                onSort={toggleSort}
              />
              {canSeeAmounts && (
                <SortableHead
                  sortKey="amount"
                  label="Montant"
                  numeric
                  currentKey={sortKey}
                  currentDir={sortDir}
                  onSort={toggleSort}
                />
              )}
              <TableHead>Bio</TableHead>
              <SortableHead
                sortKey="status"
                label="Statut"
                currentKey={sortKey}
                currentDir={sortDir}
                onSort={toggleSort}
              />
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {pointagesQuery.isLoading && <TableRowsSkeleton rows={8} cols={columnCount} />}
            {pointagesQuery.isError && (
              <TableQueryError
                colSpan={columnCount}
                what="les pointages"
                onRetry={() => void pointagesQuery.refetch()}
              />
            )}
            {!pointagesQuery.isLoading &&
              pointages.map((pointage) => (
                <TableRow
                  key={pointage.id}
                  data-state={selection.isSelected(pointage.id) ? "selected" : undefined}
                  className={cn(
                    "cursor-pointer",
                    selected?.id === pointage.id &&
                      "bg-brand-tint/50 ring-1 ring-inset ring-brand/50",
                  )}
                  onClick={() => setSelected(pointage)}
                >
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={selection.isSelected(pointage.id)}
                      onChange={() => selection.toggle(pointage.id)}
                      aria-label="Sélectionner ce pointage"
                    />
                  </TableCell>
                  <TableCell>
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded border ${
                        pointage.photoKey
                          ? "border-emerald-200 bg-emerald-50"
                          : "border-zinc-200 bg-zinc-50"
                      }`}
                      title={pointage.photoKey ? "Photo disponible" : "Sans photo"}
                    >
                      <Camera
                        className={`h-3.5 w-3.5 ${
                          pointage.photoKey ? "text-emerald-700" : "text-zinc-400"
                        }`}
                      />
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono tabular-nums text-zinc-600">
                    {formatDate(pointage.date)}
                  </TableCell>
                  <TableCell className="font-medium text-zinc-900">
                    {workerLabel(pointage.workerId)}
                  </TableCell>
                  <TableCell className="text-zinc-600">
                    {activityLabel(pointage.subActivityId)}
                    {pointage.parcelle && (
                      <span className="block text-xs text-zinc-500">
                        {parcelleLabel(pointage.parcelle)}
                      </span>
                    )}
                  </TableCell>
                  <TableCell numeric>{pointage.quantity}</TableCell>
                  {canSeeAmounts && (
                    <TableCell numeric className="font-medium text-zinc-900">
                      {formatPointageAmount(pointage.amount)}
                    </TableCell>
                  )}
                  <TableCell>
                    {pointage.bioCheck ? (
                      <Badge variant={pointage.bioCheck.result === "OK" ? "success" : "warning"}>
                        {pointage.bioCheck.result}
                      </Badge>
                    ) : (
                      <span className="text-xs text-zinc-400">-</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={pointageStatusVariant(pointage.status)}>
                      {POINTAGE_STATUS_LABELS[pointage.status]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <RowActions>
                      <IconButton
                        icon={Eye}
                        label="Voir le détail"
                        variant="brand"
                        onClick={() => setSelected(pointage)}
                      />
                    </RowActions>
                  </TableCell>
                </TableRow>
              ))}
            {!pointagesQuery.isLoading && !pointagesQuery.isError && pointages.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={columnCount} className="p-0">
                  <EmptyState
                    icon={ClipboardList}
                    title="Aucun pointage pour ces filtres"
                    hint="Élargissez la période ou réinitialisez les filtres pour retrouver des saisies terrain."
                  />
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <LoadMoreButton
        hasMore={!!pointagesQuery.hasNextPage}
        loading={pointagesQuery.isFetchingNextPage}
        onClick={() => void pointagesQuery.fetchNextPage()}
      />

      <PointageDetailDrawer
        pointage={selected}
        worker={selectedWorker}
        subActivity={selectedSubActivity}
        subActivities={subActivities}
        open={!!selected}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        onUpdated={() => void queryClient.invalidateQueries({ queryKey: ["pointages"] })}
        onNavigate={navigateSelected}
        hasPrev={hasPrev}
        hasNext={hasNext}
      />
    </div>
  );
}
