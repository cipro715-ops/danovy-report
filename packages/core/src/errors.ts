import type { Decimal } from './money.js';

/**
 * Base type for every failure the calculation core reports.
 * Fields on the subclass carry the structured detail; `message` is the same
 * information in one sentence.
 */
export abstract class CoreError extends Error {
  abstract readonly code: string;

  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class UnknownFormatError extends CoreError {
  override readonly code = 'unknown-format' as const;

  constructor(
    readonly actualColumns: readonly string[],
    readonly missingColumns: readonly string[],
    readonly extraColumns: readonly string[],
    /** Column names match a known format, but not in that order. */
    readonly orderMismatch: boolean,
  ) {
    super(unknownFormatMessage(missingColumns, extraColumns, orderMismatch));
  }
}

function unknownFormatMessage(
  missing: readonly string[],
  extra: readonly string[],
  orderMismatch: boolean,
): string {
  const parts = ['Unknown CSV format.'];
  if (missing.length > 0) {
    parts.push(`Missing columns: ${missing.join(', ')}.`);
  }
  if (extra.length > 0) {
    parts.push(`Extra columns: ${extra.join(', ')}.`);
  }
  if (orderMismatch) {
    parts.push('Columns match a known format but are in a different order.');
  }
  if (missing.length === 0 && extra.length === 0 && !orderMismatch) {
    parts.push('The header does not match a known Pluso export.');
  }
  return parts.join(' ');
}

export class InvalidCsvError extends CoreError {
  override readonly code = 'invalid-csv' as const;

  constructor(detail: string) {
    super(detail);
  }
}

export class InvalidRowError extends CoreError {
  override readonly code = 'invalid-row' as const;

  constructor(
    readonly rowNumber: number,
    detail: string,
  ) {
    super(`Row ${rowNumber}: ${detail}`);
  }
}

export class InvalidDateError extends CoreError {
  override readonly code = 'invalid-date' as const;

  constructor(
    readonly value: string,
    readonly rowNumber: number | null,
  ) {
    const where = rowNumber === null ? '' : ` at row ${rowNumber}`;
    super(
      `Invalid date "${value}"${where}. Expected an ISO 8601 timestamp with a timezone offset.`,
    );
  }
}

export class UnknownTypeError extends CoreError {
  override readonly code = 'unknown-type' as const;

  constructor(
    readonly rowNumber: number,
    /** Source label with counterparty identifiers already masked. */
    readonly type: string,
  ) {
    super(`Unknown transaction type "${type}" at row ${rowNumber}.`);
  }
}

export class DuplicateIdError extends CoreError {
  override readonly code = 'duplicate-id' as const;

  constructor(
    readonly id: string,
    readonly rowNumber: number,
    readonly firstRowNumber: number,
  ) {
    super(`Duplicate row id "${id}" at row ${rowNumber} (first seen at row ${firstRowNumber}).`);
  }
}

export class BalanceMismatchError extends CoreError {
  override readonly code = 'balance-mismatch' as const;

  constructor(
    readonly currency: string,
    readonly rowNumber: number,
    readonly expected: Decimal,
    readonly actual: Decimal,
  ) {
    super(
      `Balance mismatch for ${currency} at row ${rowNumber}: expected ${expected.toFixed()}, actual ${actual.toFixed()}.`,
    );
  }
}

export class NonZeroStartError extends CoreError {
  override readonly code = 'nonzero-start' as const;

  constructor(
    readonly currency: string,
    readonly rowNumber: number,
    readonly expected: Decimal,
    readonly actual: Decimal,
  ) {
    super(
      `Account history for ${currency} does not start from a zero balance at row ${rowNumber}: expected ${expected.toFixed()}, actual ${actual.toFixed()}. The export is not a full history.`,
    );
  }
}

export class TradeLegsError extends CoreError {
  override readonly code = 'trade-legs' as const;

  constructor(
    readonly sourceOperationId: string,
    readonly rowNumbers: readonly number[],
    detail: string,
  ) {
    super(detail);
  }
}

export class InsufficientHoldingsError extends CoreError {
  override readonly code = 'insufficient-holdings' as const;

  constructor(
    readonly asset: string,
    readonly saleOperationId: string,
    readonly requested: Decimal,
    readonly available: Decimal,
  ) {
    super(
      `Sale ${saleOperationId} of ${requested.toFixed()} ${asset} exceeds holdings of ${available.toFixed()} ${asset}. The sale is rejected instead of using a zero cost basis.`,
    );
  }
}

export class InvalidTradeError extends CoreError {
  override readonly code = 'invalid-trade' as const;

  constructor(detail: string) {
    super(detail);
  }
}

export class InvalidRulesError extends CoreError {
  override readonly code = 'invalid-rules' as const;

  constructor(detail: string) {
    super(detail);
  }
}

export class MissingFxRateError extends CoreError {
  override readonly code = 'missing-fx-rate' as const;

  constructor(
    readonly currency: string,
    readonly year: number,
    readonly sourceOperationId: string,
  ) {
    super(
      `No jednotný kurz is configured for ${currency} in ${year} (operation ${sourceOperationId}). A rate is not invented.`,
    );
  }
}

export class UnsupportedFeeError extends CoreError {
  override readonly code = 'unsupported-fee' as const;

  constructor(
    readonly sourceOperationId: string,
    detail: string,
  ) {
    super(detail);
  }
}

export function isCoreError(error: unknown): error is CoreError {
  return error instanceof CoreError;
}
