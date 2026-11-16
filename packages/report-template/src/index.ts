export type {
  FaqItem,
  EmptyYearTexts,
  FaqSectionTexts,
  FilingSectionTexts,
  IncomeRow,
  IncomeSectionTexts,
  PlannedSection,
  ProductGroupSummary,
  RealizedLotRow,
  SalesBreakdown,
  SalesBreakdownRow,
  ReportMode,
  ReportSectionId,
  ReportTexts,
  SecuritiesOperationRow,
  SecuritiesSectionTexts,
  SummarySectionTexts,
  TaxReport,
  TransactionSectionTexts,
} from './types.js';
export {
  formatAmount,
  formatDateCs,
  formatInteger,
  formatMoneyCzk,
  formatOptionalAmount,
  formatOptionalDate,
  formatOptionalQuantity,
  formatPeriod,
  formatPriceAndAccrued,
  formatQuantity,
  formatSignedAmount,
  formatSignedMoneyCzk,
} from './format.js';
export { planSections, sectionHasData } from './sections.js';
export { defaultFaq, defaultReportTexts } from './texts.js';
export { sampleReport } from './sample.js';
export { TaxReportView } from './components/TaxReportView.js';
export {
  MVP_RULES_FROM_YEAR,
  MVP_TIME_TEST_YEARS,
  MVP_VALUE_TEST_LIMIT_CZK,
  czechYearCount,
  isProvisionalTaxYear,
  rulesForTaxYear,
} from './rules.js';
export {
  pragueIsoDate,
  taxReportForYear,
  taxReportFromYearReport,
  taxYearsInImport,
} from './from-year-report.js';
export type { TaxReportBuildOptions } from './from-year-report.js';
export { describeCoreError, describeImportWarning } from './core-error-text.js';
export {
  TEXT_KEYS,
  TEXT_KEY_LABELS,
  addFaqItem,
  adoptFaqItem,
  adoptFaqOrder,
  createDefaultTemplate,
  deleteFaqItem,
  emptyOverrides,
  freezeIssuedTexts,
  moveFaqItem,
  reorderFaqItem,
  resolveCopy,
  revertText,
  saveFaqItem,
  setTextOverride,
  updateTemplateFaq,
  updateTemplateText,
} from './copy/document.js';
export type {
  AddedFaqItem,
  FaqItemOverride,
  IssuedTextSnapshot,
  ReportTextOverrides,
  ResolvedCopy,
  ResolvedFaqItem,
  ResolvedText,
  TemplateDocument,
  TemplateFaqItem,
  TextKey,
  TextOverride,
} from './copy/document.js';
export type { ReportEditorController } from './copy/editor.js';
export {
  createLocalOverridesStore,
  createLocalTemplateStore,
  createMemoryStorage,
  storedOverridesOrEmpty,
  storedTemplateOrDefault,
} from './copy/store.js';
export type { ReportOverridesStore, TemplateStore, TextStorage } from './copy/store.js';
export { TemplateScreen } from './components/TemplateScreen.js';
