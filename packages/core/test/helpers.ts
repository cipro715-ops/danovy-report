import { decimal, SOURCE_FORMATS, type TaxYearRules } from '../src/index.js';

const format = SOURCE_FORMATS[0];
if (!format) {
  throw new Error('The Pluso format registry is empty.');
}

export const HEADER = format.header.join(',');

export interface CsvLeg {
  readonly id: string;
  readonly operationId: string;
  readonly bookedAt: string;
  readonly type: string;
  readonly currency: string;
  readonly amount: string;
  readonly fee?: string;
}

/** Build a full-history CSV whose balance column matches amount + fee per currency. */
export function historyCsv(legs: readonly CsvLeg[]): string {
  const balances = new Map<string, ReturnType<typeof decimal>>();
  const lines = legs.map((leg) => {
    const fee = leg.fee ?? '0';
    const previous = balances.get(leg.currency) ?? decimal('0');
    const next = previous.plus(decimal(leg.amount)).plus(decimal(fee));
    balances.set(leg.currency, next);
    return [
      leg.id,
      leg.operationId,
      leg.bookedAt,
      leg.type,
      leg.currency,
      leg.amount,
      fee,
      next.toFixed(),
    ].join(',');
  });
  return [HEADER, ...lines].join('\n');
}

export function cryptoRules(year: number, limit = '100000', timeTestYears = 3): TaxYearRules {
  return {
    taxYear: year,
    productGroup: 'crypto',
    timeTestYears,
    valueTestLimitCzk: decimal(limit),
    effectiveFromYear: year,
  };
}

export function catchError(run: () => void): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error('Expected the function to throw.');
}
