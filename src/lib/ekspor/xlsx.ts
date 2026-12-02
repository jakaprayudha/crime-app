/** Ekspor Excel bertanda air (PRD: "Ekspor ke PDF dan Excel dengan watermark nama pengunduh"). */
import ExcelJS from "exceljs";

export async function buatXlsx(judul: string, tandaAir: string, lembar: { nama: string; kolom: string[]; baris: (string | number | null)[][] }[]) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Sistem Berkas Perkara";
  wb.title = judul;
  wb.description = tandaAir;
  for (const l of lembar) {
    const ws = wb.addWorksheet(l.nama.slice(0, 31));
    ws.headerFooter.oddHeader = `&L&8${tandaAir.replace(/&/g, "&&")}`;
    ws.headerFooter.oddFooter = `&L&8${judul.replace(/&/g, "&&")}&R&8Halaman &P dari &N`;
    ws.addRow([judul]).font = { bold: true, size: 13 };
    ws.addRow([tandaAir]).font = { italic: true, size: 9, color: { argb: "FF808080" } };
    ws.addRow([]);
    ws.addRow(l.kolom).font = { bold: true };
    for (const b of l.baris) ws.addRow(b);
    ws.columns.forEach((c, i) => { c.width = Math.min(60, Math.max(12, ...[l.kolom[i] ?? "", ...l.baris.map((b) => String(b[i] ?? ""))].map((s) => s.length + 2))); });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
