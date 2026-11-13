import {
  TEXT_KEYS,
  createDefaultTemplate,
  emptyOverrides,
  textsRecordFromDefaults,
  type AddedFaqItem,
  type FaqItemOverride,
  type ReportTextOverrides,
  type TemplateDocument,
  type TemplateFaqItem,
  type TextKey,
  type TextOverride,
} from './document.js';

/**
 * Persists template wording and per-client text overrides.
 * The values are strings only: never a CSV export and never calculated amounts.
 */
export interface TemplateStore {
  load(): TemplateDocument | null;
  save(document: TemplateDocument): void;
}

export interface ReportOverridesStore {
  load(clientId: string): ReportTextOverrides | null;
  save(clientId: string, overrides: ReportTextOverrides): void;
}

export interface TextStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const TEMPLATE_KEY = 'danovy-report.template.v1';
const OVERRIDE_PREFIX = 'danovy-report.overrides.v1:';

export function createMemoryStorage(): TextStorage {
  const values = new Map<string, string>();
  return {
    getItem(key) {
      return values.get(key) ?? null;
    },
    setItem(key, value) {
      values.set(key, value);
    },
    removeItem(key) {
      values.delete(key);
    },
  };
}

export function createLocalTemplateStore(storage: TextStorage): TemplateStore {
  return {
    load() {
      const raw = storage.getItem(TEMPLATE_KEY);
      if (raw === null) return null;
      return parseTemplate(raw);
    },
    save(document) {
      const parsed = parseTemplate(JSON.stringify(document));
      if (!parsed) {
        throw new Error('Template store accepts only template texts and FAQ.');
      }
      storage.setItem(TEMPLATE_KEY, JSON.stringify(parsed));
    },
  };
}

export function createLocalOverridesStore(storage: TextStorage): ReportOverridesStore {
  return {
    load(clientId) {
      const raw = storage.getItem(overrideKey(clientId));
      if (raw === null) return null;
      return parseOverrides(raw, clientId);
    },
    save(clientId, overrides) {
      const parsed = parseOverrides(JSON.stringify({ ...overrides, clientId }), clientId);
      if (!parsed) {
        throw new Error('Overrides store accepts only text overrides.');
      }
      storage.setItem(overrideKey(clientId), JSON.stringify(parsed));
    },
  };
}

export function overrideKey(clientId: string): string {
  return `${OVERRIDE_PREFIX}${encodeURIComponent(clientId.trim())}`;
}

function parseTemplate(raw: string): TemplateDocument | null {
  const value = parseJson(raw);
  if (!isRecord(value)) return null;
  if (!isPositiveInt(value.version)) return null;
  const texts = parseTextMap(value.texts);
  const faq = parseFaqList(value.faq);
  if (!texts || !faq) return null;
  if (!onlyKeys(value, ['version', 'texts', 'faq'])) return null;
  return { version: value.version, texts, faq };
}

function parseOverrides(raw: string, clientId: string): ReportTextOverrides | null {
  const value = parseJson(raw);
  if (!isRecord(value)) return null;
  if (value.clientId !== clientId || typeof value.clientId !== 'string') return null;
  if (
    !onlyKeys(value, [
      'clientId',
      'texts',
      'faq',
      'addedFaq',
      'faqOrder',
      'faqOrderBasedOnVersion',
      'faqOrderBase',
    ])
  ) {
    return null;
  }
  const texts = parseTextOverrides(value.texts);
  const faq = parseFaqOverrides(value.faq);
  const addedFaq = parseAddedFaq(value.addedFaq);
  const faqOrder = parseIdList(value.faqOrder);
  const faqOrderBase = parseIdList(value.faqOrderBase);
  const version = value.faqOrderBasedOnVersion;
  if (!texts || !faq || !addedFaq || faqOrder === undefined || faqOrderBase === undefined)
    return null;
  if (version !== null && !isPositiveInt(version)) return null;
  return {
    clientId,
    texts,
    faq,
    addedFaq,
    faqOrder,
    faqOrderBasedOnVersion: version === null ? null : version,
    faqOrderBase,
  };
}

function parseTextMap(value: unknown): TemplateDocument['texts'] | null {
  if (!isRecord(value) || !onlyKeys(value, TEXT_KEYS)) return null;
  const defaults = textsRecordFromDefaults();
  const texts = {} as Record<TextKey, string>;
  for (const key of TEXT_KEYS) {
    const entry = value[key];
    if (entry === undefined) {
      texts[key] = defaults[key];
      continue;
    }
    if (typeof entry !== 'string') return null;
    texts[key] = entry;
  }
  return texts;
}

function parseFaqList(value: unknown): TemplateFaqItem[] | null {
  if (!Array.isArray(value)) return null;
  const items: TemplateFaqItem[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || !onlyKeys(entry, ['id', 'question', 'answer'])) return null;
    if (
      typeof entry.id !== 'string' ||
      typeof entry.question !== 'string' ||
      typeof entry.answer !== 'string'
    ) {
      return null;
    }
    items.push({ id: entry.id, question: entry.question, answer: entry.answer });
  }
  return items;
}

function parseTextOverrides(value: unknown): TextOverride[] | null {
  if (!Array.isArray(value)) return null;
  const items: TextOverride[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || !onlyKeys(entry, ['key', 'value', 'basedOnVersion', 'baseValue']))
      return null;
    if (
      !isTextKey(entry.key) ||
      typeof entry.value !== 'string' ||
      typeof entry.baseValue !== 'string'
    ) {
      return null;
    }
    if (!isPositiveInt(entry.basedOnVersion)) return null;
    items.push({
      key: entry.key,
      value: entry.value,
      basedOnVersion: entry.basedOnVersion,
      baseValue: entry.baseValue,
    });
  }
  return items;
}

function parseFaqOverrides(value: unknown): FaqItemOverride[] | null {
  if (!Array.isArray(value)) return null;
  const items: FaqItemOverride[] = [];
  for (const entry of value) {
    if (
      !isRecord(entry) ||
      !onlyKeys(entry, [
        'id',
        'question',
        'answer',
        'deleted',
        'basedOnVersion',
        'baseQuestion',
        'baseAnswer',
      ])
    ) {
      return null;
    }
    if (
      typeof entry.id !== 'string' ||
      typeof entry.question !== 'string' ||
      typeof entry.answer !== 'string' ||
      typeof entry.deleted !== 'boolean' ||
      typeof entry.baseQuestion !== 'string' ||
      typeof entry.baseAnswer !== 'string' ||
      !isPositiveInt(entry.basedOnVersion)
    ) {
      return null;
    }
    items.push({
      id: entry.id,
      question: entry.question,
      answer: entry.answer,
      deleted: entry.deleted,
      basedOnVersion: entry.basedOnVersion,
      baseQuestion: entry.baseQuestion,
      baseAnswer: entry.baseAnswer,
    });
  }
  return items;
}

function parseAddedFaq(value: unknown): AddedFaqItem[] | null {
  if (!Array.isArray(value)) return null;
  const items: AddedFaqItem[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || !onlyKeys(entry, ['id', 'question', 'answer'])) return null;
    if (
      typeof entry.id !== 'string' ||
      typeof entry.question !== 'string' ||
      typeof entry.answer !== 'string'
    ) {
      return null;
    }
    items.push({ id: entry.id, question: entry.question, answer: entry.answer });
  }
  return items;
}

function parseIdList(value: unknown): string[] | null | undefined {
  if (value === null) return null;
  if (!Array.isArray(value)) return undefined;
  const ids: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string') return undefined;
    ids.push(entry);
  }
  return ids;
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function isTextKey(value: unknown): value is TextKey {
  return typeof value === 'string' && (TEXT_KEYS as readonly string[]).includes(value);
}

function onlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

export function storedTemplateOrDefault(store: TemplateStore): TemplateDocument {
  return store.load() ?? createDefaultTemplate();
}

export function storedOverridesOrEmpty(
  store: ReportOverridesStore,
  clientId: string,
): ReportTextOverrides {
  return store.load(clientId) ?? emptyOverrides(clientId);
}
