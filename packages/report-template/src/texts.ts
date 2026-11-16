import type { FaqItem, ReportTexts } from './types.js';

export const defaultReportTexts = {
  documentTitle: 'Daňový report',
  subtitle: 'Přehled transakcí a výnosů za zdaňovací období · informační podklad',
  disclaimer:
    'Tento report má pouze informativní charakter. Není daňovým přiznáním ani závazným posouzením. Než údaje použijete, poraďte se s daňovým poradcem.',
  clientLabel: 'Klient',
  accountLabel: 'ID účtu',
  periodLabel: 'Období',
  issuedLabel: 'Vystaveno',
  includedGroupsLabel: 'Produktové skupiny v reportu',
  productGroupLabels: {
    crypto: 'Kryptoměny',
    stock: 'Akcie',
    etf: 'ETF',
    fund: 'Fondy',
    bond: 'Dluhopisy',
    other: 'Ostatní investiční produkty',
  },
  yes: 'Ano',
  no: 'Ne',
  notApplicable: 'N/A',
  hiddenInPdf: 'skryto v PDF',
  currencySuffixCzk: 'Kč',
  currencyNote:
    'Souhrnné částky jsou v korunách. Poplatek je jen informační a znovu se nepřičítá k nákladům ani neodečítá od příjmů.',
  provisionalRulesNote:
    'Pro rok {year} nejsou daňová pravidla nastavená. Čísla v reportu jsou jen výpočet jádra (časový test {timeTest}, hodnotový limit {limit}) a nejsou nastavením pro tento rok.',
  emptyYear: {
    title: 'Za rok {rok} nejsou v importu žádné transakce',
    lead: 'V dodané historii účtu Pluso nejsou pro zvolené období žádné transakce k zobrazení.',
    detail:
      'Tato informace se týká pouze importovaných údajů. Nevypovídá o případných příjmech mimo tento účet.',
  },
  sections: {
    summary: {
      title: 'Souhrn realizovaných obchodů podle produktových skupin',
      intro:
        'Souhrn všech realizovaných obchodů, příjmů, výdajů, poplatků a stavu časového či hodnotového testu podle dostupných dat.',
      emptyMessage: 'V tomto období nejsou žádné souhrny obchodů.',
      note: 'Stav testu je informativní. Časový test, hodnotový test a případné osvobození se mohou lišit podle druhu produktu a právní úpravy.',
      columns: {
        productGroup: 'Produktová skupina',
        tradeCount: 'Počet obchodů',
        income: 'Příjmy',
        expense: 'Výdaje',
        gainLoss: 'Zisk / ztráta',
        fees: 'Poplatky',
        testNote: 'Test / poznámka',
      },
      cryptoBreakdownCaption: 'Souhrn podle měny',
      cryptoBreakdownRow: 'Měna',
      securitiesBreakdownCaption: 'Souhrn podle typu cenného papíru',
      securitiesBreakdownRow: 'Typ',
      breakdownTotal: 'Celkem',
      valueTestWithin: 'Hodnotový test: v limitu',
      valueTestAbove: 'Hodnotový test: nad limitem',
      breakdownColumns: {
        saleCount: 'Počet prodejů',
        income: 'Příjmy',
        expense: 'Výdaje',
        gainLoss: 'Výsledek',
        timeTestExempt: 'Osvobozeno časovým testem',
      },
    },
    transactions: {
      title: 'Detailní přehled transakcí',
      intro:
        'Univerzální tabulka pro kryptoměny, cenné papíry a další produkty. Každý lot z párování FIFO je samostatný řádek. Pole, která se na produkt nevztahují, jsou uvedena jako N/A; nula znamená nulovou částku.',
      emptyMessage: 'V tomto období nejsou žádné realizované obchody.',
      note: 'Údaj „držení déle než 3 roky“ je evidenční pole. Jeho použitelnost a délka testu musí odpovídat typu aktiva a příslušným pravidlům.',
      columns: {
        productName: 'Produkt / název',
        isinOrId: 'ISIN / ID',
        lot: 'Transakce / lot',
        acquiredOn: 'Datum nákupu / vkladu',
        disposedOn: 'Datum prodeje / výběru',
        heldLonger: 'Držení déle než 3 roky',
        currency: 'Měna',
        quantity: 'Počet kusů',
        acquisitionValue: 'Celková hodnota pořízení',
        disposalValue: 'Hodnota při prodeji / výběru',
        gainLoss: 'Zisk / ztráta',
      },
    },
    securities: {
      title: 'Doplňující údaje pro cenné papíry',
      intro:
        'Doplňující evidence emise, vypořádání, ceny, alikvotního úrokového výnosu, poplatků a sražené daně.',
      emptyMessage: 'V tomto období nejsou žádné doplňující údaje k cenným papírům.',
      columns: {
        issueName: 'Název emise / emitent',
        isin: 'ISIN',
        currency: 'Měna',
        nominal: 'Nominál',
        issuerCountry: 'Země emitenta',
        operation: 'Operace',
        operationDate: 'Datum operace',
        settlementDate: 'Datum vypořádání',
        quantity: 'Počet kusů',
        priceAndAccrued: 'Cena / AÚV',
        volume: 'Objem',
        fees: 'Poplatky',
        withholdingTax: 'Sražená daň',
      },
    },
    filing: {
      title: 'Ukázka: jak a kam to zapsat v daňovém přiznání',
      intro:
        'Příjem z prodeje kryptoměn patří mezi ostatní příjmy podle § 10 zákona o daních z příjmů. Zapisuje se do Přílohy č. 2 a výsledek pak do hlavního formuláře.',
      emptyMessage: 'Ukázka se zobrazí jen v reportu, který má transakce.',
      ok: 'Pokud vaše příjmy z prodejů za rok nepřesáhly 100 000 Kč, nebo všechny prodané kusy splnily časový test, příjem je osvobozený a do přiznání ho neuvádíte. Ukázka níže se vás pak netýká.',
      banner:
        'UKÁZKOVÝ PŘÍKLAD – nejde o vaše údaje. Fiktivní klient prodal kryptoměny za {prijmy}, nakoupil je za {vydaje}.',
      appendixTitle: 'PŘÍLOHA Č. 2 · Výpočet dílčího základu daně z ostatních příjmů (§ 10)',
      dapTitle: 'DAP · 2. oddíl · Dílčí základy daně',
      kindLabel: 'Druh příjmu: Prodej kryptoaktiv',
      incomeLabel: 'Úhrn příjmů od všech poplatníků',
      expenseLabel: 'Úhrn výdajů',
      differenceLabel: 'Rozdíl (ř. 207 \u2212 ř. 208)',
      baseLabel: 'Dílčí základ daně z ostatních příjmů podle § 10',
      proceedsNote:
        'Vaše čísla najdete v souhrnu reportu. Příjmy jsou součet hodnot při prodeji u lotů, které nesplnily časový test (tabulka 2, sloupec Hodnota při prodeji). Výdaje jsou jejich pořizovací ceny včetně poplatků. Ztráta se nevykazuje: když vyjde rozdíl záporný, uvádí se 0.',
      transferNote: 'Hodnota z ř. 209 Přílohy č. 2 se přenáší sem.',
      explainTitle: 'Vysvětlivky',
      explanations: [
        'Kryptoměny patří mezi ostatní příjmy podle § 10 zákona o daních z příjmů.',
        'Příjem neuvádíte, pokud prodeje za rok nepřesáhly 100 000 Kč nebo každý prodaný kus jste drželi déle než 3 roky.',
        'Výdaj je pořizovací cena prodaných kusů metodou FIFO včetně poplatků.',
        'Ztráta se nepřenáší do dalších let a nesnižuje jiné příjmy; při záporném rozdílu se uvádí 0.',
        'Osvobozený příjem nad 5 mil. Kč za rok se oznamuje finančnímu úřadu.',
        'Ukázka je informativní, řádky odpovídají tiskopisu DAP pro rok 2025; ověřte s daňovým poradcem.',
      ],
    },
    income: {
      title: 'Dividendy, úroky a ostatní výnosy',
      intro:
        'Samostatná evidence hrubého výnosu, sražené daně a čisté připsané částky včetně země zdroje.',
      emptyMessage: 'V tomto období nejsou žádné dividendy, úroky ani ostatní výnosy.',
      columns: {
        incomeType: 'Typ výnosu',
        productName: 'Produkt / aktivum',
        payer: 'Emitent / plátce',
        sourceCountry: 'Země zdroje',
        paidOn: 'Datum',
        grossAmount: 'Hrubá částka',
        withholdingTax: 'Sražená daň',
        netAmount: 'Čistá částka',
        currency: 'Měna',
        amountCzk: 'Přepočet CZK',
      },
    },
    faq: {
      title: 'Časté otázky',
      intro: 'Odpovědi k tomu, jak s reportem naložit. Nejsou daňovým poradenstvím.',
      emptyMessage: 'Šablona neobsahuje žádné otázky.',
    },
  },
} as const satisfies ReportTexts;

export const defaultFaq: readonly FaqItem[] = [
  {
    id: 'faq-1',
    question: 'Musím report někam odevzdat?',
    answer:
      'Report je podklad pro vaši evidenci. Sám o sobě se nikam neodesílá a nenahrazuje daňové přiznání. Jak s ním naložit, posuďte s daňovým poradcem.',
  },
  {
    id: 'faq-2',
    question: 'Co znamená údaj N/A?',
    answer:
      'N/A znamená, že se pole na daný produkt nevztahuje. Nula je naopak skutečná nulová částka, například nulový poplatek nebo nulová srážková daň.',
  },
  {
    id: 'faq-3',
    question: 'Jak se v tabulce pozná zisk a ztráta?',
    answer:
      'Zisk je uveden se znaménkem plus a ztráta se znaménkem minus. Barva řádek jen doplňuje, rozhodující je znaménko.',
  },
  {
    id: 'faq-4',
    question: 'Je časový test daňovým posouzením?',
    answer:
      'Údaj o držení déle než tři roky je jen informativní evidence. Délka testu a případné osvobození závisí na druhu aktiva a na pravidlech pro daný rok. Report to neposuzuje.',
  },
];
