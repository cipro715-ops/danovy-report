import type { ReportEditorController } from '../copy/editor.js';
import { formatDateCs, formatPeriod } from '../format.js';
import { presentReport, reportHasTransactions } from '../presentation.js';
import { planSections } from '../sections.js';
import type { PlannedSection, ReportMode, TaxReport } from '../types.js';
import { EditableText, ReportEditorProvider } from './editable.js';
import { PlusoWordmark } from './PlusoWordmark.js';
import { FilingSection } from './FilingSection.js';
import {
  CollapsedSection,
  FaqSection,
  IncomeSection,
  SecuritiesSection,
  SummarySection,
  TransactionsSection,
} from './sections-view.js';

function SectionBody({ report, section }: { report: TaxReport; section: PlannedSection }) {
  const number = section.number;
  if (number === null) return null;

  switch (section.id) {
    case 'summary':
      return <SummarySection report={report} number={number} />;
    case 'transactions':
      return <TransactionsSection report={report} number={number} />;
    case 'securities':
      return <SecuritiesSection report={report} number={number} />;
    case 'income':
      return <IncomeSection report={report} number={number} />;
    case 'filing':
      return <FilingSection report={report} number={number} />;
    case 'faq':
      return <FaqSection report={report} number={number} />;
    default: {
      const unreachable: never = section.id;
      return unreachable;
    }
  }
}

function ReportHeader({ report }: { report: TaxReport }) {
  const texts = report.texts;

  return (
    <header className="report-header">
      <div className="report-header-top">
        <PlusoWordmark />
        <dl className="report-meta">
          <dt>{texts.clientLabel}</dt>
          <dd>{report.clientName}</dd>
          <dt>{texts.accountLabel}</dt>
          <dd>{report.accountId}</dd>
          <dt>{texts.periodLabel}</dt>
          <dd>{formatPeriod(report.periodFrom, report.periodTo)}</dd>
          <dt>{texts.issuedLabel}</dt>
          <dd>{formatDateCs(report.issuedOn)}</dd>
        </dl>
      </div>
      <div className="report-heading">
        <h1>{`${texts.documentTitle} ${report.taxYear}`}</h1>
        <EditableText textKey="subtitle" text={texts.subtitle} className="report-subtitle" />
        {report.includedProductGroups.length > 0 ? (
          <ul className="chips" aria-label={texts.includedGroupsLabel}>
            {report.includedProductGroups.map((group) => (
              <li key={group} className="chip">
                {texts.productGroupLabels[group]}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="report-header-bar" aria-hidden="true" />
    </header>
  );
}

/**
 * Printable tax report. Render-safe for `renderToString`: it does not touch `window`.
 * Screen and print CSS live in `styles.css` (`@danovy-report/report-template/styles.css`).
 */
export function TaxReportView({
  report,
  mode,
  editor = null,
}: {
  report: TaxReport;
  mode: ReportMode;
  editor?: ReportEditorController | null;
}) {
  const activeEditor = mode === 'preview' ? editor : null;
  if (!reportHasTransactions(report)) {
    return (
      <ReportEditorProvider value={activeEditor}>
        <EmptyYearReport report={report} />
      </ReportEditorProvider>
    );
  }

  const view = presentReport(report);
  const sections = planSections(report, mode);
  const summary = sections.find((section) => section.id === 'summary') ?? null;
  const following = sections.filter((section) => section.id !== 'summary');

  return (
    <ReportEditorProvider value={activeEditor}>
      <article className="tax-report">
        <section className="sheet sheet-portrait" data-sheet="intro">
          <ReportHeader report={view} />
          <div className="disclaimer" role="note">
            <EditableText
              textKey="disclaimer"
              text={view.texts.disclaimer}
              className="disclaimer-body"
            />
            {view.provisionalNote ? <p>{view.provisionalNote}</p> : null}
          </div>
          {summary === null ? null : summary.hidden ? (
            <CollapsedSection section={summary} badge={view.texts.hiddenInPdf} />
          ) : (
            <SectionBody report={view} section={summary} />
          )}
        </section>
        {following.map((section) =>
          section.hidden ? (
            <CollapsedSection key={section.id} section={section} badge={view.texts.hiddenInPdf} />
          ) : (
            <section
              key={section.id}
              className={`sheet sheet-${section.page}`}
              data-sheet={section.id}
            >
              <SectionBody report={view} section={section} />
            </section>
          ),
        )}
      </article>
    </ReportEditorProvider>
  );
}

function EmptyYearReport({ report }: { report: TaxReport }) {
  return (
    <article className="tax-report">
      <section className="sheet sheet-portrait sheet-empty" data-sheet="empty">
        <ReportHeader report={report} />
        <div className="empty-year">
          <div className="empty-year-card">
            <EmptyYearMark />
            <EditableText
              textKey="emptyYear.title"
              text={report.texts.emptyYear.title.replaceAll('{rok}', String(report.taxYear))}
              className="empty-year-title"
            />
            <EditableText
              textKey="emptyYear.lead"
              text={report.texts.emptyYear.lead}
              className="empty-year-lead"
            />
            <EditableText
              textKey="emptyYear.detail"
              text={report.texts.emptyYear.detail}
              className="empty-year-detail"
            />
          </div>
        </div>
        <footer className="report-foot">
          <EditableText
            textKey="disclaimer"
            text={report.texts.disclaimer}
            className="report-foot-body"
          />
        </footer>
      </section>
    </article>
  );
}

function EmptyYearMark() {
  return (
    <svg className="empty-year-mark" viewBox="0 0 46 46" aria-hidden="true" focusable="false">
      <circle cx="23" cy="23" r="23" fill="#e7eefc" />
      <path
        d="M13.5 23.5 20 30l13-14"
        fill="none"
        stroke="#1f3b8f"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
