import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { isAxiosError } from "axios";
import { useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import FilterChips from "../components/ui/FilterChips";
import { useSiteScope } from "../lib/site-scope";
import type { AppUser, Site } from "../lib/referentials";
import { formatDate } from "../lib/referentials";
import { accessApi } from "../lib/access";
import PageHeader, { LoadMoreButton } from "../components/shared/PageHeader";
import {
  Pencil,
  KeyRound,
  UserX,
  UserCheck,
  Download,
  Eye,
  EyeOff,
  RefreshCw,
  Copy,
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
import { useServerSort } from "../components/ui/data-table/useServerSort";
import { SortableHead } from "../components/ui/data-table/SortableHead";
import { BulkActionBar } from "../components/ui/data-table/BulkActionBar";
import { exportToExcel } from "../components/ui/data-table/exportToExcel";
import { fetchAllCursorPages } from "../components/ui/data-table/fetchAllPages";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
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

interface UserForm {
  email: string;
  firstName: string;
  lastName: string;
  roleId: string;
  siteId: string;
  password: string;
}

const emptyForm: UserForm = {
  email: "",
  firstName: "",
  lastName: "",
  roleId: "",
  siteId: "",
  password: "",
};

/** Même alphabet que generateTempPassword côté backend (pas de caractères ambigus type 0/O/l/1). */
function generateClientPassword(length = 12): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export default function UsersPage() {
  const queryClient = useQueryClient();
  const { confirm, dialog } = useConfirm();
  const [search, setSearch] = useState("");
  const [searchParams] = useSearchParams();
  const [roleFilter, setRoleFilter] = useState(searchParams.get("roleId") ?? "");
  const [siteFilter] = useSiteScope();
  const [statusFilter, setStatusFilter] = useState<"" | "true" | "false">("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<AppUser | null>(null);
  const [form, setForm] = useState<UserForm>(emptyForm);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const { data: sites = [] } = useQuery({
    queryKey: ["sites"],
    queryFn: () => api.get<{ data: Site[] }>("/sites").then((r) => r.data.data),
  });

  const { data: roleOptions = [] } = useQuery({
    queryKey: ["access", "role-options"],
    queryFn: accessApi.roleOptions,
  });

  const { sortKey, sortDir, toggleSort } = useServerSort("lastName");

  const usersQuery = useInfiniteQuery({
    queryKey: ["users", search, roleFilter, siteFilter, statusFilter, sortKey, sortDir],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api
        .get<{ data: AppUser[]; nextCursor: string | null; hasMore: boolean }>("/users", {
          params: {
            q: search || undefined,
            roleId: roleFilter || undefined,
            siteId: siteFilter || undefined,
            active: statusFilter || undefined,
            cursor: pageParam,
            take: 50,
            orderBy: sortKey ?? undefined,
            dir: sortKey ? sortDir : undefined,
          },
        })
        .then((r) => r.data),
    getNextPageParam: (last) => (last.hasMore ? (last.nextCursor ?? undefined) : undefined),
  });

  const users = useMemo(
    () => usersQuery.data?.pages.flatMap((page) => page.data) ?? [],
    [usersQuery.data],
  );

  const selection = useRowSelection(users.map((u) => u.id));

  const bulkDeactivateMutation = useMutation({
    mutationFn: () =>
      api.post<{ results: Array<{ id: string; status: string; error?: string }> }>(
        "/users/bulk-deactivate",
        { ids: [...selection.selectedIds] },
      ),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      const failed = res.data.results.filter((r) => r.status === "error");
      selection.clear();
      toast({
        title: failed.length
          ? `${res.data.results.length - failed.length} désactivé(s), ${failed.length} échec(s)`
          : "Utilisateurs désactivés",
        description: failed[0]?.error,
        variant: failed.length ? "destructive" : undefined,
      });
    },
  });

  const [exporting, setExporting] = useState(false);

  async function handleExport() {
    setExporting(true);
    try {
      const rows =
        selection.selectedCount > 0
          ? users.filter((u) => selection.isSelected(u.id))
          : await fetchAllCursorPages<AppUser>((cursor) =>
              api
                .get<{ data: AppUser[]; nextCursor: string | null; hasMore: boolean }>("/users", {
                  params: {
                    q: search || undefined,
                    roleId: roleFilter || undefined,
                    siteId: siteFilter || undefined,
                    active: statusFilter || undefined,
                    cursor,
                    take: 100,
                  },
                })
                .then((r) => r.data),
            );
      await exportToExcel(
        rows,
        [
          { header: "Prénom", accessor: (u) => u.firstName },
          { header: "Nom", accessor: (u) => u.lastName },
          { header: "Email", accessor: (u) => u.email ?? "" },
          { header: "Rôle", accessor: (u) => u.roleName },
          { header: "Site", accessor: (u) => siteName(u.siteId) },
          {
            header: "Dernière connexion",
            accessor: (u) => (u.lastLoginAt ? formatDate(u.lastLoginAt) : ""),
          },
          { header: "Statut", accessor: (u) => (u.active ? "Actif" : "Inactif") },
        ],
        "utilisateurs",
      );
    } finally {
      setExporting(false);
    }
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        email: form.email.trim() || undefined,
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        roleId: form.roleId,
        siteId: form.siteId || null,
        password: form.password.trim() || undefined,
      };
      if (editing) {
        return api.patch<AppUser>(`/users/${editing.id}`, {
          firstName: payload.firstName,
          lastName: payload.lastName,
          roleId: payload.roleId,
          siteId: payload.siteId,
          email: payload.email ?? null,
        });
      }
      return api.post<{ user: AppUser; temporaryPassword?: string }>("/users", payload);
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      setDialogOpen(false);
      if ("temporaryPassword" in res.data && res.data.temporaryPassword) {
        setTempPassword(res.data.temporaryPassword);
      }
      toast({ title: editing ? "Utilisateur mis à jour" : "Utilisateur créé" });
    },
    onError: (err) => {
      const message = isAxiosError(err) ? err.response?.data?.message : "Erreur";
      toast({ title: "Échec", description: String(message), variant: "destructive" });
    },
  });

  const resetPasswordMutation = useMutation({
    mutationFn: (user: AppUser) =>
      api.post<{ temporaryPassword?: string }>(`/users/${user.id}/reset-password`, {}),
    onSuccess: (res) => {
      setTempPassword(res.data.temporaryPassword ?? "Mot de passe défini");
      toast({ title: "Mot de passe réinitialisé" });
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: (user: AppUser) => api.post(`/users/${user.id}/deactivate`),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      toast({ title: "Utilisateur désactivé" });
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: (user: AppUser) => api.patch(`/users/${user.id}`, { active: true }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      toast({ title: "Utilisateur réactivé" });
    },
    onError: (err) => {
      const message = isAxiosError(err) ? err.response?.data?.message : "Erreur";
      toast({
        title: "Réactivation échouée",
        description: String(message),
        variant: "destructive",
      });
    },
  });

  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm, roleId: roleOptions[0]?.id ?? "", siteId: sites[0]?.id ?? "" });
    setShowPassword(false);
    setDialogOpen(true);
  }

  function openEdit(user: AppUser) {
    setEditing(user);
    setForm({
      email: user.email ?? "",
      firstName: user.firstName,
      lastName: user.lastName,
      roleId: user.roleId,
      siteId: user.siteId ?? "",
      password: "",
    });
    setDialogOpen(true);
  }

  const siteName = (siteId: string | null) =>
    siteId ? (sites.find((s) => s.id === siteId)?.shortCode ?? "-") : "-";

  return (
    <div className="space-y-4">
      <PageHeader
        title="Utilisateurs"
        description="Comptes et rôles d'accès."
        action={
          <div className="flex items-center gap-2">
            <IconButton
              icon={Download}
              label="Exporter"
              loading={exporting}
              onClick={() => void handleExport()}
            />
            <Button type="button" onClick={openCreate}>
              <Plus className="h-4 w-4 shrink-0" aria-hidden />
              Nouvel utilisateur
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap gap-3">
        <Input
          placeholder="Rechercher (nom, email…)"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
        <FilterChips
          label="Rôle"
          value={roleFilter}
          onChange={setRoleFilter}
          options={[
            { value: "", label: "Tous" },
            ...roleOptions.map((role) => ({ value: role.id, label: role.name })),
          ]}
        />
        <FilterChips
          label="Statut"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: "", label: "Tous statuts" },
            { value: "true", label: "Actifs" },
            { value: "false", label: "Inactifs" },
          ]}
        />
      </div>

      <BulkActionBar count={selection.selectedCount} onClear={selection.clear}>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={bulkDeactivateMutation.isPending}
          onClick={() =>
            confirm(
              {
                title: `Désactiver ${selection.selectedCount} compte(s) ?`,
                description: "Les personnes concernées sont déconnectées immédiatement.",
                confirmLabel: "Désactiver",
              },
              () => bulkDeactivateMutation.mutate(),
            )
          }
        >
          <UserX className="h-3.5 w-3.5" aria-hidden />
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
                sortKey="lastName"
                label="Nom"
                currentKey={sortKey}
                currentDir={sortDir}
                onSort={toggleSort}
              />
              <SortableHead
                sortKey="email"
                label="Email"
                currentKey={sortKey}
                currentDir={sortDir}
                onSort={toggleSort}
              />
              <SortableHead
                sortKey="role"
                label="Rôle"
                currentKey={sortKey}
                currentDir={sortDir}
                onSort={toggleSort}
              />
              <SortableHead
                sortKey="siteId"
                label="Site"
                currentKey={sortKey}
                currentDir={sortDir}
                onSort={toggleSort}
              />
              <SortableHead
                sortKey="lastLoginAt"
                label="Dernière connexion"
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
              <TableHead className="w-56">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {usersQuery.isLoading && (
              <TableRow>
                <TableCell colSpan={8} className="text-zinc-500">
                  Chargement…
                </TableCell>
              </TableRow>
            )}
            {usersQuery.isError && (
              <TableQueryError
                colSpan={8}
                what="les utilisateurs"
                onRetry={() => void usersQuery.refetch()}
              />
            )}
            {!usersQuery.isLoading &&
              users.map((user) => (
                <TableRow
                  key={user.id}
                  className="cursor-pointer"
                  data-state={selection.isSelected(user.id) ? "selected" : undefined}
                  onClick={() => openEdit(user)}
                >
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={selection.isSelected(user.id)}
                      onChange={() => selection.toggle(user.id)}
                      aria-label={`Sélectionner ${user.firstName} ${user.lastName}`}
                    />
                  </TableCell>
                  <TableCell>
                    {user.firstName} {user.lastName}
                  </TableCell>
                  <TableCell>{user.email ?? "-"}</TableCell>
                  <TableCell>{user.roleName}</TableCell>
                  <TableCell>{siteName(user.siteId)}</TableCell>
                  <TableCell>{formatDate(user.lastLoginAt)}</TableCell>
                  <TableCell>
                    <Badge variant={user.active ? "success" : "danger"}>
                      {user.active ? "Actif" : "Inactif"}
                    </Badge>
                  </TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <RowActions>
                      <IconButton
                        icon={Pencil}
                        label="Modifier"
                        variant="brand"
                        onClick={() => openEdit(user)}
                      />
                      <IconButton
                        icon={KeyRound}
                        label="Réinitialiser le mot de passe"
                        loading={
                          resetPasswordMutation.isPending &&
                          resetPasswordMutation.variables?.id === user.id
                        }
                        onClick={() =>
                          confirm(
                            {
                              title: "Réinitialiser le mot de passe ?",
                              description: `Le mot de passe actuel de ${user.firstName} ${user.lastName} ne fonctionnera plus.`,
                              confirmLabel: "Réinitialiser",
                            },
                            () => resetPasswordMutation.mutate(user),
                          )
                        }
                      />
                      {user.active && (
                        <IconButton
                          icon={UserX}
                          label="Désactiver"
                          variant="destructive"
                          loading={
                            deactivateMutation.isPending &&
                            deactivateMutation.variables?.id === user.id
                          }
                          onClick={() =>
                            confirm(
                              {
                                title: "Désactiver ce compte ?",
                                description: `${user.firstName} ${user.lastName} est déconnecté immédiatement. Le compte pourra être réactivé.`,
                                confirmLabel: "Désactiver",
                              },
                              () => deactivateMutation.mutate(user),
                            )
                          }
                        />
                      )}
                      {!user.active && (
                        <IconButton
                          icon={UserCheck}
                          label="Réactiver"
                          variant="brand"
                          loading={
                            reactivateMutation.isPending &&
                            reactivateMutation.variables?.id === user.id
                          }
                          onClick={() => reactivateMutation.mutate(user)}
                        />
                      )}
                    </RowActions>
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </div>

      <LoadMoreButton
        hasMore={!!usersQuery.hasNextPage}
        loading={usersQuery.isFetchingNextPage}
        onClick={() => void usersQuery.fetchNextPage()}
      />

      <Sheet open={dialogOpen} onOpenChange={setDialogOpen}>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>{editing ? "Modifier l'utilisateur" : "Nouvel utilisateur"}</SheetTitle>
            <SheetDescription>
              Mot de passe laissé vide = génération automatique à la création.
            </SheetDescription>
          </SheetHeader>
          <form
            className="contents"
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
          >
            <SheetBody className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="u-first">Prénom</Label>
                  <Input
                    id="u-first"
                    value={form.firstName}
                    onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="u-last">Nom</Label>
                  <Input
                    id="u-last"
                    value={form.lastName}
                    onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
                    required
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="u-email">Email</Label>
                <Input
                  id="u-email"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="u-role">Rôle</Label>
                  <select
                    id="u-role"
                    className="flex h-8 w-full rounded-md border border-zinc-300 bg-white px-2.5 text-sm"
                    value={form.roleId}
                    onChange={(e) => setForm((f) => ({ ...f, roleId: e.target.value }))}
                  >
                    {roleOptions.map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="u-site">Site</Label>
                  <select
                    id="u-site"
                    className="flex h-8 w-full rounded-md border border-zinc-300 bg-white px-2.5 text-sm"
                    value={form.siteId}
                    onChange={(e) => setForm((f) => ({ ...f, siteId: e.target.value }))}
                  >
                    <option value="">Aucun</option>
                    {sites.map((site) => (
                      <option key={site.id} value={site.id}>
                        {site.shortCode}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {!editing && (
                <div className="space-y-2">
                  <Label htmlFor="u-password">Mot de passe (optionnel)</Label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Input
                        id="u-password"
                        type={showPassword ? "text" : "password"}
                        value={form.password}
                        onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                        className="pr-9"
                      />
                      <button
                        type="button"
                        className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-zinc-500 hover:text-zinc-700"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={
                          showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"
                        }
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden />
                        )}
                      </button>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setForm((f) => ({ ...f, password: generateClientPassword() }));
                        setShowPassword(true);
                      }}
                    >
                      <RefreshCw className="h-4 w-4" aria-hidden />
                      Générer
                    </Button>
                  </div>
                </div>
              )}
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

      <Dialog open={!!tempPassword} onOpenChange={() => setTempPassword(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mot de passe temporaire</DialogTitle>
            <DialogDescription>Communiquez ce mot de passe à l&apos;utilisateur.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="relative">
              <Input
                readOnly
                value={tempPassword ?? ""}
                onFocus={(e) => e.target.select()}
                className="pr-9 font-mono text-sm"
              />
              <button
                type="button"
                className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-zinc-500 hover:text-zinc-700"
                onClick={() => {
                  if (!tempPassword) return;
                  void navigator.clipboard.writeText(tempPassword);
                  toast({ title: "Mot de passe copié" });
                }}
                aria-label="Copier le mot de passe"
              >
                <Copy className="h-4 w-4" aria-hidden />
              </button>
            </div>
            <div className="flex justify-end">
              <Button type="button" onClick={() => setTempPassword(null)}>
                <X className="h-4 w-4 shrink-0" aria-hidden />
                Fermer
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
