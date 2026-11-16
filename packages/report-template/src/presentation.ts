import type { ReportProductGroup, TaxReport } from './types.js';

const SECURITY_GROUPS = new Set<ReportProductGroup>(['stock', 'etf', 'fund', 'bond', 'other']);

/**
 * Czech forms of akcie, ETF, fond, dluhopis, and cenný papír.
 * JS `\b` treats `í` and `ů` as non-words, so the edges use Unicode letters.
 */
const SECURITY_WORD =
  /(?<![\p{L}\p{N}])(?:akci(?:ích|ím|emi|í|e|i)|etf|fond(?:ech|em|ům|ů|y|u)?|dluhopis(?:ech|em|ům|ů|y|u|e)?|cenn(?:ého|ému|ými|ých|ým|ém|ý|é)\s+papír(?:ech|em|ům|ů|y|u|e)?)(?![\p{L}\p{N}])/iu;

const SECURITY_INCOME = new Set(['Dividenda', 'Kupón']);

/**
 * Czech forms of kryptoměna and kryptoaktivum.
 * The edges use Unicode letters, same as the securities matcher.
 */
const CRYPTO_WORD = /(?<![\p{L}\p{N}])(?:kryptoměn\p{L}*|kryptoaktiv\p{L}*)(?![\p{L}\p{N}])/iu;

export function mentionsSecurities(text: string): boolean {
  return SECURITY_WORD.test(text);
}

export function mentionsCrypto(text: string): boolean {
  return CRYPTO_WORD.test(text);
}

/** Drops sentences that name securities. The rest of the paragraph stays. */
export function omitSecuritiesMentions(text: string): string {
  return omitSentences(text, mentionsSecurities);
}

/** Drops sentences that name crypto. The rest of the paragraph stays. */
export function omitCryptoMentions(text: string): string {
  return omitSentences(text, mentionsCrypto);
}

function omitSentences(text: string, drop: (sentence: string) => boolean): string {
  return text
    .split(/\n{2,}/)
    .map((paragraph) =>
      paragraph
        .split(/(?<=[.!?])\s+/)
        .filter((sentence) => !drop(sentence))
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

/** A realized crypto sale. Buys alone and an empty summary row do not count. */
export function reportHasCrypto(report: TaxReport): boolean {
  if (report.lots.some((lot) => lot.productGroup === 'crypto')) return true;
  return report.summaries.some((row) => row.productGroup === 'crypto' && row.tradeCount > 0);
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
 * Drops the family the client did not trade.
 * A crypto-only report loses securities rows, chips, and wording.
 * A broker-only report loses crypto rows, chips, and wording.
 * A report with both is returned unchanged.
 */
export function presentReport(report: TaxReport): TaxReport {
  const crypto = reportHasCrypto(report);
  const securities = reportHasSecurities(report);
  if (crypto && securities) return report;
  if (!crypto && !securities) return report;
  if (!securities) return presentCryptoOnly(report);
  return presentBrokerOnly(report);
}

function presentCryptoOnly(report: TaxReport): TaxReport {
  const texts = report.texts;
  const summary = texts.sections.summary;
  const transactions = texts.sections.transactions;
  const faq = texts.sections.faq;

  return {
    ...report,
    includedProductGroups: report.includedProductGroups.filter((group) => group === 'crypto'),
    summaries: report.summaries.filter((row) => row.productGroup === 'crypto'),
    securitiesBreakdown: { ...report.securitiesBreakdown, rows: [] },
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
          cryptoBreakdownCaption: omitSecuritiesMentions(summary.cryptoBreakdownCaption),
          securitiesBreakdownCaption: omitSecuritiesMentions(summary.securitiesBreakdownCaption),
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

function presentBrokerOnly(report: TaxReport): TaxReport {
  const texts = report.texts;
  const summary = texts.sections.summary;
  const transactions = texts.sections.transactions;
  const faq = texts.sections.faq;

  return {
    ...report,
    includedProductGroups: report.includedProductGroups.filter((group) => group !== 'crypto'),
    summaries: report.summaries.filter((row) => row.productGroup !== 'crypto'),
    cryptoBreakdown: { ...report.cryptoBreakdown, rows: [] },
    faq: report.faq.filter(
      (item) => !mentionsCrypto(item.question) && !mentionsCrypto(item.answer),
    ),
    provisionalNote:
      report.provisionalNote === null ? null : omitCryptoMentions(report.provisionalNote),
    texts: {
      ...texts,
      subtitle: omitCryptoMentions(texts.subtitle),
      disclaimer: omitCryptoMentions(texts.disclaimer),
      currencyNote: omitCryptoMentions(texts.currencyNote),
      sections: {
        ...texts.sections,
        summary: {
          ...summary,
          title: omitCryptoMentions(summary.title),
          intro: omitCryptoMentions(summary.intro),
          note: omitCryptoMentions(summary.note),
          emptyMessage: omitCryptoMentions(summary.emptyMessage),
          cryptoBreakdownCaption: omitCryptoMentions(summary.cryptoBreakdownCaption),
          securitiesBreakdownCaption: omitCryptoMentions(summary.securitiesBreakdownCaption),
        },
        transactions: {
          ...transactions,
          title: omitCryptoMentions(transactions.title),
          intro: omitCryptoMentions(transactions.intro),
          note: omitCryptoMentions(transactions.note),
          emptyMessage: omitCryptoMentions(transactions.emptyMessage),
        },
        faq: {
          ...faq,
          title: omitCryptoMentions(faq.title),
          intro: omitCryptoMentions(faq.intro),
          emptyMessage: omitCryptoMentions(faq.emptyMessage),
        },
      },
    },
  };
}
