import { InvalidRulesError } from './errors.js';
import {
  resolveFeeTreatment,
  type CalculationOptions,
  type FeeTreatment,
} from './fee-treatment.js';
import { computeFifo, type FifoLotRow } from './fifo.js';
import { Decimal, decimal } from './money.js';
import type { AccountMovement, ImportResult, Trade } from './model.js';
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
   * Gross proceeds of every crypto sale in the tax year, including sales that
   * also pass the time test. The statutory value test (§ 4(1)(zj) ZDP) is this
   * aggregate, not the gain.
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
}

/**
 * Build the year summary from a full-history import.
 * FIFO runs on every trade; the time test and the value test read `rules`
 * and do not embed a year count or a CZK limit of their own.
 */
export function buildYearReport(
  importResult: ImportResult,
  year: number,
  rules: TaxYearRules,
  options?: CalculationOptions,
): YearReport {
  assertRules(year, rules);
  const feeTreatment = resolveFeeTreatment(options);
  const fifo = computeFifo(importResult.trades, { feeTreatment });
  const salesThisYear = new Set(
    importResult.trades
      .filter((trade) => trade.side === 'sell' && trade.taxYear === year)
      .map((trade) => trade.sourceOperationId),
  );
  const yearLots = fifo.rows.filter((row) => salesThisYear.has(row.saleOperationId));
  const grossProceedsCzk = sumDecimals(yearLots.map((row) => row.proceedsCzk));
  const valueExempt = grossProceedsCzk.lte(rules.valueTestLimitCzk);

  const lots = yearLots.map((row) => classifyLot(row, rules, valueExempt));
  const exemptLots = lots.filter((row) => row.exempt);
  const taxableLots = lots.filter((row) => !row.exempt);

  return {
    taxYear: year,
    feeTreatment,
    rules,
    lots,
    trades: tradesForReport(importResult.trades, year, yearLots),
    movements: importResult.movements.filter((movement) => movement.taxYear === year),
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

function assertRules(year: number, rules: TaxYearRules): void {
  if (!Number.isInteger(year)) {
    throw new InvalidRulesError(`Tax year ${String(year)} is not a whole year.`);
  }
  if (rules.productGroup !== 'crypto') {
    throw new InvalidRulesError(
      `Tax rules for product group "${rules.productGroup}" are not implemented. This core covers crypto only.`,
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
