import type { Decimal } from '@danovy-report/core';

/**
 * Rows in the summary and the lot table.
 * Shares, ETFs, funds and bonds are separate. The core still calculates
 * one securities value test for all four.
 */
export const REPORT_PRODUCT_GROUPS = ['crypto', 'stock', 'etf', 'fund', 'bond', 'other'] as const;

export type ReportProductGroup = (typeof REPORT_PRODUCT_GROUPS)[number];

/**
 * Prepared view of one tax report.
 *
 * Amounts use `Decimal` from `@danovy-report/core`. `null` means the field does
 * not apply to the product (`isNotApplicable`), which is distinct from a zero
 * amount. The template does not calculate tax, the time test, or FIFO pairing:
 * each realized lot is already its own row.
 */
export interface TaxReport {
  readonly clientName: string;
  readonly accountId: string;
  readonly taxYear: number;
  /** Inclusive period start, `YYYY-MM-DD`. */
  readonly periodFrom: string;
  /** Inclusive period end, `YYYY-MM-DD`. */
  readonly periodTo: string;
  /** Issue date, `YYYY-MM-DD`. */
  readonly issuedOn: string;
  /** Product groups the report actually contains (shown in the header). */
  readonly includedProductGroups: readonly ReportProductGroup[];
  readonly summaries: readonly ProductGroupSummary[];
  /** Crypto sales by currency. Empty when the year has no crypto sales. */
  readonly cryptoBreakdown: SalesBreakdown;
  /** Securities sales by product type. Empty when the year has no securities sales. */
  readonly securitiesBreakdown: SalesBreakdown;
  readonly lots: readonly RealizedLotRow[];
  readonly securities: readonly SecuritiesOperationRow[];
  readonly incomes: readonly IncomeRow[];
  readonly faq: readonly FaqItem[];
  readonly texts: ReportTexts;
  /**
   * Extra sentence for a year without configured rules.
   * It is not part of the editable disclaimer.
   */
  readonly provisionalNote: string | null;
}

export interface ProductGroupSummary {
  readonly productGroup: ReportProductGroup;
  /** Number of realized trades. FIFO lots of one trade stay separate in `lots`. */
  readonly tradeCount: number;
  readonly incomeCzk: Decimal;
  readonly expenseCzk: Decimal;
  readonly gainLossCzk: Decimal;
  readonly feesCzk: Decimal;
  /** Informational test status supplied with the data. Not a tax assessment. */
  readonly testNote: string;
}

/**
 * One row of a sales breakdown.
 * Amounts are sums of the same rounded lot figures as the overall summary.
 * Dividends, coupons and interest are not included.
 */
export interface SalesBreakdownRow {
  readonly key: string;
  readonly label: string;
  readonly saleCount: number;
  readonly incomeCzk: Decimal;
  readonly expenseCzk: Decimal;
  readonly gainLossCzk: Decimal;
  /**
   * Proceeds of lots that passed the time test.
   * The value test is never applied on this row.
   */
  readonly timeTestExemptCzk: Decimal;
}

/**
 * Sales of one family, split by a label.
 * Crypto uses the currency code. Securities use the product type
 * (akcie, ETF, fondy, dluhopisy).
 */
export interface SalesBreakdown {
  readonly rows: readonly SalesBreakdownRow[];
  /** Sum of `rows`, from the same rounded lots, so it matches the family total. */
  readonly total: Omit<SalesBreakdownRow, 'label'>;
  /**
   * Value test for the whole family (all crypto together, or all securities
   * together). Shown only on the Celkem row.
   */
  readonly valueTestExempt: boolean;
}

/** One FIFO lot. Securities-only amounts are `null` when the product has none. */
export interface RealizedLotRow {
  readonly id: string;
  readonly productGroup: ReportProductGroup;
  readonly productName: string;
  readonly isinOrId: string | null;
  readonly lotLabel: string;
  readonly acquiredOn: string | null;
  readonly disposedOn: string | null;
  /**
   * Evidence flag for the time test. `null` when the test does not apply.
   * The template does not derive this from the dates.
   */
  readonly heldLongerThanTimeTest: boolean | null;
  readonly currency: string;
  readonly quantity: Decimal;
  /**
   * Decimal places to show for `quantity`.
   * `Decimal` drops trailing zeros, so the scale stays next to the amount.
   */
  readonly quantityFractionDigits: number;
  readonly acquisitionValue: Decimal | null;
  readonly disposalValue: Decimal | null;
  /**
   * Tax base, withholding, or a security deposit. `null` when it does not apply.
   * The report does not render this column.
   */
  readonly taxBase: Decimal | null;
  readonly gainLoss: Decimal | null;
}

export interface SecuritiesOperationRow {
  readonly id: string;
  readonly issueName: string;
  readonly isin: string | null;
  readonly currency: string | null;
  readonly nominal: Decimal | null;
  readonly issuerCountry: string | null;
  readonly operation: string;
  readonly operationDate: string | null;
  readonly settlementDate: string | null;
  readonly quantity: Decimal | null;
  /** Decimal places for `quantity` when it is present. Ignored when `quantity` is `null`. */
  readonly quantityFractionDigits: number;
  readonly price: Decimal | null;
  /** Accrued interest (AÚV). Zero is a real amount; `null` means not applicable. */
  readonly accruedInterest: Decimal | null;
  readonly volume: Decimal | null;
  readonly fees: Decimal | null;
  readonly withholdingTax: Decimal | null;
}

export interface IncomeRow {
  readonly id: string;
  readonly incomeType: string;
  readonly productName: string;
  /** `null` when the export has no payer. The template shows N/A. */
  readonly payer: string | null;
  readonly sourceCountry: string | null;
  readonly paidOn: string | null;
  readonly grossAmount: Decimal | null;
  readonly withholdingTax: Decimal | null;
  readonly netAmount: Decimal | null;
  readonly currency: string | null;
  /** Amount converted to CZK. `null` when no conversion applies. */
  readonly amountCzk: Decimal | null;
}

export interface FaqItem {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
}

export type ReportMode = 'preview' | 'print';

export type ReportSectionId =
  'summary' | 'transactions' | 'securities' | 'income' | 'filing' | 'faq';

export interface PlannedSection {
  readonly id: ReportSectionId;
  readonly title: string;
  /** 1-based number among sections that have data. `null` when the section is collapsed. */
  readonly number: number | null;
  readonly hidden: boolean;
  readonly emptyMessage: string;
  readonly page: 'portrait' | 'landscape';
}

export interface SummarySectionTexts {
  readonly title: string;
  readonly intro: string;
  readonly emptyMessage: string;
  readonly note: string;
  readonly columns: {
    readonly productGroup: string;
    readonly tradeCount: string;
    readonly income: string;
    readonly expense: string;
    readonly gainLoss: string;
    readonly fees: string;
    readonly testNote: string;
  };
  /** Caption of the per-currency table. Editable. */
  readonly cryptoBreakdownCaption: string;
  readonly cryptoBreakdownRow: string;
  /** Caption of the per-type securities table. Editable. */
  readonly securitiesBreakdownCaption: string;
  readonly securitiesBreakdownRow: string;
  readonly breakdownTotal: string;
  readonly valueTestWithin: string;
  readonly valueTestAbove: string;
  readonly breakdownColumns: {
    readonly saleCount: string;
    readonly income: string;
    readonly expense: string;
    readonly gainLoss: string;
    readonly timeTestExempt: string;
  };
}

export interface TransactionSectionTexts {
  readonly title: string;
  readonly intro: string;
  readonly emptyMessage: string;
  readonly note: string;
  readonly columns: {
    readonly productName: string;
    readonly isinOrId: string;
    readonly lot: string;
    readonly acquiredOn: string;
    readonly disposedOn: string;
    readonly heldLonger: string;
    readonly currency: string;
    readonly quantity: string;
    readonly acquisitionValue: string;
    readonly disposalValue: string;
    readonly gainLoss: string;
  };
}

export interface SecuritiesSectionTexts {
  readonly title: string;
  readonly intro: string;
  readonly emptyMessage: string;
  readonly columns: {
    readonly issueName: string;
    readonly isin: string;
    readonly currency: string;
    readonly nominal: string;
    readonly issuerCountry: string;
    readonly operation: string;
    readonly operationDate: string;
    readonly settlementDate: string;
    readonly quantity: string;
    readonly priceAndAccrued: string;
    readonly volume: string;
    readonly fees: string;
    readonly withholdingTax: string;
  };
}

export interface IncomeSectionTexts {
  readonly title: string;
  readonly intro: string;
  readonly emptyMessage: string;
  readonly columns: {
    readonly incomeType: string;
    readonly productName: string;
    readonly payer: string;
    readonly sourceCountry: string;
    readonly paidOn: string;
    readonly grossAmount: string;
    readonly withholdingTax: string;
    readonly netAmount: string;
    readonly currency: string;
    readonly amountCzk: string;
  };
}

export interface FaqSectionTexts {
  readonly title: string;
  readonly intro: string;
  readonly emptyMessage: string;
}

/** Fixed tax-form example. The figures are not taken from the client. */
export interface FilingSectionTexts {
  readonly title: string;
  readonly intro: string;
  readonly emptyMessage: string;
  /** Green note. Editable. */
  readonly ok: string;
  /**
   * Example banner. Placeholders `{prijmy}` and `{vydaje}` are the fixed amounts.
   */
  readonly banner: string;
  readonly appendixTitle: string;
  readonly dapTitle: string;
  readonly kindLabel: string;
  readonly incomeLabel: string;
  readonly expenseLabel: string;
  readonly differenceLabel: string;
  readonly baseLabel: string;
  readonly proceedsNote: string;
  readonly transferNote: string;
  readonly explainTitle: string;
  readonly explanations: readonly string[];
}

/** Empty-year card. `{rok}` in the title is replaced with the tax year. */
export interface EmptyYearTexts {
  readonly title: string;
  readonly lead: string;
  readonly detail: string;
}

/**
 * Editable copy. Components render these strings and do not embed section titles,
 * the disclaimer, or FAQ text.
 */
export interface ReportTexts {
  readonly documentTitle: string;
  readonly subtitle: string;
  readonly disclaimer: string;
  readonly clientLabel: string;
  readonly accountLabel: string;
  readonly periodLabel: string;
  readonly issuedLabel: string;
  readonly includedGroupsLabel: string;
  readonly productGroupLabels: Readonly<Record<ReportProductGroup, string>>;
  readonly yes: string;
  readonly no: string;
  readonly notApplicable: string;
  readonly hiddenInPdf: string;
  readonly currencySuffixCzk: string;
  /** Shown under the summary. Editable template text. */
  readonly currencyNote: string;
  /**
   * Shown when the selected year has no configured rules.
   * Placeholders: `{year}`, `{timeTest}`, `{limit}`.
   */
  readonly provisionalRulesNote: string;
  readonly emptyYear: EmptyYearTexts;
  readonly sections: {
    readonly summary: SummarySectionTexts;
    readonly transactions: TransactionSectionTexts;
    readonly securities: SecuritiesSectionTexts;
    readonly income: IncomeSectionTexts;
    readonly filing: FilingSectionTexts;
    readonly faq: FaqSectionTexts;
  };
}
