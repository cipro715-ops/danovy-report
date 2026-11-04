import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BalanceMismatchError,
  DEFAULT_FEE_TREATMENT_BY_GROUP,
  DEFAULT_TIME_TEST_YEARS,
  DEFAULT_VALUE_TEST_LIMIT_CZK,
  GFR_UNIFIED_RATES,
  MissingFxRateError,
  PLUSO_EXPORT_V2,
  UnknownFormatError,
  availableTaxYears,
  buildYearReport,
  computeFifo,
  decimal,
  defaultTaxYear,
  holdingPeriodOf,
  holdingExceedsYears,
  importPlusoCsv,
  type YearReport,
} from '../src/index.js';
import { catchError, cryptoRules } from './helpers.js';

const csv = readFileSync(
  new URL('./fixtures/pluso-export-test-vsechny-skupiny.csv', import.meta.url),
  'utf8',
);

const imported = importPlusoCsv(csv);

function report(year = 2025, cryptoLimit = '100000', securitiesLimit = '100000'): YearReport {
  return buildYearReport(imported, year, [
    { ...cryptoRules(year, cryptoLimit), productGroup: 'crypto' },
    { ...cryptoRules(year, securitiesLimit), productGroup: 'securities' },
  ]);
}

describe('Pluso export v2', () => {
  it('is a proposal format beside v1 and rejects an unknown header with the extra columns', () => {
    expect(PLUSO_EXPORT_V2.status).toBe('proposal');
    expect(PLUSO_EXPORT_V2.id).toBe('pluso-export-v2');
    expect(imported.formatId).toBe('pluso-export-v2');
    expect(imported.warnings.map((warning) => warning.code)).toEqual([
      'settlement-date-missing',
      'fx-rate-missing',
    ]);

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
    expect(DEFAULT_FEE_TREATMENT_BY_GROUP.crypto).toBe('included-in-price');
    expect(DEFAULT_FEE_TREATMENT_BY_GROUP.securities).toBe('included-in-price');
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
    expect(imported.warnings.map((warning) => warning.sourceOperationId)).toEqual([
      'broker-5585',
      'broker-5650',
    ]);
    expect(
      imported.warnings.find((warning) => warning.sourceOperationId === 'broker-5650')?.code,
    ).toBe('fx-rate-missing');

    const withoutUsd2025 = importPlusoCsv(csv, {
      fxRates: GFR_UNIFIED_RATES.filter((entry) => entry.year !== 2025 || entry.currency !== 'USD'),
    });
    expect(
      withoutUsd2025.warnings.some(
        (warning) => warning.currency === 'USD' && warning.year === 2025,
      ),
    ).toBe(true);
    expect(withoutUsd2025.trades.some((trade) => trade.fxStatus === 'missing')).toBe(true);
    const missingYear = catchError(() =>
      buildYearReport(withoutUsd2025, 2025, [
        cryptoRules(2025),
        { ...cryptoRules(2025), productGroup: 'securities' },
      ]),
    );
    expect(missingYear).toBeInstanceOf(MissingFxRateError);
    expect(() =>
      buildYearReport(withoutUsd2025, 2024, [
        { ...cryptoRules(2024), effectiveFromYear: 2024 },
        { ...cryptoRules(2024), productGroup: 'securities', effectiveFromYear: 2024 },
      ]),
    ).not.toThrow();
  });
});

describe('2025 lots from the v2 fixture', () => {
  const year = report();
  const crypto = year.groups.find((group) => group.productGroup === 'crypto');
  const securities = year.groups.find((group) => group.productGroup === 'securities');

  it('matches the README sales, the time test, and the crypto totals', () => {
    expect(DEFAULT_TIME_TEST_YEARS).toBe(3);
    expect(DEFAULT_VALUE_TEST_LIMIT_CZK).toBe('100000');
    expect(crypto?.valueTest.limitCzk.equals(decimal('100000'))).toBe(true);
    expect(securities?.valueTest.limitCzk.equals(decimal('100000'))).toBe(true);

    const sales = yearLots(year);
    expect(sales.map((sale) => sale.operationId)).toEqual([
      'coinmate-5403',
      'broker-5416',
      'coinmate-5429',
      'broker-5455',
      'broker-5494',
      'coinmate-5481',
      'coinmate-5507',
      'coinmate-5520',
      'broker-5533',
      'broker-5585',
      'broker-5559',
    ]);

    expect(sales.map((sale) => sale.lots.map((lot) => lot.acquiredOn))).toEqual([
      ['2021-11-20'],
      ['2022-05-06'],
      ['2021-03-11', '2022-04-20'],
      ['2022-09-01'],
      ['2022-11-03'],
      ['2022-06-30'],
      ['2022-06-30'],
      ['2022-04-20', '2023-04-12'],
      ['2022-06-15', '2023-05-10'],
      ['2022-11-03'],
      ['2022-05-06', '2024-09-03'],
    ]);
    expect(sales.map((sale) => sale.lots.map((lot) => lot.quantity))).toEqual([
      ['0.2'],
      ['6'],
      ['0.04', '0.01'],
      ['5000'],
      ['1'],
      ['0.2'],
      ['0.1'],
      ['0.03', '0.01'],
      ['20', '5'],
      ['2'],
      ['4', '2'],
    ]);
    expect(sales.map((sale) => sale.lots.map((lot) => lot.timeTestExempt))).toEqual([
      [true],
      [false],
      [true, false],
      [false],
      [false],
      [false],
      [true],
      [true, false],
      [true, false],
      [false],
      [true, false],
    ]);

    expect(crypto?.totals.proceedsCzk.equals(decimal('234200'))).toBe(true);
    expect(crypto?.totals.gainLossCzk.equals(decimal('109200'))).toBe(true);
    expect(crypto?.valueTest.exempt).toBe(false);
    expect(year.lots.every((lot) => lot.productGroup === 'crypto')).toBe(true);
    expect(year.valueTest.grossProceedsCzk.equals(decimal('234200'))).toBe(true);
  });

  it('keeps AÚV out of the CZK securities gain and reports the QA figures', () => {
    const byId = new Map(salesOf(securities).map((sale) => [sale.operationId, sale]));
    expect(byId.get('broker-5455')?.gain.equals(decimal('850'))).toBe(true);
    expect(byId.get('broker-5494')?.gain.equals(decimal('30'))).toBe(true);
    expect(byId.get('broker-5494')?.proceeds.equals(decimal('10090'))).toBe(true);
    expect(byId.get('broker-5585')?.gain.equals(decimal('-120'))).toBe(true);
    expect(byId.get('broker-5585')?.proceeds.equals(decimal('20000'))).toBe(true);

    const czkSales = salesOf(securities).filter((sale) => sale.quoteCurrency === 'CZK');
    const czkProceeds = czkSales.reduce((total, sale) => total.plus(sale.proceeds), decimal('0'));
    expect(czkProceeds.equals(decimal('37190'))).toBe(true);

    const auv = year.accruedInterest.find((entry) => entry.sourceOperationId === 'broker-5494');
    expect(auv?.includedInGain).toBe(false);
    expect(auv?.confirmation).toBe('pending-tax-advisor');
    expect(auv?.amount.equals(decimal('445.97'))).toBe(true);
    expect(auv?.amountCzk.equals(decimal('445.97'))).toBe(true);

    const apple = quoteGain(securities, 'AAPL');
    const iwda = quoteGain(securities, 'IWDA');
    expect(apple.equals(decimal('834.90'))).toBe(true);
    expect(iwda.equals(decimal('847.50'))).toBe(true);

    const usd2025 = GFR_UNIFIED_RATES.find(
      (entry) => entry.currency === 'USD' && entry.year === 2025,
    );
    const eur2025 = GFR_UNIFIED_RATES.find(
      (entry) => entry.currency === 'EUR' && entry.year === 2025,
    );
    expect(
      byId
        .get('broker-5416')
        ?.proceeds.equals(decimal('1378.50').times(usd2025?.czkPerUnit ?? '0')),
    ).toBe(true);
    expect(
      byId.get('broker-5533')?.proceeds.equals(decimal('2624').times(eur2025?.czkPerUnit ?? '0')),
    ).toBe(true);
    expect(
      securities?.valueTest.grossProceedsCzk.equals(
        czkProceeds.plus(decimal('30106.44')).plus(decimal('32727.24')).plus(decimal('64707.84')),
      ),
    ).toBe(true);
    const appleSix = securities?.lots.find(
      (lot) => lot.asset === 'AAPL' && lot.quantity.equals(decimal('6')),
    );
    const iwdaTwenty = securities?.lots.find(
      (lot) => lot.asset === 'IWDA' && lot.quantity.equals(decimal('20')),
    );
    expect(appleSix?.costBasisCzk.equals(decimal('22494.67'))).toBe(true);
    expect(appleSix?.gainLossCzk.equals(decimal('7611.77'))).toBe(true);
    expect(iwdaTwenty?.costBasisCzk.equals(decimal('34380.54'))).toBe(true);
    expect(iwdaTwenty?.gainLossCzk.equals(decimal('17385.73'))).toBe(true);
    const appleFour = securities?.lots.find(
      (lot) => lot.asset === 'AAPL' && lot.quantity.equals(decimal('4')),
    );
    const appleTwo = securities?.lots.find(
      (lot) => lot.asset === 'AAPL' && lot.quantity.equals(decimal('2')),
    );
    const iwdaFive = securities?.lots.find(
      (lot) => lot.asset === 'IWDA' && lot.quantity.equals(decimal('5')),
    );
    expect(appleFour?.costBasisCzk.equals(decimal('14996.45'))).toBe(true);
    expect(appleFour?.gainLossCzk.equals(decimal('6821.71'))).toBe(true);
    expect(appleTwo?.costBasisCzk.equals(decimal('10257.17'))).toBe(true);
    expect(appleTwo?.gainLossCzk.equals(decimal('651.91'))).toBe(true);
    expect(iwdaFive?.costBasisCzk.equals(decimal('9000.74'))).toBe(true);
    expect(iwdaFive?.gainLossCzk.equals(decimal('3940.83'))).toBe(true);
    expect(securities?.totals.gainLossCzk.equals(decimal('37171.95'))).toBe(true);
    expect(securities?.valueTest.grossProceedsCzk.equals(decimal('164731.52'))).toBe(true);
    const heldAtMostThreeYears = securities?.lots.filter((lot) => !lot.timeTestExempt) ?? [];
    const shortProceeds = heldAtMostThreeYears.reduce(
      (total, lot) => total.plus(lot.proceedsCzk),
      decimal('0'),
    );
    const shortGain = heldAtMostThreeYears.reduce(
      (total, lot) => total.plus(lot.gainLossCzk),
      decimal('0'),
    );
    expect(shortProceeds.equals(decimal('91147.09'))).toBe(true);
    expect(shortGain.equals(decimal('12964.51'))).toBe(true);
    expect(securities?.lots.every((lot) => lot.subtype !== null)).toBe(true);

    const microsoft = year.incomes.filter((income) => income.name === 'Microsoft Corp.');
    const msftGross = microsoft.reduce(
      (total, income) => total.plus(income.grossAmountCzk ?? decimal('0')),
      decimal('0'),
    );
    const msftTax = microsoft.reduce(
      (total, income) => total.plus(income.withholdingTaxCzk ?? decimal('0')),
      decimal('0'),
    );
    const msftNet = microsoft.reduce(
      (total, income) => total.plus(income.netAmountCzk ?? decimal('0')),
      decimal('0'),
    );
    const fund = securities?.lots.find((lot) => lot.asset === 'TFOND');
    expect(fund?.subtype).toBe('fund');
    expect(fund?.timeTestExempt).toBe(false);
    expect(fund?.valueTestExempt).toBe(securities?.valueTest.exempt);
    expect(securities?.valueTest.exempt).toBe(false);

    const redemption = securities?.lots.find((lot) => lot.saleOperationId === 'broker-5585');
    const redemptionWarning = imported.warnings.find(
      (warning) => warning.sourceOperationId === 'broker-5585',
    );
    expect(redemptionWarning?.code).toBe('settlement-date-missing');
    expect(redemption?.timeTestExempt).toBe(false);
    expect(redemption?.holdingPeriod.years).toBe(2);
    expect(redemption?.quantity.equals(decimal('2'))).toBe(true);

    expect(msftGross.equals(decimal('145.02'))).toBe(true);
    expect(msftTax.equals(decimal('21.84'))).toBe(true);
    expect(msftNet.equals(decimal('123.18'))).toBe(true);

    expect(securities?.valueTest.exempt).toBe(false);
    if (!securities || !crypto) throw new Error('missing group');
    expect(securities.valueTest.grossProceedsCzk.equals(crypto.valueTest.grossProceedsCzk)).toBe(
      false,
    );
  });

  it('uses each group limit on its own and rounds only the reported CZK', () => {
    const raised = report(2025, '100000', '10000000');
    expect(raised.groups.find((group) => group.productGroup === 'crypto')?.valueTest.exempt).toBe(
      false,
    );
    expect(
      raised.groups.find((group) => group.productGroup === 'securities')?.valueTest.exempt,
    ).toBe(true);

    const split = buildYearReport(
      importPlusoCsv(
        [
          PLUSO_EXPORT_V2.header.join(','),
          '1,dep,2025-01-01T00:00:00+01:00,Dotace uživatelského konta,CZK,100,0,100,,,,,,,,',
          '2,buy,2025-01-02T00:00:00+01:00,Nákup kryptoměny,CZK,-100,0,0,Krypto,Bitcoin,,,,,,',
          '3,buy,2025-01-02T00:00:00+01:00,Nákup kryptoměny,BTC,3,0,3,Krypto,Bitcoin,,,,,,',
          '4,sell,2025-02-01T00:00:00+01:00,Prodej kryptoměny,BTC,-1,0,2,Krypto,Bitcoin,,,,,,',
          '5,sell,2025-02-01T00:00:00+01:00,Prodej kryptoměny,CZK,10,0,10,Krypto,Bitcoin,,,,,,',
        ].join('\n'),
      ),
      2025,
      cryptoRules(2025, '0'),
    );
    expect(split.lots[0]?.costBasisCzk.equals(decimal('33.33'))).toBe(true);
    expect(split.lots[0]?.proceedsCzk.equals(decimal('10.00'))).toBe(true);
    const full = computeFifo(
      importPlusoCsv(
        [
          PLUSO_EXPORT_V2.header.join(','),
          '1,dep,2025-01-01T00:00:00+01:00,Dotace uživatelského konta,CZK,100,0,100,,,,,,,,',
          '2,buy,2025-01-02T00:00:00+01:00,Nákup kryptoměny,CZK,-100,0,0,Krypto,Bitcoin,,,,,,',
          '3,buy,2025-01-02T00:00:00+01:00,Nákup kryptoměny,BTC,3,0,3,Krypto,Bitcoin,,,,,,',
          '4,sell,2025-02-01T00:00:00+01:00,Prodej kryptoměny,BTC,-1,0,2,Krypto,Bitcoin,,,,,,',
          '5,sell,2025-02-01T00:00:00+01:00,Prodej kryptoměny,CZK,10,0,10,Krypto,Bitcoin,,,,,,',
        ].join('\n'),
      ).trades,
    );
    expect(full.rows[0]?.costBasisCzk.equals(decimal('100').div('3'))).toBe(true);
  });

  it('can ignore a separate securities fee column until a group asks to add it', () => {
    const text = [
      PLUSO_EXPORT_V2.header.join(','),
      '1,dep,2025-01-01T00:00:00+01:00,Dotace uživatelského konta,CZK,1000,0,1000,,,,,,,,',
      '2,buy,2025-01-02T00:00:00+01:00,Nákup dluhopisu,CZK,-100,-10,890,Dluhopis,Bond,CZ0000000001,100,CZ,2025-01-04,,',
      '3,buy,2025-01-02T00:00:00+01:00,Nákup dluhopisu,BOND,1,0,1,Dluhopis,Bond,CZ0000000001,100,CZ,2025-01-04,,',
      '4,sell,2025-06-01T00:00:00+02:00,Prodej dluhopisu,BOND,-1,0,0,Dluhopis,Bond,CZ0000000001,100,CZ,2025-06-03,,',
      '5,sell,2025-06-01T00:00:00+02:00,Prodej dluhopisu,CZK,150,-5,1035,Dluhopis,Bond,CZ0000000001,100,CZ,2025-06-03,,',
    ].join('\n');
    const parsed = importPlusoCsv(text);
    const rules = { ...cryptoRules(2025, '0'), productGroup: 'securities' as const };
    const included = buildYearReport(parsed, 2025, rules);
    expect(included.lots[0]?.costBasisCzk.equals(decimal('100'))).toBe(true);
    expect(included.lots[0]?.proceedsCzk.equals(decimal('150'))).toBe(true);
    expect(included.feeTreatment).toBe('included-in-price');

    const adjusted = buildYearReport(parsed, 2025, rules, {
      feeTreatmentByGroup: { securities: 'add-to-cost-deduct-from-proceeds' },
    });
    expect(adjusted.lots[0]?.costBasisCzk.equals(decimal('110'))).toBe(true);
    expect(adjusted.lots[0]?.proceedsCzk.equals(decimal('145'))).toBe(true);
    expect(adjusted.feeTreatment).toBe('add-to-cost-deduct-from-proceeds');
  });
});

describe('settlement date versus trade date', () => {
  it('is not exempt when the buy settled two days after a trade date that would pass', () => {
    const text = v2([
      row(
        '1',
        'dep',
        '2022-01-01T09:00:00+01:00',
        'Dotace uživatelského konta',
        'CZK',
        '1000',
        '0',
        '1000',
      ),
      settled(
        '2',
        'buy',
        '2022-01-01T10:00:00+01:00',
        'Nákup akcie',
        'CZK',
        '-100',
        '900',
        '2022-01-03',
      ),
      settled(
        '3',
        'buy',
        '2022-01-01T10:00:00+01:00',
        'Nákup akcie',
        'ONE',
        '1',
        '1',
        '2022-01-03',
      ),
      settled(
        '4',
        'sell',
        '2025-01-02T10:00:00+01:00',
        'Prodej akcie',
        'ONE',
        '-1',
        '0',
        '2025-01-02',
      ),
      settled(
        '5',
        'sell',
        '2025-01-02T10:00:00+01:00',
        'Prodej akcie',
        'CZK',
        '150',
        '1050',
        '2025-01-02',
      ),
    ]);
    const parsed = importPlusoCsv(text);
    const byTrade = holdingExceedsYears(
      holdingPeriodOf('2022-01-01T10:00:00+01:00', '2025-01-02T10:00:00+01:00'),
      3,
    );
    const bySettlement = holdingExceedsYears(
      holdingPeriodOf('2022-01-03T12:00:00Z', '2025-01-02T12:00:00Z'),
      3,
    );
    expect(byTrade).toBe(true);
    expect(bySettlement).toBe(false);
    const year = buildYearReport(parsed, 2025, {
      ...cryptoRules(2025, '0'),
      productGroup: 'securities',
    });
    expect(year.lots[0]?.timeTestExempt).toBe(false);
    const fifo = computeFifo(parsed.trades);
    expect(fifo.rows[0]?.holdingPeriod).toEqual(year.lots[0]?.holdingPeriod);
    expect(fifo.rows[0] ? holdingExceedsYears(fifo.rows[0].holdingPeriod, 3) : true).toBe(false);
    expect(parsed.warnings.some((warning) => warning.code === 'settlement-date-missing')).toBe(
      false,
    );
  });
});

describe('tax year selection', () => {
  it('lists 2025 and 2026 and opens the latest completed year', () => {
    expect(availableTaxYears(imported, 2025)).toEqual([2025, 2026]);
    const years = availableTaxYears(imported, 2025);
    expect(defaultTaxYear(years, new Date('2026-11-04T12:00:00Z'))).toBe(2025);
    expect(defaultTaxYear([2026], new Date('2026-11-04T12:00:00Z'))).toBe(2026);
    expect(defaultTaxYear([2024], new Date('2026-11-04T12:00:00Z'))).toBe(2024);
    const listed = [2024, 2025, 2026];
    expect(defaultTaxYear(listed, new Date('2025-12-31T23:30:00+01:00'))).toBe(2024);
    expect(defaultTaxYear(listed, new Date('2026-01-01T00:30:00+01:00'))).toBe(2025);

    const year2025 = report(2025);
    expect(year2025.lots.some((lot) => lot.saleOperationId === 'coinmate-5637')).toBe(false);
    expect(year2025.incomes.some((income) => income.taxYear === 2026)).toBe(false);
    expect(year2025.movements.some((movement) => movement.sourceOperationId === 'bank-5624')).toBe(
      true,
    );
    expect(catchError(() => report(2026))).toBeInstanceOf(MissingFxRateError);
    expect(
      computeFifo(imported.trades).rows.some((row) => row.saleOperationId === 'coinmate-5637'),
    ).toBe(true);

    const january = imported.trades.find((trade) => trade.sourceOperationId === 'coinmate-5403');
    expect(january?.taxYear).toBe(2025);
    expect(january?.bookedAt).toBe('2025-01-01T00:20:00+01:00');
  });
});

describe('instrument queues and a missing trade rate', () => {
  it('keeps two ISINs with the same asset code in separate FIFO queues', () => {
    const text = v2([
      row(
        '1',
        'dep',
        '2025-01-01T10:00:00+01:00',
        'Dotace uživatelského konta',
        'CZK',
        '1000',
        '0',
        '1000',
      ),
      row(
        '2',
        'buy-a',
        '2025-01-02T10:00:00+01:00',
        'Nákup akcie',
        'CZK',
        '-100',
        '0',
        '900',
        'Akcie',
        'A',
        'CZ0000000001',
      ),
      row(
        '3',
        'buy-a',
        '2025-01-02T10:00:00+01:00',
        'Nákup akcie',
        'DUP',
        '1',
        '0',
        '1',
        'Akcie',
        'A',
        'CZ0000000001',
      ),
      row(
        '4',
        'buy-b',
        '2025-01-03T10:00:00+01:00',
        'Nákup akcie',
        'CZK',
        '-200',
        '0',
        '700',
        'Akcie',
        'B',
        'CZ0000000002',
      ),
      row(
        '5',
        'buy-b',
        '2025-01-03T10:00:00+01:00',
        'Nákup akcie',
        'DUP',
        '1',
        '0',
        '2',
        'Akcie',
        'B',
        'CZ0000000002',
      ),
      row(
        '6',
        'sell-b',
        '2025-02-01T10:00:00+01:00',
        'Prodej akcie',
        'DUP',
        '-1',
        '0',
        '1',
        'Akcie',
        'B',
        'CZ0000000002',
      ),
      row(
        '7',
        'sell-b',
        '2025-02-01T10:00:00+01:00',
        'Prodej akcie',
        'CZK',
        '250',
        '0',
        '950',
        'Akcie',
        'B',
        'CZ0000000002',
      ),
    ]);
    const fifo = computeFifo(importPlusoCsv(text).trades);
    expect(fifo.rows.map((lot) => lot.lotOperationId)).toEqual(['buy-b']);
    expect(fifo.openLots.map((lot) => lot.sourceOperationId)).toEqual(['buy-a']);
  });

  it('imports a 2026 USD trade without a rate and still calculates 2025', () => {
    const text = v2([
      row(
        '1',
        'dep',
        '2025-01-01T10:00:00+01:00',
        'Dotace uživatelského konta',
        'CZK',
        '100',
        '0',
        '100',
      ),
      row(
        '2',
        'buy',
        '2025-02-01T10:00:00+01:00',
        'Nákup kryptoměny',
        'CZK',
        '-40',
        '0',
        '60',
        'Krypto',
        'Bitcoin',
      ),
      row(
        '3',
        'buy',
        '2025-02-01T10:00:00+01:00',
        'Nákup kryptoměny',
        'BTC',
        '1',
        '0',
        '1',
        'Krypto',
        'Bitcoin',
      ),
      row(
        '4',
        'sell',
        '2025-03-01T10:00:00+01:00',
        'Prodej kryptoměny',
        'BTC',
        '-1',
        '0',
        '0',
        'Krypto',
        'Bitcoin',
      ),
      row(
        '5',
        'sell',
        '2025-03-01T10:00:00+01:00',
        'Prodej kryptoměny',
        'CZK',
        '50',
        '0',
        '110',
        'Krypto',
        'Bitcoin',
      ),
      row(
        '6',
        'usd',
        '2026-01-15T10:00:00+01:00',
        'Nákup akcie',
        'USD',
        '-10',
        '0',
        '-10',
        'Akcie',
        'Later',
        'US0000000001',
      ),
      row(
        '7',
        'usd',
        '2026-01-15T10:00:00+01:00',
        'Nákup akcie',
        'LATER',
        '1',
        '0',
        '1',
        'Akcie',
        'Later',
        'US0000000001',
      ),
    ]);
    const parsed = importPlusoCsv(text);
    expect(
      parsed.warnings.some(
        (warning) => warning.code === 'fx-rate-missing' && warning.sourceOperationId === 'usd',
      ),
    ).toBe(true);
    expect(parsed.trades.find((trade) => trade.sourceOperationId === 'usd')?.czkAmount).toBeNull();
    const year = buildYearReport(parsed, 2025, cryptoRules(2025, '0'));
    expect(year.lots[0]?.proceedsCzk.equals(decimal('50'))).toBe(true);
    expect(
      catchError(() =>
        buildYearReport(parsed, 2026, { ...cryptoRules(2026), productGroup: 'securities' }),
      ),
    ).toBeInstanceOf(MissingFxRateError);
  });
});

function settled(
  id: string,
  operationId: string,
  bookedAt: string,
  type: string,
  currency: string,
  amount: string,
  balance: string,
  settlement: string,
): string {
  return [
    id,
    operationId,
    bookedAt,
    type,
    currency,
    amount,
    '0',
    balance,
    'Akcie',
    'One',
    'CZ0000000099',
    '',
    'CZ',
    settlement,
    '',
    '',
  ].join(',');
}

function v2(lines: readonly string[]): string {
  return [PLUSO_EXPORT_V2.header.join(','), ...lines].join('\n');
}

function row(
  id: string,
  operationId: string,
  bookedAt: string,
  type: string,
  currency: string,
  amount: string,
  fee: string,
  balance: string,
  group = '',
  name = '',
  isin = '',
): string {
  return [
    id,
    operationId,
    bookedAt,
    type,
    currency,
    amount,
    fee,
    balance,
    group,
    name,
    isin,
    '',
    '',
    '',
    '',
    '',
  ].join(',');
}

function yearLots(year: YearReport) {
  const lots = year.groups
    .flatMap((group) => group.lots)
    .slice()
    .sort((left, right) => (left.soldAt < right.soldAt ? -1 : left.soldAt > right.soldAt ? 1 : 0));
  const ids: string[] = [];
  for (const lot of lots) {
    if (!ids.includes(lot.saleOperationId)) ids.push(lot.saleOperationId);
  }
  return ids.map((operationId) => ({
    operationId,
    lots: lots
      .filter((lot) => lot.saleOperationId === operationId)
      .map((lot) => ({
        acquiredOn: lot.acquiredAt.slice(0, 10),
        quantity: lot.quantity.toString(),
        timeTestExempt: lot.timeTestExempt,
      })),
  }));
}

function salesOf(group: YearReport['groups'][number] | undefined) {
  if (!group) throw new Error('missing group');
  const ids = [...new Set(group.lots.map((lot) => lot.saleOperationId))];
  return ids.map((operationId) => {
    const lots = group.lots.filter((lot) => lot.saleOperationId === operationId);
    const trade = group.trades.find((item) => item.sourceOperationId === operationId);
    const proceeds = lots.reduce((total, lot) => total.plus(lot.proceedsCzk), decimal('0'));
    const gain = lots.reduce((total, lot) => total.plus(lot.gainLossCzk), decimal('0'));
    return { operationId, proceeds, gain, quoteCurrency: trade?.quoteCurrency ?? '' };
  });
}

function quoteGain(group: YearReport['groups'][number] | undefined, asset: string) {
  if (!group) throw new Error('missing group');
  return group.lots
    .filter((lot) => lot.asset === asset)
    .reduce((total, lot) => total.plus(lot.gainLossQuote), decimal('0'));
}
