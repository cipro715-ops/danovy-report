import {
  buildYearReport,
  decimal,
  type Decimal,
  type ImportResult,
  type IncomeRecord,
  type ReportLotRow,
  type SecuritiesSubtype,
  type Trade,
  type YearReport,
} from '@danovy-report/core';
import { formatMoneyCzk } from './format.js';
import { czechYearCount, isProvisionalTaxYear, rulesForProductGroup } from './rules.js';
import { defaultFaq, defaultReportTexts } from './texts.js';
import {
  REPORT_PRODUCT_GROUPS,
  type ProductGroupSummary,
  type RealizedLotRow,
  type ReportProductGroup,
  type ReportTexts,
  type SalesBreakdown,
  type SalesBreakdownRow,
  type TaxReport,
} from './types.js';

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
  for (const income of imported.incomes) {
    years.add(income.taxYear);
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
  const lots = lotsFor(yearReport);

  return {
    clientName: options.clientName,
    accountId: options.accountId,
    taxYear: yearReport.taxYear,
    periodFrom: `${year}-01-01`,
    periodTo: `${year}-12-31`,
    issuedOn: options.issuedOn,
    includedProductGroups: REPORT_PRODUCT_GROUPS.filter((group) =>
      lots.some((lot) => lot.productGroup === group),
    ),
    summaries: summariesFor(yearReport),
    ...breakdownsFor(yearReport, prepared.texts),
    lots,
    securities: securitiesRows(yearReport),
    incomes: incomeRows(yearReport),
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
  const yearReport = buildYearReport(imported, year, [
    rulesForProductGroup(year, 'crypto'),
    rulesForProductGroup(year, 'securities'),
  ]);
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
  const lots = yearReport.groups.flatMap((group) => group.lots);
  const trades = yearReport.groups.flatMap((group) => group.trades);
  const cryptoExempt =
    yearReport.groups.find((group) => group.productGroup === 'crypto')?.valueTest.exempt ?? false;
  const securitiesExempt =
    yearReport.groups.find((group) => group.productGroup === 'securities')?.valueTest.exempt ??
    false;

  return REPORT_PRODUCT_GROUPS.flatMap((productGroup) => {
    const groupLots = lots.filter((lot) => displayGroup(lot) === productGroup);
    if (groupLots.length === 0) return [];
    const valueExempt = productGroup === 'crypto' ? cryptoExempt : securitiesExempt;
    return [
      {
        productGroup,
        tradeCount: new Set(groupLots.map((lot) => lot.saleOperationId)).size,
        incomeCzk: groupLots.reduce((total, lot) => total.plus(lot.proceedsCzk), ZERO),
        expenseCzk: groupLots.reduce((total, lot) => total.plus(lot.costBasisCzk), ZERO),
        gainLossCzk: groupLots.reduce((total, lot) => total.plus(lot.gainLossCzk), ZERO),
        feesCzk: informationalSellFeesCzk(
          trades.filter((trade) => tradeDisplay(trade) === productGroup),
          yearReport.taxYear,
        ),
        testNote: lotsTestNote(groupLots, valueExempt),
      },
    ];
  });
}

const SECURITY_BREAKDOWN_GROUPS = ['stock', 'etf', 'fund', 'bond', 'other'] as const;

/**
 * Per-currency crypto sales and per-type securities sales.
 * Both use the year report's already-rounded lots, so a row sum matches the
 * family total to the haléř. The value-test flag is the core's, for the whole
 * family, and is not recomputed per row.
 */
function breakdownsFor(
  yearReport: YearReport,
  texts: ReportTexts,
): { readonly cryptoBreakdown: SalesBreakdown; readonly securitiesBreakdown: SalesBreakdown } {
  const cryptoGroup = yearReport.groups.find((group) => group.productGroup === 'crypto');
  const securitiesGroup = yearReport.groups.find((group) => group.productGroup === 'securities');
  const cryptoLots = cryptoGroup?.lots ?? [];
  const securityLots = securitiesGroup?.lots ?? [];
  const currencies = [...new Set(cryptoLots.map((lot) => lot.asset))].sort((left, right) =>
    left.localeCompare(right, 'cs'),
  );

  return {
    cryptoBreakdown: toBreakdown(
      cryptoLots,
      cryptoGroup?.valueTest.exempt ?? false,
      currencies.map((asset) => ({
        key: asset,
        label: asset,
        lots: cryptoLots.filter((lot) => lot.asset === asset),
      })),
    ),
    securitiesBreakdown: toBreakdown(
      securityLots,
      securitiesGroup?.valueTest.exempt ?? false,
      SECURITY_BREAKDOWN_GROUPS.flatMap((productGroup) => {
        const groupLots = securityLots.filter((lot) => displayGroup(lot) === productGroup);
        if (groupLots.length === 0) return [];
        return [
          {
            key: productGroup,
            label: texts.productGroupLabels[productGroup],
            lots: groupLots,
          },
        ];
      }),
    ),
  };
}

function toBreakdown(
  lots: readonly ReportLotRow[],
  valueTestExempt: boolean,
  groups: readonly { key: string; label: string; lots: readonly ReportLotRow[] }[],
): SalesBreakdown {
  return {
    rows: groups.map((group) => ({ ...metrics(group.key, group.lots), label: group.label })),
    total: metrics('total', lots),
    valueTestExempt,
  };
}

/** Sale count is distinct sales, not FIFO slices. Exempt proceeds ignore the value test. */
function metrics(key: string, lots: readonly ReportLotRow[]): Omit<SalesBreakdownRow, 'label'> {
  return {
    key,
    saleCount: new Set(lots.map((lot) => lot.saleOperationId)).size,
    incomeCzk: lots.reduce((total, lot) => total.plus(lot.proceedsCzk), ZERO),
    expenseCzk: lots.reduce((total, lot) => total.plus(lot.costBasisCzk), ZERO),
    gainLossCzk: lots.reduce((total, lot) => total.plus(lot.gainLossCzk), ZERO),
    timeTestExemptCzk: lots
      .filter((lot) => lot.timeTestExempt)
      .reduce((total, lot) => total.plus(lot.proceedsCzk), ZERO),
  };
}

function informationalSellFeesCzk(trades: readonly Trade[], year: number): Decimal {
  return trades
    .filter(
      (trade) => trade.side === 'sell' && trade.taxYear === year && trade.feeCurrency === 'CZK',
    )
    .reduce((total, trade) => total.plus(trade.fee), ZERO);
}

function lotsTestNote(lots: readonly ReportLotRow[], valueExempt: boolean): string {
  if (lots.length === 0) return 'Žádný realizovaný prodej.';
  const passed = lots.filter((lot) => lot.timeTestExempt).length;
  const time =
    passed === 0
      ? 'Časový test u lotů ne.'
      : passed === lots.length
        ? 'Loty splňují časový test.'
        : 'Časový test jen u části lotů.';
  const value = valueExempt ? 'Hodnotový test v limitu.' : 'Hodnotový test nad limitem.';
  return `Informativní. ${value} ${time}`;
}

function displayGroup(lot: ReportLotRow): ReportProductGroup {
  if (lot.productGroup === 'crypto') return 'crypto';
  return subtypeGroup(lot.subtype);
}

function tradeDisplay(trade: Trade): ReportProductGroup {
  if (trade.productGroup === 'crypto') return 'crypto';
  return subtypeGroup(trade.subtype);
}

function subtypeGroup(subtype: SecuritiesSubtype | null): ReportProductGroup {
  if (subtype === 'stock' || subtype === 'etf' || subtype === 'fund' || subtype === 'bond') {
    return subtype;
  }
  return 'other';
}

const INCOME_LABEL: Record<IncomeRecord['kind'], string> = {
  dividend: 'Dividenda',
  coupon: 'Kupón',
  interest: 'Úrok',
};

function lotsFor(yearReport: YearReport): readonly RealizedLotRow[] {
  const trades = yearReport.groups.flatMap((group) => group.trades);
  const ordinal = new Map<string, number>();
  return yearReport.groups.flatMap((group) =>
    group.lots.map((lot) => {
      const next = (ordinal.get(lot.saleOperationId) ?? 0) + 1;
      ordinal.set(lot.saleOperationId, next);
      return lotRow(lot, next, trades);
    }),
  );
}

function lotRow(lot: ReportLotRow, ordinal: number, trades: readonly Trade[]): RealizedLotRow {
  const described =
    trades.find((trade) => trade.sourceOperationId === lot.saleOperationId) ??
    trades.find((trade) => trade.sourceOperationId === lot.lotOperationId);
  return {
    id: `${lot.saleOperationId}:${lot.lotOperationId}:${ordinal}`,
    productGroup: displayGroup(lot),
    productName: described?.name ?? lot.asset,
    isinOrId: described?.isin ?? null,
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

function securitiesRows(yearReport: YearReport) {
  const group = yearReport.groups.find((item) => item.productGroup === 'securities');
  if (!group) return [];
  return group.trades
    .filter((trade) => trade.taxYear === yearReport.taxYear)
    .map((trade) => ({
      id: trade.sourceOperationId,
      issueName: trade.name ?? trade.asset,
      isin: trade.isin,
      currency: trade.quoteCurrency,
      nominal: trade.nominal,
      issuerCountry: trade.issuerCountry,
      operation: trade.sourceType,
      operationDate: pragueIsoDate(trade.bookedAt),
      settlementDate: trade.settlementDate,
      quantity: trade.quantity,
      quantityFractionDigits: trade.quantity.decimalPlaces(),
      price: trade.quoteAmount,
      accruedInterest: trade.accruedInterest,
      volume:
        trade.accruedInterest === null
          ? trade.quoteAmount
          : trade.quoteAmount.plus(trade.accruedInterest),
      fees: trade.fee,
      withholdingTax: null,
    }));
}

function incomeRows(yearReport: YearReport) {
  return yearReport.incomes.map((income) => ({
    id: income.id,
    incomeType: INCOME_LABEL[income.kind],
    productName: income.name ?? (income.kind === 'interest' ? 'Úrok z konta' : income.currency),
    payer: null,
    sourceCountry: income.issuerCountry,
    paidOn: pragueIsoDate(income.bookedAt),
    grossAmount: income.grossAmount,
    withholdingTax: income.withholdingTax,
    netAmount: income.netAmount,
    currency: income.currency,
    amountCzk: income.grossAmountCzk,
  }));
}
