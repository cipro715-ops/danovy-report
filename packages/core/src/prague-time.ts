import { InvalidDateError } from './errors.js';

/**
 * Civil date and time in Europe/Prague.
 * The tax year and the time test use this clock, not UTC and not the host timezone.
 */
interface CivilTime {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
  readonly millisecond: number;
}

const PRAGUE = 'Europe/Prague';

const ISO_WITH_OFFSET =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

const pragueFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: PRAGUE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
  fractionalSecondDigits: 3,
});

/**
 * How long an asset was held, in Europe/Prague civil time.
 * `exceedsWholeYears` is false on the anniversary calendar day itself, at any hour.
 * The time test requires a later calendar day. 29 February is clamped to 28 February.
 */
export interface HoldingPeriod {
  readonly years: number;
  readonly months: number;
  readonly days: number;
  readonly hours: number;
  readonly minutes: number;
  readonly seconds: number;
  readonly milliseconds: number;
  readonly exceedsWholeYears: boolean;
}

const ZERO_PERIOD: HoldingPeriod = {
  years: 0,
  months: 0,
  days: 0,
  hours: 0,
  minutes: 0,
  seconds: 0,
  milliseconds: 0,
  exceedsWholeYears: false,
};

/**
 * Parse an ISO 8601 timestamp that carries an explicit offset.
 * A value without an offset is rejected so the host timezone cannot change the tax year.
 */
export function parseBookedAt(value: string, rowNumber: number | null): Date {
  const trimmed = value.trim();
  const match = ISO_WITH_OFFSET.exec(trimmed);
  if (!match) {
    throw new InvalidDateError(value, rowNumber);
  }

  const year = numberPart(match[1], value, rowNumber);
  const month = numberPart(match[2], value, rowNumber);
  const day = numberPart(match[3], value, rowNumber);
  const hour = numberPart(match[4], value, rowNumber);
  const minute = numberPart(match[5], value, rowNumber);
  const second = numberPart(match[6], value, rowNumber);
  const millisecond = fractionToMilliseconds(match[7]);
  const offset = match[8];

  if (
    year < 100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month) ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    throw new InvalidDateError(value, rowNumber);
  }

  let offsetMinutes = 0;
  if (offset !== 'Z') {
    if (offset === undefined) {
      throw new InvalidDateError(value, rowNumber);
    }
    const sign = offset.startsWith('-') ? -1 : 1;
    const hours = Number(offset.slice(1, 3));
    const minutes = Number(offset.slice(4, 6));
    if (hours > 23 || minutes > 59) {
      throw new InvalidDateError(value, rowNumber);
    }
    offsetMinutes = sign * (hours * 60 + minutes);
  }

  // Date.UTC normalises a negative minute; the calendar fields were checked above.
  const instant = new Date(
    Date.UTC(year, month - 1, day, hour, minute - offsetMinutes, second, millisecond),
  );
  if (Number.isNaN(instant.getTime())) {
    throw new InvalidDateError(value, rowNumber);
  }
  return instant;
}

export function taxYearInPrague(iso: string, rowNumber: number | null = null): number {
  return civilTimeInPrague(parseBookedAt(iso, rowNumber)).year;
}

export function holdingPeriodOf(startIso: string, endIso: string): HoldingPeriod {
  const start = civilTimeInPrague(parseBookedAt(startIso, null));
  const end = civilTimeInPrague(parseBookedAt(endIso, null));
  return holdingPeriodBetween(start, end);
}

/**
 * True when the holding is strictly longer than `years` whole calendar years
 * in Europe/Prague. The anniversary calendar day is not enough, at any hour.
 * The next calendar day is. 29 February lands on 28 February in a non-leap year.
 */
export function holdingExceedsYears(period: HoldingPeriod, years: number): boolean {
  if (period.years > years) {
    return true;
  }
  if (period.years < years) {
    return false;
  }
  return period.exceedsWholeYears;
}

function holdingPeriodBetween(start: CivilTime, end: CivilTime): HoldingPeriod {
  const startDate = atMidnight(start);
  const endDate = atMidnight(end);
  if (compareCivil(endDate, startDate) < 0) {
    return ZERO_PERIOD;
  }

  const years = countSteps(startDate, endDate, addYears);
  const afterYears = addYears(startDate, years);
  const months = countSteps(afterYears, endDate, addMonths);
  const afterMonths = addMonths(afterYears, months);
  const days = countSteps(afterMonths, endDate, addDays);

  // Clock time is informational. It does not move the calendar-day count, so a
  // later hour on the anniversary day does not make the holding longer.
  let remainder = clockMilliseconds(end) - clockMilliseconds(start);
  if (remainder < 0) {
    remainder += 24 * 60 * 60 * 1000;
  }

  const hours = Math.floor(remainder / 3_600_000);
  remainder -= hours * 3_600_000;
  const minutes = Math.floor(remainder / 60_000);
  remainder -= minutes * 60_000;
  const seconds = Math.floor(remainder / 1000);
  const milliseconds = remainder - seconds * 1000;
  const exceedsWholeYears = months !== 0 || days !== 0;

  return {
    years,
    months,
    days,
    hours,
    minutes,
    seconds,
    milliseconds,
    exceedsWholeYears,
  };
}

function atMidnight(time: CivilTime): CivilTime {
  return { ...time, hour: 0, minute: 0, second: 0, millisecond: 0 };
}

function civilTimeInPrague(instant: Date): CivilTime {
  const parts = pragueFormatter.formatToParts(instant);
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const part = parts.find((item) => item.type === type);
    if (!part) {
      if (type === 'fractionalSecond') {
        return 0;
      }
      throw new InvalidDateError(instant.toISOString(), null);
    }
    return Number(part.value);
  };

  let time: CivilTime = {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
    second: read('second'),
    millisecond: read('fractionalSecond'),
  };

  // Some engines render midnight as 24:00 on the previous calendar day.
  if (time.hour === 24) {
    time = addDays({ ...time, hour: 0 }, 1);
  }
  return time;
}

function countSteps(
  start: CivilTime,
  end: CivilTime,
  add: (time: CivilTime, steps: number) => CivilTime,
): number {
  let count = 0;
  while (compareCivil(end, add(start, count + 1)) >= 0) {
    count += 1;
    if (count > 20_000) {
      throw new InvalidDateError('holding period', null);
    }
  }
  return count;
}

function addYears(time: CivilTime, years: number): CivilTime {
  const year = time.year + years;
  // 29 February plus whole years lands on 28 February when the target year is
  // not a leap year (the period ends on the last day of the month).
  const day = Math.min(time.day, daysInMonth(year, time.month));
  return { ...time, year, day };
}

function addMonths(time: CivilTime, months: number): CivilTime {
  const absolute = time.month - 1 + months;
  const year = time.year + Math.floor(absolute / 12);
  const month = (((absolute % 12) + 12) % 12) + 1;
  const day = Math.min(time.day, daysInMonth(year, month));
  return { ...time, year, month, day };
}

function addDays(time: CivilTime, days: number): CivilTime {
  const shifted = new Date(Date.UTC(time.year, time.month - 1, time.day + days));
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: time.hour,
    minute: time.minute,
    second: time.second,
    millisecond: time.millisecond,
  };
}

function compareCivil(left: CivilTime, right: CivilTime): number {
  const keys: readonly (keyof CivilTime)[] = [
    'year',
    'month',
    'day',
    'hour',
    'minute',
    'second',
    'millisecond',
  ];
  for (const key of keys) {
    const difference = left[key] - right[key];
    if (difference !== 0) {
      return difference < 0 ? -1 : 1;
    }
  }
  return 0;
}

function clockMilliseconds(time: CivilTime): number {
  return ((time.hour * 60 + time.minute) * 60 + time.second) * 1000 + time.millisecond;
}

function daysInMonth(year: number, month: number): number {
  if (month === 2 && isLeapYear(year)) {
    return 29;
  }
  const lengths = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
  return lengths[month] ?? 0;
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function numberPart(value: string | undefined, raw: string, rowNumber: number | null): number {
  if (value === undefined) {
    throw new InvalidDateError(raw, rowNumber);
  }
  return Number(value);
}

function fractionToMilliseconds(raw: string | undefined): number {
  if (raw === undefined) {
    return 0;
  }
  const digits = raw.slice(1);
  const padded = `${digits}000`.slice(0, 3);
  return Number(padded);
}
