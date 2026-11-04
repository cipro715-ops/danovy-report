import { InvalidRulesError, MissingFxRateError } from './errors.js';
import { Decimal, decimal } from './money.js';

/**
 * One unified annual rate (jednotný kurz) published by GFŘ under § 38 ZDP.
 * `czkPerUnit` is CZK for 1 unit of `currency`. USD and EUR are published with quantity 1.
 *
 * `placeholder` is an explicit stand-in supplied by the caller. The default table has none.
 * A missing year is omitted, not filled with a guessed number.
 */
export interface UnifiedExchangeRate {
  readonly currency: string;
  readonly year: number;
  readonly czkPerUnit: Decimal;
  /** Pokyn identifier, for example `GFŘ-D-75`. */
  readonly source: string;
  readonly status: 'verified' | 'placeholder';
}

/**
 * Verified GFŘ jednotné kurzy for USD and EUR, 2021–2025.
 * Each figure is taken from the pokyn PDF on financnisprava.gov.cz.
 * 2026 is absent: that pokyn is published after the year ends.
 */
export const GFR_UNIFIED_RATES: readonly UnifiedExchangeRate[] = [
  rate('EUR', 2021, '25.65', 'GFŘ-D-54'),
  rate('USD', 2021, '21.72', 'GFŘ-D-54'),
  rate('EUR', 2022, '24.54', 'GFŘ-D-60'),
  rate('USD', 2022, '23.41', 'GFŘ-D-60'),
  rate('EUR', 2023, '23.97', 'GFŘ-D-63'),
  rate('USD', 2023, '22.14', 'GFŘ-D-63'),
  rate('EUR', 2024, '25.16', 'GFŘ-D-66'),
  rate('USD', 2024, '23.28', 'GFŘ-D-66'),
  rate('EUR', 2025, '24.66', 'GFŘ-D-75'),
  rate('USD', 2025, '21.84', 'GFŘ-D-75'),
];

function rate(
  currency: string,
  year: number,
  czkPerUnit: string,
  source: string,
): UnifiedExchangeRate {
  return { currency, year, czkPerUnit: decimal(czkPerUnit), source, status: 'verified' };
}

export function assertFxRates(rates: readonly UnifiedExchangeRate[]): void {
  const seen = new Set<string>();
  for (const entry of rates) {
    if (entry.status !== 'verified' && entry.status !== 'placeholder') {
      throw new InvalidRulesError(
        `Exchange rate status "${String(entry.status)}" is not supported.`,
      );
    }
    if (entry.currency.trim() === '' || entry.currency === 'CZK') {
      throw new InvalidRulesError('A jednotný kurz is not configured for CZK.');
    }
    if (!Number.isInteger(entry.year)) {
      throw new InvalidRulesError(`Exchange rate year ${String(entry.year)} is not a whole year.`);
    }
    if (!(entry.czkPerUnit instanceof Decimal) || !entry.czkPerUnit.isPositive()) {
      throw new InvalidRulesError(
        `Exchange rate for ${entry.currency} in ${entry.year} must be a positive Decimal.`,
      );
    }
    const key = `${entry.currency}:${entry.year}`;
    if (seen.has(key)) {
      throw new InvalidRulesError(
        `More than one jednotný kurz is configured for ${entry.currency} in ${entry.year}.`,
      );
    }
    seen.add(key);
  }
}

export function findUnifiedRate(
  rates: readonly UnifiedExchangeRate[],
  currency: string,
  year: number,
): UnifiedExchangeRate | undefined {
  return rates.find((entry) => entry.currency === currency && entry.year === year);
}

/**
 * Convert a foreign amount with the year's jednotný kurz.
 * CZK is returned unchanged. A missing rate throws; it is never replaced with 1.
 */
export function convertToCzk(
  amount: Decimal,
  currency: string,
  year: number,
  rates: readonly UnifiedExchangeRate[],
  sourceOperationId: string,
): { readonly czk: Decimal; readonly rate: UnifiedExchangeRate | null } {
  if (currency === 'CZK') {
    return { czk: amount, rate: null };
  }
  const entry = findUnifiedRate(rates, currency, year);
  if (!entry) {
    throw new MissingFxRateError(currency, year, sourceOperationId);
  }
  return { czk: amount.times(entry.czkPerUnit), rate: entry };
}
