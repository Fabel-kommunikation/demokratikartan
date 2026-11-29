# Demokratikartan

Karta över lokal demokrati och socioekonomiska förutsättningar per RegSO-område, byggd på öppna data från SCB, Valmyndigheten och partner. Sajten är ett beslutsunderlag, så varje siffra ska gå att spåra till källa, period och inläsningstid.

Arkitektur och faser beskrivs i [planen](https://claude.ai/artifact/SB6nABvNqLSnS3z5Wv6jNm).

## Läge

Fas 1 (sajtens skal) är klar. Sajten visar **testdata** från den gamla appen, tydligt märkt. Fas 2 ersätter den med data som hämtas och kontrolleras av pipelinen.

## Struktur

```
app/                    sidor: / (karta), /embed, /admin (datastatus, ej länkad)
components/             kartan, sidopanelen, tabellen, Fördjupning, Datakällor
lib/data/schema.ts      gemensamt dataformat (manifest och periodfiler), används av pipeline, sajt och tester
lib/data/stats.ts       median, klassgränser och formattering
pipeline/geo/           bygger förenklad RegSO-geometri
pipeline/fixtures/      läser in testdata från den gamla exporten (tas bort i fas 2)
data/manuella-listor/   kontrollerade listor, t.ex. utanförskapsområden kopplade till RegSO
public/data/geo/        förenklad geometri och områdeslista
public/data/published/  publicerad data: manifest.json och en fil per dataset och period
tests/                  enhetstester och kontroller av publicerad data
```

## Dataformat

Varje dataset är en tidsserie. `public/data/published/<dataset>/<period>.json` innehåller värden per områdeskod, där `null` betyder att uppgift saknas (aldrig 0). `manifest.json` beskriver varje dataset: definition, källa, geografisk nivå, uppdateringstakt och, per period, inläsningstid, täckning och kontrollstatus. Sajten, Datakällor-fliken och /admin läser alla samma manifest.

## Kommandon

```bash
npm install
npm run dev            # utvecklingsserver på http://localhost:3000
npm test               # tester, inklusive kontroll av all publicerad data
npm run build          # statisk sajt i out/

npm run geo:build -- <regso.geojson>          # bygg om geometrin
npm run fixtures:build -- <gammal exportmapp> # bygg om testdatan
```

## Publicering

Sajten är helt statisk (`out/`) och kan ligga på valfri webbserver. Den ska ligga i en undermapp, troligen fabel.se/demokratikartan3, och byggs då så här:

```bash
NEXT_PUBLIC_BASE_PATH=/demokratikartan3 npm run build
```

Kopiera sedan innehållet i `out/` till undermappen på servern. För förhandsvisning av varje pull request kan repot kopplas till Vercel, som bygger utan undermapp.
