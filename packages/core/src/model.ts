import type { UnifiedExchangeRate } from './fx-rates.js';
import type { Decimal } from './money.js';
import type { ProductGroup, SecuritiesSubtype, Transaction } from './transaction.js';
import type { IncomeKind, MovementKind, TypeMappingRule } from './type-mapping.js';

/** Absolute fee reported on one leg of a trade. Informational unless a fee treatment says otherwise. */
export interface TradeFee {
  readonly currency: string;
  readonly amount: Decimal;
}

/**
 * One merged buy or sell. The two source rows (CZK and the crypto asset) that
 * share `ID obchodu` are already combined.
 */
export interface Trade {
  readonly sourceOperationId: string;
  readonly side: 'buy' | 'sell';
  readonly asset: string;
  /** Positive crypto quantity. */
  readonly quantity: Decimal;
  /**
   * Capital amount in CZK used by FIFO. For CZK crypto this is the cash leg.
   * For a bond it excludes AÚV. Foreign quote amounts use the year's jednotný kurz.
   */
  /**
   * Capital amount in CZK used by FIFO. `null` when the year's jednotný kurz
   * is not configured. For a bond this excludes AÚV.
   */
  readonly czkAmount: Decimal | null;
  /**
   * Informational fee, absolute value. Under the default `included-in-price`
   * treatment this is not added to the cost or deducted from the proceeds.
   * When the CZK leg has a fee, this is that fee; `fees` lists every non-zero leg.
   */
  readonly fee: Decimal;
  readonly feeCurrency: string;
  readonly fees: readonly TradeFee[];
  /** CZK per 1 unit of `asset`. `null` when `czkAmount` is null. */
  readonly unitPriceCzk: Decimal | null;
  /** Completion time: the later leg, as an ISO 8601 timestamp with offset. */
  readonly bookedAt: string;
  /** Calendar year of `bookedAt` in Europe/Prague. */
  readonly taxYear: number;
  readonly productGroup: 'crypto' | 'securities';
  readonly subtype: SecuritiesSubtype | null;
  /** Instrument name. `null` on v1 crypto rows. */
  readonly name: string | null;
  /** Czech source label shared by both legs, with counterparty identifiers removed. */
  readonly sourceType: string;
  /** Cash-leg currency. Crypto trades in this core are CZK. */
  readonly quoteCurrency: string;
  /**
   * Capital amount in `quoteCurrency`: the absolute cash-leg Částka minus bond AÚV.
   * The fee is already inside Částka when the group's treatment is included-in-price.
   */
  readonly quoteAmount: Decimal;
  readonly isin: string | null;
  readonly nominal: Decimal | null;
  readonly issuerCountry: string | null;
  readonly settlementDate: string | null;
  /** AÚV in `quoteCurrency`. `null` when the product has none. Not part of `quoteAmount`. */
  readonly accruedInterest: Decimal | null;
  /** AÚV in CZK at the trade year's jednotný kurz. `null` when `accruedInterest` is null. */
  readonly accruedInterestCzk: Decimal | null;
  /**
   * Absolute fees converted to CZK where a rate exists. Informational under included-in-price.
   * `add-to-cost-deduct-from-proceeds` uses this and refuses the trade when `feeCzkComplete` is false.
   */
  readonly feeCzk: Decimal;
  readonly feeCzkComplete: boolean;
  readonly fxStatus: 'native' | 'verified' | 'placeholder' | 'missing';
  readonly fxSource: string | null;
  /** CZK per 1 unit of `quoteCurrency`. `null` when the quote currency is CZK. */
  readonly fxRate: Decimal | null;
  /** Earliest source line of the trade. File order when timestamps tie. */
  readonly sequence: number;
  /** 1-based file line numbers of the two legs. */
  readonly rowNumbers: readonly number[];
}

/**
 * A deposit, withdrawal or P2P transfer. These are not trades and do not enter FIFO.
 * `description` is safe to print: phones and other counterparty identifiers are removed.
 * `amount` and `fee` keep the sign from the export. A negative fee reduces the balance.
 */
export interface AccountMovement {
  readonly id: string;
  readonly sourceOperationId: string;
  readonly bookedAt: string;
  readonly taxYear: number;
  readonly kind: MovementKind;
  readonly currency: string;
  readonly amount: Decimal;
  readonly fee: Decimal;
  readonly balance: Decimal;
  readonly description: string;
  readonly rowNumber: number;
}

/**
 * Dividend, coupon, or interest. Not a trade and not a FIFO lot.
 * Gross is net plus withholding tax. Amounts stay in the row currency;
 * CZK fields are null when that year's jednotný kurz is not configured.
 */
export interface IncomeRecord {
  readonly id: string;
  readonly sourceOperationId: string;
  readonly bookedAt: string;
  readonly taxYear: number;
  readonly kind: IncomeKind;
  readonly currency: string;
  readonly netAmount: Decimal;
  readonly withholdingTax: Decimal;
  readonly grossAmount: Decimal;
  readonly netAmountCzk: Decimal | null;
  readonly withholdingTaxCzk: Decimal | null;
  readonly grossAmountCzk: Decimal | null;
  readonly productGroup: ProductGroup;
  readonly subtype: SecuritiesSubtype | null;
  readonly name: string | null;
  readonly isin: string | null;
  readonly nominal: Decimal | null;
  readonly issuerCountry: string | null;
  readonly rowNumber: number;
  readonly fxStatus: 'native' | 'verified' | 'placeholder' | 'missing';
  readonly fxSource: string | null;
  readonly fxRate: Decimal | null;
}

export interface ImportWarning {
  readonly code: 'fx-rate-missing' | 'fx-rate-placeholder' | 'settlement-date-missing';
  readonly currency: string;
  readonly year: number;
  readonly rowNumber: number;
  readonly sourceOperationId: string;
  readonly message: string;
}

export interface ImportResult {
  readonly formatId: string;
  readonly trades: readonly Trade[];
  readonly movements: readonly AccountMovement[];
  readonly incomes: readonly IncomeRecord[];
  /** One record per source row. Securities fields are null when they do not apply. */
  readonly transactions: readonly Transaction[];
  readonly warnings: readonly ImportWarning[];
}

export interface ImportOptions {
  /**
   * Replaces `DEFAULT_TYPE_MAPPING` when set. Spread the default and append a
   * rule to accept an extra code such as `CRYPTO_BUY`.
   */
  readonly typeMapping?: readonly TypeMappingRule[];
  /**
   * Replaces `GFR_UNIFIED_RATES` when set.
   * A placeholder rate must be marked `status: 'placeholder'`; a missing year is not invented.
   */
  readonly fxRates?: readonly UnifiedExchangeRate[];
}
