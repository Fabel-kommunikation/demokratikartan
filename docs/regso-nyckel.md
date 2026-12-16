# Nyckel RegSO 2020 → RegSO 2025

Kartan visar RegSO 2025 (3 363 områden, SCB:s version `2025_v2`). SCB publicerar referensår till och med 2023 på RegSO 2020 och från 2024 på RegSO 2025, och räknar inte om äldre år. För att äldre år och valdeltagandet 2018 och 2022 ska kunna visas på samma karta räknas de om med en nyckel: `data/nycklar/regso2020_regso2025.csv`.

## Vad som faktiskt ändrats

Nästan ingenting som påverkar befolkningen:

- 3 362 av 3 363 koder finns i båda versionerna. `2584R001` (Bolaget, Kiruna) har upphört och `2523R011` (Repisvaara-Dundret, Gällivare) är nytt, båda till följd av samhällsomvandlingen i malmfälten.
- Tio områden har bytt namn, oftast rättade stavningar. I Perstorp, Munkfors och Lycksele har två områden bytt namn med varandra, men koden pekar på samma geografi som tidigare. **Koden gäller, inte namnet.**
- Gränserna har justerats så att de följer vägar och vatten bättre. Det ger ytskillnader i ungefär 800 områden, men nästan alla gäller obebodd mark.
- DeSO-områden har delats inom samma RegSO (t.ex. `1280C1170` → `1280C1171` + `1280C1172`) eller bytt bokstav (Mjölby, C → B). Det ändrar inte RegSO-området.
- Bara i nio RegSO 2020 har uppsättningen DeSO faktiskt ändrats: i Ulricehamn (`0139R003`, `0139R010`), Skövde (`1496R007`, `1496R009`), Gällivare (`2523R001`, `R003`, `R009`, `R010`) och Kiruna (`2584R001`).

## Metod

1. **Kod mot kod** för alla RegSO där uppsättningen DeSO är densamma i båda versionerna (efter att delningar och bokstavsbyten räknats bort). Hela befolkningen följer med till samma kod.
2. **Befolkningsviktat överlägg** för de nio områdena ovan:
   - DeSO 2018 läggs över DeSO 2025 (SWEREF 99 TM, `mapshaper -union`). Bitar under 100 m² eller under 0,1 % av områdets yta räknas som avrundningsbrus och tas bort.
   - Befolkningen fördelas på bitarna med iterativ proportionell anpassning (IPF), så att summan per DeSO 2018 blir folkmängden 2023 och summan per DeSO 2025 blir folkmängden 2024. Bitens yta är startvärde. På så sätt får obebodd mark som bytt område ingen vikt, medan bostadsområden som flyttats får sin befolkning med sig.
   - Anpassningen går inte helt ihop i Kiruna och Gällivare (som mest cirka 1 100 personer), eftersom många faktiskt flyttade där mellan 2023 och 2024. Det påverkar bara de områdena.
3. Nyckeln anger för varje par (RegSO 2020, RegSO 2025) antal personer och andelen av området åt båda hållen.

Bygg om nyckeln (bara när SCB ändrar indelningen): `npm run geo:key`.

## Hur värden räknas om

| Typ av värde | Exempel | Omräkning |
|---|---|---|
| Antal | arbetslösa, folkmängd | Fördelas efter andel av RegSO 2020-områdets befolkning |
| Andel eller index | valdeltagande, SEI | Befolkningsviktat medelvärde |
| Andel med känd nämnare | arbetslöshet, låg ekonomisk standard | Täljare och nämnare räknas om var för sig, sedan beräknas andelen |
| Kategori | utanförskapsområde | Den kategori flest invånare kommer från |

Ett RegSO 2025-område får bara ett omräknat värde om minst 90 % av dess befolkning kommer från områden med värde. Annars visas det som saknat.

## Validering

Andelen 65 år och äldre och andelen 0–19 år förändras långsamt. Därför jämförs andelen 2023 (RegSO 2020, omräknad) med andelen 2024 (RegSO 2025, publicerad av SCB). Avvikelse i procentenheter per område:

| Metod | Median | 90:e percentilen | 99:e percentilen | Största |
|---|---|---|---|---|
| Bara samma kod | 0,40 | 0,99 | 1,88 | 5,7 |
| Överlägg för alla områden | 0,41 | 1,00 | 1,95 | 10,0 |
| **Nyckeln (kod mot kod + överlägg där DeSO ändrats)** | **0,40** | **0,99** | **1,91** | **9,9** |

Ett rent ytbaserat överlägg utan befolkningsanpassning var klart sämre (folkmängden avvek med mer än 17 % i 1 % av områdena) och används inte. Den största avvikelsen finns i malmfälten, där befolkningen faktiskt flyttat mellan åren; där finns ingen exakt omräkning, och siffrorna ska tolkas med försiktighet.

Partnerfilerna från SCB uppdragstjänster (studieförbund och typ av geografi) ligger redan på RegSO 2025, även för 2014. Det syns på koderna (`2523R011` finns, `2584R001` saknas) och på namnen. De räknas inte om.
