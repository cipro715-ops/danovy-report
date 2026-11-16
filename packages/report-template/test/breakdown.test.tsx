import { existsSync, readFileSync } from 'node:fs';
import { decimal, importPlusoCsv, type Decimal } from '@danovy-report/core';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  TaxReportView,
  createDefaultTemplate,
  emptyOverrides,
  planSections,
  resolveCopy,
  setTextOverride,
  taxReportForYear,
} from '../src/index.js';
import type { SalesBreakdownRow, TaxReport } from '../src/index.js';

const options = {
  clientName: 'Test',
  accountId: 'neuvedeno',
  issuedOn: '2026-11-16',
};

const V1 = 'ID,ID obchodu,Datum,Typ transakce,Měna,Částka,Poplatek,Zůstatek';
const V2_EXTRA =
  'Produktová skupina,Název,ISIN,Nominál,Země emitenta,Datum vypořádání,AÚV,Sražená daň';

interface Leg {
  readonly id: string;
  readonly operationId: string;
  readonly at: string;
  readonly type: string;
  readonly currency: string;
  readonly amount: string;
  /** Eight v2 security columns, or omitted for a v1 file. */
  readonly extra?: string;
}

function csv(legs: readonly Leg[]): string {
  const v2 = legs.some((leg) => leg.extra !== undefined);
  const balances = new Map<string, Decimal>();
  const lines = legs.map((leg) => {
    const previous = balances.get(leg.currency) ?? decimal('0');
    const next = previous.plus(decimal(leg.amount));
    balances.set(leg.currency, next);
    const base = [
      leg.id,
      leg.operationId,
      leg.at,
      leg.type,
      leg.currency,
      leg.amount,
      '0',
      next.toFixed(),
    ].join(',');
    if (!v2) return base;
    return `${base},${leg.extra ?? ',,,,,,,'}`;
  });
  return [`${V1}${v2 ? `,${V2_EXTRA}` : ''}`, ...lines].join('\n');
}

function readNamed(name: string): string | null {
  const candidates = [
    new URL(`../../../testdata/${name}`, import.meta.url),
    new URL(`../../core/test/fixtures/${name}`, import.meta.url),
  ];
  for (const url of candidates) {
    if (existsSync(url)) return readFileSync(url, 'utf8');
  }
  return null;
}

function reportFor(source: string, year: number, texts?: TaxReport['texts']): TaxReport {
  return taxReportForYear(importPlusoCsv(source), year, {
    ...options,
    ...(texts === undefined ? {} : { texts }),
  });
}

function sumField(
  rows: readonly SalesBreakdownRow[],
  pick: (row: SalesBreakdownRow) => Decimal,
): Decimal {
  return rows.reduce((total, row) => total.plus(pick(row)), decimal('0'));
}

function expectMoney(
  row: { incomeCzk: Decimal; expenseCzk: Decimal; gainLossCzk: Decimal },
  income: string,
  expense: string,
  gain: string,
) {
  expect(row.incomeCzk.equals(decimal(income))).toBe(true);
  expect(row.expenseCzk.equals(decimal(expense))).toBe(true);
  expect(row.gainLossCzk.equals(decimal(gain))).toBe(true);
}

function tableHtml(html: string, kind: 'crypto' | 'securities'): string {
  const start = html.indexOf(`data-breakdown="${kind}"`);
  expect(start).toBeGreaterThan(-1);
  const end = html.indexOf('</table>', start);
  return html.slice(start, end);
}

function rowHtml(table: string, key: string): string {
  const start = table.indexOf(`data-breakdown-row="${key}"`);
  expect(start).toBeGreaterThan(-1);
  return table.slice(start, table.indexOf('</tr>', start));
}

describe('sales breakdown', () => {
  it('sums rounded lot values, hides a single currency, and keeps the value test on Celkem', () => {
    const halved = reportFor(
      csv([
        leg('1', 'dep', '2025-01-02T10:00:00+01:00', 'Dotace uživatelského konta', 'CZK', '1000'),
        ...buysAndSplitSale('btc', 'BTC', '100'),
        ...buysAndSplitSale('eth', 'ETH', '400'),
      ]),
      2025,
    );
    const crypto = halved.summaries.find((row) => row.productGroup === 'crypto');
    if (!crypto) throw new Error('missing crypto summary');

    expect(halved.cryptoBreakdown.rows.map((row) => row.key)).toEqual(['BTC', 'ETH']);
    expect(halved.cryptoBreakdown.total.incomeCzk.equals(crypto.incomeCzk)).toBe(true);
    expect(halved.cryptoBreakdown.total.expenseCzk.equals(crypto.expenseCzk)).toBe(true);
    expect(halved.cryptoBreakdown.total.gainLossCzk.equals(crypto.gainLossCzk)).toBe(true);
    expect(halved.cryptoBreakdown.total.incomeCzk.equals(decimal('19.98'))).toBe(true);
    expect(
      sumField(halved.cryptoBreakdown.rows, (row) => row.incomeCzk).equals(decimal('19.98')),
    ).toBe(true);
    expect(halved.cryptoBreakdown.rows.every((row) => row.incomeCzk.equals(decimal('9.99')))).toBe(
      true,
    );
    expect(halved.cryptoBreakdown.valueTestExempt).toBe(true);
    expect(halved.cryptoBreakdown.rows.every((row) => row.timeTestExemptCzk.isZero())).toBe(true);

    const halvedHtml = renderToString(<TaxReportView report={halved} mode="print" />);
    const halvedTable = tableHtml(halvedHtml, 'crypto');
    expect(rowHtml(halvedTable, 'BTC')).not.toContain('Hodnotový test');
    expect(rowHtml(halvedTable, 'ETH')).not.toContain('data-value-test');
    expect(halvedTable).toContain('data-value-test="within"');
    expect(halvedTable).toContain('Hodnotový test: v limitu');
    expect(halvedHtml).not.toContain('data-breakdown="securities"');

    const single = reportFor(
      csv([
        leg('1', 'dep', '2025-01-02T10:00:00+01:00', 'Dotace uživatelského konta', 'CZK', '100'),
        leg('2', 'buy', '2025-01-03T10:00:00+01:00', 'Nákup kryptoměny', 'CZK', '-100'),
        leg('3', 'buy', '2025-01-03T10:00:00+01:00', 'Nákup kryptoměny', 'BTC', '1'),
        leg('4', 'sell', '2025-06-03T10:00:00+02:00', 'Prodej kryptoměny', 'BTC', '-1'),
        leg('5', 'sell', '2025-06-03T10:00:00+02:00', 'Prodej kryptoměny', 'CZK', '120'),
      ]),
      2025,
    );
    const singleHtml = renderToString(<TaxReportView report={single} mode="print" />);
    expect(single.cryptoBreakdown.rows).toHaveLength(1);
    expect(singleHtml).not.toContain('data-breakdown=');
    expect(singleHtml).toContain('Kryptoměny');
  });

  it('does not mark a currency exempt when only that currency is under the value limit', () => {
    const report = reportFor(
      csv([
        leg('1', 'dep', '2025-01-02T10:00:00+01:00', 'Dotace uživatelského konta', 'CZK', '30000'),
        leg('2', 'btc-buy', '2025-01-10T10:00:00+01:00', 'Nákup kryptoměny', 'CZK', '-10000'),
        leg('3', 'btc-buy', '2025-01-10T10:00:00+01:00', 'Nákup kryptoměny', 'BTC', '1'),
        leg('4', 'eth-buy', '2025-01-11T10:00:00+01:00', 'Nákup kryptoměny', 'CZK', '-10000'),
        leg('5', 'eth-buy', '2025-01-11T10:00:00+01:00', 'Nákup kryptoměny', 'ETH', '1'),
        leg('6', 'sol-buy', '2025-01-12T10:00:00+01:00', 'Nákup kryptoměny', 'CZK', '-5000'),
        leg('7', 'sol-buy', '2025-01-12T10:00:00+01:00', 'Nákup kryptoměny', 'SOL', '1'),
        leg('8', 'btc-sell', '2025-06-10T10:00:00+02:00', 'Prodej kryptoměny', 'BTC', '-1'),
        leg('9', 'btc-sell', '2025-06-10T10:00:00+02:00', 'Prodej kryptoměny', 'CZK', '60000'),
        leg('10', 'eth-sell', '2025-06-11T10:00:00+02:00', 'Prodej kryptoměny', 'ETH', '-1'),
        leg('11', 'eth-sell', '2025-06-11T10:00:00+02:00', 'Prodej kryptoměny', 'CZK', '60000'),
      ]),
      2025,
    );

    expect(report.cryptoBreakdown.rows.map((row) => row.key)).toEqual(['BTC', 'ETH']);
    expect(report.cryptoBreakdown.valueTestExempt).toBe(false);
    for (const row of report.cryptoBreakdown.rows) {
      expect(row.saleCount).toBe(1);
      expect(row.incomeCzk.equals(decimal('60000'))).toBe(true);
      expect(row.timeTestExemptCzk.isZero()).toBe(true);
    }
    expect(report.cryptoBreakdown.total.incomeCzk.equals(decimal('120000'))).toBe(true);
    expect(
      sumField(report.cryptoBreakdown.rows, (row) => row.incomeCzk).equals(
        report.cryptoBreakdown.total.incomeCzk,
      ),
    ).toBe(true);

    const html = renderToString(<TaxReportView report={report} mode="print" />);
    const table = tableHtml(html, 'crypto');
    expect(rowHtml(table, 'BTC')).not.toContain('Hodnotový test');
    expect(rowHtml(table, 'ETH')).not.toContain('v limitu');
    expect(table.indexOf('data-breakdown-row="BTC"')).toBeLessThan(
      table.indexOf('data-breakdown-row="ETH"'),
    );
    expect(table.indexOf('data-breakdown-row="ETH"')).toBeLessThan(table.indexOf('<tfoot>'));
    expect(table).toContain('data-value-test="above"');
    expect(table).toContain('Hodnotový test: nad limitem');
    expect(html).not.toContain('data-breakdown-row="SOL"');
  });

  it('uses an edited caption and the same component for securities product types', () => {
    const template = createDefaultTemplate();
    const edited = setTextOverride(
      emptyOverrides('klient'),
      template,
      'summary.securitiesBreakdown',
      'Moje cenné papíry',
    );
    const texts = resolveCopy(template, edited).texts;
    const stock = 'Akcie,Test a.s.,CZ0000000001,,CZ,2025-02-12,,';
    const etf = 'ETF,Test ETF,CZ0000000002,,CZ,2025-02-13,,';
    const fund = 'Fond,Test fond,CZ0000000003,,CZ,2025-03-01,,';
    const report = reportFor(
      csv([
        leg('1', 'dep', '2025-01-02T10:00:00+01:00', 'Dotace uživatelského konta', 'CZK', '200000'),
        leg('2', 'sb', '2025-02-12T10:00:00+01:00', 'Nákup akcie', 'CZK', '-1000', stock),
        leg('3', 'sb', '2025-02-12T10:00:00+01:00', 'Nákup akcie', 'AAPL', '10', stock),
        leg('4', 'eb', '2025-02-13T10:00:00+01:00', 'Nákup ETF', 'CZK', '-1000', etf),
        leg('5', 'eb', '2025-02-13T10:00:00+01:00', 'Nákup ETF', 'IWDA', '10', etf),
        leg('6', 'fb', '2025-03-01T10:00:00+01:00', 'Nákup podílového listu', 'CZK', '-500', fund),
        leg('7', 'fb', '2025-03-01T10:00:00+01:00', 'Nákup podílového listu', 'FOND', '5', fund),
        leg('8', 'ss', '2025-06-12T10:00:00+02:00', 'Prodej akcie', 'AAPL', '-10', stock),
        leg('9', 'ss', '2025-06-12T10:00:00+02:00', 'Prodej akcie', 'CZK', '60000', stock),
        leg('10', 'es', '2025-06-13T10:00:00+02:00', 'Prodej ETF', 'IWDA', '-10', etf),
        leg('11', 'es', '2025-06-13T10:00:00+02:00', 'Prodej ETF', 'CZK', '60000', etf),
      ]),
      2025,
      texts,
    );

    expect(report.summaries.map((row) => row.productGroup)).toEqual(['stock', 'etf']);
    expect(report.securitiesBreakdown.rows.map((row) => row.key)).toEqual(['stock', 'etf']);
    expect(report.securitiesBreakdown.rows.map((row) => row.label)).toEqual(['Akcie', 'ETF']);
    expect(report.securitiesBreakdown.valueTestExempt).toBe(false);
    expect(report.securitiesBreakdown.total.incomeCzk.equals(decimal('120000'))).toBe(true);
    expect(
      sumField(report.securitiesBreakdown.rows, (row) => row.gainLossCzk).equals(
        report.securitiesBreakdown.total.gainLossCzk,
      ),
    ).toBe(true);
    for (const row of report.securitiesBreakdown.rows) {
      expect(row.timeTestExemptCzk.isZero()).toBe(true);
      expect(row.incomeCzk.equals(decimal('60000'))).toBe(true);
    }
    const stockSummary = report.summaries.find((row) => row.productGroup === 'stock');
    const stockBreakdown = report.securitiesBreakdown.rows.find((row) => row.key === 'stock');
    expect(stockBreakdown?.incomeCzk.equals(stockSummary?.incomeCzk ?? decimal('0'))).toBe(true);

    const html = renderToString(<TaxReportView report={report} mode="print" />);
    expect(html).not.toMatch(/krypto/i);
    expect(html).not.toContain('data-breakdown="crypto"');
    expect(html).not.toContain('data-product-group="crypto"');
    expect(html).not.toContain('data-section="filing"');
    expect(html).not.toContain('data-section="income"');
    expect(html).toContain('Moje cenné papíry');
    const table = tableHtml(html, 'securities');
    expect(rowHtml(table, 'stock')).not.toContain('Hodnotový test');
    expect(rowHtml(table, 'etf')).not.toContain('v limitu');
    expect(table).toContain('data-value-test="above"');
    expect(table).not.toContain('data-breakdown-row="fund"');
  });

  it('hides the securities table when only one product type was sold', () => {
    const stock = 'Akcie,Test a.s.,CZ0000000001,,CZ,2025-02-12,,';
    const report = reportFor(
      csv([
        leg('1', 'dep', '2025-01-02T10:00:00+01:00', 'Dotace uživatelského konta', 'CZK', '5000'),
        leg('2', 'sb', '2025-02-12T10:00:00+01:00', 'Nákup akcie', 'CZK', '-1000', stock),
        leg('3', 'sb', '2025-02-12T10:00:00+01:00', 'Nákup akcie', 'AAPL', '10', stock),
        leg('4', 'ss', '2025-06-12T10:00:00+02:00', 'Prodej akcie', 'AAPL', '-4', stock),
        leg('5', 'ss', '2025-06-12T10:00:00+02:00', 'Prodej akcie', 'CZK', '500', stock),
        leg('6', 's2', '2025-07-12T10:00:00+02:00', 'Prodej akcie', 'AAPL', '-6', stock),
        leg('7', 's2', '2025-07-12T10:00:00+02:00', 'Prodej akcie', 'CZK', '700', stock),
      ]),
      2025,
    );
    const html = renderToString(<TaxReportView report={report} mode="print" />);
    expect(report.securitiesBreakdown.rows).toHaveLength(1);
    expect(report.securitiesBreakdown.rows[0]?.saleCount).toBe(2);
    expect(html).not.toContain('data-breakdown=');
    expect(html).not.toMatch(/krypto/i);
  });

  it('shows yields without sales, and no sales summary for a purchase that was not sold', () => {
    const bought = reportFor(
      csv([
        leg('1', 'dep', '2025-01-02T10:00:00+01:00', 'Dotace uživatelského konta', 'CZK', '5000'),
        leg(
          '2',
          'sb',
          '2025-02-12T10:00:00+01:00',
          'Nákup akcie',
          'CZK',
          '-1000',
          'Akcie,Test a.s.,CZ0000000001,,CZ,2025-02-12,,',
        ),
        leg(
          '3',
          'sb',
          '2025-02-12T10:00:00+01:00',
          'Nákup akcie',
          'AAPL',
          '10',
          'Akcie,Test a.s.,CZ0000000001,,CZ,2025-02-12,,',
        ),
      ]),
      2025,
    );
    const boughtHtml = renderToString(<TaxReportView report={bought} mode="print" />);
    expect(bought.summaries).toEqual([]);
    expect(bought.securitiesBreakdown.rows).toEqual([]);
    expect(bought.lots).toEqual([]);
    expect(planSections(bought, 'print').map((section) => section.id)).not.toContain('summary');
    expect(boughtHtml).not.toContain('data-section="summary"');
    expect(boughtHtml).not.toContain('data-breakdown=');

    const yields = reportFor(
      csv([
        leg(
          '1',
          'div',
          '2025-06-01T10:00:00+02:00',
          'Výplata dividendy',
          'CZK',
          '100',
          'Akcie,Test a.s.,CZ0000000001,,CZ,,,10',
        ),
        leg(
          '2',
          'cpn',
          '2025-07-01T10:00:00+02:00',
          'Výplata kupónu',
          'CZK',
          '50',
          'Dluhopis,Test dluhopis,CZ0000000009,1000,CZ,,,5',
        ),
      ]),
      2025,
    );
    const yieldsHtml = renderToString(<TaxReportView report={yields} mode="print" />);
    expect(yields.summaries).toEqual([]);
    expect(yields.securities).toEqual([]);
    expect(yields.incomes.map((income) => income.incomeType)).toEqual(['Dividenda', 'Kupón']);
    expect(planSections(yields, 'print').map((section) => section.id)).toEqual(['income', 'faq']);
    expect(planSections(yields, 'preview').map((section) => section.id)).toEqual(['income', 'faq']);
    expect(yieldsHtml).toContain('data-section="income"');
    expect(yieldsHtml).not.toContain('data-section="securities"');
    expect(yieldsHtml).not.toContain('data-section="summary"');
    expect(yieldsHtml).not.toContain('data-breakdown=');
    expect(yieldsHtml).not.toMatch(/krypto/i);
  });
});

describe('anonymised exports', () => {
  const mixedName = 'pluso-export-test-vsechny-skupiny.csv';
  const mixed = readNamed(mixedName);
  const casovyName = 'pluso-export-test-krypto-2025-casovy-test.csv';
  const casovy = readNamed(casovyName);
  const cryptoOnly = readNamed('pluso-export-vzor.csv');

  it('renders crypto and securities tables for a mixed file and omits empty groups', () => {
    expect(mixed).not.toBeNull();
    const report = reportFor(mixed ?? '', 2025);
    expect(report.summaries.map((row) => row.productGroup)).toEqual([
      'crypto',
      'stock',
      'etf',
      'fund',
      'bond',
    ]);

    const crypto = report.summaries.find((row) => row.productGroup === 'crypto');
    if (!crypto) throw new Error('missing crypto summary');
    expect(report.cryptoBreakdown.rows.map((row) => row.key)).toEqual(['BTC', 'ETH']);
    expect(report.cryptoBreakdown.rows.find((row) => row.key === 'BTC')?.saleCount).toBe(2);
    expect(report.cryptoBreakdown.total.incomeCzk.equals(crypto.incomeCzk)).toBe(true);
    expect(report.cryptoBreakdown.total.expenseCzk.equals(crypto.expenseCzk)).toBe(true);
    expect(report.cryptoBreakdown.total.gainLossCzk.equals(crypto.gainLossCzk)).toBe(true);
    expect(
      sumField(report.cryptoBreakdown.rows, (row) => row.incomeCzk).equals(
        report.cryptoBreakdown.total.incomeCzk,
      ),
    ).toBe(true);
    expect(
      sumField(report.cryptoBreakdown.rows, (row) => row.timeTestExemptCzk).equals(
        report.cryptoBreakdown.total.timeTestExemptCzk,
      ),
    ).toBe(true);

    expect(report.securitiesBreakdown.rows.map((row) => row.label)).toEqual([
      'Akcie',
      'ETF',
      'Fondy',
      'Dluhopisy',
    ]);
    const byLabel = Object.fromEntries(
      report.securitiesBreakdown.rows.map((row) => [row.label, row]),
    );
    expectMoney(byLabel.Akcie!, '62833.68', '47748.29', '15085.39');
    expectMoney(byLabel.ETF!, '64707.84', '43381.28', '21326.56');
    expectMoney(byLabel.Fondy!, '7100.00', '6250.00', '850.00');
    expectMoney(byLabel.Dluhopisy!, '30090.00', '30180.00', '-90.00');
    expectMoney(report.securitiesBreakdown.total, '164731.52', '127559.57', '37171.95');
    for (const row of report.securitiesBreakdown.rows) {
      const summary = report.summaries.find((item) => item.productGroup === row.key);
      expect(row.incomeCzk.equals(summary?.incomeCzk ?? decimal('0'))).toBe(true);
      expect(row.expenseCzk.equals(summary?.expenseCzk ?? decimal('0'))).toBe(true);
      expect(row.gainLossCzk.equals(summary?.gainLossCzk ?? decimal('0'))).toBe(true);
    }

    const html = renderToString(<TaxReportView report={report} mode="print" />);
    const summaryEnd = html.indexOf('data-section="transactions"');
    const summary = html.slice(html.indexOf('data-section="summary"'), summaryEnd);
    expect(summary).toContain('data-breakdown="crypto"');
    expect(summary).toContain('data-breakdown="securities"');
    expect(summary).not.toContain('Dividenda');
    expect(summary).not.toContain('Kupón');
    expect(summary).not.toContain('Microsoft');
    expect(rowHtml(tableHtml(html, 'crypto'), 'BTC')).not.toContain('Hodnotový test');
    expect(rowHtml(tableHtml(html, 'securities'), 'bond')).not.toContain('Hodnotový test');
    expect(html).toContain('data-section="income"');
    expect(html).toContain('<tfoot>');
  });

  it('shows no securities content for a crypto-only export', () => {
    expect(cryptoOnly).not.toBeNull();
    const report = reportFor(cryptoOnly ?? '', 2024);
    const html = renderToString(<TaxReportView report={report} mode="print" />);
    expect(report.summaries.map((row) => row.productGroup)).toEqual(['crypto']);
    expect(report.securitiesBreakdown.rows).toEqual([]);
    expect(html).not.toContain('data-breakdown=');
    expect(html).not.toContain('data-section="securities"');
    expect(html).not.toContain('data-section="income"');
    expect(html).not.toContain('Akcie');
    expect(html).not.toContain('ETF');
    expect(html).not.toContain('cenné papíry');
    expect(html).toContain('Kryptoměny');
  });

  it.skipIf(casovy === null)('matches the anonymised time-test export', () => {
    const report = reportFor(casovy ?? '', 2025);
    const rows = Object.fromEntries(report.cryptoBreakdown.rows.map((row) => [row.key, row]));
    expectMoney(rows.BTC!, '276000', '130000', '146000');
    expectMoney(rows.ETH!, '188000', '170000', '18000');
    expectMoney(rows.SOL!, '18000', '16000', '2000');
    expectMoney(report.cryptoBreakdown.total, '482000', '316000', '166000');
    expect(rows.BTC?.timeTestExemptCzk.equals(decimal('228000'))).toBe(true);
    expect(rows.ETH?.timeTestExemptCzk.equals(decimal('155500'))).toBe(true);
    expect(rows.SOL?.timeTestExemptCzk.equals(decimal('0'))).toBe(true);
    expect(
      sumField(report.cryptoBreakdown.rows, (row) => row.timeTestExemptCzk).equals(
        report.cryptoBreakdown.total.timeTestExemptCzk,
      ),
    ).toBe(true);
  });
});

describe('breakdown caption css', () => {
  it('keeps the caption as a table caption', () => {
    const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
    const rule = css.slice(
      css.indexOf('.sales-breakdown caption'),
      css.indexOf('.sales-breakdown-caption'),
    );
    expect(rule).toContain('display: table-caption');
    expect(rule).not.toContain('display: flex');
  });
});

function leg(
  id: string,
  operationId: string,
  at: string,
  type: string,
  currency: string,
  amount: string,
  extra?: string,
): Leg {
  return extra === undefined
    ? { id, operationId, at, type, currency, amount }
    : { id, operationId, at, type, currency, amount, extra };
}

/** Three full lots sold together for 10.00 CZK, so each rounded slice is 3.33. */
function buysAndSplitSale(prefix: string, asset: string, idStart: string): Leg[] {
  const buy = (index: number, day: string): Leg[] => [
    leg(
      `${idStart}${index}a`,
      `${prefix}-buy-${index}`,
      `2025-0${index}-${day}T10:00:00+01:00`,
      'Nákup kryptoměny',
      'CZK',
      '-100',
    ),
    leg(
      `${idStart}${index}b`,
      `${prefix}-buy-${index}`,
      `2025-0${index}-${day}T10:00:00+01:00`,
      'Nákup kryptoměny',
      asset,
      '1',
    ),
  ];
  return [
    ...buy(1, '10'),
    ...buy(2, '11'),
    ...buy(3, '12'),
    leg(
      `${idStart}s1`,
      `${prefix}-sell`,
      '2025-06-15T10:00:00+02:00',
      'Prodej kryptoměny',
      asset,
      '-3',
    ),
    leg(
      `${idStart}s2`,
      `${prefix}-sell`,
      '2025-06-15T10:00:00+02:00',
      'Prodej kryptoměny',
      'CZK',
      '10',
    ),
  ];
}
