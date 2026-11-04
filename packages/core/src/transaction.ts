import { decimal, type Decimal } from './money.js';

export const PRODUCT_GROUPS = ['crypto', 'securities', 'other'] as const;

export type ProductGroup = (typeof PRODUCT_GROUPS)[number];

export const SECURITIES_SUBTYPES = ['stock', 'etf', 'fund', 'bond'] as const;

export type SecuritiesSubtype = (typeof SECURITIES_SUBTYPES)[number];

/**
 * One leg of the account history, for every product group.
 *
 * Securities-only fields are `null` when they do not apply (crypto and most
 * "other" rows). `null` is not zero: a withholding tax of 0 CZK is a `Decimal`.
 *
 * Monetary fields are `Decimal`s built from strings. This module does not calculate tax.
 */
export interface Transaction {
  /** Source row id (CSV column "ID"). */
  readonly id: string;
  /**
   * Source operation id (CSV column "ID obchodu").
   * Both legs of one trade (CZK and the asset) share it. Deposits use it too.
   */
  readonly sourceOperationId: string;
  /** Booking timestamp, ISO 8601 with offset (CSV column "Datum"). */
  readonly bookedAt: string;
  /** Raw source label (CSV column "Typ transakce"), not a normalised enum yet. */
  readonly type: string;
  /** ISO currency or crypto ticker (CSV column "Měna"), for example "CZK" or "BTC". */
  readonly currency: string;
  /** Signed amount (CSV column "Částka"). Negative means an outflow. */
  readonly amount: Decimal;
  /** Fee (CSV column "Poplatek"). A fee of zero is `Decimal` zero, never `null`. */
  readonly fee: Decimal;
  /** Balance after this row (CSV column "Zůstatek"). */
  readonly balance: Decimal;
  readonly productGroup: ProductGroup;
  /** Instrument name from the export. `null` when the row has none. */
  readonly name: string | null;
  /** Share, ETF, fund, or bond. `null` outside securities. */
  readonly subtype: SecuritiesSubtype | null;
  /** ISIN. `null` when the product has none. */
  readonly isin: string | null;
  /** Nominal value. `null` means not applicable, which is distinct from zero. */
  readonly nominal: Decimal | null;
  /** ISO 3166-1 alpha-2 country of the issuer. `null` when not applicable. */
  readonly issuerCountry: string | null;
  /** Settlement date as `YYYY-MM-DD`. `null` when not applicable. */
  readonly settlementDate: string | null;
  /** Accrued interest (AÚV). `null` means not applicable, which is distinct from zero. */
  readonly accruedInterest: Decimal | null;
  /** Withholding tax. `null` means not applicable, which is distinct from zero. */
  readonly withholdingTax: Decimal | null;
}

/** String form of a transaction. Amounts are decimal strings, never JS numbers. */
export interface TransactionDraft {
  readonly id: string;
  readonly sourceOperationId: string;
  readonly bookedAt: string;
  readonly type: string;
  readonly currency: string;
  readonly amount: string;
  readonly fee: string;
  readonly balance: string;
  readonly productGroup: ProductGroup;
  readonly name: string | null;
  readonly subtype: SecuritiesSubtype | null;
  readonly isin: string | null;
  readonly nominal: string | null;
  readonly issuerCountry: string | null;
  readonly settlementDate: string | null;
  readonly accruedInterest: string | null;
  readonly withholdingTax: string | null;
}

function decimalOrNull(value: string | null): Decimal | null {
  return value === null ? null : decimal(value);
}

/** Build a transaction. Does not apply tax rules; it only parses decimals and keeps `null`s. */
export function createTransaction(draft: TransactionDraft): Transaction {
  return {
    id: draft.id,
    sourceOperationId: draft.sourceOperationId,
    bookedAt: draft.bookedAt,
    type: draft.type,
    currency: draft.currency,
    amount: decimal(draft.amount),
    fee: decimal(draft.fee),
    balance: decimal(draft.balance),
    productGroup: draft.productGroup,
    name: draft.name,
    subtype: draft.subtype,
    isin: draft.isin,
    nominal: decimalOrNull(draft.nominal),
    issuerCountry: draft.issuerCountry,
    settlementDate: draft.settlementDate,
    accruedInterest: decimalOrNull(draft.accruedInterest),
    withholdingTax: decimalOrNull(draft.withholdingTax),
  };
}
