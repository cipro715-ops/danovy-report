import type { Decimal } from './money.js';
import type { ProductGroup } from './transaction.js';

/**
 * Owner-confirmed defaults. Callers pass them in through `TaxYearRules`.
 * The calculation reads the rules object and does not read these constants.
 */
export const DEFAULT_TIME_TEST_YEARS = 3;
export const DEFAULT_VALUE_TEST_LIMIT_CZK = '100000';

/**
 * Thresholds for one tax year and one product group.
 *
 * The time test, the value-test limit, and the year the rules take effect are
 * data. Calculation code must read them from this config and must not hard-code
 * a length in years or a CZK limit.
 */
export interface TaxYearRules {
  /** Calendar year the report is produced for. */
  readonly taxYear: number;
  readonly productGroup: ProductGroup;
  /** Time test (časový test) length in whole years. */
  readonly timeTestYears: number;
  /** Value test (hodnotový test) limit in CZK. */
  readonly valueTestLimitCzk: Decimal;
  /** First calendar year in which this rule set is effective. */
  readonly effectiveFromYear: number;
}
