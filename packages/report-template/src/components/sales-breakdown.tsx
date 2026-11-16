import { formatInteger } from '../format.js';
import type { TextKey } from '../copy/document.js';
import type { SalesBreakdown, SummarySectionTexts } from '../types.js';
import { EditableText } from './editable.js';
import { ColumnHeading, PlainAmount, SignedAmount } from './values.js';

/**
 * Sales breakdown shared by crypto (one row per currency) and securities
 * (one row per product type). Hidden when fewer than two rows would show,
 * because that would repeat the overall summary. The value test is rendered
 * only on the Celkem row.
 */
export function SalesBreakdownTable({
  kind,
  captionKey,
  caption,
  rowHeader,
  breakdown,
  columns,
  totalLabel,
  valueTestText,
  currencySuffix,
}: {
  kind: 'crypto' | 'securities';
  captionKey: TextKey;
  caption: string;
  rowHeader: string;
  breakdown: SalesBreakdown;
  columns: SummarySectionTexts['breakdownColumns'];
  totalLabel: string;
  valueTestText: string;
  currencySuffix: string;
}) {
  if (breakdown.rows.length < 2) return null;

  return (
    <table className="sales-breakdown" data-breakdown={kind}>
      <caption>
        <EditableText textKey={captionKey} text={caption} className="sales-breakdown-caption" />
      </caption>
      <thead>
        <tr>
          <ColumnHeading label={rowHeader} />
          <ColumnHeading label={columns.saleCount} numeric />
          <ColumnHeading label={columns.income} numeric />
          <ColumnHeading label={columns.expense} numeric />
          <ColumnHeading label={columns.gainLoss} numeric />
          <ColumnHeading label={columns.timeTestExempt} numeric />
        </tr>
      </thead>
      <tbody>
        {breakdown.rows.map((row) => (
          <tr key={row.key} data-breakdown-row={row.key}>
            <AmountCells
              label={row.label}
              saleCount={row.saleCount}
              incomeCzk={row.incomeCzk}
              expenseCzk={row.expenseCzk}
              gainLossCzk={row.gainLossCzk}
              timeTestExemptCzk={row.timeTestExemptCzk}
              currencySuffix={currencySuffix}
            />
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr
          data-breakdown-total="true"
          data-value-test={breakdown.valueTestExempt ? 'within' : 'above'}
        >
          <AmountCells
            label={totalLabel}
            saleCount={breakdown.total.saleCount}
            incomeCzk={breakdown.total.incomeCzk}
            expenseCzk={breakdown.total.expenseCzk}
            gainLossCzk={breakdown.total.gainLossCzk}
            timeTestExemptCzk={breakdown.total.timeTestExemptCzk}
            currencySuffix={currencySuffix}
            valueTestText={valueTestText}
          />
        </tr>
      </tfoot>
    </table>
  );
}

function AmountCells({
  label,
  saleCount,
  incomeCzk,
  expenseCzk,
  gainLossCzk,
  timeTestExemptCzk,
  currencySuffix,
  valueTestText,
}: {
  label: string;
  saleCount: number;
  incomeCzk: SalesBreakdown['total']['incomeCzk'];
  expenseCzk: SalesBreakdown['total']['expenseCzk'];
  gainLossCzk: SalesBreakdown['total']['gainLossCzk'];
  timeTestExemptCzk: SalesBreakdown['total']['timeTestExemptCzk'];
  currencySuffix: string;
  valueTestText?: string;
}) {
  return (
    <>
      <th scope="row">
        {label}
        {valueTestText === undefined ? null : (
          <span className="breakdown-value-test">{valueTestText}</span>
        )}
      </th>
      <td className="num">{formatInteger(saleCount)}</td>
      <td className="num">
        <PlainAmount value={incomeCzk} fractionDigits={2} currencySuffix={currencySuffix} na="" />
      </td>
      <td className="num">
        <PlainAmount value={expenseCzk} fractionDigits={2} currencySuffix={currencySuffix} na="" />
      </td>
      <td className="num">
        <SignedAmount
          value={gainLossCzk}
          fractionDigits={2}
          currencySuffix={currencySuffix}
          na=""
        />
      </td>
      <td className="num">
        <PlainAmount
          value={timeTestExemptCzk}
          fractionDigits={2}
          currencySuffix={currencySuffix}
          na=""
        />
      </td>
    </>
  );
}
