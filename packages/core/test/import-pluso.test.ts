import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Decimal } from 'decimal.js';
import {
  BalanceMismatchError,
  computeFifo,
  DuplicateIdError,
  importPlusoCsv,
  InvalidDateError,
  NonZeroStartError,
  TradeLegsError,
  UnknownFormatError,
  UnknownTypeError,
  decimal,
} from '../src/index.js';
import { HEADER, catchError, historyCsv } from './helpers.js';

const fixture = readFileSync(new URL('./fixtures/pluso-export-vzor.csv', import.meta.url), 'utf8');

function stringsOf(value: unknown, found: string[] = []): string[] {
  if (typeof value === 'string') {
    found.push(value);
  } else if (value instanceof Decimal) {
    found.push(value.toString());
  } else if (Array.isArray(value)) {
    for (const item of value) {
      stringsOf(item, found);
    }
  } else if (value && typeof value === 'object') {
    for (const nested of Object.values(value)) {
      stringsOf(nested, found);
    }
  }
  return found;
}

describe('importPlusoCsv', () => {
  it('parses the fixture, merges trade legs and accepts the running balance', () => {
    const first = importPlusoCsv(fixture);
    const second = importPlusoCsv(fixture);
    expect(second.formatId).toBe(first.formatId);

    expect(first.formatId).toBe('pluso-export-v1');
    expect(first.trades.map((trade) => trade.sourceOperationId)).toEqual([
      'coinmate-108',
      'coinmate-18829',
      'coinmate-102511',
      'coinmate-166630',
      'coinmate-167215',
    ]);

    const firstBuy = first.trades[0];
    expect(firstBuy?.side).toBe('buy');
    expect(firstBuy?.asset).toBe('BTC');
    expect(firstBuy?.quantity.equals(decimal('0.00008087'))).toBe(true);
    expect(firstBuy?.czkAmount?.equals(decimal('100'))).toBe(true);
    expect(firstBuy?.fee.isZero()).toBe(true);
    expect(firstBuy?.unitPriceCzk?.equals(decimal('100').div('0.00008087'))).toBe(true);
    expect(firstBuy?.taxYear).toBe(2024);

    expect(first.trades[1]?.czkAmount?.equals(decimal('98.40'))).toBe(true);
    expect(first.trades[1]?.quantity.equals(decimal('0.00006194'))).toBe(true);
    expect(first.trades[2]?.side).toBe('sell');
    expect(first.trades[2]?.quantity.equals(decimal('0.00006933'))).toBe(true);
    expect(first.trades[2]?.czkAmount?.equals(decimal('100'))).toBe(true);
    expect(first.trades[3]?.quantity.equals(decimal('0.00243660'))).toBe(true);
    expect(first.trades[3]?.czkAmount?.equals(decimal('5000'))).toBe(true);
    expect(first.trades[4]?.quantity.equals(decimal('0.00251008'))).toBe(true);
    expect(first.trades[4]?.czkAmount?.equals(decimal('5149.53'))).toBe(true);

    expect(first.movements).toHaveLength(15);
    expect(first.movements.filter((movement) => movement.kind === 'deposit')).toHaveLength(7);
    expect(first.movements.filter((movement) => movement.kind === 'withdrawal')).toHaveLength(6);

    const sent = first.movements.find((movement) => movement.sourceOperationId === 'P2P-44');
    const received = first.movements.find((movement) => movement.sourceOperationId === 'P2P-45');
    expect(sent?.kind).toBe('p2p-out');
    expect(sent?.description).toBe('Převod uživateli');
    expect(sent?.amount.equals(decimal('-60'))).toBe(true);
    expect(sent?.fee.equals(decimal('-0.60'))).toBe(true);
    expect(received?.kind).toBe('p2p-in');
    expect(received?.description).toBe('Převod od uživatele');

    const rendered = stringsOf(first).join('\n');
    expect(rendered).not.toContain('420000000000');
    expect(rendered).not.toContain('+420');
    expect(rendered).not.toContain('Pr\u011bvod');

    const fifo = computeFifo(first.trades);
    expect(fifo.rows).toHaveLength(4);
    expect(fifo.openLots).toHaveLength(0);
    expect(
      fifo.rows[0]?.costBasisCzk.equals(decimal('100').times('0.00006933').div('0.00008087')),
    ).toBe(true);
  });

  it('accepts the known transfer typos and drops the phone from the description', () => {
    const fixtureTypo = 'Pr\u011bvod od u\u017eivatele +420111111111';
    const otherTypo = 'P\u0159\u011bvod od u\u017eivatele +420222222222';
    const result = importPlusoCsv(
      historyCsv([
        {
          id: '1',
          operationId: 'in-1',
          bookedAt: '2025-01-02T10:00:00+01:00',
          type: fixtureTypo,
          currency: 'CZK',
          amount: '10',
        },
        {
          id: '2',
          operationId: 'in-2',
          bookedAt: '2025-01-02T11:00:00+01:00',
          type: otherTypo,
          currency: 'CZK',
          amount: '5',
        },
      ]),
    );

    expect(result.movements.map((movement) => movement.description)).toEqual([
      'Převod od uživatele',
      'Převod od uživatele',
    ]);
    expect(stringsOf(result).join('\n')).not.toContain('420111111111');
    expect(stringsOf(result).join('\n')).not.toContain('420222222222');
  });

  it('uses the caller type-mapping table for a future fixed code', () => {
    const text = historyCsv([
      {
        id: '1',
        operationId: 'op',
        bookedAt: '2025-03-01T10:00:00+01:00',
        type: 'CRYPTO_BUY',
        currency: 'CZK',
        amount: '-5',
      },
      {
        id: '2',
        operationId: 'op',
        bookedAt: '2025-03-01T10:00:01+01:00',
        type: 'CRYPTO_BUY',
        currency: 'BTC',
        amount: '1',
      },
    ]);

    expect(
      importPlusoCsv(text, {
        typeMapping: [{ pattern: 'CRYPTO_BUY', match: 'exact', kind: 'crypto-buy' }],
      }).trades[0]?.side,
    ).toBe('buy');

    const error = catchError(() => importPlusoCsv(text));
    expect(error).toBeInstanceOf(UnknownTypeError);
    if (!(error instanceof UnknownTypeError)) {
      throw error;
    }
    expect(error.rowNumber).toBe(2);
    expect(error.type).toBe('CRYPTO_BUY');
  });

  it('names missing and extra columns when the header is unknown', () => {
    const error = catchError(() =>
      importPlusoCsv('ID,ID obchodu,Datum,Typ,Měna,Částka,Poplatek,Zůstatek,Poznámka\n'),
    );
    expect(error).toBeInstanceOf(UnknownFormatError);
    if (!(error instanceof UnknownFormatError)) {
      throw error;
    }
    expect(error.missingColumns).toEqual(['Typ transakce']);
    expect(error.extraColumns).toEqual(['Typ', 'Poznámka']);
    expect(error.orderMismatch).toBe(false);
    expect(error.message).toContain('Typ transakce');
    expect(error.message).toContain('Poznámka');
  });

  it('rejects a known header whose columns are in a different order', () => {
    const error = catchError(() =>
      importPlusoCsv('ID obchodu,ID,Datum,Typ transakce,Měna,Částka,Poplatek,Zůstatek\n'),
    );
    expect(error).toBeInstanceOf(UnknownFormatError);
    if (!(error instanceof UnknownFormatError)) {
      throw error;
    }
    expect(error.missingColumns).toEqual([]);
    expect(error.extraColumns).toEqual([]);
    expect(error.orderMismatch).toBe(true);
  });

  it('reports an unknown transaction type with its row number and masks a phone', () => {
    const error = catchError(() =>
      importPlusoCsv(`${HEADER}\n1,op,2025-01-02T00:00:00+01:00,Dar +420111222333,CZK,10,0,10\n`),
    );
    expect(error).toBeInstanceOf(UnknownTypeError);
    if (!(error instanceof UnknownTypeError)) {
      throw error;
    }
    expect(error.rowNumber).toBe(2);
    expect(error.type).not.toContain('420111222333');
    expect(error.message).not.toContain('420111222333');
    expect(error.message).toContain('row 2');
  });

  it('reports a broken running balance with the currency, row, expected and actual amounts', () => {
    const error = catchError(() =>
      importPlusoCsv(
        `${HEADER}
1,d1,2025-01-01T00:00:00+01:00,Dotace uživatelského konta,CZK,100,0,100
2,d2,2025-01-02T00:00:00+01:00,Dotace uživatelského konta,CZK,50,0,100
`,
      ),
    );
    expect(error).toBeInstanceOf(BalanceMismatchError);
    if (!(error instanceof BalanceMismatchError)) {
      throw error;
    }
    expect(error.currency).toBe('CZK');
    expect(error.rowNumber).toBe(3);
    expect(error.expected.equals(decimal('150'))).toBe(true);
    expect(error.actual.equals(decimal('100'))).toBe(true);
  });

  it('rejects a history whose first balance does not start from zero', () => {
    const error = catchError(() =>
      importPlusoCsv(
        `${HEADER}\n1,d1,2025-01-01T00:00:00+01:00,Dotace uživatelského konta,CZK,100,0,500\n`,
      ),
    );
    expect(error).toBeInstanceOf(NonZeroStartError);
    if (!(error instanceof NonZeroStartError)) {
      throw error;
    }
    expect(error.currency).toBe('CZK');
    expect(error.rowNumber).toBe(2);
    expect(error.expected.equals(decimal('100'))).toBe(true);
    expect(error.actual.equals(decimal('500'))).toBe(true);
    expect(error.message).toContain('full history');
  });

  it('rejects a duplicate row id', () => {
    const error = catchError(() =>
      importPlusoCsv(
        `${HEADER}
1,d1,2025-01-01T00:00:00+01:00,Dotace uživatelského konta,CZK,100,0,100
1,d2,2025-01-02T00:00:00+01:00,Dotace uživatelského konta,CZK,50,0,150
`,
      ),
    );
    expect(error).toBeInstanceOf(DuplicateIdError);
    if (!(error instanceof DuplicateIdError)) {
      throw error;
    }
    expect(error.id).toBe('1');
    expect(error.rowNumber).toBe(3);
    expect(error.firstRowNumber).toBe(2);
  });

  it('rejects a trade that does not have both legs', () => {
    const error = catchError(() =>
      importPlusoCsv(
        historyCsv([
          {
            id: '1',
            operationId: 'only-czk',
            bookedAt: '2025-01-01T00:00:00+01:00',
            type: 'Nákup kryptoměny',
            currency: 'CZK',
            amount: '-100',
          },
        ]),
      ),
    );
    expect(error).toBeInstanceOf(TradeLegsError);
    if (!(error instanceof TradeLegsError)) {
      throw error;
    }
    expect(error.sourceOperationId).toBe('only-czk');
    expect(error.rowNumbers).toEqual([2]);
  });

  it('rejects a timestamp without a timezone offset', () => {
    const error = catchError(() =>
      importPlusoCsv(
        `${HEADER}\n1,d1,2025-01-01T00:00:00,Dotace uživatelského konta,CZK,10,0,10\n`,
      ),
    );
    expect(error).toBeInstanceOf(InvalidDateError);
    if (!(error instanceof InvalidDateError)) {
      throw error;
    }
    expect(error.rowNumber).toBe(2);
  });
});
