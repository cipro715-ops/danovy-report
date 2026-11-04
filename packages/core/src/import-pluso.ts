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
import {
  detectSourceFormat,
  PLUSO_EXPORT_V1,
  PLUSO_EXPORT_V2,
  type SourceFormat,
} from './formats.js';
import {
  assertFxRates,
  findUnifiedRate,
  GFR_UNIFIED_RATES,
  type UnifiedExchangeRate,
} from './fx-rates.js';
import { maskIdentifiers } from './mask.js';
import { decimal, type Decimal } from './money.js';
import type {
  AccountMovement,
  ImportOptions,
  ImportResult,
  ImportWarning,
  IncomeRecord,
  Trade,
  TradeFee,
} from './model.js';
import { parseBookedAt, taxYearInPrague } from './prague-time.js';
import {
  createTransaction,
  type ProductGroup,
  type SecuritiesSubtype,
  type Transaction,
} from './transaction.js';
import {
  DEFAULT_TYPE_MAPPING,
  isIncomeKind,
  isKnownKind,
  resolveSourceKind,
  type IncomeKind,
  type MovementKind,
  type SourceKind,
  type TypeMappingRule,
} from './type-mapping.js';

const QUOTE_CURRENCY = 'CZK';
const FIAT = new Set(['CZK', 'USD', 'EUR']);
const DECIMAL_PATTERN = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ZERO = decimal('0');

const MOVEMENT_DESCRIPTION: Record<MovementKind, string> = {
  deposit: 'Dotace uživatelského konta',
  withdrawal: 'Výběr z uživatelského konta',
  'p2p-in': 'Převod od uživatele',
  'p2p-out': 'Převod uživateli',
  fx: 'Směna měny',
};

const PRODUCT_LABELS: Record<
  string,
  { readonly productGroup: ProductGroup; readonly subtype: SecuritiesSubtype | null }
> = {
  Krypto: { productGroup: 'crypto', subtype: null },
  Akcie: { productGroup: 'securities', subtype: 'stock' },
  ETF: { productGroup: 'securities', subtype: 'etf' },
  Fond: { productGroup: 'securities', subtype: 'fund' },
  Dluhopis: { productGroup: 'securities', subtype: 'bond' },
};

interface LegSecurity {
  readonly productGroup: ProductGroup;
  readonly subtype: SecuritiesSubtype | null;
  readonly name: string | null;
  readonly isin: string | null;
  readonly nominal: Decimal | null;
  readonly issuerCountry: string | null;
  readonly settlementDate: string | null;
  readonly accruedInterest: Decimal | null;
  readonly withholdingTax: Decimal | null;
}

interface ParsedLeg {
  readonly rowNumber: number;
  readonly id: string;
  readonly sourceOperationId: string;
  readonly bookedAt: string;
  readonly rawType: string;
  readonly instant: number;
  readonly taxYear: number;
  readonly kind: SourceKind;
  readonly currency: string;
  readonly amount: Decimal;
  readonly fee: Decimal;
  readonly balance: Decimal;
  readonly security: LegSecurity;
}

interface Built {
  readonly trades: Trade[];
  readonly movements: AccountMovement[];
  readonly incomes: IncomeRecord[];
  readonly warnings: ImportWarning[];
}

const PARSERS: Record<
  string,
  (table: CsvTable, format: SourceFormat, options: ImportOptions | undefined) => ImportResult
> = {
  [PLUSO_EXPORT_V1.id]: (table, format, options) => importRows(table, format, options, 'v1'),
  [PLUSO_EXPORT_V2.id]: (table, format, options) => importRows(table, format, options, 'v2'),
};

/**
 * Read a Pluso account-history export.
 * Pure: no file access. Unknown formats, types, balances, duplicate ids and
 * broken trade pairs throw a `CoreError`. The same text can be imported once
 * and passed to `buildYearReport` for every year.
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

function importRows(
  table: CsvTable,
  format: SourceFormat,
  options: ImportOptions | undefined,
  variant: 'v1' | 'v2',
): ImportResult {
  const mapping = resolveMapping(options);
  const rates = resolveRates(options);
  const columnCount = format.header.length;
  const legs: ParsedLeg[] = [];
  const seenIds = new Map<string, number>();
  const balances = new Map<string, Decimal>();

  for (const record of table.rows) {
    const leg = parseLeg(record, columnCount, mapping, variant);
    const firstRow = seenIds.get(leg.id);
    if (firstRow !== undefined) {
      throw new DuplicateIdError(leg.id, leg.rowNumber, firstRow);
    }
    seenIds.set(leg.id, leg.rowNumber);
    applyBalance(leg, balances);
    legs.push(leg);
  }

  const built = buildOperations(legs, rates);
  return {
    formatId: format.id,
    trades: built.trades,
    movements: built.movements,
    incomes: built.incomes,
    transactions: legs.map(toTransaction),
    warnings: built.warnings,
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

function resolveRates(options: ImportOptions | undefined): readonly UnifiedExchangeRate[] {
  const rates = options?.fxRates ?? GFR_UNIFIED_RATES;
  assertFxRates(rates);
  return rates;
}

function parseLeg(
  record: CsvRecord,
  columnCount: number,
  mapping: readonly TypeMappingRule[],
  variant: 'v1' | 'v2',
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
  const rawType = requiredText(record, 3, 'Typ transakce');
  const currency = requiredText(record, 4, 'Měna').toUpperCase();
  const amount = requiredDecimal(record, 5, 'Částka');
  const fee = requiredDecimal(record, 6, 'Poplatek');
  const balance = requiredDecimal(record, 7, 'Zůstatek');
  const instant = parseBookedAt(bookedAt, record.lineNumber);
  const kind = resolveSourceKind(rawType, mapping);
  if (!kind) {
    throw new UnknownTypeError(record.lineNumber, maskIdentifiers(rawType));
  }

  const security = variant === 'v2' ? securityFromV2(record, kind) : securityFromKind(kind);

  return {
    rowNumber: record.lineNumber,
    id,
    sourceOperationId,
    bookedAt,
    rawType,
    instant: instant.getTime(),
    taxYear: taxYearInPrague(bookedAt, record.lineNumber),
    kind,
    currency,
    amount,
    fee,
    balance,
    security,
  };
}

function securityFromKind(kind: SourceKind): LegSecurity {
  return {
    productGroup: expectedGroup(kind),
    subtype: null,
    name: null,
    isin: null,
    nominal: null,
    issuerCountry: null,
    settlementDate: null,
    accruedInterest: null,
    withholdingTax: null,
  };
}

function securityFromV2(record: CsvRecord, kind: SourceKind): LegSecurity {
  const label = record.cells[8]?.trim() ?? '';
  const mapped =
    label === '' ? { productGroup: 'other' as const, subtype: null } : PRODUCT_LABELS[label];
  if (!mapped) {
    throw new InvalidRowError(
      record.lineNumber,
      `Column Produktová skupina value "${label}" is not a known product group.`,
    );
  }
  const expected = expectedGroup(kind);
  if (mapped.productGroup !== expected) {
    throw new InvalidRowError(
      record.lineNumber,
      `Produktová skupina "${label === '' ? 'prázdná' : label}" does not match transaction type "${maskIdentifiers(requiredText(record, 3, 'Typ transakce'))}".`,
    );
  }
  if (kind === 'coupon' && mapped.subtype !== 'bond') {
    throw new InvalidRowError(record.lineNumber, 'A coupon must be on a bond.');
  }

  const security: LegSecurity = {
    productGroup: mapped.productGroup,
    subtype: mapped.subtype,
    name: optionalText(record, 9),
    isin: optionalText(record, 10),
    nominal: optionalDecimal(record, 11, 'Nominál'),
    issuerCountry: optionalCountry(record),
    settlementDate: optionalSettlement(record),
    accruedInterest: optionalDecimal(record, 14, 'AÚV'),
    withholdingTax: optionalDecimal(record, 15, 'Sražená daň'),
  };
  assertSecurityShape(record, kind, security);
  return security;
}

function assertSecurityShape(record: CsvRecord, kind: SourceKind, security: LegSecurity): void {
  if (security.accruedInterest?.isNegative()) {
    throw new InvalidRowError(record.lineNumber, 'Column AÚV must not be negative.');
  }
  if (security.withholdingTax?.isNegative()) {
    throw new InvalidRowError(record.lineNumber, 'Column Sražená daň must not be negative.');
  }
  if (security.nominal?.isNegative()) {
    throw new InvalidRowError(record.lineNumber, 'Column Nominál must not be negative.');
  }

  if (security.productGroup === 'securities') {
    if (security.accruedInterest !== null && security.subtype !== 'bond') {
      throw new InvalidRowError(record.lineNumber, 'AÚV is only read on bond rows.');
    }
    if (security.withholdingTax !== null && !isIncomeKind(kind)) {
      throw new InvalidRowError(
        record.lineNumber,
        'Sražená daň is only read on dividend, coupon, and interest rows.',
      );
    }
    return;
  }

  if (security.productGroup === 'crypto') {
    if (
      security.subtype !== null ||
      security.isin !== null ||
      security.nominal !== null ||
      security.issuerCountry !== null ||
      security.settlementDate !== null ||
      security.accruedInterest !== null ||
      security.withholdingTax !== null
    ) {
      throw new InvalidRowError(
        record.lineNumber,
        'Crypto rows leave the securities columns empty.',
      );
    }
    return;
  }

  if (
    security.subtype !== null ||
    security.name !== null ||
    security.isin !== null ||
    security.nominal !== null ||
    security.issuerCountry !== null ||
    security.settlementDate !== null ||
    security.accruedInterest !== null
  ) {
    throw new InvalidRowError(
      record.lineNumber,
      'Cash, exchange, and interest rows leave the securities columns empty.',
    );
  }
  if (security.withholdingTax !== null && kind !== 'interest') {
    throw new InvalidRowError(record.lineNumber, 'Sražená daň is only read on income rows.');
  }
}

function expectedGroup(kind: SourceKind): ProductGroup {
  if (kind === 'crypto-buy' || kind === 'crypto-sell') {
    return 'crypto';
  }
  if (
    kind === 'securities-buy' ||
    kind === 'securities-sell' ||
    kind === 'dividend' ||
    kind === 'coupon'
  ) {
    return 'securities';
  }
  return 'other';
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

function buildOperations(legs: readonly ParsedLeg[], rates: readonly UnifiedExchangeRate[]): Built {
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
  const incomes: IncomeRecord[] = [];
  const warnings: ImportWarning[] = [];
  for (const [sourceOperationId, group] of groups) {
    const kind = singleKind(sourceOperationId, group);
    if (kind === 'crypto-buy' || kind === 'crypto-sell') {
      trades.push(mergeCrypto(sourceOperationId, kind, group, rates));
    } else if (kind === 'securities-buy' || kind === 'securities-sell') {
      trades.push(mergeSecurities(sourceOperationId, kind, group, rates, warnings));
    } else if (kind === 'fx') {
      movements.push(...fxMovements(sourceOperationId, group));
    } else if (isIncomeKind(kind)) {
      incomes.push(toIncome(sourceOperationId, kind, group, rates, warnings));
    } else {
      movements.push(toMovement(sourceOperationId, kind, group));
    }
  }

  trades.sort((left, right) => left.sequence - right.sequence);
  movements.sort((left, right) => left.rowNumber - right.rowNumber);
  incomes.sort((left, right) => left.rowNumber - right.rowNumber);
  warnings.sort((left, right) => left.rowNumber - right.rowNumber);
  return { trades, movements, incomes, warnings };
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

function mergeCrypto(
  sourceOperationId: string,
  kind: 'crypto-buy' | 'crypto-sell',
  group: readonly ParsedLeg[],
  rates: readonly UnifiedExchangeRate[],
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
  assertSameYear(sourceOperationId, group);
  assertSameIdentity(sourceOperationId, group);

  const completion = completionOf(sourceOperationId, group);
  const fees = legFees(quoteLeg, cryptoLeg);
  const primary = primaryFee(fees);
  const convertedFee = feesInCzk(group, completion.taxYear, rates);
  const rowNumbers = sortedRows(group);
  const sequence = rowNumbers[0];
  if (sequence === undefined) {
    throw new TradeLegsError(sourceOperationId, [], `Trade ${sourceOperationId} has no rows.`);
  }
  const czkAmount = quoteLeg.amount.abs();

  return {
    sourceOperationId,
    side: kind === 'crypto-buy' ? 'buy' : 'sell',
    asset: cryptoLeg.currency,
    quantity,
    czkAmount,
    fee: primary.fee,
    feeCurrency: primary.feeCurrency,
    fees,
    unitPriceCzk: czkAmount.div(quantity),
    bookedAt: completion.bookedAt,
    taxYear: completion.taxYear,
    productGroup: 'crypto',
    subtype: null,
    name: cryptoLeg.security.name,
    sourceType: maskIdentifiers(cryptoLeg.rawType),
    quoteCurrency: QUOTE_CURRENCY,
    quoteAmount: czkAmount,
    isin: null,
    nominal: null,
    issuerCountry: null,
    settlementDate: null,
    accruedInterest: null,
    accruedInterestCzk: null,
    feeCzk: convertedFee.feeCzk,
    feeCzkComplete: convertedFee.complete,
    fxStatus: 'native',
    fxSource: null,
    fxRate: null,
    sequence,
    rowNumbers,
  };
}

function mergeSecurities(
  sourceOperationId: string,
  kind: 'securities-buy' | 'securities-sell',
  group: readonly ParsedLeg[],
  rates: readonly UnifiedExchangeRate[],
  warnings: ImportWarning[],
): Trade {
  if (group.length !== 2) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Trade ${sourceOperationId} must have two legs, one cash and one instrument, but has ${group.length} (rows ${rowList(group)}).`,
    );
  }
  const cash = group.filter((leg) => FIAT.has(leg.currency));
  const asset = group.filter((leg) => !FIAT.has(leg.currency));
  const cashLeg = cash[0];
  const assetLeg = asset[0];
  if (cash.length !== 1 || asset.length !== 1 || !cashLeg || !assetLeg) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Trade ${sourceOperationId} must have one CZK, USD, or EUR leg and one instrument leg (rows ${rowList(group)}).`,
    );
  }
  if (kind === 'securities-buy' && (cashLeg.amount.gt(0) || assetLeg.amount.lt(0))) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Buy ${sourceOperationId} must spend cash and receive the instrument (rows ${rowList(group)}).`,
    );
  }
  if (kind === 'securities-sell' && (cashLeg.amount.lt(0) || assetLeg.amount.gt(0))) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Sell ${sourceOperationId} must spend the instrument and receive cash (rows ${rowList(group)}).`,
    );
  }

  const quantity = assetLeg.amount.abs();
  if (quantity.isZero()) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Trade ${sourceOperationId} has a zero quantity (rows ${rowList(group)}).`,
    );
  }
  assertSameYear(sourceOperationId, group);
  assertSameIdentity(sourceOperationId, group);

  const accrued = preferDecimal(
    sourceOperationId,
    group,
    'AÚV',
    cashLeg.security.accruedInterest,
    assetLeg.security.accruedInterest,
  );
  const cashAmount = cashLeg.amount.abs();
  const capitalQuote = accrued === null ? cashAmount : cashAmount.minus(accrued);
  if (capitalQuote.isNegative()) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Trade ${sourceOperationId} has accrued interest larger than the cash leg (rows ${rowList(group)}).`,
    );
  }

  const completion = completionOf(sourceOperationId, group);
  const capitalCzk = tryPrice(capitalQuote, cashLeg.currency, completion.taxYear, rates);
  const accruedCzk =
    accrued === null ? null : tryPrice(accrued, cashLeg.currency, completion.taxYear, rates);
  if (capitalCzk.czk === null) {
    warnings.push({
      code: 'fx-rate-missing',
      currency: cashLeg.currency,
      year: completion.taxYear,
      rowNumber: cashLeg.rowNumber,
      sourceOperationId,
      message: `No jednotný kurz is configured for ${cashLeg.currency} in ${completion.taxYear}. The trade stays in ${cashLeg.currency} and is not converted.`,
    });
  } else {
    noteRate(warnings, capitalCzk.rate, cashLeg);
  }

  const fees = legFees(cashLeg, assetLeg);
  const primary = primaryFee(fees);
  const convertedFee = feesInCzk(group, completion.taxYear, rates);
  const rowNumbers = sortedRows(group);
  const sequence = rowNumbers[0];
  if (sequence === undefined) {
    throw new TradeLegsError(sourceOperationId, [], `Trade ${sourceOperationId} has no rows.`);
  }
  const security = preferSecurity(sourceOperationId, group, assetLeg.security, cashLeg.security);
  if (security.settlementDate === null) {
    warnings.push({
      code: 'settlement-date-missing',
      currency: assetLeg.currency,
      year: completion.taxYear,
      rowNumber: assetLeg.rowNumber,
      sourceOperationId,
      message: `Trade ${sourceOperationId} has no settlement date. The time test uses the trade date.`,
    });
  }

  return {
    sourceOperationId,
    side: kind === 'securities-buy' ? 'buy' : 'sell',
    asset: assetLeg.currency,
    quantity,
    czkAmount: capitalCzk.czk,
    fee: primary.fee,
    feeCurrency: primary.feeCurrency,
    fees,
    unitPriceCzk: capitalCzk.czk === null ? null : capitalCzk.czk.div(quantity),
    bookedAt: completion.bookedAt,
    taxYear: completion.taxYear,
    productGroup: 'securities',
    subtype: security.subtype,
    name: security.name,
    sourceType: maskIdentifiers(assetLeg.rawType),
    quoteCurrency: cashLeg.currency,
    quoteAmount: capitalQuote,
    isin: security.isin,
    nominal: security.nominal,
    issuerCountry: security.issuerCountry,
    settlementDate: security.settlementDate,
    accruedInterest: accrued,
    accruedInterestCzk: accrued === null ? null : (accruedCzk?.czk ?? null),
    feeCzk: convertedFee.feeCzk,
    feeCzkComplete: convertedFee.complete,
    fxStatus: fxStatusOf(cashLeg.currency, capitalCzk.rate),
    fxSource: capitalCzk.rate?.source ?? null,
    fxRate: capitalCzk.rate?.czkPerUnit ?? null,
    sequence,
    rowNumbers,
  };
}

function fxMovements(sourceOperationId: string, group: readonly ParsedLeg[]): AccountMovement[] {
  if (group.length !== 2) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Currency exchange ${sourceOperationId} must have two cash legs, found ${group.length} (rows ${rowList(group)}).`,
    );
  }
  if (group.some((leg) => !FIAT.has(leg.currency))) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Currency exchange ${sourceOperationId} must be between CZK, USD, and EUR (rows ${rowList(group)}).`,
    );
  }
  return group.map((leg) => movementFromLeg(sourceOperationId, 'fx', leg));
}

function toIncome(
  sourceOperationId: string,
  kind: IncomeKind,
  group: readonly ParsedLeg[],
  rates: readonly UnifiedExchangeRate[],
  warnings: ImportWarning[],
): IncomeRecord {
  if (group.length !== 1) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Income ${sourceOperationId} must be a single row, found ${group.length} (rows ${rowList(group)}).`,
    );
  }
  const leg = group[0];
  if (!leg) {
    throw new TradeLegsError(sourceOperationId, [], `Income ${sourceOperationId} has no rows.`);
  }
  if (leg.amount.isNegative()) {
    throw new InvalidRowError(leg.rowNumber, 'Income amount must not be negative.');
  }
  const withheld = leg.security.withholdingTax;
  if (withheld === null) {
    throw new InvalidRowError(leg.rowNumber, 'Column Sražená daň is empty on an income row.');
  }
  const gross = leg.amount.plus(withheld);
  const netCzk = tryPrice(leg.amount, leg.currency, leg.taxYear, rates);
  const taxCzk = tryPrice(withheld, leg.currency, leg.taxYear, rates);
  const grossCzk = tryPrice(gross, leg.currency, leg.taxYear, rates);
  if (!netCzk.rate && leg.currency !== QUOTE_CURRENCY) {
    warnings.push({
      code: 'fx-rate-missing',
      currency: leg.currency,
      year: leg.taxYear,
      rowNumber: leg.rowNumber,
      sourceOperationId,
      message: `No jednotný kurz is configured for ${leg.currency} in ${leg.taxYear}. The income stays in ${leg.currency} and is not converted.`,
    });
  } else if (netCzk.rate?.status === 'placeholder') {
    noteRate(warnings, netCzk.rate, leg);
  }

  return {
    id: leg.id,
    sourceOperationId,
    bookedAt: leg.bookedAt,
    taxYear: leg.taxYear,
    kind,
    currency: leg.currency,
    netAmount: leg.amount,
    withholdingTax: withheld,
    grossAmount: gross,
    netAmountCzk: netCzk.czk,
    withholdingTaxCzk: taxCzk.czk,
    grossAmountCzk: grossCzk.czk,
    productGroup: leg.security.productGroup,
    subtype: leg.security.subtype,
    name: leg.security.name,
    isin: leg.security.isin,
    nominal: leg.security.nominal,
    issuerCountry: leg.security.issuerCountry,
    rowNumber: leg.rowNumber,
    fxStatus: fxStatusOf(leg.currency, netCzk.rate),
    fxSource: netCzk.rate?.source ?? null,
    fxRate: netCzk.rate?.czkPerUnit ?? null,
  };
}

function toMovement(
  sourceOperationId: string,
  kind: MovementKind,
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
  return movementFromLeg(sourceOperationId, kind, leg);
}

function movementFromLeg(
  sourceOperationId: string,
  kind: MovementKind,
  leg: ParsedLeg,
): AccountMovement {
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

function toTransaction(leg: ParsedLeg): Transaction {
  const type = isMovementKind(leg.kind)
    ? MOVEMENT_DESCRIPTION[leg.kind]
    : maskIdentifiers(leg.rawType);
  return createTransaction({
    id: leg.id,
    sourceOperationId: leg.sourceOperationId,
    bookedAt: leg.bookedAt,
    type,
    currency: leg.currency,
    amount: leg.amount.toString(),
    fee: leg.fee.toString(),
    balance: leg.balance.toString(),
    productGroup: leg.security.productGroup,
    name: leg.security.name,
    subtype: leg.security.subtype,
    isin: leg.security.isin,
    nominal: leg.security.nominal?.toString() ?? null,
    issuerCountry: leg.security.issuerCountry,
    settlementDate: leg.security.settlementDate,
    accruedInterest: leg.security.accruedInterest?.toString() ?? null,
    withholdingTax: leg.security.withholdingTax?.toString() ?? null,
  });
}

function isMovementKind(kind: SourceKind): kind is MovementKind {
  return (
    kind === 'deposit' ||
    kind === 'withdrawal' ||
    kind === 'p2p-in' ||
    kind === 'p2p-out' ||
    kind === 'fx'
  );
}

function tryPrice(
  amount: Decimal,
  currency: string,
  year: number,
  rates: readonly UnifiedExchangeRate[],
): { readonly czk: Decimal | null; readonly rate: UnifiedExchangeRate | null } {
  if (currency === QUOTE_CURRENCY) {
    return { czk: amount, rate: null };
  }
  const entry = findUnifiedRate(rates, currency, year);
  if (!entry) {
    return { czk: null, rate: null };
  }
  return { czk: amount.times(entry.czkPerUnit), rate: entry };
}

function fxStatusOf(currency: string, rate: UnifiedExchangeRate | null): IncomeRecord['fxStatus'] {
  if (currency === QUOTE_CURRENCY) {
    return 'native';
  }
  if (!rate) {
    return 'missing';
  }
  return rate.status;
}

function noteRate(
  warnings: ImportWarning[],
  rate: UnifiedExchangeRate | null,
  leg: ParsedLeg,
): void {
  if (rate?.status !== 'placeholder') {
    return;
  }
  warnings.push({
    code: 'fx-rate-placeholder',
    currency: rate.currency,
    year: rate.year,
    rowNumber: leg.rowNumber,
    sourceOperationId: leg.sourceOperationId,
    message: `The jednotný kurz for ${rate.currency} in ${rate.year} is a placeholder (${rate.source}), not a verified GFŘ figure.`,
  });
}

function feesInCzk(
  legs: readonly ParsedLeg[],
  year: number,
  rates: readonly UnifiedExchangeRate[],
): { readonly feeCzk: Decimal; readonly complete: boolean } {
  let total = ZERO;
  let complete = true;
  for (const leg of legs) {
    if (leg.fee.isZero()) {
      continue;
    }
    const absolute = leg.fee.abs();
    if (leg.currency === QUOTE_CURRENCY) {
      total = total.plus(absolute);
      continue;
    }
    const converted = tryPrice(absolute, leg.currency, year, rates);
    if (converted.czk === null) {
      complete = false;
      continue;
    }
    total = total.plus(converted.czk);
  }
  return { feeCzk: total, complete };
}

function assertSameYear(sourceOperationId: string, group: readonly ParsedLeg[]): void {
  const first = group[0];
  if (!first) {
    return;
  }
  for (const leg of group) {
    if (leg.taxYear !== first.taxYear) {
      throw new TradeLegsError(
        sourceOperationId,
        group.map((item) => item.rowNumber),
        `Trade ${sourceOperationId} has legs in tax years ${first.taxYear} and ${leg.taxYear} (rows ${rowList(group)}).`,
      );
    }
  }
}

function assertSameIdentity(sourceOperationId: string, group: readonly ParsedLeg[]): void {
  const first = group[0];
  if (!first) {
    return;
  }
  for (const leg of group) {
    const left = first.security;
    const right = leg.security;
    if (left.productGroup !== right.productGroup || left.subtype !== right.subtype) {
      throw new TradeLegsError(
        sourceOperationId,
        group.map((item) => item.rowNumber),
        `Trade ${sourceOperationId} mixes product groups (rows ${rowList(group)}).`,
      );
    }
    if (
      left.name !== right.name ||
      left.isin !== right.isin ||
      left.issuerCountry !== right.issuerCountry ||
      left.settlementDate !== right.settlementDate ||
      !sameMoney(left.nominal, right.nominal)
    ) {
      throw new TradeLegsError(
        sourceOperationId,
        group.map((item) => item.rowNumber),
        `Trade ${sourceOperationId} has different security details on its legs (rows ${rowList(group)}).`,
      );
    }
  }
}

function preferDecimal(
  sourceOperationId: string,
  group: readonly ParsedLeg[],
  label: string,
  left: Decimal | null,
  right: Decimal | null,
): Decimal | null {
  if (left === null) {
    return right;
  }
  if (right === null) {
    return left;
  }
  if (!left.equals(right)) {
    throw new TradeLegsError(
      sourceOperationId,
      group.map((leg) => leg.rowNumber),
      `Trade ${sourceOperationId} has different ${label} on its legs (rows ${rowList(group)}).`,
    );
  }
  return left;
}

function preferSecurity(
  sourceOperationId: string,
  group: readonly ParsedLeg[],
  asset: LegSecurity,
  cash: LegSecurity,
): LegSecurity {
  return {
    productGroup: 'securities',
    subtype: asset.subtype,
    name: asset.name ?? cash.name,
    isin: asset.isin ?? cash.isin,
    nominal: asset.nominal ?? cash.nominal,
    issuerCountry: asset.issuerCountry ?? cash.issuerCountry,
    settlementDate: asset.settlementDate ?? cash.settlementDate,
    accruedInterest: preferDecimal(
      sourceOperationId,
      group,
      'AÚV',
      asset.accruedInterest,
      cash.accruedInterest,
    ),
    withholdingTax: null,
  };
}

function sameMoney(left: Decimal | null, right: Decimal | null): boolean {
  if (left === null || right === null) {
    return left === right;
  }
  return left.equals(right);
}

function completionOf(sourceOperationId: string, group: readonly ParsedLeg[]): ParsedLeg {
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
  return secondLeg.instant > firstLeg.instant ? secondLeg : firstLeg;
}

function legFees(quote: ParsedLeg, asset: ParsedLeg): TradeFee[] {
  const fees: TradeFee[] = [];
  pushFee(fees, quote.currency, quote.fee);
  pushFee(fees, asset.currency, asset.fee);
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

function sortedRows(group: readonly ParsedLeg[]): number[] {
  return group.map((leg) => leg.rowNumber).sort((left, right) => left - right);
}

function requiredText(record: CsvRecord, index: number, column: string): string {
  const value = record.cells[index]?.trim() ?? '';
  if (value === '') {
    throw new InvalidRowError(record.lineNumber, `Column ${column} is empty.`);
  }
  return value;
}

function optionalText(record: CsvRecord, index: number): string | null {
  const value = record.cells[index]?.trim() ?? '';
  return value === '' ? null : value;
}

function optionalCountry(record: CsvRecord): string | null {
  const value = optionalText(record, 12);
  return value === null ? null : value.toUpperCase();
}

function optionalSettlement(record: CsvRecord): string | null {
  const value = optionalText(record, 13);
  if (value === null) {
    return null;
  }
  const match = ISO_DATE.exec(value);
  if (!match) {
    throw new InvalidRowError(
      record.lineNumber,
      `Column Datum vypořádání value "${value}" is not YYYY-MM-DD.`,
    );
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== day
  ) {
    throw new InvalidRowError(
      record.lineNumber,
      `Column Datum vypořádání value "${value}" is not a calendar date.`,
    );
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

function optionalDecimal(record: CsvRecord, index: number, column: string): Decimal | null {
  const value = record.cells[index]?.trim() ?? '';
  if (value === '') {
    return null;
  }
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
