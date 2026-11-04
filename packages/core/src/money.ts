import { Decimal } from 'decimal.js';

// Enough significant digits for CZK amounts and crypto quantities (e.g. BTC satoshi fractions).
Decimal.set({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
});

/**
 * Parse a money amount or a quantity.
 * Accepts only a decimal string, so a JavaScript number cannot leak into the core.
 */
export function decimal(value: string): Decimal {
  return new Decimal(value);
}

/**
 * Haléře for a reported CZK amount.
 * Intermediate FIFO steps stay at full precision; only the figure that is shown is rounded.
 */
export function roundCzk(value: Decimal): Decimal {
  return value.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

/**
 * `null` means the field does not apply to this product.
 * A `Decimal` — including zero — is a real amount and must stay distinguishable from `null`.
 */
export function isNotApplicable(value: Decimal | null): value is null {
  return value === null;
}

export { Decimal };
