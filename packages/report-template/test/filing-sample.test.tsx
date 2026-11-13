import { renderToString } from 'react-dom/server';
import { importPlusoCsv } from '@danovy-report/core';
import { describe, expect, it } from 'vitest';
import {
  TaxReportView,
  createDefaultTemplate,
  createLocalOverridesStore,
  createLocalTemplateStore,
  createMemoryStorage,
  emptyOverrides,
  resolveCopy,
  sampleReport,
  setTextOverride,
  taxReportForYear,
} from '../src/index.js';
import type { ReportEditorController, TaxReport } from '../src/index.js';

const NBSP = '\u00A0';

const depositCsv = [
  'ID,ID obchodu,Datum,Typ transakce,Měna,Částka,Poplatek,Zůstatek',
  '1,bank-1,2025-02-02T10:00:00+01:00,Dotace uživatelského konta,CZK,100.00,0.00,100.00',
].join('\n');

function sheetCount(html: string): number {
  return html.match(/data-sheet="/g)?.length ?? 0;
}

function filingHtml(html: string): string {
  const start = html.indexOf('data-section="filing"');
  const end = html.indexOf('data-section="faq"');
  return html.slice(start, end === -1 ? undefined : end);
}

describe('year with no transactions', () => {
  const report = taxReportForYear(importPlusoCsv(depositCsv), 2025, {
    clientName: 'Ukázkový klient',
    accountId: 'UCT-0001',
    issuedOn: '2026-01-03',
  });

  it('is a single page with the empty card and no sections or tax-form sample', () => {
    for (const mode of ['print', 'preview'] as const) {
      const html = renderToString(<TaxReportView report={report} mode={mode} />);
      expect(sheetCount(html)).toBe(1);
      expect(html).toContain('data-sheet="empty"');
      expect(html).toContain('Za rok 2025 nejsou v importu žádné transakce');
      expect(html).toContain(
        'V dodané historii účtu Pluso nejsou pro zvolené období žádné transakce k zobrazení.',
      );
      expect(html).toContain(
        'Tato informace se týká pouze importovaných údajů. Nevypovídá o případných příjmech mimo tento účet.',
      );
      expect(html).toContain(report.texts.disclaimer);
      expect(html).toContain('Ukázkový klient');
      expect(html).not.toContain('data-section=');
      expect(html).not.toContain('UKÁZKOVÝ PŘÍKLAD');
      expect(html).not.toContain('Příloha č. 2');
      expect(html).not.toContain('Doplňující údaje');
      expect(html).not.toContain('Kryptoměny');
      expect(html).not.toContain('{rok}');
    }
  });
});

describe('static tax-form sample', () => {
  it('is present in a normal report and does not use the client figures or row 38', () => {
    const printed = renderToString(<TaxReportView report={sampleReport} mode="print" />);
    const filing = filingHtml(printed);

    expect(filing).toContain('class="filing-caption-bar"');
    expect(filing).toContain('<caption>');
    expect(filing).toContain('Ukázka: jak a kam to zapsat v daňovém přiznání');
    expect(filing).toContain('UKÁZKOVÝ PŘÍKLAD – nejde o vaše údaje');
    expect(filing).toContain('Prodej kryptoaktiv');
    expect(filing).toContain(`206${NBSP}000 Kč`);
    expect(filing).toContain(`139${NBSP}800 Kč`);
    expect(filing).toContain(`66${NBSP}200 Kč`);
    expect(filing).toContain('>207<');
    expect(filing).toContain('>208<');
    expect(filing).toContain('>209<');
    expect(filing).toContain('>40<');
    expect(filing).toContain('Hodnota z ř. 209 Přílohy č. 2 se přenáší sem.');
    expect(filing).toContain('ověřte s daňovým poradcem');
    expect(filing).toContain('nad 5 mil. Kč');
    expect(filing).toContain('metodou FIFO');
    expect(filing).not.toContain('ř. 38');
    expect(filing).not.toContain('>38<');
    expect(filing).not.toContain('Bitcoin');
    expect(filing).not.toContain(`4${NBSP}229`);
    expect(filing).not.toContain(sampleReport.clientName);
    expect(filing).not.toContain('{prijmy}');
    expect(filing).not.toContain('{vydaje}');
  });

  it('uses the same example when the report figures are different', () => {
    const other: TaxReport = {
      ...sampleReport,
      clientName: 'Jiný klient',
      taxYear: 2026,
    };
    const filing = filingHtml(renderToString(<TaxReportView report={other} mode="print" />));
    expect(filing).toContain(`206${NBSP}000 Kč`);
    expect(filing).toContain(`66${NBSP}200 Kč`);
    expect(filing).toContain('Daňový report 2026');
    expect(filing).not.toContain('Jiný klient');
  });

  it('applies a saved text override to the empty-year page and the filing sample', () => {
    const template = createDefaultTemplate();
    const overrides = [
      ['emptyYear.title', 'Rok {rok} je bez transakcí'],
      ['emptyYear.lead', 'Vlastní věta o prázdném roce.'],
      ['filing.title', 'Vlastní nadpis ukázky'],
      ['filing.ok', 'Vlastní zelená poznámka.'],
      ['filing.explain.3', 'Vlastní věta o FIFO.'],
    ].reduce(
      (current, [key, value]) =>
        setTextOverride(current, template, key as 'emptyYear.title', value ?? ''),
      emptyOverrides('klient'),
    );

    const storage = createMemoryStorage();
    const overrideStore = createLocalOverridesStore(storage);
    const templateStore = createLocalTemplateStore(storage);
    templateStore.save(template);
    overrideStore.save('klient', overrides);
    const loaded = overrideStore.load('klient');
    const resolved = resolveCopy(template, loaded ?? overrides);

    const empty = taxReportForYear(importPlusoCsv(depositCsv), 2025, {
      clientName: 'Ukázkový klient',
      accountId: 'UCT-0001',
      issuedOn: '2026-01-03',
    });
    const emptyHtml = renderToString(
      <TaxReportView report={{ ...empty, texts: resolved.texts }} mode="print" />,
    );
    expect(emptyHtml).toContain('Rok 2025 je bez transakcí');
    expect(emptyHtml).toContain('Vlastní věta o prázdném roce.');
    expect(emptyHtml).not.toContain('V dodané historii účtu Pluso');

    const filing = filingHtml(
      renderToString(
        <TaxReportView report={{ ...sampleReport, texts: resolved.texts }} mode="print" />,
      ),
    );
    expect(filing).toContain('Vlastní nadpis ukázky');
    expect(filing).toContain('Vlastní zelená poznámka.');
    expect(filing).toContain('Vlastní věta o FIFO.');
    expect(filing).not.toContain('metodou FIFO');
    expect(filing).toContain(`206${NBSP}000 Kč`);
    expect(filing).toContain('>40<');
    expect(filing).toContain('>C<');
    expect(filing).toContain('UKÁZKA');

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
    const preview = renderToString(
      <TaxReportView report={{ ...empty, texts: resolved.texts }} mode="preview" editor={editor} />,
    );
    expect(preview).toContain('data-editable="emptyYear.title"');
    expect(preview).toContain('data-editable="emptyYear.lead"');
    expect(preview).toContain('data-editable="emptyYear.detail"');
    const filingPreview = renderToString(
      <TaxReportView
        report={{ ...sampleReport, texts: resolved.texts }}
        mode="preview"
        editor={editor}
      />,
    );
    expect(filingPreview).toContain('data-editable="filing.title"');
    expect(filingPreview).toContain('data-editable="filing.intro"');
    expect(filingPreview).toContain('data-editable="filing.ok"');
    expect(filingPreview).toContain('data-editable="filing.banner"');
    expect(filingPreview).toContain('data-editable="filing.explain.1"');
  });
});
