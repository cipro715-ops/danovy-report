import { isNotApplicable, type Decimal } from '@danovy-report/core';

const NBSP = '\u00A0';
const MINUS = '\u2212';
const EN_DASH = '\u2013';

/**
 * Czech amount formatting from a `Decimal` string.
 * Thousands use a non-breaking space, the decimal mark is a comma.
 * This never converts the amount through a JavaScript number.
 */
export function formatAmount(value: Decimal, fractionDigits: number): string {
  if (!Number.isInteger(fractionDigits) || fractionDigits < 0) {
    throw new Error('fractionDigits must be a non-negative integer');
  }

  const fixed = (value.isZero() ? value.abs() : value).toFixed(fractionDigits);
  const negative = fixed.startsWith('-');
  const unsigned = negative ? fixed.slice(1) : fixed;
  const [intRaw, fraction] = unsigned.split('.');
  const intPart = intRaw ?? '0';
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  const body = fraction === undefined ? grouped : `${grouped},${fraction}`;
  return negative ? `${MINUS}${body}` : body;
}

/** Positive amounts get "+", losses get a minus sign, and zero stays unsigned. */
export function formatSignedAmount(value: Decimal, fractionDigits: number): string {
  if (value.isZero()) return formatAmount(value, fractionDigits);
  if (value.isNegative()) return formatAmount(value, fractionDigits);
  return `+${formatAmount(value, fractionDigits)}`;
}

export function formatMoneyCzk(value: Decimal, suffix: string): string {
  return `${formatAmount(value, 2)}${NBSP}${suffix}`;
}

export function formatSignedMoneyCzk(value: Decimal, suffix: string): string {
  return `${formatSignedAmount(value, 2)}${NBSP}${suffix}`;
}

/**
 * Quantity with an explicit scale. `Decimal` drops trailing zeros, so the caller
 * passes the number of decimal places that belong to the amount.
 */
export function formatQuantity(value: Decimal, fractionDigits: number): string {
  return formatAmount(value, fractionDigits);
}

export function formatOptionalAmount(
  value: Decimal | null,
  fractionDigits: number,
  naLabel: string,
): string {
  if (isNotApplicable(value)) return naLabel;
  return formatAmount(value, fractionDigits);
}

export function formatOptionalQuantity(
  value: Decimal | null,
  fractionDigits: number,
  naLabel: string,
): string {
  if (isNotApplicable(value)) return naLabel;
  return formatQuantity(value, fractionDigits);
}

export function formatPriceAndAccrued(
  price: Decimal | null,
  accruedInterest: Decimal | null,
  naLabel: string,
): string {
  if (isNotApplicable(price) && isNotApplicable(accruedInterest)) return naLabel;
  const priceText = formatOptionalAmount(price, 2, naLabel);
  const accruedText = formatOptionalAmount(accruedInterest, 2, naLabel);
  return `${priceText} / ${accruedText}`;
}

export function formatInteger(value: number): string {
  if (!Number.isSafeInteger(value)) {
    throw new Error('Expected a safe integer');
  }
  const negative = value < 0;
  const grouped = String(Math.abs(value)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return negative ? `${MINUS}${grouped}` : grouped;
}

interface CalendarDate {
  readonly year: string;
  readonly month: number;
  readonly day: number;
}

function parseIsoDate(isoDate: string): CalendarDate {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) {
    throw new Error(`Expected YYYY-MM-DD, received ${isoDate}`);
  }
  const year = match[1];
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year === undefined || month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error(`Expected a calendar date, received ${isoDate}`);
  }
  return { year, month, day };
}

/** `2024-11-12` → `12. 11. 2024`. Parsed from the string, not via `Date`. */
export function formatDateCs(isoDate: string): string {
  const date = parseIsoDate(isoDate);
  return `${date.day}. ${date.month}. ${date.year}`;
}

export function formatOptionalDate(isoDate: string | null, naLabel: string): string {
  if (isoDate === null) return naLabel;
  return formatDateCs(isoDate);
}

/** Same calendar year drops the repeated year: `1. 1. – 31. 12. 2025`. */
export function formatPeriod(from: string, to: string): string {
  const start = parseIsoDate(from);
  const end = parseIsoDate(to);
  const endText = `${end.day}. ${end.month}. ${end.year}`;
  if (start.year === end.year) {
    return `${start.day}. ${start.month}. ${EN_DASH} ${endText}`;
  }
  return `${start.day}. ${start.month}. ${start.year} ${EN_DASH} ${endText}`;
}
