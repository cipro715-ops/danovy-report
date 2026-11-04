# Daňový report

Interní aplikace Pluso, která z CSV exportu historie účtu klienta sestaví daňový report (PDF) za zvolený daňový rok.

Výpočet pokrývá kryptoměny a návrh exportu v2 pro akcie, ETF, fondy a korporátní dluhopisy. Model transakce nese ISIN, nominál, zemi emitenta, datum vypořádání, alikvotní úrokový výnos (AÚV) a srážkovou daň. Hodnota `null` znamená „nevztahuje se na tento produkt“ a musí zůstat odlišitelná od nuly. Tvar v2 Pluso ještě nepotvrdilo.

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

## Nasazení na Cloudflare Pages

Web se nasazuje jako statický výstup `apps/web/dist` na Cloudflare Pages a celá adresa se schová za Cloudflare Access. Aplikace nemá adresy v prohlížeči (vše je jedna stránka `/`), proto v `public/` není soubor `_redirects`. Vite soubory z `apps/web/public/` zkopíruje do výstupu buildu, včetně `_headers` a `robots.txt`.

Do repozitáře ani do proměnných v Cloudflare nepatří reálný CSV export klienta. V gitu smí zůstat jen anonymizovaná ukázka v `packages/core/test/fixtures/`.

Názvy tlačítek níže jsou z dokumentace Cloudflare k 3. 11. 2026: [Git integration](https://developers.cloudflare.com/pages/get-started/git-integration/), [Build image](https://developers.cloudflare.com/pages/configuration/build-image/), [Known issues](https://developers.cloudflare.com/pages/platform/known-issues/) a [One-time PIN](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/).

### 1. Účet Cloudflare

1. Otevřete [dash.cloudflare.com](https://dash.cloudflare.com/) a založte účet (e-mail a heslo).
2. Až se přihlásíte, v levém menu zvolte **Workers & Pages**.

### 2. Projekt Pages z Gitu

1. Zvolte **Create application** > **Pages** > **Connect to Git**.
2. Zvolte **GitHub**. Otevře se stránka GitHubu **Install & Authorize**.
3. Na té stránce GitHubu povolte Cloudflare jen pro repozitář `danovy-report` (volba jen vybraných repozitářů, ne všech). Pak instalaci potvrďte.
4. Zpět v Cloudflare vyberte repozitář `danovy-report` a zvolte **Begin setup**.

### 3. Build, který má Luděk vyplnit

Obrazovka se jmenuje **Set up builds and deployments**.

| Pole                             | Hodnota                                                                                               |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Project name                     | `danovy-report` (adresa bude `danovy-report.pages.dev`; subdoménu `*.pages.dev` později nejde změnit) |
| Production branch                | `main`                                                                                                |
| Framework preset                 | nechat prázdné. Preset Vite by nastavil špatný příkaz i složku, protože web je v monorepu             |
| Root directory (advanced) > Path | nechat prázdné. Build musí začínat v kořeni repozitáře, kde je `pnpm-lock.yaml`                       |
| Build command                    | `pnpm install --frozen-lockfile && pnpm --filter @danovy-report/web build`                            |
| Build output directory           | `apps/web/dist`                                                                                       |

Proměnné prostředí (Environment variables), stejné pro **Production** i **Preview**:

| Name           | Value     |
| -------------- | --------- |
| `NODE_VERSION` | `22`      |
| `PNPM_VERSION` | `10.33.4` |

`NODE_VERSION` drží Node na řadě 22. Stejnou řadu už říká soubor `.nvmrc` v kořeni. `PNPM_VERSION` musí sedět s polem `packageManager` v `package.json`, jinak Pages použije starší pnpm a instalace se zamčeným lockfile spadne.

Pak zvolte **Save and Deploy**. První build chvíli trvá. Hotový web je na `https://danovy-report.pages.dev`.

Každý pull request ve stejném repozitáři dostane náhled na adrese `https://<náhodný-hash>.danovy-report.pages.dev`. Náhled z forku GitHub nevytvoří.

### 4. Jednorázový kód (One-time PIN)

1. V dashboardu otevřete **Zero Trust**. Když Zero Trust ještě nemáte, Cloudflare vás nejdřív provede jeho založením.
2. Jděte na **Integrations** > **Identity providers**.
3. Pod **Your identity providers** zvolte **Add new identity provider** a pak **One-time PIN**.

### 5. Access pro produkci i náhledy

Tlačítko v Pages chrání nejdřív jen náhledy, ne produkční `*.pages.dev`. Postup je proto ze stránky Known issues:

1. **Workers & Pages** > projekt `danovy-report` > **Settings** > **Enable access policy**.
2. U vzniklé politiky zvolte **Manage**.
3. V **Access** > **Applications** otevřete projekt a zvolte **Configure**.
4. V **Public hostname** smažte ve sloupci **Subdomain** hvězdičku `*` a uložte (**Save**). Když to Cloudflare odmítne kvůli názvu, název aplikace upravte, ať je jedinečný.
5. Vraťte se do projektu Pages > **Settings** > **General** a **Enable access policy** zapněte znovu.
6. Mají teď být dvě aplikace: jedna pro `danovy-report.pages.dev` a druhá pro náhledy `*.danovy-report.pages.dev`.

U obou aplikací nastavte stejný přístup. Otevřete **Zero Trust** > **Access controls** > **Applications**, aplikaci zvolte a u politiky nechte jen toto:

| Action | Rule type | Selector      | Value                                                 |
| ------ | --------- | ------------- | ----------------------------------------------------- |
| Allow  | Include   | Emails        | jedna konkrétní adresa, například `ludek@example.com` |
| Allow  | Require   | Login Methods | `One-time PIN`                                        |

Access bez vyhovující Allow politiky nikoho nepustí. Nepřidávejte Include **Everyone** ani samotné Include **Login Methods** / `One-time PIN` bez e-mailu: to by pustilo každého, komu lze kód poslat.

U aplikace zapněte jako způsob přihlášení jen **One-time PIN**. **Apply instant authentication** nechte vypnuté, ať je vidět stránka, kam se zadává e-mail.

Když později přidáte vlastní doménu, Pages ji touto politikou nezakryje. V **Zero Trust** > **Access controls** > **Applications** zvolte **Create new application** > **Self-hosted and private**, pak **Add public hostname**, vyberte tu doménu a dejte jí stejnou Allow politiku. Bez toho se na vlastní doméně přihlášení jen zobrazí a nebude fungovat.

### 6. Kontrola

Otevřete produkční adresu v anonymním okně. Musí se objevit přihlášení Cloudflare Access, ne rovnou report. Zadejte povolený e-mail, zvolte **Send login code**, kód z pošty vložte a zvolte **Sign in**. Teprve potom se načte aplikace. Stejnou zkoušku zopakujte na jedné adrese náhledu (`https://<hash>.danovy-report.pages.dev`).

Kód platí deset minut a jen jednou. Když pošta kód „rozklikne“ dřív, požádejte o nový. Odesílatel je `noreply@notify.cloudflare.com`.
