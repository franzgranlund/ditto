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

## MCP via STDIO

Öppna **Inställningar → MCP-integration** och slå på **Aktivera MCP**. Välj klient och kopiera konfigurationen för läsåtkomst eller läs- och skrivåtkomst. Klienten startar Ditto med `--mcp`. Efter en uppdatering av Ditto får klienten den nya serverversionen vid nästa anslutning.

För en deluppdatering läser klienten anteckningen med `ditto_get_note` och skickar dess `id`, `updatedAt` och de ändrade fälten till `ditto_update_note`. Vid en konflikt hämtar klienten den nya versionen före nästa ändring.

Releasebygget kör kontraktstester och testar den paketerade applikationen med separata MCP-processer och två Electron-fönster mot en tillfällig profil. Samma test kan köras mot en installerad version med `npm run test:mcp -- "<sökväg till programfilen>"` efter `npm run build`. På macOS ligger programfilen i `Ditto.app/Contents/MacOS/Ditto`. På Windows är den `Ditto.exe`.
