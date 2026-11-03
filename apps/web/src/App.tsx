import { createTransaction, isNotApplicable, PRODUCT_GROUPS } from '@danovy-report/core';
import { reportTemplateReady } from '@danovy-report/report-template';

const sample = createTransaction({
  id: 'demo',
  sourceOperationId: 'demo-1',
  bookedAt: '2024-01-01T00:00:00+01:00',
  type: 'Nákup kryptoměny',
  currency: 'BTC',
  amount: '0.00100000',
  fee: '0.00',
  balance: '0.00100000',
  productGroup: 'crypto',
  isin: null,
  nominal: null,
  issuerCountry: null,
  settlementDate: null,
  accruedInterest: null,
  withholdingTax: null,
});

export function App() {
  const accruedInterest = isNotApplicable(sample.accruedInterest)
    ? 'neaplikuje se'
    : sample.accruedInterest.toFixed();

  return (
    <main>
      <p className="eyebrow">Pluso</p>
      <h1>Daňový report</h1>
      <p>Interní aplikace. Výpočetní jádro i šablona reportu jsou připojené.</p>
      <dl>
        <div>
          <dt>Produktové skupiny</dt>
          <dd>{PRODUCT_GROUPS.join(', ')}</dd>
        </div>
        <div>
          <dt>Ukázková transakce</dt>
          <dd>
            {sample.amount.toFixed()} {sample.currency} ({sample.productGroup})
          </dd>
        </div>
        <div>
          <dt>AÚV</dt>
          <dd>{accruedInterest}</dd>
        </div>
        <div>
          <dt>Šablona reportu</dt>
          <dd>{reportTemplateReady ? 'připravená' : 'zatím prázdná'}</dd>
        </div>
      </dl>
    </main>
  );
}
