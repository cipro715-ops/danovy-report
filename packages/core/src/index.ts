export { decimal, isNotApplicable, Decimal } from './money.js';
export { PRODUCT_GROUPS, createTransaction } from './transaction.js';
export type { ProductGroup, Transaction, TransactionDraft } from './transaction.js';
export type { TaxYearRules } from './tax-year-rules.js';

export { importPlusoCsv } from './import-pluso.js';
export type { AccountMovement, ImportOptions, ImportResult, Trade, TradeFee } from './model.js';

export { computeFifo } from './fifo.js';
export type { FifoLotRow, FifoResult, OpenLot } from './fifo.js';

export { buildYearReport } from './year-report.js';
export type {
  ExemptionReason,
  ReportLotRow,
  ValueTestResult,
  YearReport,
  YearTotals,
} from './year-report.js';

export { DEFAULT_FEE_TREATMENT, FEE_TREATMENTS } from './fee-treatment.js';
export type { CalculationOptions, FeeTreatment } from './fee-treatment.js';

export { DEFAULT_TYPE_MAPPING } from './type-mapping.js';
export type { MovementKind, SourceKind, TypeMappingRule } from './type-mapping.js';

export { SOURCE_FORMATS } from './formats.js';
export type { SourceFormat } from './formats.js';

export { holdingExceedsYears, taxYearInPrague } from './prague-time.js';
export type { HoldingPeriod } from './prague-time.js';

export {
  BalanceMismatchError,
  CoreError,
  DuplicateIdError,
  InsufficientHoldingsError,
  InvalidCsvError,
  InvalidDateError,
  InvalidRowError,
  InvalidRulesError,
  InvalidTradeError,
  NonZeroStartError,
  TradeLegsError,
  UnknownFormatError,
  UnknownTypeError,
  UnsupportedFeeError,
  isCoreError,
} from './errors.js';
