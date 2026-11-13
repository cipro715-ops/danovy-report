import type { ReportProductGroup, TaxReport } from './types.js';

const SECURITY_GROUPS = new Set<ReportProductGroup>(['stock', 'etf', 'fund', 'bond', 'other']);

/**
 * Czech forms of akcie, ETF, fond, dluhopis, and cenný papír.
 * JS `\b` treats `í` and `ů` as non-words, so the edges use Unicode letters.
 */
const SECURITY_WORD =
  /(?<![\p{L}\p{N}])(?:akci(?:ích|ím|emi|í|e|i)|etf|fond(?:ech|em|ům|ů|y|u)?|dluhopis(?:ech|em|ům|ů|y|u|e)?|cenn(?:ého|ému|ými|ých|ým|ém|ý|é)\s+papír(?:ech|em|ům|ů|y|u|e)?)(?![\p{L}\p{N}])/iu;

const SECURITY_INCOME = new Set(['Dividenda', 'Kupón']);

export function mentionsSecurities(text: string): boolean {
  return SECURITY_WORD.test(text);
}

/** Drops sentences that name securities. The rest of the paragraph stays. */
export function omitSecuritiesMentions(text: string): string {
  return text
    .split(/\n{2,}/)
    .map((paragraph) =>
      paragraph
        .split(/(?<=[.!?])\s+/)
        .filter((sentence) => !mentionsSecurities(sentence))
        .join(' ')
        .trim(),
    )
    .filter((paragraph) => paragraph.length > 0)
    .join('\n\n');
}

/**
 * True when this report contains a securities trade, a securities income,
 * or a product group other than crypto.
 * Zero rows for groups the client did not trade do not count.
 */
/** Realized trades, securities rows, or income. Zero summary lines do not count. */
export function reportHasTransactions(report: TaxReport): boolean {
  if (report.lots.length > 0) return true;
  if (report.securities.length > 0) return true;
  if (report.incomes.length > 0) return true;
  return report.summaries.some((row) => row.tradeCount > 0);
}

export function reportHasSecurities(report: TaxReport): boolean {
  if (report.securities.length > 0) return true;
  if (report.includedProductGroups.some((group) => SECURITY_GROUPS.has(group))) return true;
  if (report.lots.some((lot) => SECURITY_GROUPS.has(lot.productGroup))) return true;
  if (report.summaries.some((row) => SECURITY_GROUPS.has(row.productGroup) && row.tradeCount > 0)) {
    return true;
  }
  return report.incomes.some((income) => SECURITY_INCOME.has(income.incomeType));
}

/**
 * View of a crypto-only report: securities product rows, chips, and wording
 * are left out. Reports that include securities are returned unchanged.
 */
export function presentReport(report: TaxReport): TaxReport {
  if (reportHasSecurities(report)) return report;

  const texts = report.texts;
  const summary = texts.sections.summary;
  const transactions = texts.sections.transactions;
  const faq = texts.sections.faq;

  return {
    ...report,
    includedProductGroups: report.includedProductGroups.filter((group) => group === 'crypto'),
    summaries: report.summaries.filter((row) => row.productGroup === 'crypto'),
    faq: report.faq.filter(
      (item) => !mentionsSecurities(item.question) && !mentionsSecurities(item.answer),
    ),
    provisionalNote:
      report.provisionalNote === null ? null : omitSecuritiesMentions(report.provisionalNote),
    texts: {
      ...texts,
      subtitle: omitSecuritiesMentions(texts.subtitle),
      disclaimer: omitSecuritiesMentions(texts.disclaimer),
      currencyNote: omitSecuritiesMentions(texts.currencyNote),
      sections: {
        ...texts.sections,
        summary: {
          ...summary,
          title: omitSecuritiesMentions(summary.title),
          intro: omitSecuritiesMentions(summary.intro),
          note: omitSecuritiesMentions(summary.note),
          emptyMessage: omitSecuritiesMentions(summary.emptyMessage),
        },
        transactions: {
          ...transactions,
          title: omitSecuritiesMentions(transactions.title),
          intro: omitSecuritiesMentions(transactions.intro),
          note: omitSecuritiesMentions(transactions.note),
          emptyMessage: omitSecuritiesMentions(transactions.emptyMessage),
        },
        faq: {
          ...faq,
          title: omitSecuritiesMentions(faq.title),
          intro: omitSecuritiesMentions(faq.intro),
          emptyMessage: omitSecuritiesMentions(faq.emptyMessage),
        },
      },
    },
  };
}
