import { reportHasCrypto } from './presentation.js';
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
      return reportHasCrypto(report);
    case 'faq':
      return report.faq.length > 0;
    default: {
      const unreachable: never = id;
      return unreachable;
    }
  }
}

/**
 * Sections with rows are numbered in document order.
 * Preview and print both omit an empty section, so it does not take a number.
 * `mode` stays in the signature for callers that already pass it.
 */
export function planSections(report: TaxReport, mode: ReportMode): readonly PlannedSection[] {
  void mode;
  const planned: PlannedSection[] = [];
  let number = 0;

  for (const id of SECTION_ORDER) {
    if (!sectionHasData(report, id)) continue;
    const copy = report.texts.sections[id];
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
