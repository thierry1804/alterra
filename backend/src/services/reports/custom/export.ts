import ExcelJS from "exceljs";
import { htmlToPdfBuffer } from "../pdf-render.service.js";
import type { ExportFormat, ExportedReport } from "../export.service.js";
import type { Cell, ReportRun } from "./engine.js";

export interface ExportContext {
  name: string;
  /** Filtres appliqués, en clair. */
  filters: string[];
  exportedBy: string;
  exportedAt: Date;
}

/** Un texte commençant par =, +, - ou @ serait lu comme une formule par un tableur. */
function safeText(value: Cell): Cell {
  return typeof value === "string" && /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function csvCell(value: Cell): string {
  const text = value === null ? "" : String(safeText(value));
  return /[",\n\r;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function headerLines(run: ReportRun, context: ExportContext): string[] {
  return [
    context.name,
    `Période : ${run.period.from} au ${run.period.to}`,
    context.filters.length > 0 ? `Filtres : ${context.filters.join(" · ")}` : "Sans filtre",
    `Exporté par ${context.exportedBy} le ${context.exportedAt.toISOString().slice(0, 10)}`,
  ];
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const number = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

export async function exportRun(
  run: ReportRun,
  context: ExportContext,
  format: ExportFormat,
): Promise<ExportedReport> {
  const slug =
    context.name
      .normalize("NFD")
      // Les accents, séparés par NFD, partent avant que le reste devienne un tiret.
      .replace(/\p{M}/gu, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "rapport";
  const filename = `ALTERRA_${slug}_${run.period.from}_${run.period.to}.${format}`;

  if (format === "csv") {
    const lines = headerLines(run, context).map((line) => csvCell(line));
    for (const block of run.blocks) {
      lines.push("", csvCell(block.title), block.headers.map((h) => csvCell(h.label)).join(","));
      lines.push(...block.rows.map((row) => row.cells.map(csvCell).join(",")));
    }
    return {
      // Marque d'ordre des octets : Excel lit alors les accents.
      buffer: Buffer.from(`\ufeff${lines.join("\n")}`, "utf-8"),
      contentType: "text/csv; charset=utf-8",
      filename,
    };
  }

  if (format === "xlsx") {
    const workbook = new ExcelJS.Workbook();
    run.blocks.forEach((block, index) => {
      const title = (block.title || `Bloc ${index + 1}`).replace(/[*?:\\/[\]]/g, " ");
      const sheet = workbook.addWorksheet(`${index + 1}. ${title}`.slice(0, 31));
      headerLines(run, context).forEach((line) => sheet.addRow([safeText(line)]));
      sheet.addRow([]);
      sheet.addRow(block.headers.map((h) => safeText(h.label))).font = { bold: true };
      for (const row of block.rows) {
        const added = sheet.addRow(row.cells.map(safeText));
        if (row.kind !== "row") added.font = { bold: true };
      }
      block.headers.forEach((header, i) => {
        const column = sheet.getColumn(i + 1);
        column.width = header.numeric ? 16 : 24;
        if (header.money) column.numFmt = "#,##0";
      });
    });
    return {
      buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
      contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      filename,
    };
  }

  const [title, ...meta] = headerLines(run, context);
  const tables = run.blocks
    .map((block) => {
      const head = block.headers.map((h) => `<th>${escapeHtml(h.label)}</th>`).join("");
      const body = block.rows
        .map(
          (row) =>
            `<tr class="${row.kind}">${row.cells
              .map((cell, i) =>
                block.headers[i].numeric
                  ? `<td class="n">${cell === null ? "" : number.format(Number(cell))}</td>`
                  : `<td>${escapeHtml(cell)}</td>`,
              )
              .join("")}</tr>`,
        )
        .join("");
      return `<h2>${escapeHtml(block.title)}</h2><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
    })
    .join("");
  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><style>
    body{font-family:system-ui,sans-serif;font-size:11px;color:#18181b}
    h1{font-size:18px;margin:0 0 4px}h2{font-size:13px;margin:16px 0 6px}p{margin:0;color:#52525b}
    table{width:100%;border-collapse:collapse}th,td{border:1px solid #d4d4d8;padding:4px 6px;text-align:left}
    th{background:#f4f4f5}.n{text-align:right}.subtotal td{background:#fafafa;font-weight:600}
    .total td{background:#f4f4f5;font-weight:700}</style></head><body>
    <h1>${escapeHtml(title)}</h1>${meta.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}${tables}</body></html>`;
  return { buffer: await htmlToPdfBuffer(html), contentType: "application/pdf", filename };
}
