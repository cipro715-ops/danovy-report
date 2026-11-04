import { InsufficientHoldingsError, InvalidTradeError } from './errors.js';
import {
  acquisitionCost,
  feeTreatmentForGroup,
  resolveFeeTreatment,
  saleProceeds,
  type CalculationOptions,
  type FeeTreatment,
} from './fee-treatment.js';
import { decimal, type Decimal } from './money.js';
import type { Trade } from './model.js';
import type { SecuritiesSubtype } from './transaction.js';
import { holdingPeriodOf, parseBookedAt, type HoldingPeriod } from './prague-time.js';

const ZERO = decimal('0');

/** One slice of a sale matched to a single acquisition lot. */
export interface FifoLotRow {
  readonly asset: string;
  readonly productGroup: 'crypto' | 'securities';
  /** Share, ETF, fund, or bond. `null` for crypto and when the export has no ISIN group. */
  readonly subtype: SecuritiesSubtype | null;
  /** Queue key: ISIN when present, otherwise the asset code. */
  readonly instrumentKey: string;
  readonly quoteCurrency: string;
  readonly saleOperationId: string;
  readonly soldAt: string;
  readonly lotOperationId: string;
  readonly acquiredAt: string;
  readonly quantity: Decimal;
  /** Full precision. The year report rounds reported CZK to haléře. */
  readonly costBasisCzk: Decimal;
  readonly proceedsCzk: Decimal;
  readonly gainLossCzk: Decimal;
  /** Same allocation in the trade's quote currency, before the jednotný kurz. */
  readonly costBasisQuote: Decimal;
  readonly proceedsQuote: Decimal;
  readonly gainLossQuote: Decimal;
  readonly holdingPeriod: HoldingPeriod;
  readonly feeTreatment: FeeTreatment;
}

/** What remains of a buy after every later sale in the history. */
export interface OpenLot {
  readonly asset: string;
  readonly sourceOperationId: string;
  readonly acquiredAt: string;
  readonly quantity: Decimal;
  readonly costBasisCzk: Decimal;
}

export interface FifoResult {
  readonly feeTreatment: FeeTreatment;
  readonly rows: readonly FifoLotRow[];
  readonly openLots: readonly OpenLot[];
}

interface MutableLot {
  readonly asset: string;
  readonly operationId: string;
  readonly acquiredAt: string;
  /** Settlement date when present, otherwise the trade timestamp. Used only for the time test. */
  readonly timeTestAcquiredAt: string;
  readonly sequence: number;
  remainingQty: Decimal;
  remainingCost: Decimal;
  remainingQuoteCost: Decimal;
}

interface AssetLots {
  lots: MutableLot[];
  cursor: number;
}

/**
 * FIFO matching over the whole account history.
 * Securities queues are per ISIN. Crypto and any row without an ISIN use the asset code.
 * A sale that asks for more than the lots still open throws `InsufficientHoldingsError`
 * and does not invent a zero cost. Trades with no CZK amount (missing jednotný kurz)
 * are left out so an earlier year can still be calculated.
 */
export function computeFifo(trades: readonly Trade[], options?: CalculationOptions): FifoResult {
  const priced = trades.filter((trade) => trade.czkAmount !== null);
  const feeTreatment = uniformFeeTreatment(priced, options);
  const sorted = sortTrades(priced);
  const assets = new Map<string, AssetLots>();
  const rows: FifoLotRow[] = [];

  for (const trade of sorted) {
    assertTrade(trade);
    const treatment = feeTreatmentForGroup(trade.productGroup, options);
    const key = instrumentKey(trade);
    if (trade.side === 'buy') {
      const state = assetState(assets, key);
      state.lots.push({
        asset: trade.asset,
        operationId: trade.sourceOperationId,
        acquiredAt: trade.bookedAt,
        timeTestAcquiredAt: timeTestInstant(trade),
        sequence: trade.sequence,
        remainingQty: trade.quantity,
        remainingCost: acquisitionCost(trade, treatment),
        remainingQuoteCost: trade.quoteAmount,
      });
      continue;
    }
    rows.push(...consumeSale(assetState(assets, key), trade, treatment));
  }

  return { feeTreatment, rows, openLots: collectOpenLots(assets) };
}

function uniformFeeTreatment(
  trades: readonly Trade[],
  options: CalculationOptions | undefined,
): FeeTreatment {
  const first = trades[0];
  if (!first) {
    return resolveFeeTreatment(options);
  }
  const treatment = feeTreatmentForGroup(first.productGroup, options);
  const mixed = trades.some(
    (trade) => feeTreatmentForGroup(trade.productGroup, options) !== treatment,
  );
  return mixed ? resolveFeeTreatment(options) : treatment;
}

function sortTrades(trades: readonly Trade[]): Trade[] {
  return trades
    .map((trade) => ({ trade, instant: parseBookedAt(trade.bookedAt, null).getTime() }))
    .sort((left, right) => {
      if (left.instant !== right.instant) {
        return left.instant < right.instant ? -1 : 1;
      }
      return left.trade.sequence - right.trade.sequence;
    })
    .map((item) => item.trade);
}

/**
 * Instant used for the time test.
 * Securities use the settlement date. A missing date falls back to the trade timestamp.
 * Crypto has no settlement date. Noon UTC keeps that calendar day in Europe/Prague.
 */
function timeTestInstant(trade: Trade): string {
  if (trade.productGroup === 'securities' && trade.settlementDate) {
    return `${trade.settlementDate}T12:00:00Z`;
  }
  return trade.bookedAt;
}

/** ISIN when the export has one, otherwise the asset code (crypto). */
export function instrumentKey(trade: Pick<Trade, 'isin' | 'asset'>): string {
  const isin = trade.isin?.trim() ?? '';
  return isin === '' ? trade.asset : isin;
}

function assertTrade(trade: Trade): void {
  if (trade.side !== 'buy' && trade.side !== 'sell') {
    throw new InvalidTradeError(`Trade ${trade.sourceOperationId} has an unknown side.`);
  }
  if (trade.asset.trim() === '') {
    throw new InvalidTradeError(`Trade ${trade.sourceOperationId} has no asset.`);
  }
  if (!trade.quantity.gt(ZERO)) {
    throw new InvalidTradeError(`Trade ${trade.sourceOperationId} has a non-positive quantity.`);
  }
  if (trade.czkAmount === null) {
    throw new InvalidTradeError(`Trade ${trade.sourceOperationId} has no CZK amount.`);
  }
  if (trade.czkAmount.isNegative()) {
    throw new InvalidTradeError(`Trade ${trade.sourceOperationId} has a negative CZK amount.`);
  }
  parseBookedAt(trade.bookedAt, null);
}

function assetState(assets: Map<string, AssetLots>, asset: string): AssetLots {
  const existing = assets.get(asset);
  if (existing) {
    return existing;
  }
  const created: AssetLots = { lots: [], cursor: 0 };
  assets.set(asset, created);
  return created;
}

function consumeSale(state: AssetLots, trade: Trade, treatment: FeeTreatment): FifoLotRow[] {
  const available = availableQuantity(state);
  if (available.lt(trade.quantity)) {
    throw new InsufficientHoldingsError(
      trade.asset,
      trade.sourceOperationId,
      trade.quantity,
      available,
    );
  }

  const proceedsTotal = saleProceeds(trade, treatment);
  const quoteTotal = trade.quoteAmount;
  let remainingQty = trade.quantity;
  let remainingProceeds = proceedsTotal;
  let remainingQuote = quoteTotal;
  const rows: FifoLotRow[] = [];

  while (remainingQty.gt(ZERO)) {
    const lot = state.lots[state.cursor];
    if (!lot || lot.remainingQty.lte(ZERO)) {
      throw new InsufficientHoldingsError(
        trade.asset,
        trade.sourceOperationId,
        trade.quantity,
        available,
      );
    }

    const take = decimalMin(lot.remainingQty, remainingQty);
    const closesLot = take.equals(lot.remainingQty);
    const closesSale = take.equals(remainingQty);
    const proportionalCost = lot.remainingCost.times(take).div(lot.remainingQty);
    const cost = closesLot ? lot.remainingCost : decimalMin(proportionalCost, lot.remainingCost);
    const proportionalQuoteCost = lot.remainingQuoteCost.times(take).div(lot.remainingQty);
    const quoteCost = closesLot
      ? lot.remainingQuoteCost
      : decimalMin(proportionalQuoteCost, lot.remainingQuoteCost);
    const proportionalProceeds = proceedsTotal.times(take).div(trade.quantity);
    const proceeds = closesSale
      ? remainingProceeds
      : decimalMin(proportionalProceeds, remainingProceeds);
    const proportionalQuote = quoteTotal.times(take).div(trade.quantity);
    const quoteProceeds = closesSale
      ? remainingQuote
      : decimalMin(proportionalQuote, remainingQuote);

    rows.push({
      asset: trade.asset,
      productGroup: trade.productGroup,
      subtype: trade.subtype,
      instrumentKey: instrumentKey(trade),
      quoteCurrency: trade.quoteCurrency,
      saleOperationId: trade.sourceOperationId,
      soldAt: trade.bookedAt,
      lotOperationId: lot.operationId,
      acquiredAt: lot.acquiredAt,
      quantity: take,
      costBasisCzk: cost,
      proceedsCzk: proceeds,
      gainLossCzk: proceeds.minus(cost),
      costBasisQuote: quoteCost,
      proceedsQuote: quoteProceeds,
      gainLossQuote: quoteProceeds.minus(quoteCost),
      holdingPeriod: holdingPeriodOf(lot.timeTestAcquiredAt, timeTestInstant(trade)),
      feeTreatment: treatment,
    });

    lot.remainingQty = lot.remainingQty.minus(take);
    lot.remainingCost = lot.remainingCost.minus(cost);
    lot.remainingQuoteCost = lot.remainingQuoteCost.minus(quoteCost);
    remainingQty = remainingQty.minus(take);
    remainingProceeds = remainingProceeds.minus(proceeds);
    remainingQuote = remainingQuote.minus(quoteProceeds);
    if (closesLot) {
      state.cursor += 1;
    }
  }

  return rows;
}

function availableQuantity(state: AssetLots): Decimal {
  let total = ZERO;
  for (let index = state.cursor; index < state.lots.length; index += 1) {
    const lot = state.lots[index];
    if (lot) {
      total = total.plus(lot.remainingQty);
    }
  }
  return total;
}

function collectOpenLots(assets: Map<string, AssetLots>): OpenLot[] {
  const open: (OpenLot & { sequence: number })[] = [];
  for (const state of assets.values()) {
    for (let index = state.cursor; index < state.lots.length; index += 1) {
      const lot = state.lots[index];
      if (!lot || lot.remainingQty.lte(ZERO)) {
        continue;
      }
      open.push({
        asset: lot.asset,
        sourceOperationId: lot.operationId,
        acquiredAt: lot.acquiredAt,
        quantity: lot.remainingQty,
        costBasisCzk: lot.remainingCost,
        sequence: lot.sequence,
      });
    }
  }
  open.sort((left, right) => {
    const byAsset = left.asset.localeCompare(right.asset);
    if (byAsset !== 0) {
      return byAsset;
    }
    return left.sequence - right.sequence;
  });
  return open.map((lot) => ({
    asset: lot.asset,
    sourceOperationId: lot.sourceOperationId,
    acquiredAt: lot.acquiredAt,
    quantity: lot.quantity,
    costBasisCzk: lot.costBasisCzk,
  }));
}

function decimalMin(left: Decimal, right: Decimal): Decimal {
  return left.lte(right) ? left : right;
}
