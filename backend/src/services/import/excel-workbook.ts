import ExcelJS from "exceljs";
import { ApiError } from "../../middleware/error-handler.js";

export async function loadXlsxWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as never);
  } catch {
    throw new ApiError(
      422,
      "INVALID_XLSX",
      "Le fichier n'est pas un classeur Excel (.xlsx) valide",
    );
  }
  return workbook;
}
