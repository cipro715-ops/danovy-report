import { formatInteger } from '../format.js';
import { reportHasSecurities } from '../presentation.js';
import type { PlannedSection, TaxReport } from '../types.js';
import { EditableFaq, EditableText } from './editable.js';
import { SalesBreakdownTable } from './sales-breakdown.js';
import {
  ColumnHeading,
  DateValue,
  PlainAmount,
  PriceAndAccrued,
  QuantityValue,
  SectionHeading,
  SignedAmount,
  TextValue,
  TimeTestValue,
} from './values.js';

export function CollapsedSection({ section, badge }: { section: PlannedSection; badge: string }) {
  return (
    <div className="section-collapsed" data-section={section.id} data-hidden="true">
      <p>
        <strong>{section.title}</strong>
        <span className="collapsed-detail"> · {section.emptyMessage}</span>
      </p>
      <span className="tag">{badge}</span>
    </div>
  );
}

export function SummarySection({ report, number }: { report: TaxReport; number: number }) {
  const copy = report.texts.sections.summary;
  const na = report.texts.notApplicable;
  const suffix = report.texts.currencySuffixCzk;

  return (
    <section data-section="summary" data-number={number} aria-labelledby="section-summary">
      <SectionHeading id="summary" number={number} title={copy.title} />
      <EditableText textKey="summary.intro" text={copy.intro} className="section-intro" />
      <table>
        <caption className="sr-only">{copy.title}</caption>
        <thead>
          <tr>
            <ColumnHeading label={copy.columns.productGroup} />
            <ColumnHeading label={copy.columns.tradeCount} numeric />
            <ColumnHeading label={copy.columns.income} numeric />
            <ColumnHeading label={copy.columns.expense} numeric />
            <ColumnHeading label={copy.columns.gainLoss} numeric />
            <ColumnHeading label={copy.columns.fees} numeric />
            <ColumnHeading label={copy.columns.testNote} />
          </tr>
        </thead>
        <tbody>
          {report.summaries.map((row) => (
            <tr key={row.productGroup} data-product-group={row.productGroup}>
              <th scope="row">{report.texts.productGroupLabels[row.productGroup]}</th>
              <td className="num">{formatInteger(row.tradeCount)}</td>
              <td className="num">
                <PlainAmount
                  value={row.incomeCzk}
                  fractionDigits={2}
                  currencySuffix={suffix}
                  na={na}
                />
              </td>
              <td className="num">
                <PlainAmount
                  value={row.expenseCzk}
                  fractionDigits={2}
                  currencySuffix={suffix}
                  na={na}
                />
              </td>
              <td className="num">
                <SignedAmount
                  value={row.gainLossCzk}
                  fractionDigits={2}
                  currencySuffix={suffix}
                  na={na}
                />
              </td>
              <td className="num">
                <PlainAmount
                  value={row.feesCzk}
                  fractionDigits={2}
                  currencySuffix={suffix}
                  na={na}
                />
              </td>
              <td>{row.testNote}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <SalesBreakdownTable
        kind="crypto"
        captionKey="summary.cryptoBreakdown"
        caption={copy.cryptoBreakdownCaption}
        rowHeader={copy.cryptoBreakdownRow}
        breakdown={report.cryptoBreakdown}
        columns={copy.breakdownColumns}
        totalLabel={copy.breakdownTotal}
        valueTestText={
          report.cryptoBreakdown.valueTestExempt ? copy.valueTestWithin : copy.valueTestAbove
        }
        currencySuffix={suffix}
      />
      <SalesBreakdownTable
        kind="securities"
        captionKey="summary.securitiesBreakdown"
        caption={copy.securitiesBreakdownCaption}
        rowHeader={copy.securitiesBreakdownRow}
        breakdown={report.securitiesBreakdown}
        columns={copy.breakdownColumns}
        totalLabel={copy.breakdownTotal}
        valueTestText={
          report.securitiesBreakdown.valueTestExempt ? copy.valueTestWithin : copy.valueTestAbove
        }
        currencySuffix={suffix}
      />
      <EditableText textKey="summary.note" text={copy.note} className="footnote" />
      <EditableText textKey="currencyNote" text={report.texts.currencyNote} className="footnote" />
    </section>
  );
}

export function TransactionsSection({ report, number }: { report: TaxReport; number: number }) {
  const copy = report.texts.sections.transactions;
  const na = report.texts.notApplicable;
  const showIsin = reportHasSecurities(report);

  return (
    <section
      data-section="transactions"
      data-number={number}
      aria-labelledby="section-transactions"
    >
      <SectionHeading id="transactions" number={number} title={copy.title} />
      <EditableText textKey="transactions.intro" text={copy.intro} className="section-intro" />
      <table>
        <caption className="sr-only">{copy.title}</caption>
        <thead>
          <tr>
            <ColumnHeading label={copy.columns.productName} />
            {showIsin ? <ColumnHeading label={copy.columns.isinOrId} /> : null}
            <ColumnHeading label={copy.columns.lot} />
            <ColumnHeading label={copy.columns.acquiredOn} />
            <ColumnHeading label={copy.columns.disposedOn} />
            <ColumnHeading label={copy.columns.heldLonger} />
            <ColumnHeading label={copy.columns.currency} />
            <ColumnHeading label={copy.columns.quantity} numeric />
            <ColumnHeading label={copy.columns.acquisitionValue} numeric />
            <ColumnHeading label={copy.columns.disposalValue} numeric />
            <ColumnHeading label={copy.columns.gainLoss} numeric />
          </tr>
        </thead>
        <tbody>
          {report.lots.map((row) => (
            <tr key={row.id} data-product-group={row.productGroup}>
              <th scope="row">{row.productName}</th>
              {showIsin ? (
                <td>
                  <TextValue value={row.isinOrId} na={na} />
                </td>
              ) : null}
              <td>{row.lotLabel}</td>
              <td className="nowrap">
                <DateValue value={row.acquiredOn} na={na} />
              </td>
              <td className="nowrap">
                <DateValue value={row.disposedOn} na={na} />
              </td>
              <td>
                <TimeTestValue
                  value={row.heldLongerThanTimeTest}
                  yes={report.texts.yes}
                  no={report.texts.no}
                  na={na}
                />
              </td>
              <td className="nowrap">{row.currency}</td>
              <td className="num">
                <QuantityValue
                  value={row.quantity}
                  fractionDigits={row.quantityFractionDigits}
                  na={na}
                />
              </td>
              <td className="num">
                <PlainAmount
                  value={row.acquisitionValue}
                  fractionDigits={2}
                  currencySuffix={null}
                  na={na}
                />
              </td>
              <td className="num">
                <PlainAmount
                  value={row.disposalValue}
                  fractionDigits={2}
                  currencySuffix={null}
                  na={na}
                />
              </td>
              <td className="num">
                <SignedAmount
                  value={row.gainLoss}
                  fractionDigits={2}
                  currencySuffix={null}
                  na={na}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <EditableText textKey="transactions.note" text={copy.note} className="footnote" />
    </section>
  );
}

export function SecuritiesSection({ report, number }: { report: TaxReport; number: number }) {
  const copy = report.texts.sections.securities;
  const na = report.texts.notApplicable;

  return (
    <section data-section="securities" data-number={number} aria-labelledby="section-securities">
      <SectionHeading id="securities" number={number} title={copy.title} />
      <EditableText textKey="securities.intro" text={copy.intro} className="section-intro" />
      <table>
        <caption className="sr-only">{copy.title}</caption>
        <thead>
          <tr>
            <ColumnHeading label={copy.columns.issueName} />
            <ColumnHeading label={copy.columns.isin} />
            <ColumnHeading label={copy.columns.currency} />
            <ColumnHeading label={copy.columns.nominal} numeric />
            <ColumnHeading label={copy.columns.issuerCountry} />
            <ColumnHeading label={copy.columns.operation} />
            <ColumnHeading label={copy.columns.operationDate} />
            <ColumnHeading label={copy.columns.settlementDate} />
            <ColumnHeading label={copy.columns.quantity} numeric />
            <ColumnHeading label={copy.columns.priceAndAccrued} numeric />
            <ColumnHeading label={copy.columns.volume} numeric />
            <ColumnHeading label={copy.columns.fees} numeric />
            <ColumnHeading label={copy.columns.withholdingTax} numeric />
          </tr>
        </thead>
        <tbody>
          {report.securities.map((row) => (
            <tr key={row.id}>
              <th scope="row">{row.issueName}</th>
              <td>
                <TextValue value={row.isin} na={na} />
              </td>
              <td className="nowrap">
                <TextValue value={row.currency} na={na} />
              </td>
              <td className="num">
                <PlainAmount value={row.nominal} fractionDigits={2} currencySuffix={null} na={na} />
              </td>
              <td>
                <TextValue value={row.issuerCountry} na={na} />
              </td>
              <td>{row.operation}</td>
              <td className="nowrap">
                <DateValue value={row.operationDate} na={na} />
              </td>
              <td className="nowrap">
                <DateValue value={row.settlementDate} na={na} />
              </td>
              <td className="num">
                <QuantityValue
                  value={row.quantity}
                  fractionDigits={row.quantityFractionDigits}
                  na={na}
                />
              </td>
              <td className="num">
                <PriceAndAccrued price={row.price} accruedInterest={row.accruedInterest} na={na} />
              </td>
              <td className="num">
                <PlainAmount value={row.volume} fractionDigits={2} currencySuffix={null} na={na} />
              </td>
              <td className="num">
                <PlainAmount value={row.fees} fractionDigits={2} currencySuffix={null} na={na} />
              </td>
              <td className="num">
                <PlainAmount
                  value={row.withholdingTax}
                  fractionDigits={2}
                  currencySuffix={null}
                  na={na}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function IncomeSection({ report, number }: { report: TaxReport; number: number }) {
  const copy = report.texts.sections.income;
  const na = report.texts.notApplicable;

  return (
    <section data-section="income" data-number={number} aria-labelledby="section-income">
      <SectionHeading id="income" number={number} title={copy.title} />
      <EditableText textKey="income.intro" text={copy.intro} className="section-intro" />
      <table>
        <caption className="sr-only">{copy.title}</caption>
        <thead>
          <tr>
            <ColumnHeading label={copy.columns.incomeType} />
            <ColumnHeading label={copy.columns.productName} />
            <ColumnHeading label={copy.columns.payer} />
            <ColumnHeading label={copy.columns.sourceCountry} />
            <ColumnHeading label={copy.columns.paidOn} />
            <ColumnHeading label={copy.columns.grossAmount} numeric />
            <ColumnHeading label={copy.columns.withholdingTax} numeric />
            <ColumnHeading label={copy.columns.netAmount} numeric />
            <ColumnHeading label={copy.columns.currency} />
            <ColumnHeading label={copy.columns.amountCzk} numeric />
          </tr>
        </thead>
        <tbody>
          {report.incomes.map((row) => (
            <tr key={row.id}>
              <th scope="row">{row.incomeType}</th>
              <td>{row.productName}</td>
              <td>
                <TextValue value={row.payer} na={na} />
              </td>
              <td>
                <TextValue value={row.sourceCountry} na={na} />
              </td>
              <td className="nowrap">
                <DateValue value={row.paidOn} na={na} />
              </td>
              <td className="num">
                <PlainAmount
                  value={row.grossAmount}
                  fractionDigits={2}
                  currencySuffix={null}
                  na={na}
                />
              </td>
              <td className="num">
                <PlainAmount
                  value={row.withholdingTax}
                  fractionDigits={2}
                  currencySuffix={null}
                  na={na}
                />
              </td>
              <td className="num">
                <PlainAmount
                  value={row.netAmount}
                  fractionDigits={2}
                  currencySuffix={null}
                  na={na}
                />
              </td>
              <td className="nowrap">
                <TextValue value={row.currency} na={na} />
              </td>
              <td className="num">
                <PlainAmount
                  value={row.amountCzk}
                  fractionDigits={2}
                  currencySuffix={null}
                  na={na}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function FaqSection({ report, number }: { report: TaxReport; number: number }) {
  const copy = report.texts.sections.faq;

  return (
    <section data-section="faq" data-number={number} aria-labelledby="section-faq">
      <SectionHeading id="faq" number={number} title={copy.title} />
      <EditableText textKey="faq.intro" text={copy.intro} className="section-intro" />
      <EditableFaq
        suppressSecuritiesMentions={!reportHasSecurities(report)}
        fallback={report.faq.map((item) => ({
          id: item.id,
          question: item.question,
          answer: item.answer,
          source: 'template',
          overridden: false,
          deleted: false,
          stale: false,
          templateQuestion: item.question,
          templateAnswer: item.answer,
        }))}
      />
    </section>
  );
}
