# `@danovy-report/report-template`

Sdílené React komponenty daňového reportu. Stejné komponenty vykreslí náhled v prohlížeči a později HTML na serveru (`renderToString` do headless prohlížeče). Při renderu nesahají na `window`.

```tsx
import { sampleReport, TaxReportView } from '@danovy-report/report-template';
import '@danovy-report/report-template/styles.css';

<TaxReportView report={sampleReport} mode="preview" />;
```

`mode` je `'preview'` nebo `'print'`. Sekce bez dat se v náhledu i v tisku vynechá a zbylé se přečíslují. Výnosy (dividendy, kupóny, úroky) mají vlastní sekci jen tehdy, když v roce nějaké jsou. Ukázka zápisu do přiznání se týká prodeje kryptoměn, proto se u reportu bez kryptoměn neukáže.

`null` v částce nebo textu znamená, že se pole na produkt nevztahuje, a vykreslí se jako text z `report.texts.notApplicable` (v ukázce „N/A“). Nula zůstává nulou. Texty sekcí, upozornění a FAQ jsou v `report.texts` a v `report.faq`, ne v JSX.

`taxReportForYear` vezme výsledek `importPlusoCsv`, zavolá `buildYearReport` a namapuje ho na model šablony. Pole, která jádro nepočítá (ISIN, základ daně, cenné papíry, dividendy), jsou `null`. Rok starší než 2025 jádro umí spočítat jen s `effectiveFromYear` rovným tomu roku; report k tomu řekne, že pravidla pro něj nejsou nastavená.

Tisk je A4. Úvod a časté otázky jedou na pojmenovanou stránku `report-portrait`, široké tabulky na `report-landscape`. Font Inter (SIL OFL) je v `fonts/`, bez CDN.

Texty šablony a klientské overridy jdou přes `TemplateStore` a `ReportOverridesStore`. Ukládají se jen řetězce, ne CSV a ne vypočtené částky. Vydaný report si zmrazí snímek textů (`freezeIssuedTexts`).
