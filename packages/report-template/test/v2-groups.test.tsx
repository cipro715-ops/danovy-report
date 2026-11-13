import { readFileSync } from 'node:fs';
import { MissingFxRateError, importPlusoCsv } from '@danovy-report/core';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  TaxReportView,
  describeCoreError,
  describeImportWarning,
  planSections,
  taxReportForYear,
} from '../src/index.js';

const csv = readFileSync(
  new URL('../../core/test/fixtures/pluso-export-test-vsechny-skupiny.csv', import.meta.url),
  'utf8',
);
const cryptoOnly = readFileSync(
  new URL('../../core/test/fixtures/pluso-export-vzor.csv', import.meta.url),
  'utf8',
);

const options = {
  clientName: 'Test',
  accountId: 'neuvedeno',
  issuedOn: '2026-11-04',
};

describe('v2 product groups and a missing rate', () => {
  const imported = importPlusoCsv(csv);
  const report = taxReportForYear(imported, 2025, options);

  it('maps each securities subtype onto its own summary and lot group', () => {
    const counts = Object.fromEntries(
      report.summaries.map((row) => [row.productGroup, row.tradeCount]),
    );
    expect(counts).toMatchObject({ stock: 2, etf: 1, fund: 1, bond: 2, crypto: 5 });
    expect(
      report.summaries.some((row) => row.productGroup === 'stock' && row.tradeCount === 0),
    ).toBe(false);
    expect(new Set(report.lots.map((lot) => lot.productGroup))).toEqual(
      new Set(['crypto', 'stock', 'etf', 'fund', 'bond']),
    );
    expect(report.includedProductGroups).toEqual(['crypto', 'stock', 'etf', 'fund', 'bond']);
  });

  it('leaves payer empty so the template shows N/A', () => {
    expect(report.incomes.length).toBeGreaterThan(0);
    expect(report.incomes.every((income) => income.payer === null)).toBe(true);
    const printed = renderToString(<TaxReportView report={report} mode="print" />);
    expect(printed).toContain('Microsoft Corp.');
    expect(printed).toContain('class="na">N/A</span>');
  });

  it('hides the securities and income sections of a crypto-only import', () => {
    const view = taxReportForYear(importPlusoCsv(cryptoOnly), 2024, options);
    expect(view.securities).toEqual([]);
    expect(view.incomes).toEqual([]);
    expect(planSections(view, 'print').map((section) => section.id)).toEqual([
      'summary',
      'transactions',
      'filing',
      'faq',
    ]);
  });

  it('turns a missing 2026 rate into the Czech error instead of a crash', () => {
    let caught: unknown;
    try {
      taxReportForYear(imported, 2026, options);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(MissingFxRateError);
    const message = describeCoreError(caught);
    expect(message).toContain('není nastavený jednotný kurz');
    expect(message).toContain('2026');
    expect(message).not.toContain('MissingFxRateError');
  });

  it('shows a warning for the TBOND redemption that has no settlement date', () => {
    const warning = imported.warnings.find((item) => item.sourceOperationId === 'broker-5585');
    expect(warning?.code).toBe('settlement-date-missing');
    const text = describeImportWarning(warning ?? imported.warnings[0]!);
    expect(text).toContain('broker-5585');
    expect(text).toContain('datum vypořádání');
    expect(text).toContain('datum obchodu');
    const bond = report.lots.find((lot) => lot.lotLabel.startsWith('broker-5585'));
    expect(bond?.heldLongerThanTimeTest).toBe(false);
  });
});
