import { readFileSync } from 'node:fs';
import {
  UnknownFormatError,
  buildYearReport,
  decimal,
  importPlusoCsv,
  isNotApplicable,
} from '@danovy-report/core';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  TaxReportView,
  describeCoreError,
  formatSignedMoneyCzk,
  isProvisionalTaxYear,
  planSections,
  rulesForTaxYear,
  taxReportForYear,
  taxReportFromYearReport,
  taxYearsInImport,
} from '../src/index.js';

const fixturePath = new URL('../../core/test/fixtures/pluso-export-vzor.csv', import.meta.url);
const fixtureCsv = readFileSync(fixturePath, 'utf8');

const viewOptions = {
  clientName: 'Importovaný export',
  accountId: 'neuvedeno',
  issuedOn: '2026-11-03',
};

describe('fixture CSV through the core into the template', () => {
  const imported = importPlusoCsv(fixtureCsv);
  const rules = rulesForTaxYear(2024);
  const yearReport = buildYearReport(imported, 2024, rules);
  const view = taxReportFromYearReport(yearReport, { ...viewOptions, provisional: true });
  const viaHelper = taxReportForYear(imported, 2024, viewOptions);

  it('finds 2024 in the export and treats it as a year without configured rules', () => {
    expect(taxYearsInImport(imported)).toEqual([2024]);
    expect(isProvisionalTaxYear(2024)).toBe(true);
    expect(rules.effectiveFromYear).toBe(2024);
    expect(rules.taxYear).toBe(2024);
    expect(isProvisionalTaxYear(2025)).toBe(false);
    expect(rulesForTaxYear(2025).effectiveFromYear).toBe(2025);
    expect(rulesForTaxYear(2026).effectiveFromYear).toBe(2025);
  });

  it('keeps the core totals: two sales, four FIFO lots, gain shown as +51,12', () => {
    expect(yearReport.lots).toHaveLength(4);
    expect(yearReport.valueTest.exempt).toBe(true);
    expect(yearReport.totals.proceedsCzk.equals(decimal('5249.52'))).toBe(true);
    expect(yearReport.totals.costsCzk.equals(decimal('5198.40'))).toBe(true);
    expect(formatSignedMoneyCzk(yearReport.totals.gainLossCzk, 'Kč')).toBe('+51,12\u00A0Kč');

    const crypto = view.summaries.find((row) => row.productGroup === 'crypto');
    const stock = view.summaries.find((row) => row.productGroup === 'stock');
    const etf = view.summaries.find((row) => row.productGroup === 'etf');
    const fund = view.summaries.find((row) => row.productGroup === 'fund');
    const bond = view.summaries.find((row) => row.productGroup === 'bond');
    const other = view.summaries.find((row) => row.productGroup === 'other');
    if (!crypto || !stock || !etf || !fund || !bond || !other)
      throw new Error('missing summary row');

    expect(crypto.tradeCount).toBe(2);
    expect(crypto.incomeCzk.equals(yearReport.totals.proceedsCzk)).toBe(true);
    expect(crypto.expenseCzk.equals(yearReport.totals.costsCzk)).toBe(true);
    expect(crypto.gainLossCzk.equals(yearReport.totals.gainLossCzk)).toBe(true);
    expect(crypto.feesCzk.isZero()).toBe(true);
    expect(isNotApplicable(crypto.feesCzk)).toBe(false);
    for (const empty of [stock, etf, fund, bond]) {
      expect(empty.tradeCount).toBe(0);
      expect(empty.incomeCzk.isZero()).toBe(true);
    }
    expect(other.gainLossCzk.isZero()).toBe(true);

    expect(
      viaHelper.summaries
        .find((row) => row.productGroup === 'crypto')
        ?.gainLossCzk.equals(yearReport.totals.gainLossCzk),
    ).toBe(true);
  });

  it('maps crypto lots with N/A for securities fields and keeps each FIFO slice', () => {
    expect(view.lots.map((lot) => lot.lotLabel)).toEqual([
      'coinmate-102511 · lot 1',
      'coinmate-167215 · lot 1',
      'coinmate-167215 · lot 2',
      'coinmate-167215 · lot 3',
    ]);
    expect(view.lots.every((lot) => lot.productGroup === 'crypto')).toBe(true);
    expect(view.lots.every((lot) => lot.isinOrId === null && lot.taxBase === null)).toBe(true);
    expect(view.lots.every((lot) => lot.heldLongerThanTimeTest === false)).toBe(true);
    expect(view.lots.every((lot) => lot.gainLoss !== null && !isNotApplicable(lot.gainLoss))).toBe(
      true,
    );
    expect(view.securities).toEqual([]);
    expect(view.incomes).toEqual([]);
    const printedSections = planSections(view, 'print').map((section) => section.id);
    expect(printedSections).not.toContain('securities');
    expect(printedSections).not.toContain('income');
    expect(printedSections).toEqual(['summary', 'transactions', 'filing', 'faq']);
    expect(view.provisionalNote).toContain('Pro rok 2024 nejsou daňová pravidla nastavená');
  });

  it('renders the mapped report with renderToString and the expected sums', () => {
    const printed = renderToString(<TaxReportView report={view} mode="print" />);
    const preview = renderToString(<TaxReportView report={view} mode="preview" />);

    expect(printed).toContain('Importovaný export');
    expect(printed).toContain('+51,12');
    expect(printed).toContain('5\u00A0249,52');
    expect(printed).toContain('5\u00A0198,40');
    expect(printed).toContain('>0,00');
    expect(printed).toContain('coinmate-167215 · lot 3');
    expect(printed).toContain('data-section="faq" data-number="4"');
    expect(printed).not.toContain('Doplňující údaje pro cenné papíry');
    expect(printed).not.toContain('Dividendy, úroky a ostatní výnosy');
    expect(printed).not.toContain('Základ daně');
    expect(printed).not.toContain('ISIN');
    expect(printed).not.toContain('skryto v PDF');
    expect(printed).not.toContain('NaN');

    expect(preview).not.toContain('skryto v PDF');
    expect(preview).not.toContain('data-section="securities"');
    expect(preview).not.toContain('data-section="income"');
    expect(preview).not.toContain('data-hidden="true"');
    expect(preview).not.toContain('Základ daně');
    expect(preview).not.toContain('ISIN');
  });
});

describe('describeCoreError', () => {
  it('explains an unknown header in Czech', () => {
    const message = describeCoreError(
      new UnknownFormatError(['A'], ['ID', 'Datum'], ['Poznámka'], true),
    );
    expect(message).toContain('známého exportu Pluso');
    expect(message).toContain('Chybí sloupce: ID, Datum.');
    expect(message).toContain('Přebývají sloupce: Poznámka.');
    expect(message).toContain('špatném pořadí');
    expect(message).not.toContain('Unknown CSV');
  });

  it('does not pass an unrelated failure through in English', () => {
    expect(describeCoreError(new Error('boom'))).toBe('Soubor se nepodařilo zpracovat.');
  });
});
