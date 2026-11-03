import type { Decimal } from './money.js';
import type { MovementKind, TypeMappingRule } from './type-mapping.js';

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
  /** Positive CZK amount paid (buy) or received (sell), as booked on the CZK leg. */
  readonly czkAmount: Decimal;
  /**
   * Informational fee, absolute value. Under the default `included-in-price`
   * treatment this is not added to the cost or deducted from the proceeds.
   * When the CZK leg has a fee, this is that fee; `fees` lists every non-zero leg.
   */
  readonly fee: Decimal;
  readonly feeCurrency: string;
  readonly fees: readonly TradeFee[];
  /** CZK per 1 unit of `asset`, derived from the two legs (`czkAmount / quantity`). */
  readonly unitPriceCzk: Decimal;
  /** Completion time: the later leg, as an ISO 8601 timestamp with offset. */
  readonly bookedAt: string;
  /** Calendar year of `bookedAt` in Europe/Prague. */
  readonly taxYear: number;
  readonly productGroup: 'crypto';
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

export interface ImportResult {
  readonly formatId: string;
  readonly trades: readonly Trade[];
  readonly movements: readonly AccountMovement[];
}

export interface ImportOptions {
  /**
   * Replaces `DEFAULT_TYPE_MAPPING` when set. Spread the default and append a
   * rule to accept an extra code such as `CRYPTO_BUY`.
   */
  readonly typeMapping?: readonly TypeMappingRule[];
}
