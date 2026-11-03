import { useState } from 'react';
import { importPlusoCsv } from '@danovy-report/core';
import type { ImportResult } from '@danovy-report/core';
import {
  TaxReportView,
  describeCoreError,
  isProvisionalTaxYear,
  pragueIsoDate,
  sampleReport,
  taxReportForYear,
  taxYearsInImport,
  type ReportMode,
  type TaxReport,
} from '@danovy-report/report-template';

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
  const [load, setLoad] = useState<LoadState>({ status: 'sample' });

  const ready = load.status === 'ready' ? load : null;
  const importedReport = ready === null ? null : reportOrNull(ready);
  const report = importedReport?.report ?? (load.status === 'sample' ? sampleReport : null);
  const calculationError = importedReport?.error ?? null;

  return (
    <div className="app">
      <header className="app-chrome">
        <strong className="brand">Pluso · Daňové reporty</strong>
        <span className="chrome-context">{contextLabel(load, report)}</span>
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
      {report !== null ? (
        <div className="app-preview">
          <TaxReportView report={report} mode={mode} />
        </div>
      ) : null}
    </div>
  );
}

function contextLabel(load: LoadState, report: TaxReport | null): string {
  if (load.status === 'ready' && report !== null) {
    return `${report.clientName} · Rok ${report.taxYear}`;
  }
  if (load.status === 'sample') {
    return `${sampleReport.clientName} · Rok ${sampleReport.taxYear}`;
  }
  return 'Import se nezdařil';
}

function reportOrNull(ready: Extract<LoadState, { status: 'ready' }>): {
  report: TaxReport | null;
  error: string | null;
} {
  try {
    return {
      report: taxReportForYear(ready.imported, ready.year, {
        clientName: 'Importovaný export',
        accountId: 'neuvedeno',
        issuedOn: ready.issuedOn,
      }),
      error: null,
    };
  } catch (error) {
    return { report: null, error: describeCoreError(error) };
  }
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
    const years = taxYearsInImport(imported);
    const year = years[years.length - 1];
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
