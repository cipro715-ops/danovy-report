import { InvalidRulesError, MissingFxRateError } from './errors.js';
import {
  feeTreatmentForGroup,
  type CalculationOptions,
  type FeeTreatment,
} from './fee-treatment.js';
import { computeFifo, type FifoLotRow } from './fifo.js';
import { Decimal, decimal, roundCzk } from './money.js';
import type { AccountMovement, ImportResult, IncomeRecord, Trade } from './model.js';
import { holdingExceedsYears } from './prague-time.js';
import type { TaxYearRules } from './tax-year-rules.js';

const ZERO = decimal('0');

export type ExemptionReason = 'none' | 'time-test' | 'value-test' | 'time-and-value-test';

export interface ReportLotRow extends FifoLotRow {
  /** Held strictly longer than `rules.timeTestYears`. */
  readonly timeTestExempt: boolean;
  /** The year's gross proceeds are within `rules.valueTestLimitCzk`. */
  readonly valueTestExempt: boolean;
  /** Exempt under the time test, the value test, or both. */
  readonly exempt: boolean;
  readonly exemptionReason: ExemptionReason;
}

export interface YearTotals {
  readonly proceedsCzk: Decimal;
  readonly costsCzk: Decimal;
  /** Proceeds minus costs. A loss is negative. The § 10 floor at zero is not applied. */
  readonly gainLossCzk: Decimal;
}

export interface ValueTestResult {
  /**
   * Gross capital proceeds of every sale in this product group and tax year,
   * including sales that also pass the time test. Bond AÚV is not included.
   * The figure is rounded to haléře. The statutory value test is this aggregate, not the gain.
   */
  readonly grossProceedsCzk: Decimal;
  readonly limitCzk: Decimal;
  /** True when `grossProceedsCzk` is less than or equal to the limit. */
  readonly exempt: boolean;
}

/**
 * One tax year, ready for the report.
 * Lot rows are the sales of that year (acquisitions may be older). Movements
 * are only the movements booked in that year. `trades` includes those sales
 * and the buys that opened the consumed lots, so each informational fee is
 * available once.
 */
/**
 * One product group inside a year. Crypto and securities are never added together.
 * The top-level fields of `YearReport` repeat the crypto group when crypto rules
 * were supplied, so existing callers keep reading one crypto result.
 */
export interface GroupYearResult {
  readonly productGroup: 'crypto' | 'securities';
  readonly feeTreatment: FeeTreatment;
  readonly rules: TaxYearRules;
  readonly lots: readonly ReportLotRow[];
  readonly trades: readonly Trade[];
  readonly valueTest: ValueTestResult;
  readonly totals: YearTotals;
  readonly exempt: YearTotals;
  readonly taxable: YearTotals;
}

/**
 * Bond accrued interest kept out of FIFO cost and proceeds.
 * `confirmation` stays pending until a tax advisor accepts the split.
 */
export interface AccruedInterestEntry {
  readonly sourceOperationId: string;
  readonly asset: string;
  readonly name: string | null;
  readonly isin: string | null;
  readonly side: 'buy' | 'sell';
  readonly bookedAt: string;
  readonly taxYear: number;
  readonly currency: string;
  readonly amount: Decimal;
  readonly amountCzk: Decimal;
  readonly includedInGain: false;
  readonly confirmation: 'pending-tax-advisor';
}

export interface YearReport {
  readonly taxYear: number;
  readonly feeTreatment: FeeTreatment;
  readonly rules: TaxYearRules;
  readonly lots: readonly ReportLotRow[];
  readonly trades: readonly Trade[];
  readonly movements: readonly AccountMovement[];
  readonly valueTest: ValueTestResult;
  readonly totals: YearTotals;
  readonly exempt: YearTotals;
  readonly taxable: YearTotals;
  readonly groups: readonly GroupYearResult[];
  /** Income booked in this tax year. CZK fields are rounded to haléře. */
  readonly incomes: readonly IncomeRecord[];
  /** Bond AÚV on trades booked in this tax year. Not part of `totals`. */
  readonly accruedInterest: readonly AccruedInterestEntry[];
}

/**
 * Calendar years present on the import that the caller's rules cover.
 * A year counts when any trade, account movement, or income is booked in it.
 * Years before `supportedFromYear` are omitted. The result is ascending;
 * the last entry is the default selection. Pass the same `ImportResult` to
 * `buildYearReport` for each year — the CSV is not read again.
 */
export function availableTaxYears(
  imported: ImportResult,
  supportedFromYear: number,
): readonly number[] {
  if (!Number.isInteger(supportedFromYear)) {
    throw new InvalidRulesError(
      `Supported-from year ${String(supportedFromYear)} is not a whole year.`,
    );
  }
  const years = new Set<number>();
  for (const trade of imported.trades) {
    years.add(trade.taxYear);
  }
  for (const movement of imported.movements) {
    years.add(movement.taxYear);
  }
  for (const income of imported.incomes) {
    years.add(income.taxYear);
  }
  return [...years].filter((year) => year >= supportedFromYear).sort((left, right) => left - right);
}

/**
 * Build the year summary from a full-history import.
 * FIFO runs on every trade; the time test and the value test read `rules`
 * and do not embed a year count or a CZK limit of their own.
 */
export function buildYearReport(
  importResult: ImportResult,
  year: number,
  rules: TaxYearRules | readonly TaxYearRules[],
  options?: CalculationOptions,
): YearReport {
  const ruleList = Array.isArray(rules) ? rules : [rules];
  if (ruleList.length === 0) {
    throw new InvalidRulesError('At least one tax-year rule set is required.');
  }
  const seen = new Set<string>();
  for (const rule of ruleList) {
    assertRules(year, rule);
    if (seen.has(rule.productGroup)) {
      throw new InvalidRulesError(
        `Tax rules for product group "${rule.productGroup}" were supplied twice.`,
      );
    }
    seen.add(rule.productGroup);
  }

  assertYearRates(importResult, year);
  const groups = ruleList.map((rule) => buildGroup(importResult, year, rule, options));
  const primary = groups.find((group) => group.productGroup === 'crypto') ?? groups[0];
  if (!primary) {
    throw new InvalidRulesError('At least one tax-year rule set is required.');
  }

  return {
    taxYear: year,
    feeTreatment: primary.feeTreatment,
    rules: primary.rules,
    lots: primary.lots,
    trades: primary.trades,
    movements: importResult.movements.filter((movement) => movement.taxYear === year),
    valueTest: primary.valueTest,
    totals: primary.totals,
    exempt: primary.exempt,
    taxable: primary.taxable,
    groups,
    incomes: importResult.incomes.filter((income) => income.taxYear === year).map(roundIncome),
    accruedInterest: accruedInterestForYear(importResult.trades, year),
  };
}

function buildGroup(
  importResult: ImportResult,
  year: number,
  rules: TaxYearRules,
  options: CalculationOptions | undefined,
): GroupYearResult {
  const productGroup = rules.productGroup;
  if (productGroup !== 'crypto' && productGroup !== 'securities') {
    throw new InvalidRulesError(
      `Tax rules for product group "${productGroup}" are not implemented.`,
    );
  }
  const feeTreatment = feeTreatmentForGroup(productGroup, options);
  const groupTrades = importResult.trades.filter(
    (trade) => trade.productGroup === productGroup && trade.czkAmount !== null,
  );
  const fifo = computeFifo(groupTrades, {
    feeTreatmentByGroup: { [productGroup]: feeTreatment },
  });
  const salesThisYear = new Set(
    groupTrades
      .filter((trade) => trade.side === 'sell' && trade.taxYear === year)
      .map((trade) => trade.sourceOperationId),
  );
  const yearLots = roundReportedLots(
    fifo.rows.filter((row) => salesThisYear.has(row.saleOperationId)),
  );
  const grossProceedsCzk = sumDecimals(yearLots.map((row) => row.proceedsCzk));
  const valueExempt = grossProceedsCzk.lte(rules.valueTestLimitCzk);
  const lots = yearLots.map((row) => classifyLot(row, rules, valueExempt));
  const exemptLots = lots.filter((row) => row.exempt);
  const taxableLots = lots.filter((row) => !row.exempt);

  return {
    productGroup,
    feeTreatment,
    rules,
    lots,
    trades: tradesForReport(groupTrades, year, yearLots),
    valueTest: {
      grossProceedsCzk,
      limitCzk: rules.valueTestLimitCzk,
      exempt: valueExempt,
    },
    totals: totalsOf(lots),
    exempt: totalsOf(exemptLots),
    taxable: totalsOf(taxableLots),
  };
}

function classifyLot(row: FifoLotRow, rules: TaxYearRules, valueExempt: boolean): ReportLotRow {
  const timeTestExempt = holdingExceedsYears(row.holdingPeriod, rules.timeTestYears);
  const exempt = timeTestExempt || valueExempt;
  return {
    ...row,
    timeTestExempt,
    valueTestExempt: valueExempt,
    exempt,
    exemptionReason: exemptionReason(timeTestExempt, valueExempt),
  };
}

function exemptionReason(timeTestExempt: boolean, valueTestExempt: boolean): ExemptionReason {
  if (timeTestExempt && valueTestExempt) {
    return 'time-and-value-test';
  }
  if (timeTestExempt) {
    return 'time-test';
  }
  if (valueTestExempt) {
    return 'value-test';
  }
  return 'none';
}

function tradesForReport(
  trades: readonly Trade[],
  year: number,
  lots: readonly FifoLotRow[],
): Trade[] {
  const needed = new Set<string>();
  for (const trade of trades) {
    if (trade.taxYear === year) {
      needed.add(trade.sourceOperationId);
    }
  }
  for (const lot of lots) {
    needed.add(lot.saleOperationId);
    needed.add(lot.lotOperationId);
  }
  return trades.filter((trade) => needed.has(trade.sourceOperationId));
}

function totalsOf(
  rows: readonly { proceedsCzk: Decimal; costBasisCzk: Decimal; gainLossCzk: Decimal }[],
): YearTotals {
  return {
    proceedsCzk: sumDecimals(rows.map((row) => row.proceedsCzk)),
    costsCzk: sumDecimals(rows.map((row) => row.costBasisCzk)),
    gainLossCzk: sumDecimals(rows.map((row) => row.gainLossCzk)),
  };
}

function sumDecimals(values: readonly Decimal[]): Decimal {
  return values.reduce((total, value) => total.plus(value), ZERO);
}

function roundReportedLots(rows: readonly FifoLotRow[]): FifoLotRow[] {
  const groups = new Map<string, FifoLotRow[]>();
  for (const row of rows) {
    const list = groups.get(row.saleOperationId);
    if (list) {
      list.push(row);
    } else {
      groups.set(row.saleOperationId, [row]);
    }
  }
  const rounded = new Map<FifoLotRow, { proceeds: Decimal; cost: Decimal }>();
  for (const list of groups.values()) {
    let proceedsLeft = roundCzk(sumDecimals(list.map((row) => row.proceedsCzk)));
    let costLeft = roundCzk(sumDecimals(list.map((row) => row.costBasisCzk)));
    list.forEach((row, index) => {
      const last = index === list.length - 1;
      const proceeds = last ? proceedsLeft : roundCzk(row.proceedsCzk);
      const cost = last ? costLeft : roundCzk(row.costBasisCzk);
      proceedsLeft = proceedsLeft.minus(proceeds);
      costLeft = costLeft.minus(cost);
      rounded.set(row, { proceeds, cost });
    });
  }
  return rows.map((row) => {
    const money = rounded.get(row);
    if (!money) {
      return row;
    }
    return {
      ...row,
      proceedsCzk: money.proceeds,
      costBasisCzk: money.cost,
      gainLossCzk: money.proceeds.minus(money.cost),
    };
  });
}

function roundIncome(income: IncomeRecord): IncomeRecord {
  return {
    ...income,
    netAmountCzk: income.netAmountCzk === null ? null : roundCzk(income.netAmountCzk),
    withholdingTaxCzk:
      income.withholdingTaxCzk === null ? null : roundCzk(income.withholdingTaxCzk),
    grossAmountCzk: income.grossAmountCzk === null ? null : roundCzk(income.grossAmountCzk),
  };
}

function accruedInterestForYear(trades: readonly Trade[], year: number): AccruedInterestEntry[] {
  const entries: AccruedInterestEntry[] = [];
  for (const trade of trades) {
    if (
      trade.taxYear !== year ||
      trade.accruedInterest === null ||
      trade.accruedInterestCzk === null
    ) {
      continue;
    }
    entries.push({
      sourceOperationId: trade.sourceOperationId,
      asset: trade.asset,
      name: trade.name,
      isin: trade.isin,
      side: trade.side,
      bookedAt: trade.bookedAt,
      taxYear: trade.taxYear,
      currency: trade.quoteCurrency,
      amount: trade.accruedInterest,
      amountCzk: roundCzk(trade.accruedInterestCzk),
      includedInGain: false,
      confirmation: 'pending-tax-advisor',
    });
  }
  return entries;
}

function assertYearRates(importResult: ImportResult, year: number): void {
  const trade = importResult.trades.find(
    (item) => item.taxYear === year && item.fxStatus === 'missing',
  );
  if (trade) {
    throw new MissingFxRateError(trade.quoteCurrency, year, trade.sourceOperationId);
  }
  const income = importResult.incomes.find(
    (item) => item.taxYear === year && item.fxStatus === 'missing',
  );
  if (income) {
    throw new MissingFxRateError(income.currency, year, income.sourceOperationId);
  }
}

function assertRules(year: number, rules: TaxYearRules): void {
  if (!Number.isInteger(year)) {
    throw new InvalidRulesError(`Tax year ${String(year)} is not a whole year.`);
  }
  if (rules.productGroup !== 'crypto' && rules.productGroup !== 'securities') {
    throw new InvalidRulesError(
      `Tax rules for product group "${rules.productGroup}" are not implemented.`,
    );
  }
  if (rules.taxYear !== year) {
    throw new InvalidRulesError(
      `Tax rules are for ${rules.taxYear}, but the report was requested for ${year}.`,
    );
  }
  if (year < rules.effectiveFromYear) {
    throw new InvalidRulesError(
      `Tax year ${year} is before these rules take effect (${rules.effectiveFromYear}).`,
    );
  }
  if (!Number.isInteger(rules.timeTestYears) || rules.timeTestYears < 0) {
    throw new InvalidRulesError('timeTestYears must be a whole number of years, zero or greater.');
  }
  if (!(rules.valueTestLimitCzk instanceof Decimal) || rules.valueTestLimitCzk.isNegative()) {
    throw new InvalidRulesError('valueTestLimitCzk must be a non-negative Decimal.');
  }
}
