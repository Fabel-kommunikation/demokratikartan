# Uppskattat valdeltagande per RegSO (tillfälligt)

SCB publicerar valdeltagandet per RegSO (TAB5748) först några år efter valet. Tills dess visar kartan en uppskattning som byggs från Valmyndighetens valdeltagande per valdistrikt. Ett valdistrikt har oftast 1 000–2 000 röstberättigade, ett RegSO-område ungefär 3 000 invånare. Gränserna följer inte varandra, men de flesta valdistrikt ligger nästan helt i ett RegSO.

Uppskattningen finns för riksdags-, region- och kommunvalet, för 2026 och för 2022 (räknad på samma sätt, så att förändringen mellan valen kan jämföras). Den är märkt som tillfällig på sajten och ersätts när SCB publicerar 2026.

Bara valdeltagande används. Partiresultat läses aldrig in.

## Källor

| Vad | Källa |
|---|---|
| Röster totalt (inklusive blanka och ogiltiga) och röstberättigade per valdistrikt, slutlig sammanräkning | Valmyndigheten, *Rådata val 2026* och *Rådata från val 2002–2022* (`roster-per-distrikt-slutligt-…xlsx`). Pipelinen letar upp aktuell adress på sidan vid varje körning. |
| Valdistriktens gränser | Valmyndigheten, `valdistrikt-riket-2026.zip` och 2022 års zip-filer per län |
| DeSO och RegSO | SCB geodata (WFS), DeSO 2025 (för 2026) och DeSO 2018 (för 2022) |
| Vuxna per DeSO | SCB TAB6574: 20 år och äldre plus 40 % av 15–19 år, valåret närmast före (2025 för 2026, 2022 för 2022) |
| Facit för testet | SCB TAB5748, valdeltagande 2022 per RegSO 2020 |

## Metod

1. **Nyckel valdistrikt → RegSO** (`npm run geo:valkey -- 2026`, sparas i `data/nycklar/valdistrikt2026_regso2025.csv`):
   - Valdistrikten läggs över DeSO-områdena. Varje bit vet sitt valdistrikt, sin DeSO och sitt RegSO. Bitar under 100 m² och bitar över kommungräns (avrundningsbrus) tas bort.
   - De röstberättigade fördelas på bitarna med iterativ proportionell anpassning (IPF), kommun för kommun: summan per valdistrikt blir antalet röstberättigade enligt Valmyndigheten, och summan per DeSO följer DeSO-områdets vuxna befolkning. Bitens yta är startvärde.
   - Det gör att ett valdistrikt som delas av en gräns får sina väljare där människorna bor. Om ett valdistrikt delas mellan en tätort och skog följer väljarna tätorten, eftersom skogens DeSO har få invånare.
2. **Uppsamlingsdistrikt.** Röster som inte kan knytas till ett valdistrikt (bland annat sent inkomna förtidsröster) redovisas i uppsamlingsdistrikt utan röstberättigade. De fördelas på kommunens valdistrikt i proportion till deras röster. Utan det steget blir valdeltagandet i genomsnitt 4 procentenheter för lågt.
3. **Valdeltagande per RegSO** = summan av fördelade röster delat med summan av fördelade röstberättigade. Region- och kommunvalet använder samma fördelning av varje valdistrikt men sina egna röster och röstberättigade.
4. 2022 räknas på RegSO 2020 och förs sedan över till RegSO 2025 med [nyckeln RegSO 2020 → 2025](regso-nyckel.md).

## Test mot 2022 (`npm run val:validera`)

Metoden kördes på valet 2022 och jämfördes med SCB:s valdeltagande per RegSO 2020. Avvikelse i procentenheter per område:

| Metod, riksdagsvalet 2022 | Områden | Median | 90:e percentilen | 99:e percentilen | Största | Medelfel | Inom ±2 pe | Korrelation |
|---|---|---|---|---|---|---|---|---|
| Kommunens värde för alla områden (det enda som fanns tidigare) | 3 359 | 4,0 | 10,3 | 20,8 | 29,6 | −1,2 | 27 % | 0,45 |
| Valdistrikt, uppsamlingsdistrikt utelämnade | 3 359 | 3,9 | 7,2 | 12,4 | 29,9 | −4,2 | 15 % | 0,94 |
| **Valdistrikt, uppsamlingsdistrikt fördelade (används)** | **3 359** | **1,3** | **3,8** | **7,5** | **26,2** | **−1,2** | **68 %** | **0,96** |

| Val 2022, metoden som används | Områden | Median | 90:e percentilen | Medelfel | Korrelation |
|---|---|---|---|---|---|
| Riksdagsvalet | 3 359 | 1,3 | 3,8 | −1,2 | 0,957 |
| Regionvalet | 3 347 | 0,9 | 3,2 | −0,1 | 0,971 |
| Kommunvalet | 3 359 | 0,9 | 3,2 | −0,1 | 0,971 |

Felet är ungefär lika stort i små och stora områden (median 1,5 under 2 000 invånare, 1,3 för 2 000–5 000 och 1,4 för 5 000 eller fler).

**Medelfelet i riksdagsvalet** (−1,2) finns också för kommunens officiella värde. Det beror på att Valmyndighetens röstberättigade i riksdagsvalet inkluderar utlandssvenskar, som röstar i låg grad, medan SCB:s mått bara räknar folkbokförda. I region- och kommunvalet, där utlandssvenskar inte har rösträtt, är medelfelet nära noll. Valmyndigheten redovisar utlandssvenskar per valdistrikt för 2026 men inte för 2022, så en korrigering kan inte testas och görs inte. Därför ska riksdagsvalet 2026 jämföras med uppskattningen för 2022, inte med SCB:s mått.

**Största avvikelser** finns där många flyttat in eller ut runt valet, och i områden med få invånare. Exempel: Norra Hagastaden i Solna (nybyggt, −26 procentenheter), Djurgården (−14) och Vårby Udde-Duvberget (+15). Valdistrikten bygger på röstlängden i augusti, SCB:s mått på var personerna var folkbokförda i december.

### Prövat men inte använt

Startvärden från SCB:s befolkningsrutor på 1 km² i stället för yta (`npm run val:validera -- --rutor`) gav samma resultat (median 1,3, 90:e percentilen 3,8). Rutorna är för grova inne i städerna, där DeSO redan är mindre än en kvadratkilometer. Ytan används eftersom den är enklare.

## Tolkning

- Uppskattningen är ett kvalificerat underlag, inte officiell statistik. Små skillnader (under 2 procentenheter) mellan två områden eller mellan två val ska inte tolkas.
- Störst osäkerhet: områden med nybyggnation eller stor inflyttning, och områden där ett stort valdistrikt delas mellan flera RegSO.
- När SCB publicerar valdeltagandet 2026 per RegSO läggs det in i det vanliga måttet och uppskattningen tas bort.
