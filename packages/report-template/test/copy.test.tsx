import { readFileSync } from 'node:fs';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TaxReportView } from '../src/components/TaxReportView.js';
import {
  addFaqItem,
  adoptFaqItem,
  createDefaultTemplate,
  deleteFaqItem,
  emptyOverrides,
  freezeIssuedTexts,
  moveFaqItem,
  resolveCopy,
  revertText,
  saveFaqItem,
  setTextOverride,
  updateTemplateText,
} from '../src/copy/document.js';
import type { ReportEditorController } from '../src/copy/editor.js';
import {
  createLocalOverridesStore,
  createLocalTemplateStore,
  createMemoryStorage,
} from '../src/copy/store.js';
import { sampleReport } from '../src/sample.js';

const template = createDefaultTemplate();
const client = emptyOverrides('ukazkovy-klient');

describe('template and client overrides', () => {
  it('uses the client text and can return to the template', () => {
    const edited = setTextOverride(client, template, 'disclaimer', 'Text jen pro tohoto klienta.');
    const resolved = resolveCopy(template, edited);
    expect(resolved.fields.disclaimer.value).toBe('Text jen pro tohoto klienta.');
    expect(resolved.fields.disclaimer.overridden).toBe(true);
    expect(resolved.fields.disclaimer.stale).toBe(false);
    expect(resolved.texts.disclaimer).toBe('Text jen pro tohoto klienta.');

    const reverted = resolveCopy(template, revertText(edited, 'disclaimer'));
    expect(reverted.fields.disclaimer.value).toBe(template.texts.disclaimer);
    expect(reverted.fields.disclaimer.overridden).toBe(false);
  });

  it('notices when the template text changes under an override', () => {
    const edited = setTextOverride(client, template, 'disclaimer', 'Vlastní upozornění.');
    const changed = updateTemplateText(template, 'disclaimer', 'Nové znění šablony.');
    const resolved = resolveCopy(changed, edited);
    expect(resolved.fields.disclaimer.stale).toBe(true);
    expect(resolved.fields.disclaimer.value).toBe('Vlastní upozornění.');
    expect(resolved.fields.disclaimer.templateValue).toBe('Nové znění šablony.');
    expect(changed.version).toBe(template.version + 1);
  });

  it('keeps an issued snapshot after the template changes', () => {
    const edited = setTextOverride(client, template, 'subtitle', 'Úvod pro klienta.');
    const resolved = resolveCopy(template, edited);
    const issued = freezeIssuedTexts(template, resolved);
    const changed = updateTemplateText(template, 'subtitle', 'Úvod nové šablony.');
    const later = resolveCopy(changed, edited);
    expect(issued.texts.subtitle).toBe('Úvod pro klienta.');
    expect(later.texts.subtitle).toBe('Úvod pro klienta.');
    expect(issued.templateVersion).toBe(template.version);
    expect(issued.texts.subtitle).not.toBe(changed.texts.subtitle);
  });

  it('adds, deletes and reorders FAQ items', () => {
    const added = addFaqItem(client, {
      id: 'faq-new',
      question: 'Nová otázka?',
      answer: 'Nová odpověď.',
    });
    const withNew = resolveCopy(template, added);
    expect(withNew.faq.at(-1)).toMatchObject({ id: 'faq-new', question: 'Nová otázka?' });

    const removed = deleteFaqItem(added, template, 'faq-1');
    const withoutFirst = resolveCopy(template, removed);
    expect(withoutFirst.faq.some((item) => item.id === 'faq-1')).toBe(false);

    const ids = withoutFirst.faq.map((item) => item.id);
    const before = ids.indexOf('faq-new');
    const moved = moveFaqItem(removed, template, ids, 'faq-new', -1);
    const reordered = resolveCopy(template, moved);
    expect(reordered.faq.map((item) => item.id).indexOf('faq-new')).toBe(before - 1);

    const restored = adoptFaqItem(removed, 'faq-1');
    expect(resolveCopy(template, restored).faq.some((item) => item.id === 'faq-1')).toBe(true);
  });

  it('edits a template FAQ item and can adopt the new template wording', () => {
    const saved = saveFaqItem(client, template, 'faq-2', 'Vlastní otázka?', 'Vlastní odpověď.');
    expect(resolveCopy(template, saved).faq.find((item) => item.id === 'faq-2')).toMatchObject({
      question: 'Vlastní otázka?',
    });
    const changed = updateTemplateText(template, 'subtitle', 'Jiný úvod.');
    const templateFaq = {
      ...changed,
      faq: changed.faq.map((item) =>
        item.id === 'faq-2' ? { ...item, question: 'Nová otázka šablony?' } : item,
      ),
      version: changed.version + 1,
    };
    const stale = resolveCopy(templateFaq, saved);
    expect(stale.faqItems.find((item) => item.id === 'faq-2')?.stale).toBe(true);
    const adopted = adoptFaqItem(saved, 'faq-2');
    expect(
      resolveCopy(templateFaq, adopted).faq.find((item) => item.id === 'faq-2')?.question,
    ).toBe('Nová otázka šablony?');
  });
});

describe('text stores', () => {
  it('stores only template texts and text overrides', () => {
    const storage = createMemoryStorage();
    const templates = createLocalTemplateStore(storage);
    const overrides = createLocalOverridesStore(storage);
    templates.save(template);
    const edited = setTextOverride(client, template, 'summary.note', 'Poznámka klienta.');
    overrides.save(client.clientId, edited);

    const storedTemplate = storage.getItem('danovy-report.template.v1') ?? '';
    const storedOverrides =
      storage.getItem(`danovy-report.overrides.v1:${encodeURIComponent(client.clientId)}`) ?? '';
    const raw = `${storedTemplate}\n${storedOverrides}`;
    expect(raw).not.toContain('ID,ID obchodu');
    expect(raw).not.toContain('coinmate');
    expect(raw).not.toContain('proceedsCzk');
    expect(raw).toContain('Poznámka klienta.');
    expect(templates.load()?.texts.disclaimer).toBe(template.texts.disclaimer);
    expect(overrides.load(client.clientId)?.texts[0]?.value).toBe('Poznámka klienta.');

    expect(() =>
      templates.save({
        ...template,
        csv: 'ID,ID obchodu,Datum',
      } as unknown as typeof template),
    ).toThrow(/template texts/i);
  });
});

describe('print rendering', () => {
  it('omits editor chrome in print and escapes text', () => {
    const edited = setTextOverride(
      client,
      template,
      'disclaimer',
      'Pozor <script>alert(1)</script>',
    );
    const resolved = resolveCopy(template, edited);
    const report = {
      ...sampleReport,
      texts: resolved.texts,
      faq: resolved.faq,
    };
    const editor: ReportEditorController = {
      fields: resolved.fields,
      faqItems: resolved.faqItems,
      faqOrderStale: false,
      saveText() {},
      revertText() {},
      adoptText() {},
      saveFaq() {},
      deleteFaq() {},
      addFaq() {},
      moveFaq() {},
      reorderFaq() {},
      adoptFaq() {},
      adoptFaqOrder() {},
    };

    const printed = renderToString(<TaxReportView report={report} mode="print" editor={editor} />);
    const preview = renderToString(
      <TaxReportView report={report} mode="preview" editor={editor} />,
    );

    expect(printed).not.toContain('upraveno pro klienta');
    expect(printed).not.toContain('Upravit:');
    expect(printed).not.toContain('vrátit na šablonu');
    expect(printed).not.toContain('<script>');
    expect(printed).toContain('&lt;script&gt;');

    expect(preview).toContain('upraveno pro klienta');
    expect(preview).toContain('Upravit: Důležité upozornění');
    expect(preview).toContain('vrátit na šablonu');
    expect(preview).not.toContain('<script>');
  });

  it('does not load fonts or scripts from a CDN', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    const html = readFileSync(new URL('../../../apps/web/index.html', import.meta.url), 'utf8');
    expect(css).toContain('../fonts/Inter-Regular.woff2');
    expect(css).not.toMatch(/https?:\/\//);
    expect(html).not.toMatch(/https?:\/\//);
    expect(html).not.toMatch(/google|analytics|gtag/i);
  });
});
