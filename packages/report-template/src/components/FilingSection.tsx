import { PlusoWordmark } from './PlusoWordmark.js';
import { SectionHeading } from './values.js';
import type { TaxReport } from '../types.js';

const NBSP = '\u00A0';
const MINUS = '\u2212';

const INCOME = `206${NBSP}000 Kč`;
const EXPENSE = `139${NBSP}800 Kč`;
const DIFFERENCE = `66${NBSP}200 Kč`;

const EXPLANATIONS = [
  'Kryptoměny patří mezi ostatní příjmy podle § 10 zákona o daních z příjmů.',
  'Příjem neuvádíte, pokud prodeje za rok nepřesáhly 100 000 Kč nebo každý prodaný kus jste drželi déle než 3 roky.',
  'Výdaj je pořizovací cena prodaných kusů metodou FIFO včetně poplatků.',
  'Ztráta se nepřenáší do dalších let a nesnižuje jiné příjmy; při záporném rozdílu se uvádí 0.',
  'Osvobozený příjem nad 5 mil. Kč za rok se oznamuje finančnímu úřadu.',
  'Ukázka je informativní, řádky odpovídají tiskopisu DAP pro rok 2025; ověřte s daňovým poradcem.',
] as const;

/**
 * The same illustrative DAP extract in every report that has transactions.
 * Figures are the approved example. They are not read from the client.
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
      <SectionHeading id="filing" number={number} title={copy.title} />
      <p className="section-intro">{copy.intro}</p>
      <p className="filing-ok">
        Pokud vaše příjmy z prodejů za rok nepřesáhly 100 000 Kč, nebo všechny prodané kusy splnily
        časový test, příjem je osvobozený a do přiznání ho neuvádíte. Ukázka níže se vás pak netýká.
      </p>
      <p className="filing-banner">
        {`UKÁZKOVÝ PŘÍKLAD – nejde o vaše údaje. Fiktivní klient prodal kryptoměny za ${INCOME}, nakoupil je za ${EXPENSE}.`}
      </p>
      <FormTable
        title="PŘÍLOHA Č. 2 · Výpočet dílčího základu daně z ostatních příjmů (§ 10)"
        rows={[
          ['kód', 'Druh příjmu: Prodej kryptoaktiv', 'C'],
          ['207', 'Úhrn příjmů od všech poplatníků', INCOME],
          ['208', 'Úhrn výdajů', EXPENSE],
          ['209', `Rozdíl (ř. 207 ${MINUS} ř. 208)`, DIFFERENCE],
        ]}
      />
      <p className="filing-note">
        Vaše čísla najdete v souhrnu reportu. <strong>Příjmy</strong> jsou součet hodnot při prodeji
        u lotů, které nesplnily časový test (tabulka 2, sloupec Hodnota při prodeji).{' '}
        <strong>Výdaje</strong> jsou jejich pořizovací ceny včetně poplatků. Ztráta se nevykazuje:
        když vyjde rozdíl záporný, uvádí se 0.
      </p>
      <FormTable
        title="DAP · 2. oddíl · Dílčí základy daně"
        rows={[['40', 'Dílčí základ daně z ostatních příjmů podle § 10', DIFFERENCE]]}
      />
      <p className="filing-note">Hodnota z ř. 209 Přílohy č. 2 se přenáší sem.</p>
      <h3 className="filing-explain-title">Vysvětlivky</h3>
      <ul className="filing-explain">
        {EXPLANATIONS.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

function FormTable({
  title,
  rows,
}: {
  title: string;
  rows: readonly (readonly [string, string, string])[];
}) {
  return (
    <table className="filing-form">
      <caption>
        <span>{title}</span>
        <span className="sample-tag">UKÁZKA</span>
      </caption>
      <tbody>
        {rows.map((row) => (
          <tr key={row[0]}>
            <th scope="row">{row[0]}</th>
            <td>{row[1]}</td>
            <td className="filing-value">{row[2]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
