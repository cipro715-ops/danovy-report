import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FEE_TREATMENT,
  InsufficientHoldingsError,
  buildYearReport,
  computeFifo,
  decimal,
  importPlusoCsv,
} from '../src/index.js';
import { catchError, cryptoRules, historyCsv } from './helpers.js';

describe('computeFifo', () => {
  it('consumes older lots first, including a partial lot left open across years', () => {
    const imported = importPlusoCsv(
      historyCsv([
        leg('1', 'buy-2022', '2022-01-10T10:00:00+01:00', 'Nákup kryptoměny', 'CZK', '-100'),
        leg('2', 'buy-2022', '2022-01-10T10:00:00+01:00', 'Nákup kryptoměny', 'BTC', '2'),
        leg('3', 'buy-2024', '2024-06-01T10:00:00+02:00', 'Nákup kryptoměny', 'CZK', '-300'),
        leg('4', 'buy-2024', '2024-06-01T10:00:00+02:00', 'Nákup kryptoměny', 'BTC', '2'),
        leg('5', 'sell-2025', '2025-05-01T10:00:00+02:00', 'Prodej kryptoměny', 'BTC', '-3'),
        leg('6', 'sell-2025', '2025-05-01T10:00:00+02:00', 'Prodej kryptoměny', 'CZK', '900'),
      ]),
    );

    const fifo = computeFifo(imported.trades);
    expect(fifo.rows).toHaveLength(2);

    const older = fifo.rows[0];
    const newer = fifo.rows[1];
    expect(older?.lotOperationId).toBe('buy-2022');
    expect(older?.acquiredAt).toBe('2022-01-10T10:00:00+01:00');
    expect(older?.quantity.equals(decimal('2'))).toBe(true);
    expect(older?.costBasisCzk.equals(decimal('100'))).toBe(true);
    expect(older?.proceedsCzk.equals(decimal('600'))).toBe(true);
    expect(older?.gainLossCzk.equals(decimal('500'))).toBe(true);

    expect(newer?.lotOperationId).toBe('buy-2024');
    expect(newer?.quantity.equals(decimal('1'))).toBe(true);
    expect(newer?.costBasisCzk.equals(decimal('150'))).toBe(true);
    expect(newer?.proceedsCzk.equals(decimal('300'))).toBe(true);
    expect(newer?.gainLossCzk.equals(decimal('150'))).toBe(true);

    expect(fifo.openLots).toHaveLength(1);
    expect(fifo.openLots[0]?.sourceOperationId).toBe('buy-2024');
    expect(fifo.openLots[0]?.quantity.equals(decimal('1'))).toBe(true);
    expect(fifo.openLots[0]?.costBasisCzk.equals(decimal('150'))).toBe(true);
  });

  it('keeps the remainder of a partially consumed lot so the parts sum to the original cost', () => {
    const imported = importPlusoCsv(
      historyCsv([
        leg('1', 'buy', '2025-01-01T00:00:00+01:00', 'Nákup kryptoměny', 'CZK', '-100'),
        leg('2', 'buy', '2025-01-01T00:00:00+01:00', 'Nákup kryptoměny', 'BTC', '3'),
        leg('3', 'sell', '2025-02-01T00:00:00+01:00', 'Prodej kryptoměny', 'BTC', '-1'),
        leg('4', 'sell', '2025-02-01T00:00:00+01:00', 'Prodej kryptoměny', 'CZK', '10'),
      ]),
    );
    const fifo = computeFifo(imported.trades);
    const row = fifo.rows[0];
    const open = fifo.openLots[0];
    expect(row?.costBasisCzk.equals(decimal('100').div('3'))).toBe(true);
    expect(row?.proceedsCzk.equals(decimal('10'))).toBe(true);
    expect(open?.quantity.equals(decimal('2'))).toBe(true);
    expect(row && open && row.costBasisCzk.plus(open.costBasisCzk).equals(decimal('100'))).toBe(
      true,
    );
  });

  it('does not let a sale of one asset consume another asset', () => {
    const imported = importPlusoCsv(
      historyCsv([
        leg('1', 'btc', '2025-01-01T00:00:00+01:00', 'Nákup kryptoměny', 'CZK', '-10'),
        leg('2', 'btc', '2025-01-01T00:00:00+01:00', 'Nákup kryptoměny', 'BTC', '1'),
        leg('3', 'eth', '2025-01-02T00:00:00+01:00', 'Nákup kryptoměny', 'CZK', '-20'),
        leg('4', 'eth', '2025-01-02T00:00:00+01:00', 'Nákup kryptoměny', 'ETH', '1'),
        leg('5', 'sell-eth', '2025-03-01T00:00:00+01:00', 'Prodej kryptoměny', 'ETH', '-1'),
        leg('6', 'sell-eth', '2025-03-01T00:00:00+01:00', 'Prodej kryptoměny', 'CZK', '30'),
      ]),
    );
    const fifo = computeFifo(imported.trades);
    expect(fifo.rows).toHaveLength(1);
    expect(fifo.rows[0]?.asset).toBe('ETH');
    expect(fifo.rows[0]?.costBasisCzk.equals(decimal('20'))).toBe(true);
    expect(fifo.openLots.map((lot) => lot.asset)).toEqual(['BTC']);
    expect(fifo.openLots[0]?.costBasisCzk.equals(decimal('10'))).toBe(true);
  });

  it('rejects a sale that is larger than the open lots and does not invent a zero cost', () => {
    const imported = importPlusoCsv(
      historyCsv([
        leg('1', 'buy', '2025-01-01T00:00:00+01:00', 'Nákup kryptoměny', 'CZK', '-10'),
        leg('2', 'buy', '2025-01-01T00:00:00+01:00', 'Nákup kryptoměny', 'BTC', '1'),
        leg('3', 'sell', '2025-02-01T00:00:00+01:00', 'Prodej kryptoměny', 'BTC', '-2'),
        leg('4', 'sell', '2025-02-01T00:00:00+01:00', 'Prodej kryptoměny', 'CZK', '20'),
      ]),
    );
    const error = catchError(() => computeFifo(imported.trades));
    expect(error).toBeInstanceOf(InsufficientHoldingsError);
    if (!(error instanceof InsufficientHoldingsError)) {
      throw error;
    }
    expect(error.asset).toBe('BTC');
    expect(error.saleOperationId).toBe('sell');
    expect(error.requested.equals(decimal('2'))).toBe(true);
    expect(error.available.equals(decimal('1'))).toBe(true);
    expect(error.message).toContain('zero cost');
  });

  it('rejects a sale when the account has no prior buy of that asset', () => {
    const imported = importPlusoCsv(
      historyCsv([
        leg('1', 'sell', '2025-05-01T10:00:00+02:00', 'Prodej kryptoměny', 'BTC', '-1'),
        leg('2', 'sell', '2025-05-01T10:00:00+02:00', 'Prodej kryptoměny', 'CZK', '100'),
      ]),
    );
    const error = catchError(() => computeFifo(imported.trades));
    expect(error).toBeInstanceOf(InsufficientHoldingsError);
    if (!(error instanceof InsufficientHoldingsError)) {
      throw error;
    }
    expect(error.available.isZero()).toBe(true);
    expect(error.requested.equals(decimal('1'))).toBe(true);
  });
});

describe('fee treatment', () => {
  const imported = importPlusoCsv(
    historyCsv([
      leg('1', 'buy', '2025-03-01T10:00:00+01:00', 'Nákup kryptoměny', 'CZK', '-1000', '-10'),
      leg('2', 'buy', '2025-03-01T10:00:01+01:00', 'Nákup kryptoměny', 'BTC', '1'),
      leg('3', 'sell', '2025-04-01T10:00:00+02:00', 'Prodej kryptoměny', 'BTC', '-1'),
      leg('4', 'sell', '2025-04-01T10:00:00+02:00', 'Prodej kryptoměny', 'CZK', '1500', '-15'),
    ]),
  );

  it('does not add a fee that is already included in the price', () => {
    expect(DEFAULT_FEE_TREATMENT).toBe('included-in-price');
    expect(imported.trades[0]?.fee.equals(decimal('10'))).toBe(true);
    expect(imported.trades[0]?.feeCurrency).toBe('CZK');
    expect(imported.trades[1]?.fee.equals(decimal('15'))).toBe(true);

    const fifo = computeFifo(imported.trades);
    expect(fifo.feeTreatment).toBe('included-in-price');
    expect(fifo.rows[0]?.costBasisCzk.equals(decimal('1000'))).toBe(true);
    expect(fifo.rows[0]?.proceedsCzk.equals(decimal('1500'))).toBe(true);
    expect(fifo.rows[0]?.gainLossCzk.equals(decimal('500'))).toBe(true);

    const report = buildYearReport(imported, 2025, cryptoRules(2025));
    expect(report.feeTreatment).toBe('included-in-price');
    expect(report.lots[0]?.costBasisCzk.equals(decimal('1000'))).toBe(true);
    expect(report.lots[0]?.proceedsCzk.equals(decimal('1500'))).toBe(true);
    expect(report.totals.gainLossCzk.equals(decimal('500'))).toBe(true);
    expect(report.trades.find((trade) => trade.side === 'buy')?.fee.equals(decimal('10'))).toBe(
      true,
    );
  });

  it('keeps the explicit adjustment mode available, but not as the default', () => {
    const adjusted = computeFifo(imported.trades, {
      feeTreatment: 'add-to-cost-deduct-from-proceeds',
    });
    expect(adjusted.rows[0]?.costBasisCzk.equals(decimal('1010'))).toBe(true);
    expect(adjusted.rows[0]?.proceedsCzk.equals(decimal('1485'))).toBe(true);
    expect(adjusted.rows[0]?.gainLossCzk.equals(decimal('475'))).toBe(true);
  });
});

function leg(
  id: string,
  operationId: string,
  bookedAt: string,
  type: string,
  currency: string,
  amount: string,
  fee?: string,
) {
  return {
    id,
    operationId,
    bookedAt,
    type,
    currency,
    amount,
    ...(fee === undefined ? {} : { fee }),
  };
}
