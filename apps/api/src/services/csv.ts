export const UTF8_BOM = '\uFEFF';

const FORMULA_PREFIX_PATTERN = /^[ \t\r\n]*[=+\-@\t\r]/;

/**
 * Neutralize spreadsheet formula-injection prefixes on free-text CSV cells.
 */
export function sanitizeCsvText(value: string): string {
  if (!value) return '';
  if (FORMULA_PREFIX_PATTERN.test(value)) {
    return `'${value}`;
  }
  return value;
}

/**
 * Format a single CSV cell per RFC 4180 while keeping raw numbers numeric.
 */
export function formatCsvCell(
  value: string | number | null | undefined,
  options: { sanitizeFormula?: boolean } = {},
): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  const text =
    options.sanitizeFormula === false ? value : sanitizeCsvText(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

export type CsvRowCell =
  | string
  | number
  | null
  | undefined
  | { value: string | number | null | undefined; sanitizeFormula?: boolean };

/**
 * Serialize a single CSV row according to RFC 4180 without trailing line break.
 */
export function serializeCsvRow(cells: CsvRowCell[]): string {
  return cells
    .map((cell) => {
      if (cell !== null && typeof cell === 'object') {
        return formatCsvCell(
          cell.value,
          cell.sanitizeFormula !== undefined
            ? { sanitizeFormula: cell.sanitizeFormula }
            : undefined,
        );
      }
      return formatCsvCell(cell);
    })
    .join(',');
}

/**
 * Serialize headers and rows into a UTF-8 BOM CSV document for Excel and Sheets.
 */
export function buildCsvDocument(
  headers: string[],
  rows: CsvRowCell[][],
): string {
  const lines = [serializeCsvRow(headers), ...rows.map(serializeCsvRow)];
  return `${UTF8_BOM}${lines.join('\r\n')}\r\n`;
}
