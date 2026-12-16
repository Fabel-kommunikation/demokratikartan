# Demokratikartan

Karta över lokal demokrati och socioekonomiska förutsättningar per RegSO-område, byggd på öppna data från SCB, Valmyndigheten och partner. Sajten är ett beslutsunderlag, så varje siffra ska gå att spåra till källa, period och inläsningstid.

Arkitektur och faser beskrivs i [planen](https://claude.ai/artifact/SB6nABvNqLSnS3z5Wv6jNm).

## Läge

Fas 2 (riktig data) är klar: all data hämtas och kontrolleras av pipelinen, på RegSO 2025. Äldre år som SCB bara har på RegSO 2020 räknas om med en dokumenterad nyckel ([docs/regso-nyckel.md](docs/regso-nyckel.md)). Källorna finns i [docs/kallor.md](docs/kallor.md).

## Struktur

```
app/                    sidor: / (karta), /embed, /admin (datastatus, ej länkad)
components/             kartan, sidopanelen, tabellen, Fördjupning, Datakällor
lib/data/schema.ts      gemensamt dataformat (manifest och periodfiler), används av pipeline, sajt och tester
lib/data/stats.ts       median, klassgränser och formattering
pipeline/run.ts         hämtar, kontrollerar och publicerar all data
pipeline/datasets/      ett modul per källa: SCB-tabeller, partnerfiler, manuella listor
pipeline/lib/           SCB-klient (PxWebApi 2.0 och geodata), nyckel, publicering och kontroller
pipeline/geo/           bygger förenklad RegSO 2025-geometri och nyckeln RegSO 2020 → 2025
data/partners/          originalfiler från partner (studieförbund, typ av geografi, KB)
data/nycklar/           nyckeln RegSO 2020 → RegSO 2025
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

npm run data:update                     # hämta all data och publicera (cirka en minut)
npm run data:update -- --rapport r.md   # samma, och skriv kontrollrapporten till r.md
npm run geo:build                       # bygg om geometrin från SCB:s geodata (sällan)
npm run geo:key                         # bygg om nyckeln RegSO 2020 → 2025 (sällan)
```

## Uppdatering av data

Jobbet *Nattlig datahämtning* (`.github/workflows/nattlig-hamtning.yml`) kör `data:update` varje natt. Om något ändrats öppnas eller uppdateras en pull request med kontrollrapporten som beskrivning; inget publiceras utan att någon godkänner den. Ändras ingenting blir det ingen pull request. Inläsningstiden i manifestet ändras bara när innehållet ändras.

Kontrollerna: okända områdeskoder tas bort, andelar utanför 0–100 och perioder där alla värden är 0 stoppas, täckning under 95 % ger varning. En period som inte klarar kontrollen publiceras inte, och en tidigare godkänd version ligger kvar.

Ny partnerfil (t.ex. studieförbund 2025): lägg den i rätt mapp i `data/partners/` med år i filnamnet och öppna en pull request. Pipelinen läser den senaste filen i mappen.

## Publicering

Sajten är helt statisk (`out/`) och kan ligga på valfri webbserver. Den ska ligga i en undermapp, troligen fabel.se/demokratikartan3, och byggs då så här:

```bash
NEXT_PUBLIC_BASE_PATH=/demokratikartan3 npm run build
```

Kopiera sedan innehållet i `out/` till undermappen på servern. För förhandsvisning av varje pull request kan repot kopplas till Vercel, som bygger utan undermapp.
