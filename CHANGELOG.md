# Changelog

## Ditto 2026.12.8 (build 11) — 8 december 2026

### Nytt sedan build 10

- Länkar i sparade kommentarer visas under **Redigera anteckning → Länkar** och ingår i anteckningskortets länkräknare och länkdialog.
- Varje URL visas en gång. Dittos länklista använder anteckningens länktext i första hand och hämtar annars länktext från den senaste kommentaren som har en.
- Länkräknaren, länkdialogen och redigeraren uppdateras när en kommentar läggs till, ändras eller tas bort, även via MCP. Osparade utkast bevaras.

## Ditto 2026.12.7 (build 10) — 7 december 2026

### Nytt sedan build 9

- Inbyggt MCP-stöd via STDIO. MCP-klienten kan starta Ditto i bakgrunden och använda samma anteckningar även när Ditto är avslutat.
- Under **Inställningar → MCP-integration** kan du välja **Codex (TOML)** eller **Claude Desktop (JSON)** och kopiera konfigurationen för läsåtkomst eller läs- och skrivåtkomst.
- Med skrivåtkomst kan klienten bland annat skapa och redigera anteckningar och kommentarer, hantera sektioner samt flytta anteckningar till papperskorgen och återställa dem.
- Öppna Ditto-fönster uppdaterar listor, sökresultat, räknare och kommentarer automatiskt när en MCP-klient sparar ändringar.
- Vid samtidiga ändringar bevaras lokala utkast. Du kan läsa in den sparade versionen eller spara utkastet som en ny anteckning om originalet har flyttats till papperskorgen.

## Ditto 2026.12.4 (build 9) — 4 december 2026

### Nytt

- Lade till namnförslag i **Följ upp med** och **Sammanhang → Personer**. Förslagen hämtas från befintliga, icke raderade anteckningar och kan väljas med mus eller tangentbord.
- Lade till en separat **Papperskorg** i sidofältet med antal raderade anteckningar.
- Anteckningar och deras underanteckningar kan nu återställas från papperskorgen.
- Varje anteckning i papperskorgen kan raderas permanent, inklusive dess raderade underhierarki.
- Lade till **Töm papperskorgen** för att permanent radera allt innehåll på en gång.

### Förbättrat

- Funktioner som tidigare beskrevs som radering använder nu tydligare papperskorgsterminologi när åtgärden är en soft delete.
- Permanent radering har flyttats från Inställningar till Papperskorgen, närmare innehållet som berörs.
- Bekräftelser för permanent radering visar hur många anteckningar som kommer att tas bort.
- Underanteckningar hanteras rekursivt vid flytt till papperskorgen, återställning och permanent radering.
- Aktiva underanteckningar bevaras säkert på huvudnivån om en raderad överliggande anteckning tas bort permanent.

### Fixat

- Åtgärdsmenyn **…** på anteckningskort klipps inte längre bort av kortets kanter.
- Förslag på personnamn döljer redan valda namn och prioriterar prefixmatchningar.

