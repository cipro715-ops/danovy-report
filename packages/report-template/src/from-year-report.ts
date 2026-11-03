import {
  buildYearReport,
  decimal,
  PRODUCT_GROUPS,
  type Decimal,
  type ImportResult,
  type ReportLotRow,
  type YearReport,
} from '@danovy-report/core';
import { formatMoneyCzk } from './format.js';
import { czechYearCount, isProvisionalTaxYear, rulesForTaxYear } from './rules.js';
import { defaultFaq, defaultReportTexts } from './texts.js';
import type { ProductGroupSummary, RealizedLotRow, ReportTexts, TaxReport } from './types.js';

const ZERO = decimal('0');

export interface TaxReportBuildOptions {
  readonly clientName: string;
  readonly accountId: string;
  /** Issue date as `YYYY-MM-DD`. */
  readonly issuedOn: string;
  readonly texts?: ReportTexts;
}

/** Calendar years present on trades or account movements, ascending. */
export function taxYearsInImport(imported: ImportResult): readonly number[] {
  const years = new Set<number>();
  for (const trade of imported.trades) {
    years.add(trade.taxYear);
  }
  for (const movement of imported.movements) {
    years.add(movement.taxYear);
  }
  return [...years].sort((left, right) => left - right);
}

/**
 * `YYYY-MM-DD` of an ISO timestamp in Europe/Prague.
 * The offset on the input decides the instant; the calendar day is Prague's.
 */
export function pragueIsoDate(isoTimestamp: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Prague',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(isoTimestamp));
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const day = parts.find((part) => part.type === 'day')?.value;
  if (year === undefined || month === undefined || day === undefined) {
    throw new Error(`Cannot read a Prague calendar date from ${isoTimestamp}`);
  }
  return `${year}-${month}-${day}`;
}

/**
 * Map a core `YearReport` onto the template model.
 * Securities fields and the tax base are `null`: this core does not provide them,
 * and they do not apply to crypto. A zero fee stays a zero.
 */
export function taxReportFromYearReport(
  yearReport: YearReport,
  options: TaxReportBuildOptions & { readonly provisional: boolean },
): TaxReport {
  const prepared = textsFor(yearReport, options.texts ?? defaultReportTexts, options.provisional);
  const year = String(yearReport.taxYear);

  return {
    clientName: options.clientName,
    accountId: options.accountId,
    taxYear: yearReport.taxYear,
    periodFrom: `${year}-01-01`,
    periodTo: `${year}-12-31`,
    issuedOn: options.issuedOn,
    includedProductGroups: yearReport.lots.length > 0 ? ['crypto'] : [],
    summaries: summariesFor(yearReport),
    lots: lotsFor(yearReport),
    securities: [],
    incomes: [],
    faq: defaultFaq,
    texts: prepared.texts,
    provisionalNote: prepared.provisionalNote,
  };
}

/** Import is already parsed. Builds the year with `rulesForTaxYear` and maps it. */
export function taxReportForYear(
  imported: ImportResult,
  year: number,
  options: TaxReportBuildOptions,
): TaxReport {
  const yearReport = buildYearReport(imported, year, rulesForTaxYear(year));
  return taxReportFromYearReport(yearReport, {
    ...options,
    provisional: isProvisionalTaxYear(year),
  });
}

function textsFor(
  yearReport: YearReport,
  texts: ReportTexts,
  provisional: boolean,
): { readonly texts: ReportTexts; readonly provisionalNote: string | null } {
  if (!provisional) return { texts, provisionalNote: null };
  const note = texts.provisionalRulesNote
    .replaceAll('{year}', String(yearReport.taxYear))
    .replaceAll('{timeTest}', czechYearCount(yearReport.rules.timeTestYears))
    .replaceAll(
      '{limit}',
      formatMoneyCzk(yearReport.rules.valueTestLimitCzk, texts.currencySuffixCzk),
    );
  return { texts, provisionalNote: note };
}

function summariesFor(yearReport: YearReport): readonly ProductGroupSummary[] {
  return PRODUCT_GROUPS.map((productGroup) => {
    if (productGroup !== 'crypto') {
      return {
        productGroup,
        tradeCount: 0,
        incomeCzk: ZERO,
        expenseCzk: ZERO,
        gainLossCzk: ZERO,
        feesCzk: ZERO,
        testNote: 'Žádný realizovaný obchod.',
      };
    }
    return {
      productGroup,
      tradeCount: new Set(yearReport.lots.map((lot) => lot.saleOperationId)).size,
      incomeCzk: yearReport.totals.proceedsCzk,
      expenseCzk: yearReport.totals.costsCzk,
      gainLossCzk: yearReport.totals.gainLossCzk,
      feesCzk: informationalSellFeesCzk(yearReport),
      testNote: cryptoTestNote(yearReport),
    };
  });
}

function informationalSellFeesCzk(yearReport: YearReport): Decimal {
  return yearReport.trades
    .filter(
      (trade) =>
        trade.side === 'sell' &&
        trade.taxYear === yearReport.taxYear &&
        trade.feeCurrency === 'CZK',
    )
    .reduce((total, trade) => total.plus(trade.fee), ZERO);
}

function cryptoTestNote(yearReport: YearReport): string {
  if (yearReport.lots.length === 0) return 'Žádný realizovaný prodej.';
  const passed = yearReport.lots.filter((lot) => lot.timeTestExempt).length;
  const time =
    passed === 0
      ? 'Časový test u lotů ne.'
      : passed === yearReport.lots.length
        ? 'Loty splňují časový test.'
        : 'Časový test jen u části lotů.';
  const value = yearReport.valueTest.exempt
    ? 'Hodnotový test v limitu.'
    : 'Hodnotový test nad limitem.';
  return `Informativní. ${value} ${time}`;
}

function lotsFor(yearReport: YearReport): readonly RealizedLotRow[] {
  const ordinal = new Map<string, number>();
  return yearReport.lots.map((lot) => {
    const next = (ordinal.get(lot.saleOperationId) ?? 0) + 1;
    ordinal.set(lot.saleOperationId, next);
    return lotRow(lot, next);
  });
}

function lotRow(lot: ReportLotRow, ordinal: number): RealizedLotRow {
  return {
    id: `${lot.saleOperationId}:${lot.lotOperationId}:${ordinal}`,
    productGroup: 'crypto',
    productName: lot.asset,
    isinOrId: null,
    lotLabel: `${lot.saleOperationId} · lot ${ordinal}`,
    acquiredOn: pragueIsoDate(lot.acquiredAt),
    disposedOn: pragueIsoDate(lot.soldAt),
    heldLongerThanTimeTest: lot.timeTestExempt,
    currency: 'CZK',
    quantity: lot.quantity,
    quantityFractionDigits: lot.quantity.decimalPlaces(),
    acquisitionValue: lot.costBasisCzk,
    disposalValue: lot.proceedsCzk,
    taxBase: null,
    gainLoss: lot.gainLossCzk,
  };
}
