import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import {
  END,
  NEXT,
  conditionLabel,
  type Branch,
  type ProcessOverview,
  type ProcessStep,
  type StepRoute,
} from "../../lib/process";
import { Button } from "../ui/button";
import { Label } from "../ui/label";
import { Select } from "../ui/select";

export interface StepRouteEditorProps {
  steps: ProcessStep[];
  step: ProcessStep;
  route: StepRoute;
  choices: Pick<ProcessOverview, "sites" | "categories">;
  editable: boolean;
  onChange: (route: StepRoute) => void;
}

const END_LABEL = "Terminé (éligible au bordereau)";

/** « Après cette étape » : où va le pointage selon son site et son activité. */
export default function StepRouteEditor({
  steps,
  step,
  route,
  choices,
  editable,
  onChange,
}: StepRouteEditorProps) {
  const index = steps.findIndex((entry) => entry.key === step.key);
  const following = steps[index + 1];
  // On ne va que vers l'avant ; une cible passée devant par un déplacement reste visible.
  const targets = (current: string | null) =>
    steps.filter((entry, position) => position > index || entry.key === current);
  const labelOf = (key: string | null) =>
    key === null ? END_LABEL : (steps.find((entry) => entry.key === key)?.label ?? key);

  const patch = (position: number, change: Partial<Branch>) =>
    onChange({
      ...route,
      branches: route.branches.map((branch, i) =>
        i === position ? { ...branch, ...change } : branch,
      ),
    });
  const swap = (position: number, other: number) => {
    const branches = [...route.branches];
    [branches[position], branches[other]] = [branches[other], branches[position]];
    onChange({ ...route, branches });
  };
  const add = () =>
    onChange({
      ...route,
      branches: [...route.branches, { siteId: null, categoryId: null, to: following?.key ?? null }],
    });

  return (
    <section className="space-y-2 border-t border-zinc-200 pt-3" aria-label="Après cette étape">
      <h3 className="text-sm font-semibold text-zinc-900">Après cette étape</h3>
      {route.branches.length > 1 && (
        <p className="text-xs text-muted">
          Les conditions sont lues de haut en bas : la première remplie l'emporte.
        </p>
      )}

      {!editable &&
        route.branches.map((branch, position) => (
          <p key={position} className="text-sm">
            {conditionLabel(branch, choices)} : {labelOf(branch.to)}
          </p>
        ))}

      {editable &&
        route.branches.map((branch, position) => {
          const number = position + 1;
          const empty = !branch.siteId && !branch.categoryId;
          return (
            <fieldset key={position} className="space-y-1 rounded-md border border-zinc-200 p-2">
              <legend className="px-1 text-xs font-semibold text-zinc-700">
                Condition {number}
              </legend>
              <Label htmlFor={`site-${number}`}>Si le site est</Label>
              <Select
                id={`site-${number}`}
                className="w-full"
                value={branch.siteId ?? ""}
                onChange={(event) => patch(position, { siteId: event.target.value || null })}
              >
                <option value="">N'importe quel site</option>
                {choices.sites
                  .filter((site) => site.active || site.id === branch.siteId)
                  .map((site) => (
                    <option key={site.id} value={site.id}>
                      {site.name}
                    </option>
                  ))}
              </Select>
              <Label htmlFor={`category-${number}`}>et l'activité est</Label>
              <Select
                id={`category-${number}`}
                className="w-full"
                value={branch.categoryId ?? ""}
                onChange={(event) => patch(position, { categoryId: event.target.value || null })}
              >
                <option value="">N'importe quelle activité</option>
                {choices.categories
                  .filter((entry) => entry.active || entry.id === branch.categoryId)
                  .map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.label}
                    </option>
                  ))}
              </Select>
              <Label htmlFor={`target-${number}`}>alors aller à</Label>
              <Select
                id={`target-${number}`}
                className="w-full"
                value={branch.to ?? END}
                onChange={(event) =>
                  patch(position, { to: event.target.value === END ? null : event.target.value })
                }
              >
                {targets(branch.to).map((entry) => (
                  <option key={entry.key} value={entry.key}>
                    {entry.label}
                  </option>
                ))}
                <option value={END}>{END_LABEL}</option>
              </Select>
              {empty && (
                <p className="text-xs text-amber-800">Choisissez un site ou une activité.</p>
              )}
              <div className="flex justify-end gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Monter la condition ${number}`}
                  disabled={position === 0}
                  onClick={() => swap(position, position - 1)}
                >
                  <ArrowUp className="h-3.5 w-3.5" aria-hidden />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Descendre la condition ${number}`}
                  disabled={position === route.branches.length - 1}
                  onClick={() => swap(position, position + 1)}
                >
                  <ArrowDown className="h-3.5 w-3.5" aria-hidden />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  aria-label={`Retirer la condition ${number}`}
                  onClick={() =>
                    onChange({
                      ...route,
                      branches: route.branches.filter((_, i) => i !== position),
                    })
                  }
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden />
                </Button>
              </div>
            </fieldset>
          );
        })}

      <div className="space-y-1">
        <Label htmlFor="otherwise">
          {route.branches.length > 0 ? "Dans tous les autres cas, aller à" : "Aller à"}
        </Label>
        <Select
          id="otherwise"
          className="w-full"
          disabled={!editable}
          value={route.otherwise ?? END}
          onChange={(event) =>
            onChange({
              ...route,
              otherwise: event.target.value === END ? null : event.target.value,
            })
          }
        >
          <option value={NEXT}>L'étape suivante ({following?.label ?? "Terminé"})</option>
          {targets(route.otherwise)
            .filter((entry) => entry.key !== following?.key || entry.key === route.otherwise)
            .map((entry) => (
              <option key={entry.key} value={entry.key}>
                {entry.label}
              </option>
            ))}
          {(following || route.otherwise === null) && <option value={END}>{END_LABEL}</option>}
        </Select>
      </div>

      {editable && (
        <Button size="sm" variant="outline" onClick={add}>
          <Plus className="h-3.5 w-3.5" aria-hidden /> Ajouter une condition
        </Button>
      )}
    </section>
  );
}
