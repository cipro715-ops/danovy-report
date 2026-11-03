import { useState } from 'react';
import { sampleReport, TaxReportView, type ReportMode } from '@danovy-report/report-template';

export function App() {
  const [mode, setMode] = useState<ReportMode>('preview');

  return (
    <div className="app">
      <header className="app-chrome">
        <strong className="brand">Pluso · Daňové reporty</strong>
        <span className="chrome-context">
          {sampleReport.clientName} · Rok {sampleReport.taxYear}
        </span>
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
      <div className="app-preview">
        <TaxReportView report={sampleReport} mode={mode} />
      </div>
    </div>
  );
}
