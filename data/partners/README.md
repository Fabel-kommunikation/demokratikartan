# Partnerfiler

Originalfiler från partner, oförändrade. Pipelinen läser dem härifrån, och manifestet visar vilket filnamn varje värde kommer från.

| Mapp | Innehåll | Levererad av | Inkom |
| --- | --- | --- | --- |
| `studieforbund/` | Deltagare i folkbildning per RegSO, 2014, 2023 och 2024 (ej unika) | SCB uppdragstjänster, via Max | 2026-11-29 |
| `geografityp/` | Klassificering A/B/C per RegSO, med invånare | SCB uppdragstjänster, via Max | 2026-11-29 |
| `bibliotek/` | Biblioteksstatistik 2025, en rad per bibliotek | KB, via Max | 2026-11-29 |

Ny fil: lägg den i rätt mapp med år eller datum i filnamnet. Ta inte bort äldre filer, de behövs för att kunna spåra tidigare perioder.

Filerna från SCB uppdragstjänster ligger på RegSO 2025 (även 2014), så de räknas inte om. Sex områdesnamn skiljer sig från SCB:s geodata (t.ex. "Karlsund" mot "Karlslund", och Jokkmokk östra/västra omkastade); koden gäller.

Kända problem i filerna:

- `geografityp/`: område 1780R021 har klassen "Ä", som inte är giltig. Det visas som saknat.
- `studieforbund/`: raden "9999R999 Restförda" är inte ett område och tas bort.
- `bibliotek/`: kommunens folkbibliotek finns under två typer, `folkbib` och `folkskolbib`. Båda behövs för att täcka alla 290 kommuner. Åtta kommuner saknar uppgift om fysiska besök (Upplands Väsby, Haninge, Tingsryd, Emmaboda, Staffanstorp, Öckerö, Munkedal, Tranemo) och Vetlanda har 0; de visas som saknade.
