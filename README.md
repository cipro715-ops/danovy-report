# Daňový report

Interní aplikace Pluso, která z CSV exportu historie účtu klienta sestaví daňový report (PDF) za zvolený daňový rok.

MVP pokrývá jen kryptoměny. Cenné papíry (broker) přijdou později, ale model transakce už nese jejich pole: ISIN, nominál, země emitenta, datum vypořádání, alikvotní úrokový výnos (AÚV) a srážkovou daň. Hodnota `null` znamená „nevztahuje se na tento produkt“ a musí zůstat odlišitelná od nuly.

Délka časového testu v letech, limit hodnotového testu v CZK a rok, od kterého pravidla platí, jsou údaje v konfiguraci `TaxYearRules` (podle daňového roku a produktové skupiny). Ve výpočetní logice se nesmí natvrdo zapsat.

V repozitáři je pouze anonymizovaná ukázka exportu v `packages/core/test/fixtures/pluso-export-vzor.csv`. Skutečná klientská data sem nepatří — repozitář je veřejný.

## Rozložení

| Cesta                      | Účel                                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `packages/core`            | Sdílené výpočetní jádro pro prohlížeč i Node. Peníze a množství jdou výhradně přes `decimal.js`. Testy jsou Vitest. |
| `packages/report-template` | React šablona daňového reportu (náhled i tisk). Částky jdou přes `Decimal` z jádra. Styly a fonty jsou v balíčku.   |
| `apps/web`                 | React + Vite. Náhled A4, přepínač náhled/tisk a nahrání CSV exportu v prohlížeči.                                   |
| `apps/api`                 | HTTP API (Fastify) s endpointem `GET /health`.                                                                      |
| `apps/api/migrations`      | Místo pro SQL migrace PostgreSQL. Schéma zatím není.                                                                |
| `docker-compose.yml`       | Lokální PostgreSQL.                                                                                                 |

`@danovy-report/core` nepoužívá DOM. Workspace (Vite, Vitest, `tsc`) bere zdrojové `.ts`. Příkaz `pnpm build` navíc sestaví `packages/core/dist` jako ESM pro Node.

## Požadavky

- Node.js 22 nebo novější (viz `.nvmrc`)
- pnpm 10 — verze je v poli `packageManager` (`corepack enable`)

## Příkazy

```bash
pnpm install
pnpm lint
pnpm typecheck
pnpm build
pnpm test
```

Vývoj:

```bash
pnpm dev:web   # http://localhost:5173
pnpm dev:api   # http://localhost:3001/health
```

Databáze (API se na ni zatím nepřipojuje):

```bash
docker compose up -d
```

Postgres poslouchá na `localhost:5432`, databáze `danovy_report`, uživatel i heslo `danovy`. Údaje jsou jen pro lokální vývoj.
