import { InvalidTradeError, UnsupportedFeeError } from './errors.js';
import type { Decimal } from './money.js';
import type { Trade } from './model.js';

/**
 * How the informational trade fee affects the tax figures.
 *
 * Owner-confirmed default for every product group: `included-in-price`.
 * The fee is already inside the cash amount (Částka). The fee column stays
 * informational and still moves the running balance (`previous + amount + fee`).
 *
 * `add-to-cost-deduct-from-proceeds` remains available per group. It adds the
 * absolute CZK fee to a buy's cost and subtracts it from a sell's proceeds.
 * A fee that could not be converted to CZK is refused in that mode.
 */
export const FEE_TREATMENTS = ['included-in-price', 'add-to-cost-deduct-from-proceeds'] as const;

export type FeeTreatment = (typeof FEE_TREATMENTS)[number];

export const DEFAULT_FEE_TREATMENT: FeeTreatment = 'included-in-price';

/** Both groups use the confirmed included-in-price default. The map stays so a group can diverge later. */
export const DEFAULT_FEE_TREATMENT_BY_GROUP = {
  crypto: 'included-in-price',
  securities: 'included-in-price',
} as const satisfies Record<'crypto' | 'securities', FeeTreatment>;

export interface CalculationOptions {
  /** Applies to every group that `feeTreatmentByGroup` does not override. */
  readonly feeTreatment?: FeeTreatment;
  readonly feeTreatmentByGroup?: Readonly<Partial<Record<'crypto' | 'securities', FeeTreatment>>>;
}

export function resolveFeeTreatment(options: CalculationOptions | undefined): FeeTreatment {
  return options?.feeTreatment ?? DEFAULT_FEE_TREATMENT;
}

export function feeTreatmentForGroup(
  group: 'crypto' | 'securities',
  options: CalculationOptions | undefined,
): FeeTreatment {
  const specific = options?.feeTreatmentByGroup?.[group];
  if (specific) {
    return specific;
  }
  if (options?.feeTreatment) {
    return options.feeTreatment;
  }
  return DEFAULT_FEE_TREATMENT_BY_GROUP[group];
}

/** Acquisition cost of one buy, in CZK. The trade must already have a CZK amount. */
export function acquisitionCost(trade: Trade, treatment: FeeTreatment): Decimal {
  const amount = requiredCzk(trade);
  if (treatment === 'included-in-price') {
    return amount;
  }
  return amount.plus(czkFee(trade));
}

/** Gross proceeds of one sale, in CZK. The trade must already have a CZK amount. */
export function saleProceeds(trade: Trade, treatment: FeeTreatment): Decimal {
  const amount = requiredCzk(trade);
  if (treatment === 'included-in-price') {
    return amount;
  }
  return amount.minus(czkFee(trade));
}

function requiredCzk(trade: Trade): Decimal {
  if (trade.czkAmount === null) {
    throw new InvalidTradeError(
      `Trade ${trade.sourceOperationId} has no CZK amount because the jednotný kurz is missing.`,
    );
  }
  return trade.czkAmount;
}

function czkFee(trade: Trade): Decimal {
  if (!trade.feeCzkComplete) {
    const foreign = trade.fees.find((fee) => fee.currency !== 'CZK');
    throw new UnsupportedFeeError(
      trade.sourceOperationId,
      `Trade ${trade.sourceOperationId} has a fee in ${foreign?.currency ?? 'another currency'} with no CZK rate. The add-to-cost-deduct-from-proceeds treatment cannot convert it. The default included-in-price treatment leaves that fee informational.`,
    );
  }
  return trade.feeCzk;
}
