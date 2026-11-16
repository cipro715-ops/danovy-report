import { defaultFaq, defaultReportTexts } from '../texts.js';
import type { FaqItem, ReportTexts } from '../types.js';

export const TEXT_KEYS = [
  'subtitle',
  'disclaimer',
  'currencyNote',
  'summary.intro',
  'summary.note',
  'summary.cryptoBreakdown',
  'summary.securitiesBreakdown',
  'transactions.intro',
  'transactions.note',
  'securities.intro',
  'income.intro',
  'faq.intro',
  'emptyYear.title',
  'emptyYear.lead',
  'emptyYear.detail',
  'filing.title',
  'filing.intro',
  'filing.ok',
  'filing.banner',
  'filing.appendixTitle',
  'filing.dapTitle',
  'filing.kindLabel',
  'filing.incomeLabel',
  'filing.expenseLabel',
  'filing.differenceLabel',
  'filing.baseLabel',
  'filing.proceedsNote',
  'filing.transferNote',
  'filing.explainTitle',
  'filing.explain.1',
  'filing.explain.2',
  'filing.explain.3',
  'filing.explain.4',
  'filing.explain.5',
  'filing.explain.6',
] as const;

export type TextKey = (typeof TEXT_KEYS)[number];

export const TEXT_KEY_LABELS: Readonly<Record<TextKey, string>> = {
  subtitle: 'Úvodní text',
  disclaimer: 'Důležité upozornění',
  currencyNote: 'Přepočet měn',
  'summary.intro': 'Úvod souhrnu',
  'summary.note': 'Poznámka k testům',
  'summary.cryptoBreakdown': 'Nadpis souhrnu podle měny',
  'summary.securitiesBreakdown': 'Nadpis souhrnu cenných papírů',
  'transactions.intro': 'Úvod přehledu transakcí',
  'transactions.note': 'Poznámka k časovému testu',
  'securities.intro': 'Úvod údajů k cenným papírům',
  'income.intro': 'Úvod výnosů',
  'faq.intro': 'Úvod častých otázek',
  'emptyYear.title': 'Nadpis prázdného roku',
  'emptyYear.lead': 'Text prázdného roku',
  'emptyYear.detail': 'Doplnění prázdného roku',
  'filing.title': 'Nadpis ukázky přiznání',
  'filing.intro': 'Úvod ukázky přiznání',
  'filing.ok': 'Zelená poznámka ukázky',
  'filing.banner': 'Označení ukázkového příkladu',
  'filing.appendixTitle': 'Nadpis přílohy č. 2',
  'filing.dapTitle': 'Nadpis oddílu DAP',
  'filing.kindLabel': 'Druh příjmu v ukázce',
  'filing.incomeLabel': 'Popis řádku 207',
  'filing.expenseLabel': 'Popis řádku 208',
  'filing.differenceLabel': 'Popis řádku 209',
  'filing.baseLabel': 'Popis řádku 40',
  'filing.proceedsNote': 'Poznámka k příloze',
  'filing.transferNote': 'Poznámka k řádku 40',
  'filing.explainTitle': 'Nadpis vysvětlivek',
  'filing.explain.1': 'Vysvětlivka 1',
  'filing.explain.2': 'Vysvětlivka 2',
  'filing.explain.3': 'Vysvětlivka 3',
  'filing.explain.4': 'Vysvětlivka 4',
  'filing.explain.5': 'Vysvětlivka 5',
  'filing.explain.6': 'Vysvětlivka 6',
};

export interface TemplateFaqItem {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
}

/** Shared wording. `version` grows on every saved change. */
export interface TemplateDocument {
  readonly version: number;
  readonly texts: Readonly<Record<TextKey, string>>;
  readonly faq: readonly TemplateFaqItem[];
}

export interface TextOverride {
  readonly key: TextKey;
  readonly value: string;
  readonly basedOnVersion: number;
  readonly baseValue: string;
}

export interface FaqItemOverride {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
  readonly deleted: boolean;
  readonly basedOnVersion: number;
  readonly baseQuestion: string;
  readonly baseAnswer: string;
}

export interface AddedFaqItem {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
}

/**
 * Per-client wording only. No amounts, trades, or CSV.
 * An override remembers the template version and the template text it replaced.
 */
export interface ReportTextOverrides {
  readonly clientId: string;
  readonly texts: readonly TextOverride[];
  readonly faq: readonly FaqItemOverride[];
  readonly addedFaq: readonly AddedFaqItem[];
  readonly faqOrder: readonly string[] | null;
  readonly faqOrderBasedOnVersion: number | null;
  readonly faqOrderBase: readonly string[] | null;
}

export interface ResolvedText {
  readonly key: TextKey;
  readonly value: string;
  readonly templateValue: string;
  readonly overridden: boolean;
  readonly stale: boolean;
}

export interface ResolvedFaqItem {
  readonly id: string;
  readonly question: string;
  readonly answer: string;
  readonly source: 'template' | 'override' | 'added';
  readonly overridden: boolean;
  readonly deleted: boolean;
  readonly stale: boolean;
  readonly templateQuestion: string | null;
  readonly templateAnswer: string | null;
}

export interface ResolvedCopy {
  readonly texts: ReportTexts;
  readonly faq: readonly FaqItem[];
  readonly fields: Readonly<Record<TextKey, ResolvedText>>;
  readonly faqItems: readonly ResolvedFaqItem[];
  readonly faqOrderStale: boolean;
}

export interface IssuedTextSnapshot {
  readonly templateVersion: number;
  readonly texts: ReportTexts;
  readonly faq: readonly FaqItem[];
}

export function textsRecordFromDefaults(
  texts: ReportTexts = defaultReportTexts,
): Record<TextKey, string> {
  return {
    subtitle: texts.subtitle,
    disclaimer: texts.disclaimer,
    currencyNote: texts.currencyNote,
    'summary.intro': texts.sections.summary.intro,
    'summary.note': texts.sections.summary.note,
    'summary.cryptoBreakdown': texts.sections.summary.cryptoBreakdownCaption,
    'summary.securitiesBreakdown': texts.sections.summary.securitiesBreakdownCaption,
    'transactions.intro': texts.sections.transactions.intro,
    'transactions.note': texts.sections.transactions.note,
    'securities.intro': texts.sections.securities.intro,
    'income.intro': texts.sections.income.intro,
    'faq.intro': texts.sections.faq.intro,
    'emptyYear.title': texts.emptyYear.title,
    'emptyYear.lead': texts.emptyYear.lead,
    'emptyYear.detail': texts.emptyYear.detail,
    'filing.title': texts.sections.filing.title,
    'filing.intro': texts.sections.filing.intro,
    'filing.ok': texts.sections.filing.ok,
    'filing.banner': texts.sections.filing.banner,
    'filing.appendixTitle': texts.sections.filing.appendixTitle,
    'filing.dapTitle': texts.sections.filing.dapTitle,
    'filing.kindLabel': texts.sections.filing.kindLabel,
    'filing.incomeLabel': texts.sections.filing.incomeLabel,
    'filing.expenseLabel': texts.sections.filing.expenseLabel,
    'filing.differenceLabel': texts.sections.filing.differenceLabel,
    'filing.baseLabel': texts.sections.filing.baseLabel,
    'filing.proceedsNote': texts.sections.filing.proceedsNote,
    'filing.transferNote': texts.sections.filing.transferNote,
    'filing.explainTitle': texts.sections.filing.explainTitle,
    'filing.explain.1': texts.sections.filing.explanations[0] ?? '',
    'filing.explain.2': texts.sections.filing.explanations[1] ?? '',
    'filing.explain.3': texts.sections.filing.explanations[2] ?? '',
    'filing.explain.4': texts.sections.filing.explanations[3] ?? '',
    'filing.explain.5': texts.sections.filing.explanations[4] ?? '',
    'filing.explain.6': texts.sections.filing.explanations[5] ?? '',
  };
}

export function createDefaultTemplate(): TemplateDocument {
  return {
    version: 1,
    texts: textsRecordFromDefaults(),
    faq: defaultFaq.map((item) => ({
      id: item.id,
      question: item.question,
      answer: item.answer,
    })),
  };
}

export function emptyOverrides(clientId: string): ReportTextOverrides {
  return {
    clientId,
    texts: [],
    faq: [],
    addedFaq: [],
    faqOrder: null,
    faqOrderBasedOnVersion: null,
    faqOrderBase: null,
  };
}

export function resolveCopy(
  template: TemplateDocument,
  overrides: ReportTextOverrides,
): ResolvedCopy {
  const fields = {} as Record<TextKey, ResolvedText>;
  for (const key of TEXT_KEYS) {
    const templateValue = template.texts[key];
    const override = overrides.texts.find((item) => item.key === key);
    fields[key] = {
      key,
      value: override ? override.value : templateValue,
      templateValue,
      overridden: override !== undefined,
      stale: override !== undefined && override.baseValue !== templateValue,
    };
  }

  const faqItems = resolveFaq(template, overrides);
  const templateOrder = template.faq.map((item) => item.id).join('\n');
  const faqOrderStale =
    overrides.faqOrder !== null &&
    overrides.faqOrderBase !== null &&
    overrides.faqOrderBase.join('\n') !== templateOrder;

  return {
    texts: reportTextsFromFields(fields),
    faq: faqItems
      .filter((item) => !item.deleted)
      .map((item) => ({ id: item.id, question: item.question, answer: item.answer })),
    fields,
    faqItems,
    faqOrderStale,
  };
}

export function freezeIssuedTexts(
  template: TemplateDocument,
  resolved: ResolvedCopy,
): IssuedTextSnapshot {
  return {
    templateVersion: template.version,
    texts: resolved.texts,
    faq: resolved.faq.map((item) => ({ ...item })),
  };
}

export function setTextOverride(
  overrides: ReportTextOverrides,
  template: TemplateDocument,
  key: TextKey,
  value: string,
): ReportTextOverrides {
  const baseValue = template.texts[key];
  const next = overrides.texts.filter((item) => item.key !== key);
  if (value === baseValue) {
    return { ...overrides, texts: next };
  }
  return {
    ...overrides,
    texts: [...next, { key, value, basedOnVersion: template.version, baseValue }],
  };
}

export function revertText(overrides: ReportTextOverrides, key: TextKey): ReportTextOverrides {
  return { ...overrides, texts: overrides.texts.filter((item) => item.key !== key) };
}

export function updateTemplateText(
  template: TemplateDocument,
  key: TextKey,
  value: string,
): TemplateDocument {
  if (template.texts[key] === value) return template;
  return {
    version: template.version + 1,
    texts: { ...template.texts, [key]: value },
    faq: template.faq,
  };
}

export function updateTemplateFaq(
  template: TemplateDocument,
  faq: readonly TemplateFaqItem[],
): TemplateDocument {
  if (sameFaq(template.faq, faq)) return template;
  return { version: template.version + 1, texts: template.texts, faq };
}

export function addFaqItem(
  overrides: ReportTextOverrides,
  item: AddedFaqItem,
): ReportTextOverrides {
  return {
    ...overrides,
    addedFaq: [...overrides.addedFaq, item],
    faqOrder: overrides.faqOrder === null ? null : [...overrides.faqOrder, item.id],
  };
}

export function deleteFaqItem(
  overrides: ReportTextOverrides,
  template: TemplateDocument,
  id: string,
): ReportTextOverrides {
  if (overrides.addedFaq.some((item) => item.id === id)) {
    return {
      ...overrides,
      addedFaq: overrides.addedFaq.filter((item) => item.id !== id),
      faqOrder: (overrides.faqOrder ?? []).filter((itemId) => itemId !== id),
    };
  }
  const source = template.faq.find((item) => item.id === id);
  if (!source) return overrides;
  const faq = overrides.faq.filter((item) => item.id !== id);
  return {
    ...overrides,
    faq: [
      ...faq,
      {
        id,
        question: source.question,
        answer: source.answer,
        deleted: true,
        basedOnVersion: template.version,
        baseQuestion: source.question,
        baseAnswer: source.answer,
      },
    ],
  };
}

export function saveFaqItem(
  overrides: ReportTextOverrides,
  template: TemplateDocument,
  id: string,
  question: string,
  answer: string,
): ReportTextOverrides {
  const added = overrides.addedFaq.find((item) => item.id === id);
  if (added) {
    return {
      ...overrides,
      addedFaq: overrides.addedFaq.map((item) =>
        item.id === id ? { id, question, answer } : item,
      ),
    };
  }
  const source = template.faq.find((item) => item.id === id);
  if (!source) return overrides;
  if (question === source.question && answer === source.answer) {
    return { ...overrides, faq: overrides.faq.filter((item) => item.id !== id) };
  }
  const faq = overrides.faq.filter((item) => item.id !== id);
  return {
    ...overrides,
    faq: [
      ...faq,
      {
        id,
        question,
        answer,
        deleted: false,
        basedOnVersion: template.version,
        baseQuestion: source.question,
        baseAnswer: source.answer,
      },
    ],
  };
}

export function adoptFaqItem(overrides: ReportTextOverrides, id: string): ReportTextOverrides {
  return { ...overrides, faq: overrides.faq.filter((item) => item.id !== id) };
}

export function moveFaqItem(
  overrides: ReportTextOverrides,
  template: TemplateDocument,
  orderedIds: readonly string[],
  id: string,
  direction: -1 | 1,
): ReportTextOverrides {
  const index = orderedIds.indexOf(id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= orderedIds.length) return overrides;
  const next = [...orderedIds];
  const current = next[index];
  const swap = next[target];
  if (current === undefined || swap === undefined) return overrides;
  next[index] = swap;
  next[target] = current;
  return setFaqOrder(overrides, template, next);
}

export function reorderFaqItem(
  overrides: ReportTextOverrides,
  template: TemplateDocument,
  orderedIds: readonly string[],
  sourceId: string,
  targetId: string,
): ReportTextOverrides {
  if (sourceId === targetId) return overrides;
  const without = orderedIds.filter((itemId) => itemId !== sourceId);
  const target = without.indexOf(targetId);
  if (target < 0) return overrides;
  const next = [...without.slice(0, target), sourceId, ...without.slice(target)];
  return setFaqOrder(overrides, template, next);
}

export function adoptFaqOrder(overrides: ReportTextOverrides): ReportTextOverrides {
  return {
    ...overrides,
    faqOrder: null,
    faqOrderBasedOnVersion: null,
    faqOrderBase: null,
  };
}

function setFaqOrder(
  overrides: ReportTextOverrides,
  template: TemplateDocument,
  order: readonly string[],
): ReportTextOverrides {
  return {
    ...overrides,
    faqOrder: order,
    faqOrderBasedOnVersion: template.version,
    faqOrderBase: template.faq.map((item) => item.id),
  };
}

function resolveFaq(
  template: TemplateDocument,
  overrides: ReportTextOverrides,
): readonly ResolvedFaqItem[] {
  const byId = new Map<string, ResolvedFaqItem>();
  for (const item of template.faq) {
    const override = overrides.faq.find((entry) => entry.id === item.id);
    if (!override) {
      byId.set(item.id, {
        id: item.id,
        question: item.question,
        answer: item.answer,
        source: 'template',
        overridden: false,
        deleted: false,
        stale: false,
        templateQuestion: item.question,
        templateAnswer: item.answer,
      });
      continue;
    }
    const stale = override.baseQuestion !== item.question || override.baseAnswer !== item.answer;
    byId.set(item.id, {
      id: item.id,
      question: override.deleted ? item.question : override.question,
      answer: override.deleted ? item.answer : override.answer,
      source: 'override',
      overridden: true,
      deleted: override.deleted,
      stale,
      templateQuestion: item.question,
      templateAnswer: item.answer,
    });
  }
  for (const item of overrides.addedFaq) {
    byId.set(item.id, {
      id: item.id,
      question: item.question,
      answer: item.answer,
      source: 'added',
      overridden: true,
      deleted: false,
      stale: false,
      templateQuestion: null,
      templateAnswer: null,
    });
  }

  const preferred = overrides.faqOrder ?? [
    ...template.faq.map((item) => item.id),
    ...overrides.addedFaq.map((item) => item.id),
  ];
  const seen = new Set<string>();
  const ordered: ResolvedFaqItem[] = [];
  for (const id of preferred) {
    const item = byId.get(id);
    if (!item || seen.has(id)) continue;
    seen.add(id);
    ordered.push(item);
  }
  for (const item of byId.values()) {
    if (!seen.has(item.id)) ordered.push(item);
  }
  return ordered;
}

function reportTextsFromFields(fields: Readonly<Record<TextKey, ResolvedText>>): ReportTexts {
  const base = defaultReportTexts;
  return {
    ...base,
    subtitle: fields.subtitle.value,
    disclaimer: fields.disclaimer.value,
    currencyNote: fields.currencyNote.value,
    sections: {
      ...base.sections,
      summary: {
        ...base.sections.summary,
        intro: fields['summary.intro'].value,
        note: fields['summary.note'].value,
        cryptoBreakdownCaption: fields['summary.cryptoBreakdown'].value,
        securitiesBreakdownCaption: fields['summary.securitiesBreakdown'].value,
      },
      transactions: {
        ...base.sections.transactions,
        intro: fields['transactions.intro'].value,
        note: fields['transactions.note'].value,
      },
      securities: {
        ...base.sections.securities,
        intro: fields['securities.intro'].value,
      },
      income: {
        ...base.sections.income,
        intro: fields['income.intro'].value,
      },
      faq: {
        ...base.sections.faq,
        intro: fields['faq.intro'].value,
      },
      filing: {
        ...base.sections.filing,
        title: fields['filing.title'].value,
        intro: fields['filing.intro'].value,
        ok: fields['filing.ok'].value,
        banner: fields['filing.banner'].value,
        appendixTitle: fields['filing.appendixTitle'].value,
        dapTitle: fields['filing.dapTitle'].value,
        kindLabel: fields['filing.kindLabel'].value,
        incomeLabel: fields['filing.incomeLabel'].value,
        expenseLabel: fields['filing.expenseLabel'].value,
        differenceLabel: fields['filing.differenceLabel'].value,
        baseLabel: fields['filing.baseLabel'].value,
        proceedsNote: fields['filing.proceedsNote'].value,
        transferNote: fields['filing.transferNote'].value,
        explainTitle: fields['filing.explainTitle'].value,
        explanations: [
          fields['filing.explain.1'].value,
          fields['filing.explain.2'].value,
          fields['filing.explain.3'].value,
          fields['filing.explain.4'].value,
          fields['filing.explain.5'].value,
          fields['filing.explain.6'].value,
        ],
      },
    },
    emptyYear: {
      title: fields['emptyYear.title'].value,
      lead: fields['emptyYear.lead'].value,
      detail: fields['emptyYear.detail'].value,
    },
  };
}

function sameFaq(left: readonly TemplateFaqItem[], right: readonly TemplateFaqItem[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((item, index) => {
    const other = right[index];
    return (
      other !== undefined &&
      item.id === other.id &&
      item.question === other.question &&
      item.answer === other.answer
    );
  });
}
