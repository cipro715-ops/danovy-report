import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BalanceMismatchError,
  GFR_UNIFIED_RATES,
  MissingFxRateError,
  PLUSO_EXPORT_V2,
  UnknownFormatError,
  decimal,
  importPlusoCsv,
} from '../src/index.js';
import { catchError } from './helpers.js';

const csv = readFileSync(
  new URL('./fixtures/pluso-export-test-vsechny-skupiny.csv', import.meta.url),
  'utf8',
);

const imported = importPlusoCsv(csv);

describe('Pluso export v2', () => {
  it('is a proposal format beside v1 and rejects an unknown header with the extra columns', () => {
    expect(PLUSO_EXPORT_V2.status).toBe('proposal');
    expect(PLUSO_EXPORT_V2.id).toBe('pluso-export-v2');
    expect(imported.formatId).toBe('pluso-export-v2');
    expect(imported.warnings.map((warning) => warning.code)).toEqual(['fx-rate-missing']);

    const error = catchError(() =>
      importPlusoCsv(`${PLUSO_EXPORT_V2.header.join(',')},Poznámka\n`),
    );
    expect(error).toBeInstanceOf(UnknownFormatError);
    if (!(error instanceof UnknownFormatError)) throw error;
    expect(error.extraColumns).toEqual(['Poznámka']);
    expect(error.missingColumns).toEqual([]);
  });

  it('imports every row, checks balances, and masks P2P phone numbers', () => {
    expect(imported.transactions).toHaveLength(81);
    const withdrawal = imported.movements.find(
      (movement) => movement.sourceOperationId === 'bank-5624',
    );
    expect(withdrawal?.balance.equals(decimal('215468.47'))).toBe(true);
    expect(withdrawal?.taxYear).toBe(2025);

    const sent = imported.movements.find((movement) => movement.sourceOperationId === 'P2P-5299');
    expect(sent?.fee.equals(decimal('-5'))).toBe(true);
    expect(sent?.description).toBe('Převod uživateli');
    const rendered = JSON.stringify(imported, (_key, value: unknown) =>
      value instanceof Object && 'toFixed' in value ? String(value) : value,
    );
    expect(rendered).not.toContain('+420600000001');
    expect(rendered).not.toContain('+420600000002');
    expect(rendered).not.toContain('Pr\u011bvod');

    const broken = csv.replace('215468.47', '1');
    expect(catchError(() => importPlusoCsv(broken))).toBeInstanceOf(BalanceMismatchError);
  });

  it('fills securities fields and leaves them null on crypto', () => {
    const bond = imported.transactions.find((row) => row.id === '200140');
    expect(bond?.productGroup).toBe('securities');
    expect(bond?.subtype).toBe('bond');
    expect(bond?.isin).toBe('CZ0099990029');
    expect(bond?.nominal?.equals(decimal('10000'))).toBe(true);
    expect(bond?.issuerCountry).toBe('CZ');
    expect(bond?.settlementDate).toBe('2022-11-07');
    expect(bond?.accruedInterest?.equals(decimal('162.50'))).toBe(true);
    expect(bond?.withholdingTax).toBeNull();

    const bitcoin = imported.transactions.find((row) => row.id === '200018');
    expect(bitcoin?.productGroup).toBe('crypto');
    expect(bitcoin?.subtype).toBeNull();
    expect(bitcoin?.isin).toBeNull();
    expect(bitcoin?.nominal).toBeNull();
    expect(bitcoin?.accruedInterest).toBeNull();
    expect(bitcoin?.withholdingTax).toBeNull();
  });

  it('keeps broker fees inside the price and leaves only the P2P fee non-zero', () => {
    expect(imported.trades.every((trade) => trade.fee.isZero())).toBe(true);
    expect(
      imported.movements
        .filter((movement) => !movement.fee.isZero())
        .map((movement) => movement.sourceOperationId),
    ).toEqual(['P2P-5299']);
  });

  it('records dividends, coupons, and interest with gross equal to net plus tax', () => {
    const coupon = imported.incomes.find((income) => income.sourceOperationId === 'broker-5572');
    const interest = imported.incomes.find((income) => income.sourceOperationId === 'bank-5611');
    expect(coupon?.kind).toBe('coupon');
    expect(coupon?.grossAmount.equals(coupon.netAmount.plus(coupon.withholdingTax))).toBe(true);
    expect(interest?.kind).toBe('interest');
    expect(interest?.productGroup).toBe('other');

    const czk2025 = imported.incomes.filter(
      (income) => income.taxYear === 2025 && income.currency === 'CZK',
    );
    const gross = czk2025.reduce((total, income) => total.plus(income.grossAmount), decimal('0'));
    const tax = czk2025.reduce((total, income) => total.plus(income.withholdingTax), decimal('0'));
    const net = czk2025.reduce((total, income) => total.plus(income.netAmount), decimal('0'));
    expect(gross.equals(decimal('1820'))).toBe(true);
    expect(tax.equals(decimal('273'))).toBe(true);
    expect(net.equals(decimal('1547'))).toBe(true);

    const usd = imported.incomes.filter(
      (income) => income.taxYear === 2025 && income.currency === 'USD',
    );
    expect(usd).toHaveLength(2);
    expect(usd.every((income) => income.fxSource === 'GFŘ-D-75')).toBe(true);
  });

  it('warns instead of inventing a 2026 jednotný kurz', () => {
    const dividend = imported.incomes.find((income) => income.sourceOperationId === 'broker-5650');
    expect(dividend?.taxYear).toBe(2026);
    expect(dividend?.grossAmountCzk).toBeNull();
    expect(dividend?.fxStatus).toBe('missing');
    expect(imported.warnings.map((warning) => warning.sourceOperationId)).toEqual(['broker-5650']);
    expect(imported.warnings[0]?.code).toBe('fx-rate-missing');

    const thrown = catchError(() =>
      importPlusoCsv(csv, {
        fxRates: GFR_UNIFIED_RATES.filter(
          (entry) => entry.year !== 2025 || entry.currency !== 'USD',
        ),
      }),
    );
    expect(thrown).toBeInstanceOf(MissingFxRateError);
  });
});
