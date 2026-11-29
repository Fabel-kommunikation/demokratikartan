# Källförteckning (fas 0)

Verifierad 2026-11-29. Varje dataset på kartan ska ha en rad här. Pipelinen (fas 2) hämtar
från källorna nedan och skriver ursprung, hämtningstid och kontrollresultat i `manifest.json`.

## Geografi

| Vad | Källa | Anmärkning |
|---|---|---|
| RegSO 2025 (3 363 områden, version 2025_v2) | SCB geodata WFS `https://geodata.scb.se/geoserver/stat/wfs`, lager `stat:RegSO_2025` | Ersätter RegSO 2020_v2 som fas 1 bygger på. |
| DeSO 2025 (6 160 områden) | Samma WFS, lager `stat:DeSO_2025` | Har fältet `regsokod`, alltså nyckeln DeSO → RegSO 2025. Behövs för valskattningen. |
| RegSO 2020 / DeSO 2018 | Samma WFS, `stat:RegSO_2020`, `stat:DeSO_2018` | Behövs för att översätta äldre serier och utanförskapslistan till RegSO 2025. |
| Valdistrikt 2026 | Valmyndigheten, `valdistrikt-riket-2026.zip` (även per län) på sidan *Rådata val 2026* | Gränser för valdistrikt 2026. |
| Valdistrikt 2022 | Valmyndigheten, zip per län på sidan *Rådata från val 2002–2022* | Behövs för att testa skattningsmetoden mot SCB:s facit för 2022. |

## Statistik från SCB (PxWebApi 2.0, `https://statistikdatabasen.scb.se/api/v2/`)

| Dataset på kartan | Tabell | Perioder | Geografi | Anmärkning |
|---|---|---|---|---|
| Folkmängd (vikter och nämnare) | TAB6574 | 2010–2025, årlig | DeSO, RegSO | Används för befolkningsviktning, inte som egen karta i första hand. |
| Arbetslöshet | TAB6680 (även TAB7018 för 2024) | 2020–2024, årlig | RegSO | Gamla appen visade arbetslösa 20–64 år delat med hela befolkningen 20–64 år för 2023, märkt 2024. Det är inte arbetslöshetstalet. Ingen kvartalsvis RegSO-serie hittad hos SCB. |
| Utbildningsnivå 25–65 år | TAB6534 | 2024–2025 | RegSO 2025 | Gamla appens utbildningsvärden är ännu inte spårade till exakt tabell. |
| Valdeltagande 2022 (riksdag, region, kommun) | TAB5748 | 2022 | RegSO 2020 | Publicerad 2025-05-20, alltså cirka 2,5 år efter valet. Facit för att testa skattningen. |
| Valdeltagande per kommun | TAB2707 | t.o.m. 2026 | kommun | Kontrollsumma för skattningen 2026. |
| Socioekonomiskt index (SEI) | TAB6586 (000008IT) | 2023 | RegSO | Det som gamla appen visade. SCB avvecklar indexet, ska ersättas. |
| **Ersättare för SEI, alternativ 1:** låg ekonomisk standard | TAB6685 | 2011–2024 | RegSO (2025 från 2024) | Lång serie, redan på RegSO 2025. Rekommenderas. |
| **Ersättare för SEI, alternativ 2:** andel försörjningsstöd av nettoinkomsten | TAB5749 | t.o.m. 2023 | RegSO 2020 | Serien slutar 2023 och ligger på gammal indelning. |
| (Delindikatorer i SEI) | TAB6586, IW (låg ekonomisk standard), IX (ekonomiskt bistånd och/eller långtidsarbetslösa) | 2023 | RegSO | Upphör med indexet. |

## Valmyndigheten (val.se)

| Vad | Fil | Anmärkning |
|---|---|---|
| Röster och valdeltagande per valdistrikt 2026, slutligt (riksdag, region, kommun) | `roster-per-distrikt-slutligt-antal-roster-inklusive-totalt-valdeltagande-{riksdagsvalet,regionvalen,kommunvalen}-2026.xlsx` | Bara valdeltagandet används, aldrig partiresultat. |
| Röstberättigade per valdistrikt 2026 | `antal-rostberattigade-per-valdistrikt-...-2026...xlsx` | Nämnare. |
| Jämförelse valdistrikt 2022–2026 | `valdistrikt-jamforelser-mellan-2022-och-2026.xlsx` | |
| Röster och valdeltagande per valdistrikt 2022, slutligt | `Roster-per-distrikt-slutligt-antal-roster-inklusive-totalt-valdeltagande-riksdagsvalet-2022.xlsx` m.fl. | För metodtest mot TAB5748. |

Filernas kolumnformat kontrolleras när pipelinen byggs i fas 2.

## Partnerfiler (laddas upp i `data/partners/`)

| Dataset | Fil | Perioder | Geografi |
|---|---|---|---|
| Studieförbundsdeltagare | `studieforbund/scb-uppdrag_deltagare-folkbildning-regso_2014-2023-2024.xlsx` | 2014, 2023, 2024 (2025 kommer) | RegSO 2020 |
| Typ av geografi A/B/C (landsbygd, tätort, centralort) | `geografityp/scb-uppdrag_regso-klassificering.xlsx` | okänt år | RegSO 2020 |
| Fysiska biblioteksbesök | `bibliotek/kb_biblioteksstatistik_2025.xlsx` (KB, per bibliotek) | 2025 | summeras till kommun: typ folkbib + folkskolbib, kolumn Besok01 |

## Manuella listor

| Dataset | Fil | Källa |
|---|---|---|
| Regeringens 179 utanförskapsområden (lista 2026-02-10) | `data/manuella-listor/utanforskapsomraden_2026-02.csv` | regeringen.se. Alla 179 matchar RegSO 2020_v2; översätts till RegSO 2025 i fas 2. |

## Öppna frågor

1. Kvartalsvis arbetslöshet: SCB har bara årlig registerstatistik per RegSO (TAB6680). Avsåg Max en annan källa, till exempel Arbetsförmedlingen?
2. Ersättare för SEI: låg ekonomisk standard (TAB6685) eller försörjningsstöd (TAB5749)?
