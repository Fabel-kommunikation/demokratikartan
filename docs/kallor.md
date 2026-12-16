# Källförteckning

Verifierad 2026-11-29 (fas 0), uppdaterad i fas 2 när pipelinen byggdes. Varje dataset på kartan ska ha en rad här. Pipelinen (fas 2) hämtar
från källorna nedan och skriver ursprung, hämtningstid och kontrollresultat i `manifest.json`.

## Geografi

| Vad | Källa | Anmärkning |
|---|---|---|
| RegSO 2025 (3 363 områden, version 2025_v2) | SCB geodata WFS `https://geodata.scb.se/geoserver/stat/wfs`, lager `stat:RegSO_2025` | Kartans indelning från fas 2. Kommunnamn från regionlistan i TAB6574. |
| DeSO 2025 (6 160 områden) | Samma WFS, lager `stat:DeSO_2025` | Har fältet `regsokod`, alltså nyckeln DeSO → RegSO 2025. Behövs för valskattningen. |
| RegSO 2020 / DeSO 2018 | Samma WFS, `stat:RegSO_2020` (version 2020_v3), `stat:DeSO_2018` | Används för nyckeln RegSO 2020 → 2025, se [regso-nyckel.md](regso-nyckel.md). |
| Valdistrikt 2026 | Valmyndigheten, `valdistrikt-riket-2026.zip` (även per län) på sidan *Rådata val 2026* | Gränser för valdistrikt 2026. |
| Valdistrikt 2022 | Valmyndigheten, zip per län på sidan *Rådata från val 2002–2022* | Behövs för att testa skattningsmetoden mot SCB:s facit för 2022. |

## Statistik från SCB (PxWebApi 2.0, `https://statistikdatabasen.scb.se/api/v2/`)

Tabellerna innehåller både RegSO 2020-koder (`0114R001`, år t.o.m. 2023) och RegSO 2025-koder (`0114R001_RegSO2025`, år från 2024). Pipelinen läser varje år från den indelning som har data och räknar om RegSO 2020-år med nyckeln.

| Dataset (id) | Tabell | Urval och beräkning | Perioder |
|---|---|---|---|
| Folkmängd (`folkmangd_regso`) | TAB6574 | Totalt, båda könen | 2010–2025 |
| Valdeltagande riksdag/region/kommun per RegSO (`valdeltagande_*_regso`) | TAB5748 | Samtliga 18 år och äldre, båda könen. Registerbaserat, avviker något från officiell statistik. | 2018, 2022 (omräknade) |
| Valdeltagande per kommun (`valdeltagande_*_kommun`) | TAB2707 | Officiellt valdeltagande | 2010–2026 |
| Låg ekonomisk standard (`lag_ekonomisk_standard_regso`) | TAB6685 | Alla åldrar. Ersätter SEI. Omräknade år viktas med antal personer. | 2011–2024 |
| Arbetslöshet per kommun och månad (`arbetsloshet_kommun_manad`) | TAB5663 | BAS03: arbetslöshet 20–65 år, preliminär statistik | 2024-01 och framåt, månadsvis |
| Arbetslöshet (`arbetsloshet_regso`) | TAB6680 | Arbetslösa / arbetskraften, 20–64 år, båda könen. Årligt register (november). | 2020–2024 |
| Förgymnasial / eftergymnasial utbildning (`utbildning_*_regso`) | TAB6534 | Andel av 25–65 år med känd utbildningsnivå | 2024–2025 |
| Socioekonomiskt index, avvecklas (`sei_regso`) | TAB6586 | Indexvärdet (000008IT) | 2020–2024 |

Tabeller som granskats men inte används: TAB7018 (sysselsättning 2024 per bakgrund, ger inte arbetslöshet), TAB5749 (försörjningsstöd, slutar 2023 och ligger på RegSO 2020).

Arbetslöshet per RegSO finns bara årligen hos SCB. Gamla appen visade arbetslösa delat med hela befolkningen 20–64 år; det är inte arbetslöshetstalet och används inte längre.

## Valmyndigheten (val.se)

| Vad | Fil | Anmärkning |
|---|---|---|
| Röster och valdeltagande per valdistrikt 2026, slutligt (riksdag, region, kommun) | `roster-per-distrikt-slutligt-antal-roster-inklusive-totalt-valdeltagande-{riksdagsvalet,regionvalen,kommunvalen}-2026.xlsx` | Bara valdeltagandet används, aldrig partiresultat. |
| Röstberättigade per valdistrikt 2026 | `antal-rostberattigade-per-valdistrikt-...-2026...xlsx` | Nämnare. |
| Jämförelse valdistrikt 2022–2026 | `valdistrikt-jamforelser-mellan-2022-och-2026.xlsx` | |
| Röster och valdeltagande per valdistrikt 2022, slutligt | `Roster-per-distrikt-slutligt-antal-roster-inklusive-totalt-valdeltagande-riksdagsvalet-2022.xlsx` m.fl. | För metodtest mot TAB5748. |

Pipelinen läser bara kolumnerna röster totalt och röstberättigade (2026: bladet `Valdeltagande_distrikt`; 2022: raderna "Valdeltagande" i `roster_*`). Adresserna letas upp på Rådata-sidorna vid varje körning.

| Dataset (id) | Beräkning | Perioder |
|---|---|---|
| Valdeltagande riksdag/region/kommun per RegSO, uppskattning (`valdeltagande_*_regso_skattning`) | Valdistrikt fördelade på RegSO efter var de röstberättigade bor. Tillfälligt tills SCB publicerar 2026. Metod och uppmätt fel: [valskattning.md](valskattning.md). | 2022, 2026 |

## Partnerfiler (laddas upp i `data/partners/`)

| Dataset | Fil | Perioder | Geografi |
|---|---|---|---|
| Studieförbundsdeltagare (antal och per 100 invånare) | `studieforbund/scb-uppdrag_deltagare-folkbildning-regso_2014-2023-2024.xlsx` | 2014, 2023, 2024 (2025 kommer) | RegSO 2025 (alla år) |
| Typ av geografi A/B/C (landsbygd, tätort, centralort) | `geografityp/scb-uppdrag_regso-klassificering.xlsx` | 2024 (invånarkolumnen stämmer med folkmängden 2024) | RegSO 2025 |
| Fysiska biblioteksbesök per 100 invånare | `bibliotek/kb_biblioteksstatistik_2025.xlsx` (KB, per bibliotek) | 2025 | Summeras till kommun: typ folkbib + folkskolbib, kolumn Besok01, delat med folkmängden samma år. Kommuner där något bibliotek saknar Besok01 (eller har 0) visas som saknade. |

## Manuella listor

| Dataset | Fil | Källa |
|---|---|---|
| Regeringens 179 utanförskapsområden (lista 2026-02-10) | `data/manuella-listor/utanforskapsomraden_2026-02.csv` | regeringen.se. Anges på RegSO 2020, översätts till RegSO 2025 med nyckeln. Alla 179 har samma kod i RegSO 2025. |

## Beslut

- Låg ekonomisk standard (TAB6685) ersätter SEI (Max, 2026-11-29).
- Kvartalsvis arbetslöshet: AKU-tabellen (AM0401A) gäller bara riket och kan inte läggas på kartan. I stället visas BAS per kommun och månad (TAB5663) som komplement till den årliga RegSO-serien.
