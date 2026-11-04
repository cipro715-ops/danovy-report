# Testovací export Pluso – všechny produktové skupiny (fiktivní data)

Soubor: `pluso-export-test-vsechny-skupiny.csv` (81 řádků, historie 2021–2026, zdaňovací rok k testu: 2025).
Generuje ho `generate.py`; zůstatky se počítají skriptem, takže kontrola sloupce `Zůstatek` musí projít.

## Formát (návrh v2, zatím NEschválený)

Prvních 8 sloupců je beze změny podle dnešního exportu. Za ně přidáno 8 sloupců pro cenné papíry:
`Produktová skupina, Název, ISIN, Nominál, Země emitenta, Datum vypořádání, AÚV, Sražená daň`.

- `Měna` u aktiva = kód instrumentu (BTC, ETH, AAPL, MSFT, IWDA, TFOND, TBOND); zůstatek se vede po tomto kódu.
- Obchod = 2 řádky se stejným `ID obchodu` (peněžní noha + noha aktiva). Poplatek je v kurzu u všech skupin (potvrdil Luděk): u obchodů je `Poplatek` vždy 0 a celá cena je v `Částka`. Nenulový poplatek zůstává jen u P2P převodu.
- Dluhopis: cena v % nominálu; peněžní noha obsahuje cenu + AÚV, AÚV je i zvlášť ve sloupci `AÚV`.
- Dividenda / kupón / úrok: `Částka` = čistá připsaná částka, `Sražená daň` = srážka (hrubá = součet).
- Fond TFOND a dluhopis TBOND jsou fiktivní (ISIN `CZ00999900..`), akcie/ETF jsou reálné tituly s vymyšlenými cenami.
- Telefonní čísla v P2P jsou fiktivní (+420600000001/2), včetně překlepu „Prěvod od uživatele“ z ostrého exportu.

## Očekávané FIFO loty prodejů v roce 2025

| Datum prodeje    | Instrument       | Lot (datum nákupu, množství)          | > 3 roky         |
| ---------------- | ---------------- | ------------------------------------- | ---------------- |
| 2025-01-01 00:20 | ETH              | 2021-11-20, 0,2 (zbytek lotu)         | Ano              |
| 2025-02-11       | AAPL             | 2022-05-06, 6 ks                      | Ne               |
| 2025-03-12       | BTC              | 2021-03-11, 0,04 · 2022-04-20, 0,01   | Ano · Ne         |
| 2025-05-14       | TFOND            | 2022-09-01, 5000 ks                   | Ne               |
| 2025-06-10       | TBOND            | 2022-11-03, 1 ks                      | Ne               |
| 2025-06-30 14:00 | ETH              | 2022-06-30 14:00, 0,2 (přesně 3 roky) | Ne (nepřesahuje) |
| 2025-07-01       | ETH              | 2022-06-30, 0,1                       | Ano              |
| 2025-08-19       | BTC              | 2022-04-20, 0,03 · 2023-04-12, 0,01   | Ano · Ne         |
| 2025-09-16       | IWDA             | 2022-06-15, 20 ks · 2023-05-10, 5 ks  | Ano · Ne         |
| 2025-10-03       | TBOND (splacení) | 2022-11-03, 2 ks                      | Ne               |
| 2025-10-07       | AAPL             | 2022-05-06, 4 ks · 2024-09-03, 2 ks   | Ano · Ne         |

Příjmy z prodeje krypta 2025: 234 200 Kč (hodnotový test překročen).

## Okrajové případy

- Prodej 2025-01-01 00:20 SEČ (v UTC ještě 2024) patří do roku 2025.
- Výběr 2025-12-31 23:30 SEČ (v UTC už 2026) patří do roku 2025.
- Řádky z roku 2026 se do reportu 2025 nesmí dostat, ale FIFO je musí znát.
- Prodej přesně v den výročí 3 let, prodej přes více lotů, částečný prodej lotu.
- Tři měny hotovosti (CZK, USD, EUR), směny měn, zlomkové podíly fondu, AÚV při nákupu i prodeji.
