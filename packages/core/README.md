# @danovy-report/core

Výpočetní jádro daňového reportu pro kryptoměny. Čisté funkce, bez I/O, stejné v prohlížeči i v Node. Peníze a množství jsou výhradně `Decimal` z `decimal.js`, nikdy číslo s plovoucí čárkou.

Daňový rok a časový test se počítají v občanském čase `Europe/Prague`. Časové razítko bez zónového posunu se odmítne, aby výsledek nezávisel na časové zóně prohlížeče.

## Veřejné API

```ts
import {
  importPlusoCsv,
  computeFifo,
  buildYearReport,
  decimal,
  DEFAULT_FEE_TREATMENT,
} from '@danovy-report/core';

const imported = importPlusoCsv(csvText);
const fifo = computeFifo(imported.trades);
const report = buildYearReport(imported, 2025, {
  taxYear: 2025,
  productGroup: 'crypto',
  timeTestYears: 3,
  valueTestLimitCzk: decimal('100000'),
  effectiveFromYear: 2025,
});
```

Čísla `3` a `100000` jsou v konfiguraci `TaxYearRules`. Výpočet si je neukládá natvrdo.

Chyby jsou podtřídy `CoreError` (`error.code`, plus strojově čitelná pole). Import, FIFO ani roční report nevracejí částečný výsledek.

### `importPlusoCsv(text, options?)`

Pozná formát podle přesné hlavičky. Registrované formáty jsou v `SOURCE_FORMATS`: `pluso-export-v1` (potvrzený, 8 sloupců) a `pluso-export-v2` (návrh, stav `proposal`, Pluso ho ještě nepotvrdilo). V2 přidává `Produktová skupina, Název, ISIN, Nominál, Země emitenta, Datum vypořádání, AÚV, Sražená daň`. Neznámá hlavička vyhodí `unknown-format` se seznamy `missingColumns` a `extraColumns`. Nová verze exportu se přidá jako další záznam registru a větev parseru v `import-pluso.ts`.

`Typ transakce` se mapuje tabulkou `DEFAULT_TYPE_MAPPING`. Přesná shoda má přednost před prefixem. Volající může tabulku nahradit (`options.typeMapping`) a tím přidat budoucí kód, například `CRYPTO_BUY`. Známý překlep „Prěvod“ / „Přěvod od uživatele“ se bere jako příchozí převod.

Dva řádky se stejným `ID obchodu` a druhem nákup nebo prodej se sloučí do jednoho `Trade`: strana, aktivum, množství, částka v CZK, poplatek a odvozená jednotková cena (`czkAmount / quantity`). Chybějící nebo přebývající noha je `trade-legs`. Vklad, výběr a P2P převod nejsou obchody: vzejde z nich `AccountMovement` a do FIFO nevstupují.

`description` pohybu je pevný český popisek. Telefon, e-mail ani IBAN ze zdrojového textu se do výsledku ani do textu chyby `unknown-type` nedostanou.

`Zůstatek` se kontroluje po měnách jako `předchozí + částka + poplatek`. První pohyb měny musí navazovat na nulový zůstatek (`nonzero-start`), další nesoulad je `balance-mismatch`. Stejné `ID` podruhé je `duplicate-id`. Čísla řádků jsou čísla řádků souboru (hlavička je řádek 1).

V1 přijímá jen obchod s jednou nohou v CZK a jednou v kryptu. V2 navíc čte akcie, ETF, fondy a korporátní dluhopisy (včetně splacení jistiny jako prodeje), hotovost v CZK, USD a EUR, směnu měn a výplaty dividendy, kupónu a úroku. `Zůstatek` se pořád kontroluje jako `předchozí + částka + poplatek`, po kódu z `Měna`. Dividenda, kupón a úrok nejsou obchody: vzejde z nich `IncomeRecord` (čistá částka, srážka, hrubá = součet). Chybějící jednotný kurz u příjmu i u obchodu v cizí měně je varování a částka v CZK zůstane `null`. Import nespadne. `buildYearReport` pro rok, který ten kurz potřebuje, vyhodí `missing-fx-rate`. Ostatní roky se spočítají. Kurz se nevymýšlí.

### `computeFifo(trades, options?)`

Fronta lotů cenných papírů je samostatná pro každé ISIN. Krypto a řádek bez ISIN používají kód aktiva. Fronta běží přes celou historii. Prodej bere nejstarší loty. Každý spotřebovaný lot je jeden `FifoLotRow`: datum nabytí, množství, nabývací cena, podíl příjmu, zisk nebo ztráta (ztráta je záporná) a doba držení v pražském občanském čase. Poslední díl prodeje i poslední díl lotu se dopočítá ze zbytku, aby se součet nerozešel o zaokrouhlení.

Prodej bez dostatečného množství vyhodí `insufficient-holdings`. Nulová nabývací cena se nedoplňuje.

### `buildYearReport(importResult, year, rules, options?)`

FIFO se spočítá z celé historie. Do roku spadají prodeje s `taxYear` rovným zvolenému roku a pohyby na účtu z téhož roku. `trades` obsahuje obchody toho roku a také nákupy, z jejichž lotů se v roce prodávalo, aby šel u každého řádku dohledat informační poplatek.

- **Časový test.** Lot je osvobozený, když prodej padne až na kalendářní den po výročí v čase Europe/Prague. Prodej v den výročí není osvobozený, ať je v kteroukoliv hodinu. 29. únor se v nepřestupném roce posouvá na 28. únor; ten den ještě nestačí. U krypta se berou data obchodu. U cenných papírů, včetně podílových fondů (potvrzeno), se berou data vypořádání nákupu a prodeje. Chybí-li datum vypořádání, použije se datum obchodu a import přidá varování `settlement-date-missing`. Test se nepřeskočí.
- **Hodnotový test.** `valueTest.grossProceedsCzk` je úhrn hrubých příjmů ze všech prodejů krypta v roce, včetně prodejů, které zároveň projdou časovým testem. `valueTest.exempt` je pravda, když je úhrn menší nebo roven `rules.valueTestLimitCzk`. Nad limit se hodnotový test neuplatní na nic; časový test u jednotlivých lotů zůstává.
- **Součty.** `totals`, `exempt` a `taxable` mají příjmy, náklady a zisk nebo ztrátu. Ztráta zůstává záporná. Osvobozený a zdanitelný díl se v součtu rovnají celkovému. Strop dílčího základu podle § 10 (nesmí klesnout pod nulu) se neaplikuje.

`rules` je jedna sada nebo pole sad. `productGroup` smí být `crypto` nebo `securities`. Každá skupina má vlastní FIFO, časový test a hodnotový test; součty se nesčítají. Pole na vrcholu reportu opakují kryptoměny, když jsou v pravidlech, jinak jedinou předanou skupinu. `groups` nese obě. AÚV dluhopisu je v `accruedInterest` a do nákladů ani příjmů nevstupuje (označeno `pending-tax-advisor`).

Přepočet USD a EUR bere jednotný kurz GFŘ z roku, ve kterém je transakce zaúčtovaná (`GFR_UNIFIED_RATES` v `src/fx-rates.ts`). Meziroční kroky se nezaokrouhlují. Každý reportovaný lot v CZK se pak zaokrouhlí sám na haléře (`roundCzk`, `ROUND_HALF_UP`).

`availableTaxYears(importResult, supportedFromYear)` vrátí roky, ve kterých je obchod, pohyb nebo příjem, a které nejsou starší než `supportedFromYear`. `defaultTaxYear` z nich vybere poslední už uzavřený rok v čase Europe/Prague (rok menší než dnešní). Když takový není, vezme poslední dostupný rok. Stejný `ImportResult` lze předat `buildYearReport` znovu pro jiný rok.

Poplatek je v `Částka` (režim `included-in-price` pro kryptoměny i cenné papíry, `DEFAULT_FEE_TREATMENT_BY_GROUP`). Sloupec `Poplatek` zůstává informační a do zůstatku pořád vstupuje. Režim `add-to-cost-deduct-from-proceeds` lze zapnout pro jednu skupinu přes `feeTreatmentByGroup`.

`rules.taxYear` musí být zvolený rok a rok nesmí předcházet `effectiveFromYear`. Potvrzené výchozí hodnoty, které volající předává v pravidlech, jsou 3 roky a 100 000 Kč (`DEFAULT_TIME_TEST_YEARS`, `DEFAULT_VALUE_TEST_LIMIT_CZK`). Výpočet si je nečte natvrdo.

## Poplatek

Potvrzeno pro všechny skupiny: poplatek je už zahrnutý v `Částka`. Výchozí režim je `included-in-price` (`DEFAULT_FEE_TREATMENT` i `DEFAULT_FEE_TREATMENT_BY_GROUP`): poplatek se znovu nepřičítá k nabývací ceně ani neodečítá od příjmu. Na obchodu zůstává informační pole `fee` a pole `fees` po měnách. U pohybu na účtu si `fee` nechává znaménko z exportu, protože záporný poplatek snižuje `Zůstatek`.

Režim `add-to-cost-deduct-from-proceeds` zůstává a jde zapnout po skupinách (`feeTreatmentByGroup`). U nákupu přičte poplatek v CZK k nabývací ceně a u prodeje ho odečte od příjmu. Poplatek v měně bez jednotného kurzu v tomto režimu skončí `unsupported-fee`.

```ts
computeFifo(imported.trades); // included-in-price
computeFifo(imported.trades, { feeTreatment: 'add-to-cost-deduct-from-proceeds' });
```

## Mimo tento výpočet

- souhrnný strop 40 000 000 Kč u časového testu (§ 4 odst. 3 ZDP) a jeho poměrné zkrácení
- rozpad roku 2025 k 15. únoru 2025; `effectiveFromYear` platí pro celý kalendářní rok
- elektronický peněžní token vyňatý z hodnotového testu (v exportu není jak ho poznat)
- vynětí obchodního majetku
- vklad, výběr nebo P2P v kryptu nezakládá ani nekonzumuje lot
- směna krypta za krypto a nákup krypta za jinou fiat měnu než CZK
- zisk nebo ztráta ze směny CZK, USD a EUR (směna se jen zkontroluje ve zůstatku)
- zápočet sražené daně a strop časového testu 40 000 000 Kč
