import { decimal, type Decimal } from '@danovy-report/core';
import type {
  ProductGroupSummary,
  RealizedLotRow,
  SecuritiesOperationRow,
  TaxReport,
} from './types.js';
import { defaultReportTexts } from './texts.js';

/**
 * Fictional demo. Names, ISINs, and lot ids are made up.
 * Two Bitcoin disposals are split into three FIFO lots, so the trade count
 * stays 2 while the detail table has three crypto rows.
 * The template does not evaluate the time test; the flags below are data.
 */

const btcLot1Acquisition = decimal('5000.00');
const btcLot1Disposal = decimal('4998.78');
const btcLot2Acquisition = decimal('120.00');
const btcLot2Disposal = decimal('150.75');
const btcLot3Acquisition = decimal('7300.00');
const btcLot3Disposal = decimal('11500.00');

const bondNominal = decimal('1000.00');
const bondQuantity = decimal('10');
const bondPrice = decimal('980.00');
const bondAccruedInterest = decimal('12.50');
const bondFees = decimal('15.00');
const zero = decimal('0.00');

const bondAcquisition = bondNominal.mul(bondQuantity);
const bondDisposal = bondPrice.mul(bondQuantity);

function gainLoss(disposal: Decimal, acquisition: Decimal): Decimal {
  return disposal.minus(acquisition);
}

function sum(amounts: readonly Decimal[]): Decimal {
  return amounts.reduce((total, amount) => total.plus(amount), decimal('0'));
}

function requiredAmount(value: Decimal | null, label: string): Decimal {
  if (value === null) {
    throw new Error(`${label} is missing in the sample`);
  }
  return value;
}

const cryptoLots: readonly RealizedLotRow[] = [
  {
    id: 'lot-btc-1',
    productGroup: 'crypto',
    productName: 'Bitcoin',
    isinOrId: null,
    lotLabel: 'ukazka-btc-01 · lot 1',
    acquiredOn: '2024-11-12',
    disposedOn: '2025-03-13',
    heldLongerThanTimeTest: false,
    currency: 'CZK',
    quantity: decimal('0.00243660'),
    quantityFractionDigits: 8,
    acquisitionValue: btcLot1Acquisition,
    disposalValue: btcLot1Disposal,
    taxBase: null,
    gainLoss: gainLoss(btcLot1Disposal, btcLot1Acquisition),
  },
  {
    id: 'lot-btc-2',
    productGroup: 'crypto',
    productName: 'Bitcoin',
    isinOrId: null,
    lotLabel: 'ukazka-btc-01 · lot 2',
    acquiredOn: '2021-02-14',
    disposedOn: '2025-03-13',
    heldLongerThanTimeTest: true,
    currency: 'CZK',
    quantity: decimal('0.00007348'),
    quantityFractionDigits: 8,
    acquisitionValue: btcLot2Acquisition,
    disposalValue: btcLot2Disposal,
    taxBase: null,
    gainLoss: gainLoss(btcLot2Disposal, btcLot2Acquisition),
  },
  {
    id: 'lot-btc-3',
    productGroup: 'crypto',
    productName: 'Bitcoin',
    isinOrId: null,
    lotLabel: 'ukazka-btc-02 · lot 1',
    acquiredOn: '2025-06-02',
    disposedOn: '2025-09-20',
    heldLongerThanTimeTest: false,
    currency: 'CZK',
    quantity: decimal('0.00500000'),
    quantityFractionDigits: 8,
    acquisitionValue: btcLot3Acquisition,
    disposalValue: btcLot3Disposal,
    taxBase: null,
    gainLoss: gainLoss(btcLot3Disposal, btcLot3Acquisition),
  },
];

const bondLot: RealizedLotRow = {
  id: 'lot-bond-1',
  productGroup: 'securities',
  productName: 'Dluhopis Ukázka 2028',
  isinOrId: 'DEMO00000001',
  lotLabel: 'ukazka-dluhopis-01 · lot 1',
  acquiredOn: '2022-03-15',
  disposedOn: '2025-04-10',
  heldLongerThanTimeTest: true,
  currency: 'CZK',
  quantity: bondQuantity,
  quantityFractionDigits: 0,
  acquisitionValue: bondAcquisition,
  disposalValue: bondDisposal,
  taxBase: zero,
  gainLoss: gainLoss(bondDisposal, bondAcquisition),
};

const bondDetail: SecuritiesOperationRow = {
  id: 'sec-bond-1',
  issueName: 'Dluhopis Ukázka 2028 · Emitent Ukázka',
  isin: 'DEMO00000001',
  currency: 'CZK',
  nominal: bondNominal,
  issuerCountry: 'Česko',
  operation: 'Prodej',
  operationDate: '2025-04-10',
  settlementDate: '2025-04-12',
  quantity: bondQuantity,
  quantityFractionDigits: 0,
  price: bondPrice,
  accruedInterest: bondAccruedInterest,
  volume: bondDisposal,
  fees: bondFees,
  withholdingTax: zero,
};

const cryptoIncome = sum(cryptoLots.map((lot) => requiredAmount(lot.disposalValue, lot.id)));
const cryptoExpense = sum(cryptoLots.map((lot) => requiredAmount(lot.acquisitionValue, lot.id)));
const cryptoGain = sum(cryptoLots.map((lot) => requiredAmount(lot.gainLoss, lot.id)));

const summaries: readonly ProductGroupSummary[] = [
  {
    productGroup: 'crypto',
    tradeCount: 2,
    incomeCzk: cryptoIncome,
    expenseCzk: cryptoExpense,
    gainLossCzk: cryptoGain,
    feesCzk: zero,
    testNote: 'Informativní. Část lotů splňuje časový test, část ne.',
  },
  {
    productGroup: 'securities',
    tradeCount: 1,
    incomeCzk: bondDisposal,
    expenseCzk: bondAcquisition,
    gainLossCzk: gainLoss(bondDisposal, bondAcquisition),
    feesCzk: bondFees,
    testNote: 'Informativní. Uvedený lot je držen déle než tři roky.',
  },
  {
    productGroup: 'other',
    tradeCount: 0,
    incomeCzk: zero,
    expenseCzk: zero,
    gainLossCzk: zero,
    feesCzk: zero,
    testNote: 'Žádný realizovaný obchod.',
  },
];

export const sampleReport: TaxReport = {
  clientName: 'Ukázkový klient',
  accountId: 'UCT-0001',
  taxYear: 2025,
  periodFrom: '2025-01-01',
  periodTo: '2025-12-31',
  issuedOn: '2026-11-03',
  includedProductGroups: ['crypto', 'securities'],
  summaries,
  lots: [...cryptoLots, bondLot],
  securities: [bondDetail],
  incomes: [],
  faq: [
    {
      question: 'Musím report někam odevzdat?',
      answer:
        'Report je podklad pro vaši evidenci. Sám o sobě se nikam neodesílá a nenahrazuje daňové přiznání. Jak s ním naložit, posuďte s daňovým poradcem.',
    },
    {
      question: 'Co znamená údaj N/A?',
      answer:
        'N/A znamená, že se pole na daný produkt nevztahuje. Nula je naopak skutečná nulová částka, například nulový poplatek nebo nulová srážková daň.',
    },
    {
      question: 'Jak se v tabulce pozná zisk a ztráta?',
      answer:
        'Zisk je uveden se znaménkem plus a ztráta se znaménkem minus. Barva řádek jen doplňuje, rozhodující je znaménko.',
    },
    {
      question: 'Je časový test daňovým posouzením?',
      answer:
        'Údaj o držení déle než tři roky je jen informativní evidence. Délka testu a případné osvobození závisí na druhu aktiva a na pravidlech pro daný rok. Report to neposuzuje.',
    },
  ],
  texts: defaultReportTexts,
};
