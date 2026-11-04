import { UnknownFormatError } from './errors.js';

/**
 * One Pluso export shape. Detection is an exact header match, including order,
 * so a later export version can be registered beside this one.
 * The parser for each `id` is selected in `import-pluso.ts`.
 */
export interface SourceFormat {
  readonly id: string;
  readonly header: readonly string[];
  /**
   * `confirmed` matches an export Pluso has published.
   * `proposal` is accepted here but Pluso has not confirmed the shape.
   */
  readonly status: 'confirmed' | 'proposal';
}

export const PLUSO_EXPORT_V1: SourceFormat = {
  id: 'pluso-export-v1',
  status: 'confirmed',
  header: ['ID', 'ID obchodu', 'Datum', 'Typ transakce', 'Měna', 'Částka', 'Poplatek', 'Zůstatek'],
};

/**
 * Extended account history. The first eight columns match v1.
 * Pluso has not confirmed this shape; it stays a proposal.
 */
export const PLUSO_EXPORT_V2: SourceFormat = {
  id: 'pluso-export-v2',
  status: 'proposal',
  header: [
    ...PLUSO_EXPORT_V1.header,
    'Produktová skupina',
    'Název',
    'ISIN',
    'Nominál',
    'Země emitenta',
    'Datum vypořádání',
    'AÚV',
    'Sražená daň',
  ],
};

export const SOURCE_FORMATS: readonly SourceFormat[] = [PLUSO_EXPORT_V1, PLUSO_EXPORT_V2];

export function detectSourceFormat(columns: readonly string[]): SourceFormat {
  const match = SOURCE_FORMATS.find((format) => sameHeader(format.header, columns));
  if (match) {
    return match;
  }

  const closest = closestFormat(columns);
  const expected = new Set(closest.header);
  const actual = new Set(columns);
  const missing = closest.header.filter((column) => !actual.has(column));
  const extra = columns.filter((column) => !expected.has(column));
  const orderMismatch = missing.length === 0 && extra.length === 0 && columns.length > 0;
  throw new UnknownFormatError(columns, missing, extra, orderMismatch);
}

function sameHeader(expected: readonly string[], actual: readonly string[]): boolean {
  if (expected.length !== actual.length) {
    return false;
  }
  return expected.every((column, index) => column === actual[index]);
}

function closestFormat(columns: readonly string[]): SourceFormat {
  const first = SOURCE_FORMATS[0];
  if (!first) {
    throw new UnknownFormatError(columns, [], [], false);
  }
  let best = first;
  let bestScore = -1;
  for (const format of SOURCE_FORMATS) {
    const names = new Set(format.header);
    const score = columns.filter((column) => names.has(column)).length;
    if (score > bestScore) {
      best = format;
      bestScore = score;
    }
  }
  return best;
}
