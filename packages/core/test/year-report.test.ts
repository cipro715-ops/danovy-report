import { describe, expect, it } from 'vitest';
import {
  InvalidRulesError,
  PLUSO_EXPORT_V2,
  buildYearReport,
  decimal,
  importPlusoCsv,
  taxYearInPrague,
} from '../src/index.js';
import type { ImportResult, YearReport } from '../src/index.js';
import { cryptoRules, historyCsv } from './helpers.js';

describe('buildYearReport', () => {
  it('treats the anniversary calendar day as taxable and the next day as exempt', () => {
    const boughtAt = '2022-01-01T10:00:00+01:00';
    const exactSale = '2025-01-01T15:00:00+01:00';
    const laterSale = '2025-01-02T09:00:00+01:00';

    expect(taxYearInPrague(exactSale)).toBe(2025);
    expect(taxYearInPrague(boughtAt)).toBe(2022);

    const exact = reportFor(roundTrip('exact', boughtAt, exactSale, '1000'), 0);
    expect(exact.trades.find((trade) => trade.side === 'sell')?.taxYear).toBe(2025);
    expect(exact.lots[0]?.holdingPeriod.years).toBe(3);
    expect(exact.lots[0]?.holdingPeriod.exceedsWholeYears).toBe(false);
    expect(exact.lots[0]?.timeTestExempt).toBe(false);
    expect(exact.lots[0]?.exempt).toBe(false);
    expect(exact.lots[0]?.exemptionReason).toBe('none');
    expect(exact.valueTest.exempt).toBe(false);

    const later = reportFor(roundTrip('later', boughtAt, laterSale, '1000'), 0);
    expect(later.lots[0]?.holdingPeriod.years).toBe(3);
    expect(later.lots[0]?.holdingPeriod.days).toBeGreaterThan(0);
    expect(later.lots[0]?.timeTestExempt).toBe(true);
    expect(later.lots[0]?.exemptionReason).toBe('time-test');

    const longerRule = buildYearReport(roundTrip('later', boughtAt, laterSale, '1000'), 2025, {
      ...cryptoRules(2025, '0', 4),
    });
    expect(longerRule.lots[0]?.timeTestExempt).toBe(false);
  });

  it('measures the time test in Prague civil time across a DST offset change', () => {
    const boughtAt = '2022-10-29T23:30:00+02:00';
    const anniversary = '2025-10-29T23:30:00+01:00';
    const laterSameDay = '2025-10-29T23:30:01+01:00';
    const nextDay = '2025-10-30T08:00:00+01:00';
    const utcAnniversary = '2025-10-29T21:30:00Z';

    const exact = reportFor(roundTrip('dst', boughtAt, anniversary, '1000'), 0);
    expect(exact.lots[0]?.holdingPeriod.years).toBe(3);
    expect(exact.lots[0]?.holdingPeriod.exceedsWholeYears).toBe(false);
    expect(exact.lots[0]?.timeTestExempt).toBe(false);

    const later = reportFor(roundTrip('dst-later', boughtAt, laterSameDay, '1000'), 0);
    expect(later.lots[0]?.timeTestExempt).toBe(false);

    const followingDay = reportFor(roundTrip('dst-next', boughtAt, nextDay, '1000'), 0);
    expect(followingDay.lots[0]?.timeTestExempt).toBe(true);

    const earlyByUtc = reportFor(roundTrip('dst-utc', boughtAt, utcAnniversary, '1000'), 0);
    expect(earlyByUtc.lots[0]?.holdingPeriod.years).toBe(3);
    expect(earlyByUtc.lots[0]?.timeTestExempt).toBe(false);
  });

  it('ends a 29 February acquisition three years later on 28 February', () => {
    const boughtAt = '2024-02-29T12:00:00+01:00';
    const anniversary = '2027-02-28T12:00:00+01:00';
    const laterSameDay = '2027-02-28T18:00:00+01:00';
    const nextDay = '2027-03-01T08:00:00+01:00';

    const exact = reportFor(roundTrip('leap', boughtAt, anniversary, '1000'), 0, 2027);
    expect(exact.lots[0]?.holdingPeriod.years).toBe(3);
    expect(exact.lots[0]?.holdingPeriod.exceedsWholeYears).toBe(false);
    expect(exact.lots[0]?.timeTestExempt).toBe(false);

    const later = reportFor(roundTrip('leap-later', boughtAt, laterSameDay, '1000'), 0, 2027);
    expect(later.lots[0]?.timeTestExempt).toBe(false);

    const followingDay = reportFor(roundTrip('leap-next', boughtAt, nextDay, '1000'), 0, 2027);
    expect(followingDay.lots[0]?.timeTestExempt).toBe(true);
  });

  it('exempts the year when gross proceeds are exactly at the value-test limit', () => {
    const report = reportFor(saleOf('40000', '100000'), '100000');
    expect(report.valueTest.grossProceedsCzk.equals(decimal('100000'))).toBe(true);
    expect(report.valueTest.limitCzk.equals(decimal('100000'))).toBe(true);
    expect(report.valueTest.exempt).toBe(true);
    expect(report.lots[0]?.timeTestExempt).toBe(false);
    expect(report.lots[0]?.exemptionReason).toBe('value-test');
    expect(report.totals.gainLossCzk.equals(decimal('60000'))).toBe(true);
    expect(report.exempt.gainLossCzk.equals(decimal('60000'))).toBe(true);
    expect(report.taxable.proceedsCzk.isZero()).toBe(true);
    expect(report.taxable.costsCzk.isZero()).toBe(true);
    expect(report.taxable.gainLossCzk.isZero()).toBe(true);
  });

  it('applies the same value-test boundary to securities', () => {
    const atLimit = buildYearReport(securitiesSale('40000', '100000'), 2025, {
      ...cryptoRules(2025, '100000'),
      productGroup: 'securities',
    });
    expect(atLimit.valueTest.grossProceedsCzk.equals(decimal('100000'))).toBe(true);
    expect(atLimit.valueTest.exempt).toBe(true);
    expect(atLimit.lots[0]?.exemptionReason).toBe('value-test');
    expect(atLimit.lots[0]?.timeTestExempt).toBe(false);

    const above = buildYearReport(securitiesSale('40000', '100000.01'), 2025, {
      ...cryptoRules(2025, '100000'),
      productGroup: 'securities',
    });
    expect(above.valueTest.grossProceedsCzk.equals(decimal('100000.01'))).toBe(true);
    expect(above.valueTest.exempt).toBe(false);
    expect(above.lots[0]?.exempt).toBe(false);
    expect(above.taxable.gainLossCzk.equals(decimal('60000.01'))).toBe(true);
  });

  it('does not exempt the year when gross proceeds are above the configured limit', () => {
    const above = reportFor(saleOf('40000', '100000.01'), '100000');
    expect(above.valueTest.exempt).toBe(false);
    expect(above.valueTest.grossProceedsCzk.equals(decimal('100000.01'))).toBe(true);
    expect(above.lots[0]?.exempt).toBe(false);
    expect(above.taxable.gainLossCzk.equals(decimal('60000.01'))).toBe(true);
    expect(above.exempt.gainLossCzk.isZero()).toBe(true);

    const raisedLimit = buildYearReport(
      saleOf('40000', '100000.01'),
      2025,
      cryptoRules(2025, '100000.01'),
    );
    expect(raisedLimit.valueTest.exempt).toBe(true);
    expect(raisedLimit.lots[0]?.exemptionReason).toBe('value-test');
  });

  it('keeps a taxable loss negative', () => {
    const report = reportFor(saleOf('80', '50'), '0');
    expect(report.totals.gainLossCzk.equals(decimal('-30'))).toBe(true);
    expect(report.taxable.gainLossCzk.equals(decimal('-30'))).toBe(true);
    expect(report.exempt.gainLossCzk.isZero()).toBe(true);
  });

  it('splits a year between a time-test lot and a taxable lot when the value test fails', () => {
    const imported = importPlusoCsv(
      historyCsv([
        leg('1', 'old', '2022-01-10T10:00:00+01:00', 'Nákup kryptoměny', 'CZK', '-10000'),
        leg('2', 'old', '2022-01-10T10:00:00+01:00', 'Nákup kryptoměny', 'BTC', '1'),
        leg('3', 'new', '2024-06-01T10:00:00+02:00', 'Nákup kryptoměny', 'CZK', '-30000'),
        leg('4', 'new', '2024-06-01T10:00:00+02:00', 'Nákup kryptoměny', 'BTC', '1'),
        leg(
          '5',
          'dep-2024',
          '2024-06-02T10:00:00+02:00',
          'Dotace uživatelského konta',
          'CZK',
          '1000',
        ),
        leg(
          '6',
          'dep-2025',
          '2025-01-15T10:00:00+01:00',
          'Dotace uživatelského konta',
          'CZK',
          '50',
        ),
        leg('7', 'sell', '2025-06-01T10:00:00+02:00', 'Prodej kryptoměny', 'BTC', '-2'),
        leg('8', 'sell', '2025-06-01T10:00:00+02:00', 'Prodej kryptoměny', 'CZK', '110000'),
      ]),
    );
    const report = buildYearReport(imported, 2025, cryptoRules(2025));

    expect(report.valueTest.grossProceedsCzk.equals(decimal('110000'))).toBe(true);
    expect(report.valueTest.exempt).toBe(false);
    expect(report.lots).toHaveLength(2);

    const longTerm = report.lots[0];
    const shortTerm = report.lots[1];
    expect(longTerm?.lotOperationId).toBe('old');
    expect(longTerm?.exemptionReason).toBe('time-test');
    expect(longTerm?.proceedsCzk.equals(decimal('55000'))).toBe(true);
    expect(longTerm?.costBasisCzk.equals(decimal('10000'))).toBe(true);
    expect(shortTerm?.lotOperationId).toBe('new');
    expect(shortTerm?.exemptionReason).toBe('none');
    expect(shortTerm?.proceedsCzk.equals(decimal('55000'))).toBe(true);
    expect(shortTerm?.costBasisCzk.equals(decimal('30000'))).toBe(true);

    expect(report.exempt.proceedsCzk.equals(decimal('55000'))).toBe(true);
    expect(report.exempt.gainLossCzk.equals(decimal('45000'))).toBe(true);
    expect(report.taxable.proceedsCzk.equals(decimal('55000'))).toBe(true);
    expect(report.taxable.costsCzk.equals(decimal('30000'))).toBe(true);
    expect(report.taxable.gainLossCzk.equals(decimal('25000'))).toBe(true);
    expect(
      report.exempt.proceedsCzk.plus(report.taxable.proceedsCzk).equals(report.totals.proceedsCzk),
    ).toBe(true);
    expect(report.totals.gainLossCzk.equals(decimal('70000'))).toBe(true);

    expect(report.movements.map((movement) => movement.sourceOperationId)).toEqual(['dep-2025']);
    expect(report.trades.map((trade) => trade.sourceOperationId)).toEqual(['old', 'new', 'sell']);
  });

  it('rejects rules that do not apply to the requested crypto year', () => {
    const imported = saleOf('10', '20');
    expect(() =>
      buildYearReport(imported, 2025, { ...cryptoRules(2025), productGroup: 'other' }),
    ).toThrow(InvalidRulesError);
    expect(() => buildYearReport(imported, 2025, { ...cryptoRules(2025), taxYear: 2026 })).toThrow(
      InvalidRulesError,
    );
    expect(() =>
      buildYearReport(imported, 2025, { ...cryptoRules(2025), effectiveFromYear: 2026 }),
    ).toThrow(InvalidRulesError);
  });
});

function reportFor(imported: ImportResult, limit: string | number, year = 2025): YearReport {
  return buildYearReport(imported, year, cryptoRules(year, String(limit)));
}

function roundTrip(id: string, boughtAt: string, soldAt: string, proceeds: string): ImportResult {
  return importPlusoCsv(
    historyCsv([
      leg(`${id}-1`, `${id}-buy`, boughtAt, 'Nákup kryptoměny', 'CZK', '-100'),
      leg(`${id}-2`, `${id}-buy`, boughtAt, 'Nákup kryptoměny', 'BTC', '1'),
      leg(`${id}-3`, `${id}-sell`, soldAt, 'Prodej kryptoměny', 'BTC', '-1'),
      leg(`${id}-4`, `${id}-sell`, soldAt, 'Prodej kryptoměny', 'CZK', proceeds),
    ]),
  );
}

function securitiesSale(cost: string, proceeds: string): ImportResult {
  const afterBuy = decimal('200000').minus(cost);
  const afterSell = afterBuy.plus(proceeds);
  const header = PLUSO_EXPORT_V2.header.join(',');
  const lines = [
    `1,dep,2025-01-01T10:00:00+01:00,Dotace uživatelského konta,CZK,200000,0,200000,,,,,,,,`,
    `2,buy,2025-03-01T10:00:00+01:00,Nákup akcie,CZK,-${cost},0,${afterBuy.toString()},Akcie,Share,CZ0000000001,,CZ,2025-03-03,,`,
    `3,buy,2025-03-01T10:00:00+01:00,Nákup akcie,SHR,1,0,1,Akcie,Share,CZ0000000001,,CZ,2025-03-03,,`,
    `4,sell,2025-06-01T10:00:00+02:00,Prodej akcie,SHR,-1,0,0,Akcie,Share,CZ0000000001,,CZ,2025-06-03,,`,
    `5,sell,2025-06-01T10:00:00+02:00,Prodej akcie,CZK,${proceeds},0,${afterSell.toString()},Akcie,Share,CZ0000000001,,CZ,2025-06-03,,`,
  ];
  return importPlusoCsv([header, ...lines].join('\n'));
}

function saleOf(cost: string, proceeds: string): ImportResult {
  return importPlusoCsv(
    historyCsv([
      leg('1', 'buy', '2025-03-01T10:00:00+01:00', 'Nákup kryptoměny', 'CZK', `-${cost}`),
      leg('2', 'buy', '2025-03-01T10:00:00+01:00', 'Nákup kryptoměny', 'BTC', '1'),
      leg('3', 'sell', '2025-06-01T10:00:00+02:00', 'Prodej kryptoměny', 'BTC', '-1'),
      leg('4', 'sell', '2025-06-01T10:00:00+02:00', 'Prodej kryptoměny', 'CZK', proceeds),
    ]),
  );
}

function leg(
  id: string,
  operationId: string,
  bookedAt: string,
  type: string,
  currency: string,
  amount: string,
) {
  return { id, operationId, bookedAt, type, currency, amount };
}
