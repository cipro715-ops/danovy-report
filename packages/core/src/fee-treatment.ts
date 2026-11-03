import { UnsupportedFeeError } from './errors.js';
import { decimal, type Decimal } from './money.js';
import type { Trade } from './model.js';

/**
 * How the informational trade fee affects the tax figures.
 *
 * Business confirmation: the fee is already included in the exchange rate.
 * The CZK amount and the crypto quantity on the trade already reflect it, so
 * the default treatment does not add the fee to the cost basis and does not
 * deduct it from the proceeds. `fee` stays on the trade so the report can show it.
 *
 * `add-to-cost-deduct-from-proceeds` is retained and is not the default. It adds
 * the absolute CZK fee to a buy's cost and subtracts it from a sell's proceeds.
 */
export const FEE_TREATMENTS = ['included-in-price', 'add-to-cost-deduct-from-proceeds'] as const;

export type FeeTreatment = (typeof FEE_TREATMENTS)[number];

export const DEFAULT_FEE_TREATMENT: FeeTreatment = 'included-in-price';

export interface CalculationOptions {
  readonly feeTreatment?: FeeTreatment;
}

const ZERO = decimal('0');

export function resolveFeeTreatment(options: CalculationOptions | undefined): FeeTreatment {
  return options?.feeTreatment ?? DEFAULT_FEE_TREATMENT;
}

/** Acquisition cost of one buy, in CZK. */
export function acquisitionCost(trade: Trade, treatment: FeeTreatment): Decimal {
  if (treatment === 'included-in-price') {
    return trade.czkAmount;
  }
  return trade.czkAmount.plus(czkFee(trade));
}

/** Gross proceeds of one sale, in CZK. */
export function saleProceeds(trade: Trade, treatment: FeeTreatment): Decimal {
  if (treatment === 'included-in-price') {
    return trade.czkAmount;
  }
  return trade.czkAmount.minus(czkFee(trade));
}

function czkFee(trade: Trade): Decimal {
  const foreign = trade.fees.find((fee) => fee.currency !== 'CZK');
  if (foreign) {
    throw new UnsupportedFeeError(
      trade.sourceOperationId,
      `Trade ${trade.sourceOperationId} has a fee in ${foreign.currency}. The add-to-cost-deduct-from-proceeds treatment cannot convert it into CZK. The default included-in-price treatment leaves that fee informational.`,
    );
  }
  return trade.fees.find((fee) => fee.currency === 'CZK')?.amount ?? ZERO;
}
