import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { loadXlsxWorkbook } from "../services/import/excel-workbook.js";
import { ApiError } from "../middleware/error-handler.js";

describe("loadXlsxWorkbook", () => {
  it("loads a valid xlsx", async () => {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet("data").addRow(["a", "b"]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const loaded = await loadXlsxWorkbook(buffer);

    expect(loaded.worksheets[0]?.getRow(1).getCell(1).value).toBe("a");
  });

  it.each([
    ["random text", Buffer.from("ceci n'est pas un classeur Excel")],
    ["an empty buffer", Buffer.alloc(0)],
    ["a truncated zip", Buffer.from("PK\u0003\u0004truncated")],
  ])("rejects %s with a 422 INVALID_XLSX error", async (_label, buffer) => {
    const error = await loadXlsxWorkbook(buffer).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(422);
    expect((error as ApiError).code).toBe("INVALID_XLSX");
    expect((error as ApiError).message).toBe(
      "Le fichier n'est pas un classeur Excel (.xlsx) valide",
    );
  });
});
