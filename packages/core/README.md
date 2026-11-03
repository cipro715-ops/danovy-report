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

Pozná formát podle přesné hlavičky. Registrované formáty jsou v `SOURCE_FORMATS` (teď `pluso-export-v1`). Neznámá hlavička vyhodí `unknown-format` se seznamy `missingColumns` a `extraColumns`. Nová verze exportu se přidá jako další záznam registru a větev parseru v `import-pluso.ts`.

`Typ transakce` se mapuje tabulkou `DEFAULT_TYPE_MAPPING`. Přesná shoda má přednost před prefixem. Volající může tabulku nahradit (`options.typeMapping`) a tím přidat budoucí kód, například `CRYPTO_BUY`. Známý překlep „Prěvod“ / „Přěvod od uživatele“ se bere jako příchozí převod.

Dva řádky se stejným `ID obchodu` a druhem nákup nebo prodej se sloučí do jednoho `Trade`: strana, aktivum, množství, částka v CZK, poplatek a odvozená jednotková cena (`czkAmount / quantity`). Chybějící nebo přebývající noha je `trade-legs`. Vklad, výběr a P2P převod nejsou obchody: vzejde z nich `AccountMovement` a do FIFO nevstupují.

`description` pohybu je pevný český popisek. Telefon, e-mail ani IBAN ze zdrojového textu se do výsledku ani do textu chyby `unknown-type` nedostanou.

`Zůstatek` se kontroluje po měnách jako `předchozí + částka + poplatek`. První pohyb měny musí navazovat na nulový zůstatek (`nonzero-start`), další nesoulad je `balance-mismatch`. Stejné `ID` podruhé je `duplicate-id`. Čísla řádků jsou čísla řádků souboru (hlavička je řádek 1).

MVP přijímá jen obchod s jednou nohou v CZK a jednou v kryptu.

### `computeFifo(trades, options?)`

Fronta lotů je samostatná pro každé aktivum a běží přes celou historii. Prodej bere nejstarší loty. Každý spotřebovaný lot je jeden `FifoLotRow`: datum nabytí, množství, nabývací cena, podíl příjmu, zisk nebo ztráta (ztráta je záporná) a doba držení v pražském občanském čase. Poslední díl prodeje i poslední díl lotu se dopočítá ze zbytku, aby se součet nerozešel o zaokrouhlení.

Prodej bez dostatečného množství vyhodí `insufficient-holdings`. Nulová nabývací cena se nedoplňuje.

### `buildYearReport(importResult, year, rules, options?)`

FIFO se spočítá z celé historie. Do roku spadají prodeje s `taxYear` rovným zvolenému roku a pohyby na účtu z téhož roku. `trades` obsahuje obchody toho roku a také nákupy, z jejichž lotů se v roce prodávalo, aby šel u každého řádku dohledat informační poplatek.

- **Časový test.** Lot je osvobozený, když doba mezi nabytím a prodejem v pražském občanském čase přesáhne `rules.timeTestYears`. Přesné výročí (včetně 29. února posunutého na 28. únor) ještě nestačí. Rozhoduje i čas dne, ne jen datum.
- **Hodnotový test.** `valueTest.grossProceedsCzk` je úhrn hrubých příjmů ze všech prodejů krypta v roce, včetně prodejů, které zároveň projdou časovým testem. `valueTest.exempt` je pravda, když je úhrn menší nebo roven `rules.valueTestLimitCzk`. Nad limit se hodnotový test neuplatní na nic; časový test u jednotlivých lotů zůstává.
- **Součty.** `totals`, `exempt` a `taxable` mají příjmy, náklady a zisk nebo ztrátu. Ztráta zůstává záporná. Osvobozený a zdanitelný díl se v součtu rovnají celkovému. Strop dílčího základu podle § 10 (nesmí klesnout pod nulu) se neaplikuje.

`rules.taxYear` musí být zvolený rok, `productGroup` musí být `crypto` a rok nesmí předcházet `effectiveFromYear`.

## Poplatek

Potvrzeno: poplatek je už zahrnutý ve směnném kurzu. Částka v CZK i množství krypta ho obsahují. Výchozí režim je `included-in-price` (`DEFAULT_FEE_TREATMENT`): poplatek se znovu nepřičítá k nabývací ceně ani neodečítá od příjmu. Na obchodu zůstává informační pole `fee` (absolutní hodnota, u poplatku v CZK v `feeCurrency`) a pole `fees` po měnách. U pohybu na účtu si `fee` nechává znaménko z exportu, protože záporný poplatek snižuje `Zůstatek`.

Režim `add-to-cost-deduct-from-proceeds` zůstává, ale není výchozí. U nákupu přičte absolutní poplatek v CZK k nabývací ceně a u prodeje ho odečte od příjmu. Poplatek v jiné měně v tomto režimu nelze převést a volání skončí `unsupported-fee`.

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
- směna krypta za krypto a obchod v jiné fiat měně než CZK
