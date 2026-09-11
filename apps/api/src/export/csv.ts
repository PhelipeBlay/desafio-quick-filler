import type { SpreadsheetTable } from "@quick-filler/shared";

function escape(value: string): string {
  return /[",;\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function tableToCsv(table: SpreadsheetTable): string {
  const lines = [table.headers.map(escape).join(";")];
  for (const row of table.rows) lines.push(row.cells.map(escape).join(";"));
  return lines.join("\n");
}
