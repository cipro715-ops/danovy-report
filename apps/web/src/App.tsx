import { useState } from 'react';
import { availableTaxYears, defaultTaxYear, importPlusoCsv } from '@danovy-report/core';
import type { ImportResult } from '@danovy-report/core';
import {
  TaxReportView,
  TemplateScreen,
  describeCoreError,
  describeImportWarning,
  isProvisionalTaxYear,
  MVP_RULES_FROM_YEAR,
  pragueIsoDate,
  sampleReport,
  taxReportForYear,
  taxYearsInImport,
  type ReportMode,
  type ReportTexts,
  type TaxReport,
} from '@danovy-report/report-template';
import { useReportCopy } from './use-report-copy.js';

type LoadState =
  | { readonly status: 'sample' }
  | { readonly status: 'error'; readonly fileName: string; readonly message: string }
  | {
      readonly status: 'ready';
      readonly fileName: string;
      readonly imported: ImportResult;
      readonly years: readonly number[];
      readonly year: number;
      readonly issuedOn: string;
    };

export function App() {
  const [mode, setMode] = useState<ReportMode>('preview');
  const [screen, setScreen] = useState<'report' | 'template'>('report');
  const [clientDraft, setClientDraft] = useState('Ukázkový klient');
  const [clientId, setClientId] = useState('Ukázkový klient');
  const [load, setLoad] = useState<LoadState>({ status: 'sample' });
  const [showEmptyYear, setShowEmptyYear] = useState(false);
  const copy = useReportCopy(clientId);

  const ready = load.status === 'ready' ? load : null;
  const importedReport = ready === null ? null : reportOrNull(ready, copy.templateTexts, clientId);
  const calculationError = importedReport?.error ?? null;
  const baseReport = importedReport?.report ?? (load.status === 'sample' ? sampleReport : null);
  const report = baseReport === null ? null : copy.applyCopy(baseReport);
  const shown = report === null || !showEmptyYear ? report : emptyYearView(report);

  return (
    <div className="app">
      <header className="app-chrome">
        <strong className="brand">Pluso · Daňové reporty</strong>
        <nav className="app-nav" aria-label="Obrazovky">
          <button
            type="button"
            aria-pressed={screen === 'report'}
            onClick={() => setScreen('report')}
          >
            Report
          </button>
          <button
            type="button"
            aria-pressed={screen === 'template'}
            onClick={() => setScreen('template')}
          >
            Šablona
          </button>
        </nav>
        <span className="chrome-context">{contextLabel(load, shown)}</span>
        <span className="chrome-spacer" />
        <div className="mode-switch" role="group" aria-label="Režim zobrazení">
          <button
            type="button"
            aria-pressed={mode === 'preview'}
            onClick={() => {
              setMode('preview');
            }}
          >
            Náhled
          </button>
          <button
            type="button"
            aria-pressed={mode === 'print'}
            onClick={() => {
              setMode('print');
            }}
          >
            Tisk
          </button>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            window.print();
          }}
        >
          Tisk
        </button>
      </header>
      <div className="app-tools">
        <label>
          Klient
          <input
            value={clientDraft}
            onChange={(event) => setClientDraft(event.currentTarget.value)}
            onBlur={() => {
              const next = clientDraft.trim();
              setClientId(next === '' ? 'Ukázkový klient' : next);
              if (next === '') setClientDraft('Ukázkový klient');
            }}
          />
        </label>
        <label className="btn file-button">
          Nahrát CSV
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(event) => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              input.value = '';
              if (!file) return;
              void readCsv(file, setLoad);
            }}
          />
        </label>
        {ready ? (
          <label>
            Rok
            <select
              value={ready.year}
              onChange={(event) => {
                const year = Number(event.currentTarget.value);
                setLoad({ ...ready, year });
              }}
            >
              {ready.years.map((year) => (
                <option key={year} value={year}>
                  {isProvisionalTaxYear(year) ? `${year} · pravidla nenastavena` : String(year)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {ready ? <span className="file-name">{ready.fileName}</span> : null}
        <button
          type="button"
          className="btn"
          aria-pressed={showEmptyYear}
          onClick={() => {
            setShowEmptyYear((current) => !current);
          }}
        >
          Rok bez transakcí
        </button>
        {load.status !== 'sample' ? (
          <button
            type="button"
            className="btn"
            onClick={() => {
              setLoad({ status: 'sample' });
            }}
          >
            Zobrazit ukázku
          </button>
        ) : (
          <span className="chrome-context">
            Zatím ukázková data. Po nahrání CSV se report spočítá v prohlížeči.
          </span>
        )}
        <p className="storage-note">Úpravy se zatím ukládají jen v tomto prohlížeči.</p>
      </div>
      {load.status === 'error' ? (
        <p className="import-error" role="alert">
          {load.fileName}: {load.message}
        </p>
      ) : null}
      {calculationError !== null ? (
        <p className="import-error" role="alert">
          {calculationError}
        </p>
      ) : null}
      {ready
        ? ready.imported.warnings
            .filter((warning) => warning.year === ready.year)
            .map((warning) => (
              <p
                key={`${warning.code}:${warning.sourceOperationId}:${warning.rowNumber}`}
                className="import-warning"
                role="status"
              >
                {describeImportWarning(warning)}
              </p>
            ))
        : null}
      {screen === 'template' ? (
        <TemplateScreen
          document={copy.template}
          onSaveText={copy.saveTemplateText}
          onSaveFaq={copy.saveTemplateFaq}
        />
      ) : shown !== null ? (
        <div className="app-preview">
          <TaxReportView report={shown} mode={mode} editor={copy.editor} />
        </div>
      ) : null}
    </div>
  );
}

function emptyYearView(report: TaxReport): TaxReport {
  return {
    ...report,
    includedProductGroups: [],
    summaries: [],
    lots: [],
    securities: [],
    incomes: [],
  };
}

function contextLabel(load: LoadState, report: TaxReport | null): string {
  if (load.status === 'ready' && report !== null) {
    return `${report.clientName} · Rok ${report.taxYear}`;
  }
  if (load.status === 'ready') {
    return `Rok ${load.year}`;
  }
  if (load.status === 'sample') {
    return `${sampleReport.clientName} · Rok ${sampleReport.taxYear}`;
  }
  return 'Import se nezdařil';
}

function reportOrNull(
  ready: Extract<LoadState, { status: 'ready' }>,
  texts: ReportTexts,
  clientName: string,
): {
  report: TaxReport | null;
  error: string | null;
} {
  try {
    return {
      report: taxReportForYear(ready.imported, ready.year, {
        clientName,
        accountId: 'neuvedeno',
        issuedOn: ready.issuedOn,
        texts,
      }),
      error: null,
    };
  } catch (error) {
    return { report: null, error: describeCoreError(error) };
  }
}

/**
 * Years the existing selector offers.
 * `availableTaxYears` keeps 2025 and later (the configured rules). A file that
 * only has earlier years still lists those years, and the option keeps the
 * "pravidla nenastavena" label. The default is the latest completed year.
 * Changing the selection calls `taxReportForYear` again on the same import.
 */
function yearsForSelector(imported: ImportResult): readonly number[] {
  const supported = availableTaxYears(imported, MVP_RULES_FROM_YEAR);
  if (supported.length > 0) {
    return supported;
  }
  return taxYearsInImport(imported);
}

async function readCsv(file: File, setLoad: (state: LoadState) => void): Promise<void> {
  let csv: string;
  try {
    csv = await file.text();
  } catch {
    setLoad({
      status: 'error',
      fileName: file.name,
      message: 'Soubor se nepodařilo přečíst.',
    });
    return;
  }

  try {
    const imported = importPlusoCsv(csv);
    const years = yearsForSelector(imported);
    const year = defaultTaxYear(years);
    if (year === undefined) {
      setLoad({
        status: 'error',
        fileName: file.name,
        message: 'V souboru není žádný rok, ze kterého by šel sestavit report.',
      });
      return;
    }
    setLoad({
      status: 'ready',
      fileName: file.name,
      imported,
      years,
      year,
      issuedOn: pragueIsoDate(new Date().toISOString()),
    });
  } catch (error) {
    setLoad({
      status: 'error',
      fileName: file.name,
      message: describeCoreError(error),
    });
  }
}
