import { useEffect, useMemo, useState } from "react";
import {
  Background,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  getSmoothStepPath,
  useNodesState,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Lock, Play, Plus, ShieldCheck } from "lucide-react";
import { cn } from "../../lib/utils";
import {
  SITE_KEY,
  actionId,
  conditionLabel,
  type ChainAction,
  type ProcessOverview,
  type ProcessStep,
  type ProcessTransition,
} from "../../lib/process";

const SPACING = 130;
/** Décalage des étapes que tous les pointages ne traversent pas. */
const BRANCH_X = 160;
/** Couloirs, à gauche, des liens qui sautent des étapes. */
const CHANNEL_X = 60;
const CHANNEL_GAP = 40;
const LABEL_STEP = 26;
const FIT = { maxZoom: 1, padding: 0.05 };
const START = actionId("ENTRY");
/** La fin des validations de pointage : le pointage entre dans un bordereau. */
const END = actionId("BORDEREAU");

type StepNode = Node<
  { title: string; subtitle: string; locked: boolean; decides: boolean; wrap?: boolean },
  "step"
>;
type InsertEdge = Edge<
  {
    onInsert?: () => void;
    label: string;
    condition: string;
    /** Rang du couloir de contournement, pour un lien qui saute des étapes. */
    lane?: number;
  },
  "insert"
>;

function StepBox({ data, selected }: NodeProps<StepNode>) {
  return (
    <div
      className={cn(
        "w-64 rounded-lg border border-zinc-300 px-3 py-2 text-center shadow-xs",
        data.decides ? "bg-white" : "bg-zinc-50",
        selected && "border-brand ring-2 ring-brand-ring",
      )}
    >
      <Handle type="target" position={Position.Top} className="!opacity-0" />
      <p className="flex items-center justify-center gap-1.5 text-sm font-semibold text-zinc-900">
        {data.locked && <Lock className="h-3 w-3 text-zinc-400" aria-label="Verrouillée" />}
        <span className="truncate">{data.title}</span>
      </p>
      <p className={cn("text-xs text-muted", data.wrap ? "line-clamp-3" : "truncate")}>
        {data.subtitle}
      </p>
      <p className="mt-1 flex items-center justify-center gap-1 text-[11px] text-zinc-500">
        {data.decides ? (
          <>
            <ShieldCheck className="h-3 w-3" aria-hidden /> Valide ou refuse
          </>
        ) : (
          <>
            <Play className="h-3 w-3" aria-hidden /> Exécute
          </>
        )}
      </p>
      <Handle type="source" position={Position.Bottom} className="!opacity-0" />
      <Handle id="out" type="source" position={Position.Left} className="!opacity-0" />
      <Handle id="in" type="target" position={Position.Left} className="!opacity-0" />
    </div>
  );
}

function InsertableEdge(props: EdgeProps<InsertEdge>) {
  const { sourceX, sourceY, targetX, targetY, data } = props;
  let path: string;
  let labelX: number;
  let labelY: number;
  if (data?.lane !== undefined) {
    // Saut d'étapes : on contourne par la gauche. Les étiquettes sont étagées près du départ.
    const channel = -CHANNEL_X - CHANNEL_GAP * data.lane;
    path = `M ${sourceX},${sourceY} H ${channel} V ${targetY} H ${targetX}`;
    labelX = channel;
    labelY = sourceY + SPACING / 2 + LABEL_STEP * data.lane;
  } else {
    [path, labelX, labelY] = getSmoothStepPath(props);
  }
  const at = (x: number, y: number) => ({
    transform: `translate(-50%, -50%) translate(${x}px, ${y}px)`,
  });
  return (
    <>
      <BaseEdge path={path} markerEnd={props.markerEnd} />
      <EdgeLabelRenderer>
        {data?.condition && (
          <span
            className="absolute max-w-48 rounded border border-zinc-300 bg-white px-1.5 py-0.5 text-center text-[11px] leading-tight text-zinc-700"
            style={at(labelX, data.onInsert ? labelY - 20 : labelY)}
          >
            {data.condition}
          </span>
        )}
        {data?.onInsert && (
          <button
            type="button"
            className="nodrag nopan alterra-focus pointer-events-auto absolute grid h-6 w-6 place-items-center rounded-full border border-zinc-300 bg-white text-zinc-600 hover:border-brand hover:text-zinc-900"
            style={at(labelX, data.condition ? labelY + 8 : labelY)}
            aria-label={data.label}
            title={data.label}
            onClick={data.onInsert}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        )}
      </EdgeLabelRenderer>
    </>
  );
}

/** Étapes par lesquelles passent tous les chemins : aucun lien ne les saute. */
function mainSteps(ids: string[], links: Array<{ from: number; to: number }>): Set<string> {
  return new Set(ids.filter((_, row) => !links.some((link) => link.from < row && link.to > row)));
}

const NODE_TYPES = { step: StepBox };
const EDGE_TYPES = { insert: InsertableEdge };

export interface ProcessCanvasProps {
  steps: ProcessStep[];
  transitions: ProcessTransition[];
  choices: Pick<ProcessOverview, "sites" | "categories">;
  /** Actions fixes : la saisie avant les étapes, le bordereau et l'export après. */
  actions: ChainAction[];
  /** Qui fait chaque étape ou action, affiché sous son nom. */
  actors: (step: { roleIds: string[] }) => string;
  editable?: boolean;
  /** Schéma en lecture dans une autre page : la molette fait défiler la page, pas le schéma. */
  embedded?: boolean;
  selected?: string | null;
  onSelect?: (key: string | null) => void;
  onInsert?: (index: number) => void;
  onMove?: (key: string, index: number) => void;
}

/**
 * Schéma du processus, de la saisie au bordereau, une étape par rangée. Une étape se déplace en la
 * faisant glisser.
 */
export default function ProcessCanvas({
  steps,
  transitions,
  choices,
  actions,
  actors,
  editable = false,
  embedded = false,
  selected = null,
  onSelect,
  onInsert,
  onMove,
}: ProcessCanvasProps) {
  const after = useMemo(() => actions.filter((action) => action.key !== "ENTRY"), [actions]);
  const ids = useMemo(
    () => [START, ...steps.map((step) => step.key), ...after.map((a) => actionId(a.key))],
    [steps, after],
  );
  // Un trait par couple d'étapes, avec toutes les conditions qui l'empruntent.
  const links = useMemo(() => {
    const found = new Map<string, { from: number; to: number; labels: string[] }>();
    const branching = new Set(
      transitions.filter((link) => link.siteId || link.categoryId).map((link) => link.from),
    );
    for (const link of transitions) {
      const from = ids.indexOf(link.from ?? START);
      const to = ids.indexOf(link.to ?? END);
      const entry = found.get(`${from}-${to}`) ?? { from, to, labels: [] };
      if (link.siteId || link.categoryId) entry.labels.push(conditionLabel(link, choices));
      else if (branching.has(link.from)) entry.labels.push("Autres cas");
      found.set(`${from}-${to}`, entry);
    }
    for (let from = ids.indexOf(END); from >= 0 && from < ids.length - 1; from += 1) {
      found.set(`${from}-${from + 1}`, { from, to: from + 1, labels: [] });
    }
    return [...found.values()];
  }, [ids, transitions, choices]);

  const layout = useMemo<StepNode[]>(() => {
    const main = mainSteps(ids, links);
    const node = (
      id: string,
      row: number,
      data: StepNode["data"],
      extra: Partial<StepNode> = {},
    ): StepNode => ({
      id,
      type: "step",
      position: { x: main.has(id) ? 0 : BRANCH_X, y: row * SPACING },
      data,
      draggable: false,
      selectable: false,
      ...extra,
    });
    const fixed = (action: ChainAction, row: number) =>
      node(
        actionId(action.key),
        row,
        {
          title: action.label,
          subtitle: actors(action),
          locked: false,
          decides: action.decides,
          wrap: embedded,
        },
        { selectable: !embedded, selected: selected === actionId(action.key) },
      );
    return [
      ...actions.filter((action) => action.key === "ENTRY").map((action) => fixed(action, 0)),
      ...steps.map((step, index) =>
        node(
          step.key,
          index + 1,
          {
            title: step.label,
            subtitle: actors(step),
            locked: step.key === SITE_KEY,
            decides: true,
            wrap: embedded,
          },
          {
            draggable: editable && step.key !== SITE_KEY,
            selectable: !embedded,
            selected: selected === step.key,
          },
        ),
      ),
      ...after.map((action, index) => fixed(action, steps.length + 1 + index)),
    ];
  }, [steps, actions, after, actors, editable, embedded, selected, ids, links]);

  const [nodes, setNodes, onNodesChange] = useNodesState<StepNode>(layout);
  useEffect(() => setNodes(layout), [layout, setNodes]);

  // Le schéma s'allonge ou raccourcit : on le recadre pour garder la fin visible.
  const [flow, setFlow] = useState<ReactFlowInstance<StepNode, InsertEdge> | null>(null);
  useEffect(() => {
    if (!flow) return;
    const frame = requestAnimationFrame(() => void flow.fitView(FIT));
    return () => cancelAnimationFrame(frame);
  }, [flow, steps.length]);

  let lanes = 0;
  const edges: InsertEdge[] = links.map(({ from, to, labels }) => {
    const adjacent = to === from + 1;
    return {
      id: `${ids[from]}-${ids[to]}`,
      source: ids[from],
      target: ids[to],
      sourceHandle: adjacent ? null : "out",
      targetHandle: adjacent ? null : "in",
      type: "insert",
      markerEnd: { type: MarkerType.ArrowClosed },
      data: {
        // Rien ne s'insère avant la validation site.
        onInsert:
          editable && adjacent && from > 0 && from <= steps.length
            ? () => onInsert?.(from)
            : undefined,
        label: `Ajouter une étape après « ${steps[from - 1]?.label ?? ""} »`,
        condition: labels.join(" ou "),
        lane: adjacent ? undefined : lanes++,
      },
    };
  });

  return (
    <div className="h-[48rem] rounded-lg border border-zinc-200 bg-surface">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        edgeTypes={EDGE_TYPES}
        onNodesChange={onNodesChange}
        onNodeClick={(_event, node) => onSelect?.(node.id)}
        onPaneClick={() => onSelect?.(null)}
        onNodeDragStop={(_event, node) => {
          // La rangée la plus proche donne la nouvelle place ; le schéma se réaligne ensuite.
          onMove?.(node.id, Math.round(node.position.y / SPACING) - 1);
          setNodes(layout);
        }}
        nodesConnectable={false}
        zoomOnScroll={!embedded}
        preventScrolling={!embedded}
        deleteKeyCode={null}
        onInit={setFlow}
        fitView
        fitViewOptions={FIT}
        minZoom={0.2}
      >
        <Background />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
