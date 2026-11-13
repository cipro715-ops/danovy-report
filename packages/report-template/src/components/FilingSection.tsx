import type { TextKey } from '../copy/document.js';
import type { TaxReport } from '../types.js';
import { EditableText } from './editable.js';
import { PlusoWordmark } from './PlusoWordmark.js';

const NBSP = '\u00A0';

const INCOME = `206${NBSP}000 Kč`;
const EXPENSE = `139${NBSP}800 Kč`;
const DIFFERENCE = `66${NBSP}200 Kč`;
const EXAMPLE_CODE = 'C';
const SAMPLE_TAG = 'UKÁZKA';

const EXPLAIN_KEYS = [
  'filing.explain.1',
  'filing.explain.2',
  'filing.explain.3',
  'filing.explain.4',
  'filing.explain.5',
  'filing.explain.6',
] as const satisfies readonly TextKey[];

/**
 * The same illustrative DAP extract in every report that has transactions.
 * Row numbers, the code, the amounts and the UKÁZKA tag stay fixed.
 * The surrounding words come from the template.
 */
export function FilingSection({ report, number }: { report: TaxReport; number: number }) {
  const copy = report.texts.sections.filing;

  return (
    <section data-section="filing" data-number={number} aria-labelledby="section-filing">
      <div className="filing-top">
        <PlusoWordmark />
        <p>{`Daňový report ${report.taxYear}`}</p>
      </div>
      <div className="report-header-bar" aria-hidden="true" />
      <div className="section-heading" id="section-filing">
        <span className="section-index">{number}</span>
        <EditableText textKey="filing.title" text={copy.title} className="section-title-text" />
      </div>
      <EditableText textKey="filing.intro" text={copy.intro} className="section-intro" />
      <EditableText textKey="filing.ok" text={copy.ok} className="filing-ok" />
      <EditableText
        textKey="filing.banner"
        text={withExampleAmounts(copy.banner)}
        className="filing-banner"
      />
      <FormTable
        titleKey="filing.appendixTitle"
        title={copy.appendixTitle}
        rows={[
          ['kód', copy.kindLabel, 'filing.kindLabel', EXAMPLE_CODE],
          ['207', copy.incomeLabel, 'filing.incomeLabel', INCOME],
          ['208', copy.expenseLabel, 'filing.expenseLabel', EXPENSE],
          ['209', copy.differenceLabel, 'filing.differenceLabel', DIFFERENCE],
        ]}
      />
      <EditableText
        textKey="filing.proceedsNote"
        text={copy.proceedsNote}
        className="filing-note"
      />
      <FormTable
        titleKey="filing.dapTitle"
        title={copy.dapTitle}
        rows={[['40', copy.baseLabel, 'filing.baseLabel', DIFFERENCE]]}
      />
      <EditableText
        textKey="filing.transferNote"
        text={copy.transferNote}
        className="filing-note"
      />
      <EditableText
        textKey="filing.explainTitle"
        text={copy.explainTitle}
        className="filing-explain-title"
      />
      <ul className="filing-explain">
        {EXPLAIN_KEYS.map((key, index) => (
          <li key={key}>
            <EditableText
              textKey={key}
              text={copy.explanations[index] ?? ''}
              className="filing-explain-item"
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

function withExampleAmounts(text: string): string {
  return text.replaceAll('{prijmy}', INCOME).replaceAll('{vydaje}', EXPENSE);
}

function FormTable({
  titleKey,
  title,
  rows,
}: {
  titleKey: TextKey;
  title: string;
  rows: readonly (readonly [string, string, TextKey, string])[];
}) {
  return (
    <table className="filing-form">
      <caption>
        <div className="filing-caption-bar">
          <EditableText textKey={titleKey} text={title} className="filing-caption" />
          <span className="sample-tag">{SAMPLE_TAG}</span>
        </div>
      </caption>
      <tbody>
        {rows.map((row) => (
          <tr key={row[0]}>
            <th scope="row">{row[0]}</th>
            <td>
              <EditableText textKey={row[2]} text={row[1]} className="filing-row-label" />
            </td>
            <td className="filing-value">{row[3]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
