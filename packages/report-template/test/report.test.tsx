import { existsSync, readFileSync } from 'node:fs';
import { decimal, isNotApplicable } from '@danovy-report/core';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  formatAmount,
  formatDateCs,
  formatInteger,
  formatOptionalAmount,
  formatOptionalDate,
  formatPeriod,
  formatPriceAndAccrued,
  formatQuantity,
  formatSignedAmount,
  formatSignedMoneyCzk,
  planSections,
  sampleReport,
  TaxReportView,
} from '../src/index.js';
import type { IncomeRow, TaxReport } from '../src/index.js';

const NBSP = '\u00A0';
const MINUS = '\u2212';

describe('Czech amounts', () => {
  it('groups thousands with a space and uses a decimal comma', () => {
    expect(formatAmount(decimal('5000'), 2)).toBe(`5${NBSP}000,00`);
    expect(formatAmount(decimal('16649.53'), 2)).toBe(`16${NBSP}649,53`);
    expect(formatAmount(decimal('11500'), 2)).toBe(`11${NBSP}500,00`);
    expect(formatAmount(decimal('120'), 2)).toBe('120,00');
  });

  it('keeps precision past the JavaScript float range', () => {
    expect(formatAmount(decimal('9007199254740993.25'), 2)).toBe(
      `9${NBSP}007${NBSP}199${NBSP}254${NBSP}740${NBSP}993,25`,
    );
  });

  it('puts + on a gain, a minus sign on a loss, and no sign on zero', () => {
    expect(formatSignedAmount(decimal('4229.53'), 2)).toBe(`+4${NBSP}229,53`);
    expect(formatSignedAmount(decimal('30.75'), 2)).toBe('+30,75');
    expect(formatSignedAmount(decimal('-1.22'), 2)).toBe(`${MINUS}1,22`);
    expect(formatSignedAmount(decimal('-200'), 2)).toBe(`${MINUS}200,00`);
    expect(formatSignedAmount(decimal('0.00'), 2)).toBe('0,00');
    expect(formatSignedAmount(decimal('-0.00'), 2)).toBe('0,00');
    expect(formatSignedMoneyCzk(decimal('-200.00'), 'Kč')).toBe(`${MINUS}200,00${NBSP}Kč`);
    expect(formatSignedMoneyCzk(decimal('0'), 'Kč')).toBe(`0,00${NBSP}Kč`);
  });

  it('renders null as N/A and a real zero as zero', () => {
    expect(formatOptionalAmount(null, 2, 'N/A')).toBe('N/A');
    expect(formatOptionalAmount(decimal('0'), 2, 'N/A')).toBe('0,00');
    expect(formatOptionalAmount(decimal('0.00'), 2, 'N/A')).toBe('0,00');
    expect(isNotApplicable(null)).toBe(true);
    expect(isNotApplicable(decimal('0.00'))).toBe(false);
  });

  it('keeps an explicit quantity scale, including trailing zeros Decimal would drop', () => {
    expect(formatQuantity(decimal('0.00243660'), 8)).toBe('0,00243660');
    expect(formatQuantity(decimal('0.00007348'), 8)).toBe('0,00007348');
    expect(formatQuantity(decimal('0.005'), 8)).toBe('0,00500000');
    expect(formatQuantity(decimal('10'), 0)).toBe('10');
    expect(formatInteger(0)).toBe('0');
    expect(formatInteger(1234)).toBe(`1${NBSP}234`);
  });

  it('shows accrued interest of zero as zero and omits the pair only when both are missing', () => {
    expect(formatPriceAndAccrued(null, null, 'N/A')).toBe('N/A');
    expect(formatPriceAndAccrued(decimal('980.00'), null, 'N/A')).toBe('980,00 / N/A');
    expect(formatPriceAndAccrued(decimal('980.00'), decimal('0.00'), 'N/A')).toBe('980,00 / 0,00');
    expect(formatPriceAndAccrued(decimal('980.00'), decimal('12.50'), 'N/A')).toBe(
      '980,00 / 12,50',
    );
  });

  it('formats calendar dates from the ISO string', () => {
    expect(formatDateCs('2024-11-12')).toBe('12. 11. 2024');
    expect(formatDateCs('2025-06-02')).toBe('2. 6. 2025');
    expect(formatOptionalDate(null, 'N/A')).toBe('N/A');
    expect(formatPeriod('2025-01-01', '2025-12-31')).toBe('1. 1. \u2013 31. 12. 2025');
    expect(formatPeriod('2024-11-12', '2025-03-13')).toBe('12. 11. 2024 \u2013 13. 3. 2025');
  });
});

describe('sample report', () => {
  it('splits one crypto disposal into separate FIFO lots and keeps zero distinct from N/A', () => {
    const cryptoLots = sampleReport.lots.filter((lot) => lot.productGroup === 'crypto');
    const bond = sampleReport.lots.find((lot) => lot.productGroup === 'bond');
    const crypto = sampleReport.summaries.find((row) => row.productGroup === 'crypto');
    if (!bond || !crypto) throw new Error('sample is missing rows');

    expect(cryptoLots).toHaveLength(3);
    expect(crypto.tradeCount).toBe(2);
    expect(cryptoLots.every((lot) => lot.isinOrId === null && lot.taxBase === null)).toBe(true);
    expect(bond.isinOrId).toBe('DEMO00000001');
    expect(bond.taxBase?.isZero()).toBe(true);
    expect(isNotApplicable(bond.taxBase)).toBe(false);
    expect(crypto.feesCzk.isZero()).toBe(true);
    expect(isNotApplicable(crypto.feesCzk)).toBe(false);
    expect(sampleReport.summaries.some((row) => row.tradeCount === 0)).toBe(false);
    expect(sampleReport.incomes).toHaveLength(0);
    expect(sampleReport.faq).toHaveLength(4);

    for (const lot of sampleReport.lots) {
      if (lot.disposalValue === null || lot.acquisitionValue === null || lot.gainLoss === null) {
        throw new Error(`lot ${lot.id} is missing an amount`);
      }
      expect(lot.gainLoss.equals(lot.disposalValue.minus(lot.acquisitionValue))).toBe(true);
    }

    expect(crypto.gainLossCzk.equals(decimal('4229.53'))).toBe(true);
    expect(crypto.incomeCzk.equals(decimal('16649.53'))).toBe(true);
    expect(crypto.expenseCzk.equals(decimal('12420.00'))).toBe(true);
  });
});

describe('empty sections', () => {
  it('hides empty sections in print and renumbers the rest', () => {
    const report: TaxReport = { ...sampleReport, securities: [] };
    const printed = planSections(report, 'print');
    const preview = planSections(report, 'preview');

    expect(printed.map((section) => [section.id, section.number, section.hidden])).toEqual([
      ['summary', 1, false],
      ['transactions', 2, false],
      ['filing', 3, false],
      ['faq', 4, false],
    ]);
    expect(preview.map((section) => [section.id, section.number, section.hidden])).toEqual([
      ['summary', 1, false],
      ['transactions', 2, false],
      ['filing', 3, false],
      ['faq', 4, false],
    ]);
  });

  it('omits the income section when the year has no yields and numbers FAQ as 5', () => {
    const printed = planSections(sampleReport, 'print');
    const preview = planSections(sampleReport, 'preview');

    expect(printed.map((section) => section.id)).toEqual([
      'summary',
      'transactions',
      'securities',
      'filing',
      'faq',
    ]);
    expect(preview.map((section) => section.id)).toEqual(printed.map((section) => section.id));
    expect(printed.find((section) => section.id === 'faq')?.number).toBe(5);
    expect(printed.find((section) => section.id === 'filing')?.page).toBe('portrait');
    expect(preview.find((section) => section.id === 'income')).toBeUndefined();
    expect(printed.find((section) => section.id === 'transactions')?.page).toBe('landscape');
    expect(printed.find((section) => section.id === 'summary')?.page).toBe('portrait');
    expect(printed.find((section) => section.id === 'faq')?.page).toBe('portrait');
  });

  it('renumbers when only the FAQ remains', () => {
    const report: TaxReport = {
      ...sampleReport,
      summaries: [],
      lots: [],
      securities: [],
      incomes: [],
    };
    expect(planSections(report, 'print')).toEqual([
      expect.objectContaining({ id: 'faq', number: 1, hidden: false }),
    ]);
  });
});

describe('renderToString', () => {
  it('renders the preview and the print layout without a browser global', () => {
    expect(typeof globalThis.window).toBe('undefined');

    const preview = renderToString(<TaxReportView report={sampleReport} mode="preview" />);
    const printed = renderToString(<TaxReportView report={sampleReport} mode="print" />);

    expect(preview).toContain('Daňový report 2025');
    expect(preview).toContain('Ukázkový klient');
    expect(preview).toContain('class="na">N/A</span>');
    expect(preview).toContain('>0,00</span>');
    expect(preview).toContain(`${MINUS}1,22`);
    expect(preview).toContain('+30,75');
    expect(preview).not.toContain('skryto v PDF');
    expect(preview).not.toContain('data-section="income"');
    expect(preview).not.toContain('data-hidden="true"');
    expect(preview).toContain('data-section="faq" data-number="5"');
    expect(preview).not.toContain('NaN');
    expect(preview).not.toContain('undefined');

    expect(printed).not.toContain('skryto v PDF');
    expect(printed).not.toContain('data-section="income"');
    expect(printed).not.toContain('Dividendy, úroky a ostatní výnosy');
    expect(printed).not.toContain('Základ daně');
    expect(printed).toContain('ISIN / ID');
    expect(printed).toContain('data-section="securities" data-number="3"');
    expect(printed).toContain('data-section="filing" data-number="4"');
    expect(printed).toContain('data-section="faq" data-number="5"');
    expect(printed).toContain('scope="col"');
    expect(printed).toContain('scope="row"');
  });

  it('reads section copy, the disclaimer, and FAQ from the report data', () => {
    const report: TaxReport = {
      ...sampleReport,
      faq: [{ id: 'faq-custom', question: 'Vlastní otázka?', answer: 'Vlastní odpověď.' }],
      texts: {
        ...sampleReport.texts,
        notApplicable: 'NEUVEDENO',
        hiddenInPdf: 'mimo tisk',
        disclaimer: 'Vlastní upozornění pro test.',
        sections: {
          ...sampleReport.texts.sections,
          summary: {
            ...sampleReport.texts.sections.summary,
            title: 'Vlastní souhrn',
          },
          transactions: {
            ...sampleReport.texts.sections.transactions,
            intro: 'Text transakcí bez zkratky.',
          },
        },
      },
    };

    const html = renderToString(<TaxReportView report={report} mode="preview" />);
    expect(html).toContain('Vlastní souhrn');
    expect(html).toContain('Vlastní upozornění pro test.');
    expect(html).toContain('Vlastní otázka?');
    expect(html).not.toContain('mimo tisk');
    expect(html).not.toContain('data-section="income"');
    expect(html).toContain('class="na">NEUVEDENO</span>');
    expect(html).not.toContain('>N/A<');
  });

  it('numbers a filled income section and still prints a zero withholding as zero', () => {
    const income: IncomeRow = {
      id: 'inc-1',
      incomeType: 'Dividenda',
      productName: 'Fond Ukázka',
      payer: 'Plátce Ukázka',
      sourceCountry: null,
      paidOn: '2025-05-01',
      grossAmount: decimal('100.00'),
      withholdingTax: decimal('0.00'),
      netAmount: decimal('100.00'),
      currency: 'EUR',
      amountCzk: null,
    };
    const report: TaxReport = { ...sampleReport, incomes: [income] };
    const html = renderToString(<TaxReportView report={report} mode="print" />);

    expect(planSections(report, 'print').map((section) => section.id)).toEqual([
      'summary',
      'transactions',
      'securities',
      'income',
      'filing',
      'faq',
    ]);
    expect(html).toContain('data-section="income" data-number="4"');
    expect(html).toContain('data-section="filing" data-number="5"');
    expect(html).toContain('data-section="faq" data-number="6"');
    expect(html).toContain('Fond Ukázka');
    expect(html).toContain('class="na">N/A</span>');
    expect(html).toContain('>0,00</span>');
  });
});

describe('print stylesheet', () => {
  it('ships A4 named pages, repeating table headers, and the Inter fonts', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    expect(css).toContain('@page report-portrait');
    expect(css).toContain('size: A4 portrait');
    expect(css).toContain('@page report-landscape');
    expect(css).toContain('size: A4 landscape');
    expect(css).toContain('display: table-header-group');
    expect(css).toContain('break-inside: avoid');
    expect(css).toContain('Inter-Regular.woff2');
    expect(css).toContain('Inter-Bold.woff2');
    expect(existsSync(new URL('../fonts/Inter-Regular.woff2', import.meta.url))).toBe(true);
    expect(existsSync(new URL('../fonts/Inter-SemiBold.woff2', import.meta.url))).toBe(true);
    expect(existsSync(new URL('../fonts/Inter-Bold.woff2', import.meta.url))).toBe(true);
    expect(existsSync(new URL('../fonts/OFL.txt', import.meta.url))).toBe(true);
  });

  it('prints the header rule as a 4px gradient, not a flat border', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    const bar = css.match(/\.report-header-bar\s*\{[^}]*\}/)?.[0];
    expect(bar).toBeDefined();
    expect(bar).toContain('height: 4px');
    expect(bar).toContain('linear-gradient(90deg, #02004f, #0a5cff 55%, #16b4e8)');
    expect(bar).toContain('print-color-adjust: exact');
    expect(bar).toContain('-webkit-print-color-adjust: exact');
    expect(css).not.toContain('border-bottom: 3px solid #3b5bdb');
  });

  it('keeps the filing caption a table caption so print does not turn it into a column', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    const captionRules = [...css.matchAll(/\.filing-form caption\s*\{([^}]*)\}/g)].map(
      (match) => match[1] ?? '',
    );
    expect(captionRules.length).toBeGreaterThan(0);
    for (const rule of captionRules) {
      expect(rule).not.toMatch(/display:\s*(?:flex|grid|block|inline-block)\b/);
    }
    expect(captionRules.join('\n')).toContain('display: table-caption');
    const bar = css.match(/\.filing-caption-bar\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(bar).toContain('display: flex');
  });
});

describe('report header logo', () => {
  const wordmark = readFileSync(
    new URL('../assets/pluso-logo-wordmark.svg', import.meta.url),
    'utf8',
  );
  const symbol = readFileSync(new URL('../assets/pluso-logo-symbol.svg', import.meta.url), 'utf8');

  function headerOf(html: string): string {
    const start = html.indexOf('<header');
    const end = html.indexOf('</header>');
    return html.slice(start, end);
  }

  function ids(html: string, pattern: RegExp): string[] {
    return [...html.matchAll(pattern)].map((match) => match[1] ?? '');
  }

  function pathData(svg: string): string[] {
    return [...svg.matchAll(/<path\b[^>]*\sd="([^"]+)"/g)].map((match) => match[1] ?? '');
  }

  it('inlines the wordmark SVG with its own gradient and no PNG image', () => {
    const preview = renderToString(<TaxReportView report={sampleReport} mode="preview" />);
    const printed = renderToString(<TaxReportView report={sampleReport} mode="print" />);

    for (const html of [preview, printed]) {
      const header = headerOf(html);
      expect(header).toContain('<svg');
      expect(header).toContain('<linearGradient');
      expect(header).toContain('class="pluso-wordmark"');
      expect(header).toContain('class="report-header-bar"');
      expect(header).not.toContain('<img');
      expect(header.toLowerCase()).not.toContain('.png');
      expect(header).not.toMatch(/\b(?:src|href|xlink:href)="https?:\/\//);
      expect(header).not.toContain('<text');
      expect(header.indexOf('<svg')).toBeLessThan(header.indexOf('<h1'));
      expect(header.indexOf('report-meta')).toBeLessThan(header.indexOf('<h1'));
      expect(header.indexOf('<h1')).toBeLessThan(header.indexOf('report-header-bar'));

      const gradientIds = ids(header, /<linearGradient id="([^"]+)"/g);
      const fillRefs = ids(header, /fill="url\(#([^"]+)\)"/g);
      expect(gradientIds).toHaveLength(2);
      expect(fillRefs).toEqual(gradientIds);
      expect(gradientIds.every((id) => id.startsWith('pluso-'))).toBe(true);
      expect(header).not.toContain('id="g1"');
      expect(header).not.toContain('url(#g1)');

      const wordmarkPaths = pathData(wordmark);
      const symbolPaths = pathData(symbol);
      expect(wordmarkPaths.length).toBeGreaterThan(0);
      expect(symbolPaths.length).toBeGreaterThan(0);
      for (const path of wordmarkPaths) {
        expect(header).toContain(path);
      }
      for (const path of symbolPaths) {
        expect(header).not.toContain(path);
      }
      expect(header).not.toContain('#0055ff');
    }

    const together = headerOf(preview) + headerOf(printed);
    const allGradientIds = ids(together, /<linearGradient id="([^"]+)"/g);
    expect(allGradientIds).toHaveLength(4);
    expect(new Set(allGradientIds).size).toBe(4);

    expect(existsSync(new URL('../assets/pluso-logo-wordmark.svg', import.meta.url))).toBe(true);
    expect(existsSync(new URL('../assets/pluso-logo-wordmark-dark.svg', import.meta.url))).toBe(
      true,
    );
    expect(existsSync(new URL('../assets/pluso-logo-symbol.svg', import.meta.url))).toBe(true);
  });
});
