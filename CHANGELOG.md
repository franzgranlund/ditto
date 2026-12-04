# Changelog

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

