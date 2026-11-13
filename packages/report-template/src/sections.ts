import { reportHasSecurities, reportHasTransactions } from './presentation.js';
import type { PlannedSection, ReportMode, ReportSectionId, TaxReport } from './types.js';

const SECTION_ORDER = ['summary', 'transactions', 'securities', 'income', 'filing', 'faq'] as const;

const SECTION_PAGE = {
  summary: 'portrait',
  transactions: 'landscape',
  securities: 'landscape',
  income: 'landscape',
  filing: 'portrait',
  faq: 'portrait',
} as const satisfies Record<ReportSectionId, 'portrait' | 'landscape'>;

export function sectionHasData(report: TaxReport, id: ReportSectionId): boolean {
  switch (id) {
    case 'summary':
      return report.summaries.length > 0;
    case 'transactions':
      return report.lots.length > 0;
    case 'securities':
      return report.securities.length > 0;
    case 'income':
      return report.incomes.length > 0;
    case 'filing':
      return reportHasTransactions(report);
    case 'faq':
      return report.faq.length > 0;
    default: {
      const unreachable: never = id;
      return unreachable;
    }
  }
}

/**
 * A crypto-only report has no securities or dividend section to preview.
 * Other reports still collapse an empty section in preview.
 */
function showsEmptyPlaceholder(report: TaxReport, id: ReportSectionId): boolean {
  if (reportHasSecurities(report)) return true;
  return id !== 'securities' && id !== 'income';
}

/**
 * Sections with rows are numbered in document order.
 * Empty sections disappear in print and stay collapsed in preview, without taking a number.
 */
export function planSections(report: TaxReport, mode: ReportMode): readonly PlannedSection[] {
  const planned: PlannedSection[] = [];
  let number = 0;

  for (const id of SECTION_ORDER) {
    const copy = report.texts.sections[id];
    const hasData = sectionHasData(report, id);
    if (!hasData) {
      if (mode === 'preview' && showsEmptyPlaceholder(report, id)) {
        planned.push({
          id,
          title: copy.title,
          number: null,
          hidden: true,
          emptyMessage: copy.emptyMessage,
          page: SECTION_PAGE[id],
        });
      }
      continue;
    }

    number += 1;
    planned.push({
      id,
      title: copy.title,
      number,
      hidden: false,
      emptyMessage: copy.emptyMessage,
      page: SECTION_PAGE[id],
    });
  }

  return planned;
}
