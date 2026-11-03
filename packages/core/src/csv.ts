import { InvalidCsvError } from './errors.js';

export interface CsvRecord {
  /** 1-based line number of the first line of this record. The header is line 1. */
  readonly lineNumber: number;
  readonly cells: readonly string[];
}

export interface CsvTable {
  readonly header: readonly string[];
  readonly rows: readonly CsvRecord[];
}

/**
 * Small RFC 4180 reader. The core stays free of a CSV dependency and of I/O:
 * the caller passes the file text.
 */
export function parseCsv(text: string): CsvTable {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const records: { lineNumber: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let field = '';
  let inQuotes = false;
  let lineNumber = 1;
  let recordLine = 1;

  const pushField = (): void => {
    cells.push(field);
    field = '';
  };

  const pushRecord = (): void => {
    const blank = cells.length === 1 && cells[0] === '';
    if (!blank) {
      records.push({ lineNumber: recordLine, cells });
    }
    cells = [];
    recordLine = lineNumber;
  };

  for (let index = 0; index < source.length;) {
    const char = source[index];
    if (char === undefined) {
      break;
    }

    if (inQuotes) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 2;
          continue;
        }
        inQuotes = false;
        index += 1;
        continue;
      }
      if (char === '\n' || (char === '\r' && source[index + 1] === '\n')) {
        lineNumber += 1;
      }
      field += char;
      index += 1;
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      index += 1;
      continue;
    }

    if (char === ',') {
      pushField();
      index += 1;
      continue;
    }

    if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') {
        index += 1;
      }
      lineNumber += 1;
      pushField();
      pushRecord();
      index += 1;
      continue;
    }

    field += char;
    index += 1;
  }

  if (inQuotes) {
    throw new InvalidCsvError('Unterminated quoted field.');
  }

  if (field.length > 0 || cells.length > 0) {
    pushField();
    pushRecord();
  }

  const header = records[0];
  if (!header) {
    return { header: [], rows: [] };
  }
  return { header: header.cells, rows: records.slice(1) };
}
