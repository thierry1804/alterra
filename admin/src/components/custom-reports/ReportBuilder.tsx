import { Plus, Trash2 } from "lucide-react";
import {
  PERIOD_LABELS,
  VISUAL_LABELS,
  commonDimensions,
  emptyBlock,
  type Catalog,
  type Filters,
  type Operator,
  type PeriodKind,
  type ReportBlock,
  type ReportDefinition,
  type Visual,
} from "../../lib/custom-reports";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Select } from "../ui/select";

const STATUS: Array<[string, string]> = [
  ["PENDING", "En attente"],
  ["NEEDS_CLARIFICATION", "Précision demandée"],
  ["VALIDATED", "Validé"],
  ["REJECTED", "Rejeté"],
];
const OPERATOR_LABELS: Record<Operator, string> = { "/": "÷", "*": "×", "+": "+", "-": "−" };

function Choice({
  id,
  label,
  value,
  options,
  empty,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: Array<[string, string]>;
  empty?: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Select id={id} className="w-full" value={value} onChange={(e) => onChange(e.target.value)}>
        {empty !== undefined && <option value="">{empty}</option>}
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </Select>
    </div>
  );
}

function BlockEditor({
  catalog,
  block,
  index,
  onChange,
  onRemove,
}: {
  catalog: Catalog;
  block: ReportBlock;
  index: number;
  onChange: (block: ReportBlock) => void;
  onRemove?: () => void;
}) {
  const all = catalog.sources.flatMap((source) => source.measures);
  const labelOf = (key: string) => all.find((measure) => measure.key === key)?.label ?? key;
  const dimensions = commonDimensions(catalog, block.measures);
  const options = dimensions.map((key): [string, string] => [key, catalog.dimensions[key]]);

  // Changer de mesures peut rendre un regroupement impossible : on le retire.
  const setMeasures = (measures: string[]) => {
    const allowed = commonDimensions(catalog, measures);
    onChange({
      ...block,
      measures,
      rows: block.rows.filter((row) => allowed.includes(row)),
      column: block.column && allowed.includes(block.column) ? block.column : null,
      calculations: block.calculations.filter(
        (c) => measures.includes(c.left) && measures.includes(c.right),
      ),
    });
  };
  const setRow = (position: number, value: string) => {
    const rows = [...block.rows];
    if (value) rows[position] = value;
    else rows.splice(position, 1);
    onChange({ ...block, rows: [...new Set(rows)] });
  };

  return (
    <fieldset className="min-w-0 space-y-3 rounded-lg border border-zinc-200 bg-white p-3">
      <legend className="px-1 text-sm font-semibold text-zinc-900">Bloc {index + 1}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor={`title-${index}`}>Titre</Label>
          <Input
            id={`title-${index}`}
            value={block.title}
            maxLength={80}
            onChange={(e) => onChange({ ...block, title: e.target.value })}
          />
        </div>
        <Choice
          id={`visual-${index}`}
          label="Affichage"
          value={block.visual}
          options={Object.entries(VISUAL_LABELS)}
          onChange={(visual) => onChange({ ...block, visual: visual as Visual })}
        />
      </div>

      <div className="space-y-1">
        <p className="text-sm font-medium text-zinc-900">Mesures (6 au plus)</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {catalog.sources.map((source) => (
            <div key={source.key}>
              <p className="text-xs font-medium text-muted">{source.label}</p>
              {source.measures.map((measure) => {
                const checked = block.measures.includes(measure.key);
                return (
                  <label key={measure.key} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={checked}
                      disabled={
                        (checked && block.measures.length === 1) ||
                        (!checked && block.measures.length >= 6)
                      }
                      onChange={(e) =>
                        setMeasures(
                          e.target.checked
                            ? [...block.measures, measure.key]
                            : block.measures.filter((key) => key !== measure.key),
                        )
                      }
                    />
                    {measure.label}
                  </label>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {block.visual !== "KPI" && (
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2].map(
            (position) =>
              position <= block.rows.length && (
                <Choice
                  key={position}
                  id={`row-${index}-${position}`}
                  label={position === 0 ? "Regrouper par" : "Puis par"}
                  value={block.rows[position] ?? ""}
                  empty="—"
                  options={options}
                  onChange={(value) => setRow(position, value)}
                />
              ),
          )}
          {block.visual === "TABLE" && (
            <Choice
              id={`column-${index}`}
              label="En colonnes (tableau croisé)"
              value={block.column ?? ""}
              empty="—"
              options={options.filter(([key]) => !block.rows.includes(key))}
              onChange={(column) => onChange({ ...block, column: column || null })}
            />
          )}
        </div>
      )}

      {block.measures.length > 1 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-zinc-900">Calculs entre mesures</p>
          {block.calculations.map((calculation, i) => {
            const patch = (change: Partial<typeof calculation>) =>
              onChange({
                ...block,
                calculations: block.calculations.map((c, j) => (j === i ? { ...c, ...change } : c)),
              });
            const choices = block.measures.map((key): [string, string] => [key, labelOf(key)]);
            return (
              <div key={i} className="flex flex-wrap items-end gap-2 [&>select]:max-w-full">
                <Input
                  aria-label="Nom du calcul"
                  className="w-44"
                  value={calculation.label}
                  maxLength={60}
                  onChange={(e) => patch({ label: e.target.value })}
                />
                <Select
                  aria-label="Première mesure"
                  value={calculation.left}
                  onChange={(e) => patch({ left: e.target.value })}
                >
                  {choices.map(([key, text]) => (
                    <option key={key} value={key}>
                      {text}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="Opération"
                  value={calculation.operator}
                  onChange={(e) => patch({ operator: e.target.value as Operator })}
                >
                  {Object.entries(OPERATOR_LABELS).map(([key, text]) => (
                    <option key={key} value={key}>
                      {text}
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="Seconde mesure"
                  value={calculation.right}
                  onChange={(e) => patch({ right: e.target.value })}
                >
                  {choices.map(([key, text]) => (
                    <option key={key} value={key}>
                      {text}
                    </option>
                  ))}
                </Select>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Retirer le calcul"
                  onClick={() =>
                    onChange({
                      ...block,
                      calculations: block.calculations.filter((_, j) => j !== i),
                    })
                  }
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </Button>
              </div>
            );
          })}
          {block.calculations.length < 4 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                onChange({
                  ...block,
                  calculations: [
                    ...block.calculations,
                    {
                      label: "Calcul",
                      left: block.measures[0],
                      operator: "/",
                      right: block.measures[1],
                    },
                  ],
                })
              }
            >
              <Plus className="h-3.5 w-3.5" aria-hidden /> Ajouter un calcul
            </Button>
          )}
        </div>
      )}

      {onRemove && (
        <Button type="button" size="sm" variant="outline" onClick={onRemove}>
          <Trash2 className="h-3.5 w-3.5" aria-hidden /> Retirer le bloc
        </Button>
      )}
    </fieldset>
  );
}

/** Composition d'un rapport : période, filtres et blocs. */
export default function ReportBuilder({
  catalog,
  definition,
  onChange,
}: {
  catalog: Catalog;
  definition: ReportDefinition;
  onChange: (definition: ReportDefinition) => void;
}) {
  const { period, filters, blocks } = definition;
  const setFilter = (key: keyof Filters, value: string) => {
    const next = { ...filters, [key]: value || undefined };
    onChange({ ...definition, filters: next });
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 rounded-lg border border-zinc-200 bg-white p-3 sm:grid-cols-2">
        <Choice
          id="period"
          label="Période"
          value={period.kind}
          options={Object.entries(PERIOD_LABELS)}
          onChange={(kind) =>
            onChange({ ...definition, period: { ...period, kind: kind as PeriodKind } })
          }
        />
        {period.kind === "FIXED" && (
          <div className="flex gap-2">
            {(["from", "to"] as const).map((bound) => (
              <div key={bound} className="space-y-1">
                <Label htmlFor={`period-${bound}`}>{bound === "from" ? "Du" : "Au"}</Label>
                <Input
                  id={`period-${bound}`}
                  type="date"
                  value={period[bound] ?? ""}
                  onChange={(e) =>
                    onChange({
                      ...definition,
                      period: { ...period, [bound]: e.target.value || undefined },
                    })
                  }
                />
              </div>
            ))}
          </div>
        )}
        <Choice
          id="f-site"
          label="Site"
          empty="Tous"
          value={filters.siteId ?? ""}
          options={catalog.filters.sites.map((s) => [s.id, s.name])}
          onChange={(value) => setFilter("siteId", value)}
        />
        <Choice
          id="f-team"
          label="Équipe"
          empty="Toutes"
          value={filters.teamId ?? ""}
          options={catalog.filters.teams
            .filter((t) => !filters.siteId || t.siteId === filters.siteId)
            .map((t) => [t.id, t.name])}
          onChange={(value) => setFilter("teamId", value)}
        />
        <Choice
          id="f-category"
          label="Famille d'activité"
          empty="Toutes"
          value={filters.categoryId ?? ""}
          options={catalog.filters.categories.map((c) => [c.id, c.label])}
          onChange={(value) => setFilter("categoryId", value)}
        />
        <Choice
          id="f-activity"
          label="Activité"
          empty="Toutes"
          value={filters.subActivityId ?? ""}
          options={catalog.filters.activities
            .filter((a) => !filters.categoryId || a.categoryId === filters.categoryId)
            .map((a) => [a.id, a.label])}
          onChange={(value) => setFilter("subActivityId", value)}
        />
        <Choice
          id="f-status"
          label="État du pointage"
          empty="Tous"
          value={filters.pointageStatus ?? ""}
          options={STATUS}
          onChange={(value) => setFilter("pointageStatus", value)}
        />
      </div>

      {blocks.map((block, index) => (
        <BlockEditor
          key={index}
          catalog={catalog}
          block={block}
          index={index}
          onChange={(next) =>
            onChange({ ...definition, blocks: blocks.map((b, i) => (i === index ? next : b)) })
          }
          onRemove={
            blocks.length > 1
              ? () => onChange({ ...definition, blocks: blocks.filter((_, i) => i !== index) })
              : undefined
          }
        />
      ))}
      {blocks.length < 6 && (
        <Button
          type="button"
          variant="outline"
          onClick={() => onChange({ ...definition, blocks: [...blocks, emptyBlock()] })}
        >
          <Plus className="h-4 w-4" aria-hidden /> Ajouter un bloc
        </Button>
      )}
    </div>
  );
}
