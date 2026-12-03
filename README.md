# Ditto

Ditto är en lokal, snabb anteckningsapp för macOS och Windows. Den körs i Menu Bar/System Tray och lagrar data i SQLite.

## Funktioner

- Anteckningar med titel, formaterad beskrivning och deadline
- Underanteckningar och avcheckning
- Sammanhang för Teams-samtal, telefonsamtal, e-post, Teams-chatt och möten
- Bilder via inklistring och automatisk länksektion
- Fullständig ändringshistorik
- Sökning och filter
- JSON-export och import med val mellan sammanslagning och full återställning
- Globalt kortkommando: `Alt+Space` (`⌥ Space` på macOS)

## Utveckling

```bash
npm install
npm run dev
```

## Test och bygge

```bash
npm test
npm run build
npm run dist
```

`npm run dist` tilldelar automatiskt en kalenderversion i formatet `YYYY.M.D` enligt Europe/Helsinki och ökar det globala byggnumret. Vanliga tester, utvecklingsstarter och `npm run build` ändrar inte versionen. Den aktuella versionen visas under **Inställningar → Om Ditto**.

Användardata sparas i operativsystemets appdatakatalog i `ditto.sqlite`. Bilder lagras inbäddade i anteckningen och ingår därför automatiskt i exporterade backuper.
