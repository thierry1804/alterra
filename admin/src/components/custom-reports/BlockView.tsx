import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { chartGroups, type BlockResult } from "../../lib/custom-reports";
import { cn } from "../../lib/utils";

/** Ordre fixe, contrasté et distinct pour les daltoniens. */
const COLORS = ["#189060", "#2f6199", "#b86a00", "#8a4fbf", "#c2415b"];
const OTHER = "#a1a1aa";
const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat("fr-FR", { notation: "compact" });
const format = (value: unknown) =>
  value === null || value === undefined ? "—" : number.format(Number(value));

function ResultTable({ block }: { block: BlockResult }) {
  return (
    <div className="max-h-[28rem] overflow-auto">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-zinc-50">
          <tr>
            {block.headers.map((header) => (
              <th
                key={header.id}
                scope="col"
                className={cn(
                  "border-b border-zinc-200 px-3 py-1.5 font-medium text-zinc-700",
                  header.numeric ? "text-right" : "text-left",
                )}
              >
                {header.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row, index) => (
            <tr
              key={index}
              className={cn(
                "border-b border-zinc-100",
                row.kind === "subtotal" && "bg-zinc-50 font-medium",
                row.kind === "total" && "bg-zinc-100 font-semibold",
              )}
            >
              {row.cells.map((cell, i) => (
                <td
                  key={i}
                  className={cn(
                    "px-3 py-1.5",
                    block.headers[i].numeric && "text-right tabular-nums",
                  )}
                >
                  {block.headers[i].numeric ? format(cell) : cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Charts({ block }: { block: BlockResult }) {
  const charts = chartGroups(block);
  return (
    <div className={cn("grid gap-4 p-3", charts.length > 1 && "2xl:grid-cols-2")}>
      {charts.map((chart) => (
        <figure key={chart.title} className="min-w-0">
          <figcaption className="mb-1 text-xs font-medium text-zinc-700">{chart.title}</figcaption>
          <ResponsiveContainer width="100%" height={260}>
            {block.visual === "PIE" ? (
              <PieChart>
                {(() => {
                  const key = chart.series[0].label;
                  const sorted = [...chart.data].sort((a, b) => Number(b[key]) - Number(a[key]));
                  const rest = sorted.slice(5).reduce((sum, row) => sum + Number(row[key]), 0);
                  const slices = [
                    ...sorted.slice(0, 5),
                    ...(rest > 0 ? [{ name: "Autres", [key]: rest }] : []),
                  ];
                  return (
                    <Pie data={slices} dataKey={key} nameKey="name" outerRadius={90} stroke="#fff">
                      {slices.map((slice, i) => (
                        <Cell key={String(slice.name)} fill={i < 5 ? COLORS[i] : OTHER} />
                      ))}
                    </Pie>
                  );
                })()}
                <Tooltip formatter={format} />
                <Legend />
              </PieChart>
            ) : block.visual === "LINE" ? (
              <LineChart data={chart.data}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e4e4e7" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#71717a" />
                <YAxis tick={{ fontSize: 11 }} stroke="#71717a" tickFormatter={compact.format} />
                <Tooltip formatter={format} />
                {chart.series.length > 1 && <Legend />}
                {chart.series.map((series, i) => (
                  <Line
                    key={series.label}
                    dataKey={series.label}
                    stroke={COLORS[i]}
                    strokeWidth={2}
                    // En pointillés : deux courbes confondues restent visibles toutes les deux.
                    strokeDasharray={i % 2 ? "6 4" : undefined}
                    dot={{ r: 4 }}
                  />
                ))}
              </LineChart>
            ) : (
              <BarChart data={chart.data} barGap={2}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e4e4e7" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#71717a" />
                <YAxis tick={{ fontSize: 11 }} stroke="#71717a" tickFormatter={compact.format} />
                <Tooltip formatter={format} />
                {chart.series.length > 1 && <Legend />}
                {chart.series.map((series, i) => (
                  <Bar
                    key={series.label}
                    dataKey={series.label}
                    fill={COLORS[i]}
                    radius={[3, 3, 0, 0]}
                  />
                ))}
              </BarChart>
            )}
          </ResponsiveContainer>
        </figure>
      ))}
    </div>
  );
}

function KeyFigures({ block }: { block: BlockResult }) {
  return (
    <div className="flex flex-wrap gap-3 p-3">
      {block.rows.flatMap((row, r) =>
        block.headers.flatMap((header, i) => {
          if (!header.numeric) return [];
          const context = row.cells.filter((_, c) => !block.headers[c].numeric).join(" · ");
          return [
            <div key={`${r}-${i}`} className="min-w-40 rounded-lg border border-zinc-200 p-3">
              <p className="text-xs text-muted">
                {header.label}
                {context && ` (${context})`}
              </p>
              <p className="text-2xl font-semibold text-zinc-900">{format(row.cells[i])}</p>
            </div>,
          ];
        }),
      )}
    </div>
  );
}

/** Un bloc d'un rapport. Un graphique garde toujours son tableau à portée. */
export default function BlockView({ block }: { block: BlockResult }) {
  const chart = block.visual === "BAR" || block.visual === "LINE" || block.visual === "PIE";
  return (
    <section className="rounded-lg border border-zinc-200 bg-white">
      <h3 className="border-b border-zinc-200 px-3 py-2 text-sm font-semibold text-zinc-900">
        {block.title || "Bloc"}
      </h3>
      {block.hidden.length > 0 && (
        <p className="px-3 pt-2 text-xs text-muted">
          Masqué faute de droit : {block.hidden.join(", ")}.
        </p>
      )}
      {block.rows.length === 0 ? (
        <p className="p-3 text-sm text-muted">Aucune donnée pour cette période et ces filtres.</p>
      ) : block.visual === "KPI" ? (
        <KeyFigures block={block} />
      ) : chart ? (
        <>
          <Charts block={block} />
          <details className="border-t border-zinc-100 px-3 py-2">
            <summary className="alterra-focus cursor-pointer text-xs text-muted">
              Voir les chiffres
            </summary>
            <ResultTable block={block} />
          </details>
        </>
      ) : (
        <ResultTable block={block} />
      )}
    </section>
  );
}
