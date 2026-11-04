/**
 * Source labels (`Typ transakce`, later fixed codes such as `CRYPTO_BUY`)
 * mapped onto the kinds the core understands. The table is data: Pluso can
 * add a code without a calculation change.
 */
export const TRADE_KINDS = [
  'crypto-buy',
  'crypto-sell',
  'securities-buy',
  'securities-sell',
] as const;
export const MOVEMENT_KINDS = ['deposit', 'withdrawal', 'p2p-in', 'p2p-out', 'fx'] as const;
export const INCOME_KINDS = ['dividend', 'coupon', 'interest'] as const;

export type TradeKind = (typeof TRADE_KINDS)[number];
export type MovementKind = (typeof MOVEMENT_KINDS)[number];
export type IncomeKind = (typeof INCOME_KINDS)[number];
export type SourceKind = TradeKind | MovementKind | IncomeKind;

export interface TypeMappingRule {
  /** Exact label, or the stable stem when `match` is `prefix` (a phone may follow). */
  readonly pattern: string;
  readonly match: 'exact' | 'prefix';
  readonly kind: SourceKind;
}

/**
 * Default Pluso wording.
 *
 * The sample export spells the incoming transfer "Prěvod" (P + r + ě U+011B),
 * not "Převod" (P + ř + e). "Přěvod" (P + ř + ě) is accepted as well.
 * Matching is by prefix so the counterparty phone in the label is not part of the key.
 */
export const DEFAULT_TYPE_MAPPING: readonly TypeMappingRule[] = [
  { pattern: 'Nákup kryptoměny', match: 'exact', kind: 'crypto-buy' },
  { pattern: 'Prodej kryptoměny', match: 'exact', kind: 'crypto-sell' },
  { pattern: 'Dotace uživatelského konta', match: 'exact', kind: 'deposit' },
  { pattern: 'Výběr z uživatelského konta', match: 'exact', kind: 'withdrawal' },
  { pattern: 'Převod od uživatele', match: 'prefix', kind: 'p2p-in' },
  { pattern: 'Pr\u011bvod od uživatele', match: 'prefix', kind: 'p2p-in' },
  { pattern: 'P\u0159\u011bvod od uživatele', match: 'prefix', kind: 'p2p-in' },
  { pattern: 'Převod uživateli', match: 'prefix', kind: 'p2p-out' },
  { pattern: 'Pr\u011bvod uživateli', match: 'prefix', kind: 'p2p-out' },
  { pattern: 'P\u0159\u011bvod uživateli', match: 'prefix', kind: 'p2p-out' },
  { pattern: 'Nákup akcie', match: 'exact', kind: 'securities-buy' },
  { pattern: 'Prodej akcie', match: 'exact', kind: 'securities-sell' },
  { pattern: 'Nákup ETF', match: 'exact', kind: 'securities-buy' },
  { pattern: 'Prodej ETF', match: 'exact', kind: 'securities-sell' },
  { pattern: 'Nákup podílového listu', match: 'exact', kind: 'securities-buy' },
  { pattern: 'Odkup podílového listu', match: 'exact', kind: 'securities-sell' },
  { pattern: 'Nákup dluhopisu', match: 'exact', kind: 'securities-buy' },
  { pattern: 'Prodej dluhopisu', match: 'exact', kind: 'securities-sell' },
  { pattern: 'Splacení jistiny', match: 'exact', kind: 'securities-sell' },
  { pattern: 'Směna měny', match: 'exact', kind: 'fx' },
  { pattern: 'Výplata dividendy', match: 'exact', kind: 'dividend' },
  { pattern: 'Výplata kupónu', match: 'exact', kind: 'coupon' },
  { pattern: 'Připsání úroku', match: 'exact', kind: 'interest' },
];

const KNOWN_KINDS: ReadonlySet<string> = new Set<string>([
  ...TRADE_KINDS,
  ...MOVEMENT_KINDS,
  ...INCOME_KINDS,
]);

export function isTradeKind(kind: SourceKind): kind is TradeKind {
  return (
    kind === 'crypto-buy' ||
    kind === 'crypto-sell' ||
    kind === 'securities-buy' ||
    kind === 'securities-sell'
  );
}

export function isIncomeKind(kind: SourceKind): kind is IncomeKind {
  return kind === 'dividend' || kind === 'coupon' || kind === 'interest';
}

export function isKnownKind(kind: string): kind is SourceKind {
  return KNOWN_KINDS.has(kind);
}

/**
 * Exact rules win over prefixes. The first matching prefix in table order wins,
 * so a longer stem should be listed before a shorter one.
 */
export function resolveSourceKind(
  type: string,
  mapping: readonly TypeMappingRule[],
): SourceKind | undefined {
  const trimmed = type.trim();
  for (const rule of mapping) {
    if (rule.pattern.length === 0) {
      continue;
    }
    if (rule.match === 'exact' && trimmed === rule.pattern) {
      return rule.kind;
    }
  }
  for (const rule of mapping) {
    if (rule.pattern.length === 0 || rule.match !== 'prefix') {
      continue;
    }
    if (trimmed.startsWith(rule.pattern)) {
      return rule.kind;
    }
  }
  return undefined;
}
