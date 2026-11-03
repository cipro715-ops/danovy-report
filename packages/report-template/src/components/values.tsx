import { isNotApplicable, type Decimal } from '@danovy-report/core';
import {
  formatAmount,
  formatOptionalDate,
  formatPriceAndAccrued,
  formatQuantity,
  formatSignedAmount,
} from '../format.js';

const NBSP = '\u00A0';

export function PlainAmount({
  value,
  fractionDigits,
  currencySuffix,
  na,
}: {
  value: Decimal | null;
  fractionDigits: number;
  currencySuffix: string | null;
  na: string;
}) {
  if (isNotApplicable(value)) return <span className="na">{na}</span>;
  const body = formatAmount(value, fractionDigits);
  const text = currencySuffix === null ? body : `${body}${NBSP}${currencySuffix}`;
  return <span className="amount">{text}</span>;
}

export function SignedAmount({
  value,
  fractionDigits,
  currencySuffix,
  na,
}: {
  value: Decimal | null;
  fractionDigits: number;
  currencySuffix: string | null;
  na: string;
}) {
  if (isNotApplicable(value)) return <span className="na">{na}</span>;
  const body = formatSignedAmount(value, fractionDigits);
  const text = currencySuffix === null ? body : `${body}${NBSP}${currencySuffix}`;
  const tone = value.isZero()
    ? 'amount'
    : value.isNegative()
      ? 'amount amount-loss'
      : 'amount amount-gain';
  return <span className={tone}>{text}</span>;
}

export function QuantityValue({
  value,
  fractionDigits,
  na,
}: {
  value: Decimal | null;
  fractionDigits: number;
  na: string;
}) {
  if (isNotApplicable(value)) return <span className="na">{na}</span>;
  return <span className="amount">{formatQuantity(value, fractionDigits)}</span>;
}

export function TextValue({ value, na }: { value: string | null; na: string }) {
  if (value === null) return <span className="na">{na}</span>;
  return <>{value}</>;
}

export function DateValue({ value, na }: { value: string | null; na: string }) {
  const text = formatOptionalDate(value, na);
  if (value === null) return <span className="na">{text}</span>;
  return <>{text}</>;
}

export function PriceAndAccrued({
  price,
  accruedInterest,
  na,
}: {
  price: Decimal | null;
  accruedInterest: Decimal | null;
  na: string;
}) {
  const text = formatPriceAndAccrued(price, accruedInterest, na);
  if (isNotApplicable(price) && isNotApplicable(accruedInterest)) {
    return <span className="na">{text}</span>;
  }
  return <>{text}</>;
}

export function TimeTestValue({
  value,
  yes,
  no,
  na,
}: {
  value: boolean | null;
  yes: string;
  no: string;
  na: string;
}) {
  if (value === null) return <span className="na">{na}</span>;
  return <span className={value ? 'pill pill-yes' : 'pill pill-no'}>{value ? yes : no}</span>;
}

export function SectionHeading({
  id,
  number,
  title,
}: {
  id: string;
  number: number;
  title: string;
}) {
  const headingId = `section-${id}`;
  return (
    <h2 id={headingId} className="section-heading">
      <span className="section-index">{number}</span>
      <span>{title}</span>
    </h2>
  );
}

export function ColumnHeading({ label, numeric = false }: { label: string; numeric?: boolean }) {
  if (numeric) {
    return (
      <th scope="col" className="num">
        {label}
      </th>
    );
  }
  return <th scope="col">{label}</th>;
}
