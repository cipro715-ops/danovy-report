import { InsufficientHoldingsError, InvalidTradeError } from './errors.js';
import {
  acquisitionCost,
  resolveFeeTreatment,
  saleProceeds,
  type CalculationOptions,
  type FeeTreatment,
} from './fee-treatment.js';
import { decimal, type Decimal } from './money.js';
import type { Trade } from './model.js';
import { holdingPeriodOf, parseBookedAt, type HoldingPeriod } from './prague-time.js';

const ZERO = decimal('0');

/** One slice of a sale matched to a single acquisition lot. */
export interface FifoLotRow {
  readonly asset: string;
  readonly saleOperationId: string;
  readonly soldAt: string;
  readonly lotOperationId: string;
  readonly acquiredAt: string;
  readonly quantity: Decimal;
  readonly costBasisCzk: Decimal;
  readonly proceedsCzk: Decimal;
  readonly gainLossCzk: Decimal;
  readonly holdingPeriod: HoldingPeriod;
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
  readonly sequence: number;
  remainingQty: Decimal;
  remainingCost: Decimal;
}

interface AssetLots {
  lots: MutableLot[];
  cursor: number;
}

/**
 * FIFO matching over the whole account history, one queue per asset.
 * Each sale emits one row per lot it consumes. A sale that asks for more than
 * the lots still open throws `InsufficientHoldingsError` and does not invent a zero cost.
 */
export function computeFifo(trades: readonly Trade[], options?: CalculationOptions): FifoResult {
  const feeTreatment = resolveFeeTreatment(options);
  const sorted = sortTrades(trades);
  const assets = new Map<string, AssetLots>();
  const rows: FifoLotRow[] = [];

  for (const trade of sorted) {
    assertTrade(trade);
    if (trade.side === 'buy') {
      const state = assetState(assets, trade.asset);
      state.lots.push({
        asset: trade.asset,
        operationId: trade.sourceOperationId,
        acquiredAt: trade.bookedAt,
        sequence: trade.sequence,
        remainingQty: trade.quantity,
        remainingCost: acquisitionCost(trade, feeTreatment),
      });
      continue;
    }
    rows.push(...consumeSale(assetState(assets, trade.asset), trade, feeTreatment));
  }

  return { feeTreatment, rows, openLots: collectOpenLots(assets) };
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
  let remainingQty = trade.quantity;
  let remainingProceeds = proceedsTotal;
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
    const proportionalProceeds = proceedsTotal.times(take).div(trade.quantity);
    const proceeds = closesSale
      ? remainingProceeds
      : decimalMin(proportionalProceeds, remainingProceeds);

    rows.push({
      asset: trade.asset,
      saleOperationId: trade.sourceOperationId,
      soldAt: trade.bookedAt,
      lotOperationId: lot.operationId,
      acquiredAt: lot.acquiredAt,
      quantity: take,
      costBasisCzk: cost,
      proceedsCzk: proceeds,
      gainLossCzk: proceeds.minus(cost),
      holdingPeriod: holdingPeriodOf(lot.acquiredAt, trade.bookedAt),
    });

    lot.remainingQty = lot.remainingQty.minus(take);
    lot.remainingCost = lot.remainingCost.minus(cost);
    remainingQty = remainingQty.minus(take);
    remainingProceeds = remainingProceeds.minus(proceeds);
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
