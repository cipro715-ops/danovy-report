import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createTransaction, decimal, isNotApplicable } from '../src/index.js';
import type { TaxYearRules } from '../src/index.js';

describe('Transaction', () => {
  it('keeps an inapplicable securities field null, distinct from a real zero', () => {
    const crypto = createTransaction({
      id: '1112',
      sourceOperationId: 'coinmate-108',
      bookedAt: '2024-02-14T14:24:11+01:00',
      type: 'Nákup kryptoměny',
      currency: 'CZK',
      amount: '-100.00',
      fee: '0.00',
      balance: '0.00',
      productGroup: 'crypto',
      name: null,
      subtype: null,
      isin: null,
      nominal: null,
      issuerCountry: null,
      settlementDate: null,
      accruedInterest: null,
      withholdingTax: null,
    });

    expect(crypto.productGroup).toBe('crypto');
    expect(crypto.isin).toBeNull();
    expect(crypto.issuerCountry).toBeNull();
    expect(crypto.settlementDate).toBeNull();
    expect(isNotApplicable(crypto.nominal)).toBe(true);
    expect(isNotApplicable(crypto.accruedInterest)).toBe(true);
    expect(isNotApplicable(crypto.withholdingTax)).toBe(true);
    expect(crypto.fee.isZero()).toBe(true);
    expect(crypto.amount.equals(decimal('-100.00'))).toBe(true);

    const bond = createTransaction({
      id: 's-1',
      sourceOperationId: 'broker-1',
      bookedAt: '2024-06-01T10:00:00+02:00',
      type: 'Nákup cenného papíru',
      currency: 'CZK',
      amount: '-10000.00',
      fee: '50.00',
      balance: '0.00',
      productGroup: 'securities',
      name: 'Test bond',
      subtype: 'bond',
      isin: 'CZ0000000000',
      nominal: '10000.00',
      issuerCountry: 'CZ',
      settlementDate: '2024-06-03',
      accruedInterest: null,
      withholdingTax: '0.00',
    });

    expect(bond.withholdingTax?.isZero()).toBe(true);
    expect(isNotApplicable(bond.withholdingTax)).toBe(false);
    expect(isNotApplicable(bond.accruedInterest)).toBe(true);
    expect(bond.nominal?.equals(decimal('10000.00'))).toBe(true);

    // Example configuration supplied by the caller. The core does not own these numbers.
    const rules: TaxYearRules = {
      taxYear: 2024,
      productGroup: 'crypto',
      timeTestYears: 3,
      valueTestLimitCzk: decimal('100000.00'),
      effectiveFromYear: 2024,
    };
    expect(rules.valueTestLimitCzk.equals(decimal('100000.00'))).toBe(true);

    const header = readFileSync(
      new URL('./fixtures/pluso-export-vzor.csv', import.meta.url),
      'utf8',
    ).split(/\r?\n/, 1)[0];
    expect(header).toBe('ID,ID obchodu,Datum,Typ transakce,Měna,Částka,Poplatek,Zůstatek');
  });
});
