import { readFileSync } from 'node:fs';
import { importPlusoCsv } from '@danovy-report/core';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TaxReportView, planSections, sampleReport, taxReportForYear } from '../src/index.js';
import type { TaxReport } from '../src/index.js';

const cryptoCsv = readFileSync(
  new URL('../../core/test/fixtures/pluso-export-vzor.csv', import.meta.url),
  'utf8',
);
const mixedCsv = readFileSync(
  new URL('../../core/test/fixtures/pluso-export-test-vsechny-skupiny.csv', import.meta.url),
  'utf8',
);

const options = {
  clientName: 'Test',
  accountId: 'neuvedeno',
  issuedOn: '2026-11-13',
};

const SECURITIES_PHRASES = [
  'Akcie',
  'ETF',
  'Fondy',
  'Dluhopis',
  'cenné papíry',
  'cenných papír',
  'cenným papír',
  'cennými papír',
  'ISIN',
  'Základ daně',
  'Doplňující údaje',
  'Dividendy',
  'dividendy',
  'Ostatní investiční produkty',
] as const;

function withSecuritiesNote(report: TaxReport): TaxReport {
  return {
    ...report,
    faq: [
      ...report.faq,
      {
        id: 'faq-securities',
        question: 'Jak danit akcie?',
        answer: 'Podle pravidel pro cenné papíry.',
      },
    ],
    texts: {
      ...report.texts,
      sections: {
        ...report.texts.sections,
        summary: {
          ...report.texts.sections.summary,
          note: 'Poznámka k akciím a ETF. Časový test je jen evidence.',
        },
      },
    },
  };
}

describe('crypto-only report', () => {
  const report = withSecuritiesNote(taxReportForYear(importPlusoCsv(cryptoCsv), 2024, options));

  it('leaves securities rows in the data and hides them, with the sections, from the report', () => {
    expect(report.summaries.map((row) => row.productGroup)).toEqual([
      'crypto',
      'stock',
      'etf',
      'fund',
      'bond',
      'other',
    ]);
    expect(planSections(report, 'print').map((section) => section.id)).toEqual([
      'summary',
      'transactions',
      'filing',
      'faq',
    ]);
    expect(planSections(report, 'preview').map((section) => section.id)).toEqual([
      'summary',
      'transactions',
      'filing',
      'faq',
    ]);

    const printed = renderToString(<TaxReportView report={report} mode="print" />);
    const preview = renderToString(<TaxReportView report={report} mode="preview" />);

    for (const html of [printed, preview]) {
      for (const phrase of SECURITIES_PHRASES) {
        expect(html, phrase).not.toContain(phrase);
      }
      expect(html).not.toContain('data-section="securities"');
      expect(html).not.toContain('data-section="income"');
      expect(html).not.toContain('data-product-group="stock"');
      expect(html).not.toContain('data-product-group="etf"');
      expect(html).not.toContain('data-product-group="fund"');
      expect(html).not.toContain('data-product-group="bond"');
      expect(html).not.toContain('data-product-group="other"');
      expect(html).not.toContain('Jak danit akcie?');
      expect(html).toContain('Časový test je jen evidence.');
      expect(html).toContain('Každý lot z párování FIFO');
      expect(html).toContain('Kryptoměny');
      expect(html).toContain('data-product-group="crypto"');
      expect(html).toContain('data-section="summary"');
      expect(html).toContain('data-section="transactions"');
      expect(html).toContain('data-section="faq"');
    }
  });
});

describe('report that includes securities', () => {
  it('still shows securities groups, ISIN, and both sections, without the tax-base column', () => {
    const mixed = taxReportForYear(importPlusoCsv(mixedCsv), 2025, options);
    const printed = renderToString(<TaxReportView report={mixed} mode="print" />);
    const preview = renderToString(<TaxReportView report={sampleReport} mode="preview" />);

    expect(printed).toContain('Akcie');
    expect(printed).toContain('ETF');
    expect(printed).toContain('Fondy');
    expect(printed).toContain('Dluhopisy');
    expect(printed).toContain('Ostatní investiční produkty');
    expect(printed).toContain('ISIN / ID');
    expect(printed).toContain('Doplňující údaje pro cenné papíry');
    expect(printed).toContain('Dividendy, úroky a ostatní výnosy');
    expect(printed).toContain('cenné papíry');
    expect(printed).not.toContain('Základ daně');

    expect(preview).toContain('Dluhopisy');
    expect(preview).toContain('ISIN / ID');
    expect(preview).toContain('Doplňující údaje pro cenné papíry');
    expect(preview).toContain('data-section="securities"');
    expect(preview).toContain('data-section="income"');
    expect(preview).toContain('skryto v PDF');
    expect(preview).not.toContain('Základ daně');

    const withFaq = renderToString(
      <TaxReportView report={withSecuritiesNote(sampleReport)} mode="print" />,
    );
    expect(withFaq).toContain('Jak danit akcie?');
    expect(withFaq).toContain('Poznámka k akciím a ETF.');
  });
});
