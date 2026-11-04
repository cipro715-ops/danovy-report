import {
  decimal,
  DEFAULT_TIME_TEST_YEARS,
  DEFAULT_VALUE_TEST_LIMIT_CZK,
  type TaxYearRules,
} from '@danovy-report/core';

/**
 * Application configuration passed into `buildYearReport`.
 * The core reads these fields and does not keep its own copy of the limits.
 */
export const MVP_RULES_FROM_YEAR = 2025;
export const MVP_TIME_TEST_YEARS = DEFAULT_TIME_TEST_YEARS;
export const MVP_VALUE_TEST_LIMIT_CZK = DEFAULT_VALUE_TEST_LIMIT_CZK;

/** A year before the configured rules exist. The report must say so. */
export function isProvisionalTaxYear(year: number): boolean {
  return year < MVP_RULES_FROM_YEAR;
}

/**
 * Rules for one calendar year.
 * The core refuses a year earlier than `effectiveFromYear`. For a year that has
 * no configured rules, `effectiveFromYear` is that year itself so the core can
 * still return a calculation, and `isProvisionalTaxYear` stays true.
 */
export function rulesForProductGroup(
  year: number,
  productGroup: 'crypto' | 'securities',
): TaxYearRules {
  return {
    taxYear: year,
    productGroup,
    timeTestYears: MVP_TIME_TEST_YEARS,
    valueTestLimitCzk: decimal(MVP_VALUE_TEST_LIMIT_CZK),
    effectiveFromYear: isProvisionalTaxYear(year) ? year : MVP_RULES_FROM_YEAR,
  };
}

export function rulesForTaxYear(year: number): TaxYearRules {
  return rulesForProductGroup(year, 'crypto');
}

/** Czech count used in the provisional-rules sentence: „3 roky“, „5 let“. */
export function czechYearCount(years: number): string {
  const abs = Math.abs(years);
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod100 < 10 || mod100 > 20) {
    if (mod10 === 1) return `${years} rok`;
    if (mod10 >= 2 && mod10 <= 4) return `${years} roky`;
  }
  return `${years} let`;
}
