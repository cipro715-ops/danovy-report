export { decimal, isNotApplicable, roundCzk, Decimal } from './money.js';
export { PRODUCT_GROUPS, SECURITIES_SUBTYPES, createTransaction } from './transaction.js';
export type {
  ProductGroup,
  SecuritiesSubtype,
  Transaction,
  TransactionDraft,
} from './transaction.js';
export { DEFAULT_TIME_TEST_YEARS, DEFAULT_VALUE_TEST_LIMIT_CZK } from './tax-year-rules.js';
export type { TaxYearRules } from './tax-year-rules.js';

export { importPlusoCsv } from './import-pluso.js';
export type {
  AccountMovement,
  ImportOptions,
  ImportResult,
  ImportWarning,
  IncomeRecord,
  Trade,
  TradeFee,
} from './model.js';

export { computeFifo } from './fifo.js';
export type { FifoLotRow, FifoResult, OpenLot } from './fifo.js';

export { availableTaxYears, buildYearReport, defaultTaxYear } from './year-report.js';
export type {
  AccruedInterestEntry,
  ExemptionReason,
  GroupYearResult,
  ReportLotRow,
  ValueTestResult,
  YearReport,
  YearTotals,
} from './year-report.js';

export {
  DEFAULT_FEE_TREATMENT,
  DEFAULT_FEE_TREATMENT_BY_GROUP,
  FEE_TREATMENTS,
  feeTreatmentForGroup,
} from './fee-treatment.js';
export type { CalculationOptions, FeeTreatment } from './fee-treatment.js';

export { DEFAULT_TYPE_MAPPING } from './type-mapping.js';
export type { IncomeKind, MovementKind, SourceKind, TypeMappingRule } from './type-mapping.js';

export { GFR_UNIFIED_RATES } from './fx-rates.js';
export type { UnifiedExchangeRate } from './fx-rates.js';

export { PLUSO_EXPORT_V1, PLUSO_EXPORT_V2, SOURCE_FORMATS } from './formats.js';
export type { SourceFormat } from './formats.js';

export { holdingExceedsYears, holdingPeriodOf, taxYearInPrague } from './prague-time.js';
export type { HoldingPeriod } from './prague-time.js';

export {
  BalanceMismatchError,
  CoreError,
  DuplicateIdError,
  InsufficientHoldingsError,
  InvalidCsvError,
  InvalidDateError,
  InvalidRowError,
  MissingFxRateError,
  InvalidRulesError,
  InvalidTradeError,
  NonZeroStartError,
  TradeLegsError,
  UnknownFormatError,
  UnknownTypeError,
  UnsupportedFeeError,
  isCoreError,
} from './errors.js';
