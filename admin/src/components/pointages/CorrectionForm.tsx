import { Save, X } from "lucide-react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { isAxiosError } from "axios";
import { api } from "../../lib/api";
import type { Pointage } from "../../lib/pointages";
import type { ActivitySubActivity } from "../../lib/referentials";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { toast } from "../../hooks/use-toast";

interface CorrectionFormProps {
  pointage: Pointage;
  subActivities: ActivitySubActivity[];
  /** Site du travailleur : seules ses parcelles sont proposées. */
  siteId?: string | null;
  onSuccess: () => void;
  onCancel: () => void;
}

interface ParcelleOption {
  id: string;
  name: string;
  code: string | null;
  kind: "PARCELLE" | "PEPINIERE";
  zone: { name: string };
}

export default function CorrectionForm({
  pointage,
  subActivities,
  siteId,
  onSuccess,
  onCancel,
}: CorrectionFormProps) {
  const [quantity, setQuantity] = useState(pointage.quantity);
  const [subActivityId, setSubActivityId] = useState(pointage.subActivityId);
  const [date, setDate] = useState(pointage.date.slice(0, 10));
  const [correctionReason, setCorrectionReason] = useState("");
  const [parcelleId, setParcelleId] = useState(pointage.parcelle?.id ?? "");
  const { data: parcelles = [] } = useQuery({
    queryKey: ["parcels", siteId],
    queryFn: () =>
      api
        .get<{ data: ParcelleOption[] }>("/parcels", { params: { siteId } })
        .then((r) => r.data.data),
    enabled: !!siteId,
  });
  // Un site qui a des parcelles en exige une à la correction d'un pointage rejeté.
  const parcelleRequired = parcelles.length > 0 && pointage.status === "REJECTED";

  const mutation = useMutation({
    mutationFn: () =>
      api.patch(`/pointages/${pointage.id}`, {
        quantity: Number(quantity),
        subActivityId,
        date,
        parcelleId: parcelleId || undefined,
        correctionReason: correctionReason.trim(),
      }),
    onSuccess: () => {
      toast({ title: "Pointage corrigé" });
      onSuccess();
    },
    onError: (err) => {
      const message = isAxiosError(err) ? err.response?.data?.message : "Erreur";
      toast({ title: "Correction échouée", description: String(message), variant: "destructive" });
    },
  });

  return (
    <form
      className="space-y-4 rounded-md border border-zinc-200 bg-zinc-50 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate();
      }}
    >
      <p className="text-sm font-medium text-zinc-900">Correction admin</p>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="corr-qty">Quantité</Label>
          <Input
            id="corr-qty"
            type="number"
            min="0.01"
            step="0.01"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="corr-date">Date</Label>
          <Input
            id="corr-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="corr-activity">Activité</Label>
        <select
          id="corr-activity"
          className="flex h-8 w-full rounded-md border border-zinc-300 bg-white px-2.5 text-sm"
          value={subActivityId}
          onChange={(e) => setSubActivityId(e.target.value)}
        >
          {subActivities.map((subActivity) => (
            <option key={subActivity.id} value={subActivity.id}>
              {subActivity.label} ({subActivity.unit?.label})
            </option>
          ))}
        </select>
      </div>
      {parcelles.length > 0 && (
        <div className="space-y-2">
          <Label htmlFor="corr-parcelle">Zone et parcelle</Label>
          <select
            id="corr-parcelle"
            className="flex h-8 w-full rounded-md border border-zinc-300 bg-white px-2.5 text-sm"
            value={parcelleId}
            onChange={(e) => setParcelleId(e.target.value)}
            required={parcelleRequired}
          >
            <option value="">Choisir…</option>
            {parcelles.map((parcelle) => (
              <option key={parcelle.id} value={parcelle.id}>
                {parcelle.zone.name} · {parcelle.kind === "PEPINIERE" ? "Pépinière" : "Parcelle"}{" "}
                {parcelle.code ?? parcelle.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor="corr-reason">Motif (min. 10 caractères)</Label>
        <textarea
          id="corr-reason"
          className="min-h-20 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm"
          value={correctionReason}
          onChange={(e) => setCorrectionReason(e.target.value)}
          required
          minLength={10}
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          <X className="h-4 w-4 shrink-0" aria-hidden />
          Annuler
        </Button>
        <Button type="submit" disabled={mutation.isPending || correctionReason.trim().length < 10}>
          <Save className="h-4 w-4 shrink-0" aria-hidden />
          Enregistrer la correction
        </Button>
      </div>
    </form>
  );
}
