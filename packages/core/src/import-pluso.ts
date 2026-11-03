import type { CsvRecord, CsvTable } from './csv.js';
import { parseCsv } from './csv.js';
import {
  DuplicateIdError,
  InvalidRowError,
  InvalidRulesError,
  NonZeroStartError,
  BalanceMismatchError,
  TradeLegsError,
  UnknownTypeError,
  InvalidCsvError,
} from './errors.js';
import { detectSourceFormat, PLUSO_EXPORT_V1, type SourceFormat } from './formats.js';
import { maskIdentifiers } from './mask.js';
import { decimal, type Decimal } from './money.js';
import type { AccountMovement, ImportOptions, ImportResult, Trade, TradeFee } from './model.js';
import { parseBookedAt, taxYearInPrague } from './prague-time.js';
import {
  DEFAULT_TYPE_MAPPING,
  isKnownKind,
  isTradeKind,
  resolveSourceKind,
  type SourceKind,
  type TypeMappingRule,
} from './type-mapping.js';

const QUOTE_CURRENCY = 'CZK';
const DECIMAL_PATTERN = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;
const ZERO = decimal('0');

const MOVEMENT_DESCRIPTION: Record<AccountMovement['kind'], string> = {
  deposit: 'Dotace uživatelského konta',
  withdrawal: 'Výběr z uživatelského konta',
  'p2p-in': 'Převod od uživatele',
  'p2p-out': 'Převod uživateli',
};

interface ParsedLeg {
  readonly rowNumber: number;
  readonly id: string;
  readonly sourceOperationId: string;
  readonly bookedAt: string;
  readonly instant: number;
  readonly taxYear: number;
  readonly kind: SourceKind;
  readonly currency: string;
  readonly amount: Decimal;
  readonly fee: Decimal;
  readonly balance: Decimal;
}

const PARSERS: Record<
  string,
  (table: CsvTable, format: SourceFormat, options: ImportOptions | undefined) => ImportResult
> = {
  [PLUSO_EXPORT_V1.id]: importPlusoExportV1,
};

/**
 * Read a Pluso account-history export.
 * Pure: no file access. Unknown formats, types, balances, duplicate ids and
 * broken trade pairs throw a `CoreError`.
 */
export function importPlusoCsv(text: string, options?: ImportOptions): ImportResult {
  const table = parseCsv(text);
  const format = detectSourceFormat(table.header);
  const parse = PARSERS[format.id];
  if (!parse) {
    throw new InvalidCsvError(`No parser registered for format ${format.id}.`);
  }
  return parse(table, format, options);
}

function importPlusoExportV1(
  table: CsvTable,
  format: SourceFormat,
  options: ImportOptions | undefined,
): ImportResult {
  const mapping = resolveMapping(options);
  const columnCount = format.header.length;
  const legs: ParsedLeg[] = [];
  const seenIds = new Map<string, number>();
  const balances = new Map<string, Decimal>();

  for (const record of table.rows) {
    const leg = parseLeg(record, columnCount, mapping);
    const firstRow = seenIds.get(leg.id);
    if (firstRow !== undefined) {
      throw new DuplicateIdError(leg.id, leg.rowNumber, firstRow);
    }
    seenIds.set(leg.id, leg.rowNumber);
    applyBalance(leg, balances);
    legs.push(leg);
  }

  return {
    formatId: format.id,
    ...buildOperations(legs),
  };
}

function resolveMapping(options: ImportOptions | undefined): readonly TypeMappingRule[] {
  const mapping = options?.typeMapping ?? DEFAULT_TYPE_MAPPING;
  for (const rule of mapping) {
    if (rule.match !== 'exact' && rule.match !== 'prefix') {
      throw new InvalidRulesError(`Type mapping match "${String(rule.match)}" is not supported.`);
    }
    if (rule.pattern.trim() === '') {
      throw new InvalidRulesError('A type mapping pattern must not be empty.');
    }
    if (!isKnownKind(rule.kind)) {
      throw new InvalidRulesError(`Type mapping kind "${String(rule.kind)}" is not supported.`);
    }
  }
  return mapping;
}

function parseLeg(
  record: CsvRecord,
  columnCount: number,
  mapping: readonly TypeMappingRule[],
): ParsedLeg {
  if (record.cells.length !== columnCount) {
    throw new InvalidRowError(
      record.lineNumber,
      `Expected ${columnCount} columns, found ${record.cells.length}.`,
    );
  }

  const id = requiredText(record, 0, 'ID');
  const sourceOperationId = requiredText(record, 1, 'ID obchodu');
  const bookedAt = requiredText(record, 2, 'Datum');
  const type = requiredText(record, 3, 'Typ transakce');
  const currency = requiredText(record, 4, 'Měna').toUpperCase();
  const amount = requiredDecimal(record, 5, 'Částka');
  const fee = requiredDecimal(record, 6, 'Poplatek');
  const balance = requiredDecimal(record, 7, 'Zůstatek');
  const instant = parseBookedAt(bookedAt, record.lineNumber);

  const kind = resolveSourceKind(type, mapping);
  if (!kind) {
    throw new UnknownTypeError(record.lineNumber, maskIdentifiers(type));
  }

  return {
    rowNumber: record.lineNumber,
    id,
    sourceOperationId,
    bookedAt,
    instant: instant.getTime(),
    taxYear: taxYearInPrague(bookedAt, record.lineNumber),
    kind,
    currency,
    amount,
    fee,
    balance,
  };
}

function applyBalance(leg: ParsedLeg, balances: Map<string, Decimal>): void {
  const seen = balances.has(leg.currency);
  const previous = balances.get(leg.currency) ?? ZERO;
  const expected = previous.plus(leg.amount).plus(leg.fee);
  if (!expected.equals(leg.balance)) {
    if (!seen) {
      throw new NonZeroStartError(leg.currency, leg.rowNumber, expected, leg.balance);
    }
    throw new BalanceMismatchError(leg.currency, leg.rowNumber, expected, leg.balance);
  }
  balances.set(leg.currency, leg.balance);
}

function buildOperations(legs: readonly ParsedLeg[]): Pick<ImportResult, 'trades' | 'movements'> {
  const groups = new Map<string, ParsedLeg[]>();
  for (const leg of legs) {
    const group = groups.get(leg.sourceOperationId);
    if (group) {
      group.push(leg);
    } else {
      groups.set(leg.sourceOperationId, [leg]);
    }
  }

  const trades: Trade[] = [];
  const movements: AccountMovement[] = [];
  for (const [sourceOperationId, group] of groups) {
    const kind = singleKind(sourceOperationId, group);
    if (isTradeKind(kind)) {
      trades.push(mergeTrade(sourceOperationId, kind, group));
    } else {
      movements.push(toMovement(sourceOperationId, kind, group));
    }
  }

  trades.sort((left, right) => left.sequence - right.sequence);
  movements.sort((left, right) => left.rowNumber - right.rowNumber);
  return { trades, movements };
}

function singleKind(sourceOperationId: string, group: readonly ParsedLeg[]): SourceKind {
  const first = group[0];
  if (!first) {
    throw new TradeLegsError(sourceOperationId, [], `Operation ${sourceOperationId} has no rows.`);
  }
  for (const leg of group) {
    if (leg.kind !== first.kind) {
      throw new TradeLegsError(
        sourceOperationId,
        group.map((item) => item.rowNumber),
        `Operation ${sourceOperationId} mixes transaction kinds (rows ${rowList(group)}).`,
      );
    }
  }
  return first.kind;
}

function mergeTrade(
  sourceOperationId: string,
  kind: 'crypto-buy' | 'crypto-sell',
  group: readonly ParsedLeg[],
): Trade {
  if (group.length !== 2) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Trade ${sourceOperationId} must have two legs, one CZK and one crypto, but has ${group.length} (rows ${rowList(group)}).`,
    );
  }

  const quote = group.filter((leg) => leg.currency === QUOTE_CURRENCY);
  const crypto = group.filter((leg) => leg.currency !== QUOTE_CURRENCY);
  const quoteLeg = quote[0];
  const cryptoLeg = crypto[0];
  if (quote.length !== 1 || crypto.length !== 1 || !quoteLeg || !cryptoLeg) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Trade ${sourceOperationId} must have one CZK leg and one crypto leg (rows ${rowList(group)}).`,
    );
  }

  if (kind === 'crypto-buy' && (quoteLeg.amount.gt(0) || cryptoLeg.amount.lt(0))) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Buy ${sourceOperationId} must spend CZK and receive crypto (rows ${rowList(group)}).`,
    );
  }
  if (kind === 'crypto-sell' && (quoteLeg.amount.lt(0) || cryptoLeg.amount.gt(0))) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Sell ${sourceOperationId} must spend crypto and receive CZK (rows ${rowList(group)}).`,
    );
  }

  const quantity = cryptoLeg.amount.abs();
  if (quantity.isZero()) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Trade ${sourceOperationId} has a zero crypto quantity (rows ${rowList(group)}).`,
    );
  }

  if (quoteLeg.taxYear !== cryptoLeg.taxYear) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Trade ${sourceOperationId} has legs in tax years ${quoteLeg.taxYear} and ${cryptoLeg.taxYear} (rows ${rowList(group)}).`,
    );
  }

  const ordered = [...group].sort(
    (left, right) => left.instant - right.instant || left.rowNumber - right.rowNumber,
  );
  const firstLeg = ordered[0];
  const secondLeg = ordered[1];
  if (!firstLeg || !secondLeg) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Trade ${sourceOperationId} must have two legs (rows ${rowList(group)}).`,
    );
  }
  const completion = secondLeg.instant > firstLeg.instant ? secondLeg : firstLeg;
  const fees = legFees(quoteLeg, cryptoLeg);
  const primary = primaryFee(fees);
  const rowNumbers = group.map((leg) => leg.rowNumber).sort((left, right) => left - right);
  const sequence = rowNumbers[0];
  if (sequence === undefined) {
    throw new TradeLegsError(sourceOperationId, [], `Trade ${sourceOperationId} has no rows.`);
  }

  return {
    sourceOperationId,
    side: kind === 'crypto-buy' ? 'buy' : 'sell',
    asset: cryptoLeg.currency,
    quantity,
    czkAmount: quoteLeg.amount.abs(),
    fee: primary.fee,
    feeCurrency: primary.feeCurrency,
    fees,
    unitPriceCzk: quoteLeg.amount.abs().div(quantity),
    bookedAt: completion.bookedAt,
    taxYear: completion.taxYear,
    productGroup: 'crypto',
    sequence,
    rowNumbers,
  };
}

function legFees(quote: ParsedLeg, crypto: ParsedLeg): TradeFee[] {
  const fees: TradeFee[] = [];
  pushFee(fees, quote.currency, quote.fee);
  pushFee(fees, crypto.currency, crypto.fee);
  return fees;
}

function pushFee(fees: TradeFee[], currency: string, amount: Decimal): void {
  if (amount.isZero()) {
    return;
  }
  const absolute = amount.abs();
  const existing = fees.find((fee) => fee.currency === currency);
  if (existing) {
    fees[fees.indexOf(existing)] = { currency, amount: existing.amount.plus(absolute) };
    return;
  }
  fees.push({ currency, amount: absolute });
}

function primaryFee(fees: readonly TradeFee[]): { fee: Decimal; feeCurrency: string } {
  const czk = fees.find((fee) => fee.currency === QUOTE_CURRENCY);
  if (czk) {
    return { fee: czk.amount, feeCurrency: QUOTE_CURRENCY };
  }
  const first = fees[0];
  if (first) {
    return { fee: first.amount, feeCurrency: first.currency };
  }
  return { fee: ZERO, feeCurrency: QUOTE_CURRENCY };
}

function toMovement(
  sourceOperationId: string,
  kind: AccountMovement['kind'],
  group: readonly ParsedLeg[],
): AccountMovement {
  if (group.length !== 1) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Operation ${sourceOperationId} (${kind}) must be a single row, found ${group.length} (rows ${rowList(group)}).`,
    );
  }
  const leg = group[0];
  if (!leg) {
    throw new TradeLegsError(sourceOperationId, [], `Operation ${sourceOperationId} has no rows.`);
  }

  const description = maskIdentifiers(MOVEMENT_DESCRIPTION[kind]);
  if (/\d{6,}/.test(description) || description.includes('+') || description.includes('@')) {
    throw new InvalidRowError(
      leg.rowNumber,
      'Movement description still contains a counterparty identifier.',
    );
  }

  return {
    id: leg.id,
    sourceOperationId,
    bookedAt: leg.bookedAt,
    taxYear: leg.taxYear,
    kind,
    currency: leg.currency,
    amount: leg.amount,
    fee: leg.fee,
    balance: leg.balance,
    description,
    rowNumber: leg.rowNumber,
  };
}

function requiredText(record: CsvRecord, index: number, column: string): string {
  const value = record.cells[index]?.trim() ?? '';
  if (value === '') {
    throw new InvalidRowError(record.lineNumber, `Column ${column} is empty.`);
  }
  return value;
}

function requiredDecimal(record: CsvRecord, index: number, column: string): Decimal {
  const value = record.cells[index]?.trim() ?? '';
  if (!DECIMAL_PATTERN.test(value)) {
    throw new InvalidRowError(
      record.lineNumber,
      `Column ${column} value "${value}" is not a decimal string.`,
    );
  }
  return decimal(value);
}

function rowList(legs: readonly ParsedLeg[]): string {
  return legs.map((leg) => String(leg.rowNumber)).join(', ');
}
