const assert = require("node:assert/strict");
const { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmdirSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
const { spawnSync } = require("node:child_process");
const { Client } = require("@modelcontextprotocol/client");
const { StdioClientTransport } = require("@modelcontextprotocol/client/stdio");
const { DittoService } = require("../dist-electron/service");

async function main() {
  const command = process.argv[2] || require("electron");
  const profile = realpathSync(mkdtempSync(join(tmpdir(), "Ditto MCP test ")));
  const args = [...(process.argv[2] ? [] : [process.cwd()]), "--user-data-dir=" + profile];
  const registry = new DittoService({}).tools;
  const clients = [];
  let app;
  const launch = () => require("playwright-core")._electron.launch({executablePath:command,args});
  const expectDisabledStartup = () => {
    for (const flags of [[], ["--read-only"]]) {
      const result = spawnSync(command, [...args, "--mcp", ...flags], { encoding:"utf8", timeout:10000 });
      assert.ifError(result.error);
      assert.equal(result.status, 1);
      assert.equal(result.stdout, "");
      assert.match(result.stderr, /MCP är avstängt/);
    }
  };
  async function connect(readOnly) {
    const client = new Client({ name: "ditto-test", version: "1" });
    const transport = new StdioClientTransport({command,args:[...args,"--mcp",...(readOnly ? ["--read-only"] : [])]});
    clients.push(client);
    await client.connect(transport);
    const {tools} = await client.listTools();
    assert.deepEqual(tools.map(t=>t.name).sort(),Object.keys(registry).filter(n=>!readOnly || registry[n].access==="read").sort());
    return client;
  }
  const call = async (client, name, args={}) => {
    const response = await client.callTool({name:"ditto_"+name,arguments:args});
    assert.ok(!response.isError, JSON.stringify(response.content));
    return response.structuredContent.result;
  };
  try {
    expectDisabledStartup();
    app = await launch();
    const firstPage = await app.firstWindow();
    await firstPage.getByRole("button",{name:"Inställningar"}).click();
    const changelogButton = firstPage.getByRole("button",{name:"Visa ändringslogg"});
    await changelogButton.press("Enter");
    const changelogDialog = firstPage.getByRole("dialog",{name:"Ändringslogg"});
    const history = changelogDialog.getByRole("region",{name:"Versionshistorik"});
    await history.waitFor();
    const source = readFileSync(join(__dirname,"..","CHANGELOG.md"),"utf8");
    const releases = Array.from(source.matchAll(/^## (.+)$/gm), match => match[1]);
    assert.deepEqual(await history.getByRole("heading",{level:3}).allTextContents(), releases);
    assert.equal(await history.getByRole("listitem").count(), Array.from(source.matchAll(/^- /gm)).length);
    await history.press("End");
    await firstPage.waitForFunction(() => {
      const log = document.querySelector(".changelog-content");
      return log.scrollTop > 0 && log.scrollHeight - log.clientHeight - log.scrollTop < 2;
    }, null, {timeout:3000});
    for (const [index, dismiss] of [
      () => history.press("Escape"),
      () => changelogDialog.getByRole("button",{name:"Stäng ändringsloggen",exact:true}).click(),
      () => changelogDialog.getByRole("button",{name:"Stäng",exact:true}).click(),
    ].entries()) {
      if (index > 0) await changelogButton.press("Enter");
      await dismiss();
      await changelogDialog.waitFor({state:"hidden"});
      await firstPage.waitForFunction(() => document.activeElement?.textContent?.trim() === "Visa ändringslogg");
    }
    const firstToggle = firstPage.getByRole("switch",{name:"Aktivera MCP"});
    assert.equal(await firstToggle.isChecked(), false);
    assert.equal(await firstPage.getByLabel("MCP-klient").count(), 0);
    const preference = join(profile, "mcp-settings.json");
    mkdirSync(preference);
    try {
      await firstToggle.focus();
      await firstToggle.press("Space");
      await firstPage.getByRole("alert").getByText("MCP-inställningen kunde inte sparas. Försök igen.").waitFor();
      assert.equal(await firstToggle.isChecked(), false);
      assert.equal(await firstPage.getByLabel("MCP-klient").count(), 0);
    } finally {
      rmdirSync(preference);
    }
    await firstToggle.focus();
    await firstToggle.press("Space");
    await firstPage.getByLabel("MCP-klient").waitFor();
    await app.close();
    app = undefined;

    const writer = await connect(false);
    const original = await call(writer,"create_note",{title:"Första",bodyText:"Bevara <detta>"});
    const reader = await connect(true);
    assert.equal((await call(reader,"get_note",{id:original.id})).bodyText, original.bodyText);
    for (const [client,name,input] of [[reader,"ditto_create_note",{title:"Spärrad"}],[writer,"ditto_purge_note",{id:original.id}]]) {
      await assert.rejects(async () => {
        const result = await client.callTool({name,arguments:input});
        if(result.isError) throw Error("blocked");
      });
    }
    app = await launch();
    const page = await app.firstWindow();
    page.setDefaultTimeout(5000);
    await page.getByRole("button",{name:"Inställningar"}).click();
    const settings = page.locator(".mcp-settings");
    const toggle = settings.getByRole("switch",{name:"Aktivera MCP"});
    await settings.getByLabel("MCP-klient").waitFor();
    assert.equal(await toggle.isChecked(), true);
    const themeTrigger = page.getByRole("button",{name:"Byt tema"});
    const themePicker = page.getByRole("dialog",{name:"Välj färgtema"});
    for (const [theme, name] of [["arctic","Arctic Blue"], ["sage","Modern Sage"], ["coral","Warm Coral"], ["midnight","Midnight Violet"]]) {
      await themeTrigger.press("Enter");
      await themePicker.waitFor();
      const option = themePicker.getByRole("button",{name:new RegExp(name)});
      await option.press("Enter");
      await page.waitForFunction(value=>document.documentElement.dataset.theme===value, theme);
      assert.equal(await option.getAttribute("aria-pressed"), "true");
      await option.press("Escape");
      await themePicker.waitFor({state:"hidden"});
      await page.waitForFunction(() => document.activeElement?.textContent?.trim() === "Byt tema");
      assert.equal(await page.locator(".theme-summary strong").textContent(), name);
      await settings.getByLabel("MCP-klient").waitFor();
      assert.equal(await toggle.isChecked(), true);
      await page.waitForFunction(() => {
        const panel = document.querySelector(".mcp-settings .list-preferences");
        const track = panel.querySelector(".preference-row > i");
        const sample = document.createElement("span");
        sample.style.color = "var(--accent)";
        panel.append(sample);
        const accent = getComputedStyle(sample).color;
        sample.remove();
        return getComputedStyle(panel).borderTopWidth === "1px" &&
          getComputedStyle(track).backgroundColor === accent;
      });
    }
    const config = JSON.parse(await settings.locator("pre").first().textContent()).mcpServers.ditto;
    assert.equal(config.command, command);
    assert.deepEqual(config.args,[...args,"--mcp","--read-only"]);
    await settings.getByLabel("MCP-klient").selectOption("codex");
    const codexConfig = toolArgs => `[mcp_servers.ditto]\ncommand = ${JSON.stringify(command)}\nargs = ${JSON.stringify(toolArgs)}`;
    assert.deepEqual(await settings.locator("pre").allTextContents(), [
      codexConfig([...args, "--mcp", "--read-only"]),
      codexConfig([...args, "--mcp"])
    ]);
    await page.evaluate(() => {
      Object.defineProperty(navigator.clipboard, "writeText", {
        value: async text => { document.body.dataset.testClipboard = text; }
      });
    });
    await settings.getByText("Läsåtkomst", {exact:true}).click();
    await settings.getByRole("button", {name:"Kopiera konfiguration"}).click();
    assert.equal(await page.locator("body").getAttribute("data-test-clipboard"), codexConfig([...args, "--mcp", "--read-only"]));
    await settings.getByLabel("MCP-klient").selectOption("claude");
    const claudeConfig = await settings.locator("pre").first().textContent();
    await settings.getByRole("button", {name:"Kopiera konfiguration"}).click();
    assert.equal(await page.locator("body").getAttribute("data-test-clipboard"), claudeConfig);
    await toggle.press("Space");
    await settings.getByLabel("MCP-klient").waitFor({state:"detached"});
    expectDisabledStartup();
    for (const client of [writer, reader]) {
      const result = await client.callTool({name:"ditto_get_note",arguments:{id:original.id}});
      assert.ok(result.isError);
      assert.match(result.content[0].text, /MCP är avstängt/);
    }
    await toggle.press("Space");
    await settings.getByLabel("MCP-klient").waitFor();
    assert.equal((await call(reader,"get_note",{id:original.id})).id, original.id);
    await page.getByRole("button",{name:"Stäng",exact:true}).click();
    await page.getByText("Första",{exact:true}).first().waitFor();
    const nextWindow = app.waitForEvent("window");
    await page.getByRole("button",{name:"Öppna i nytt fönster"}).click();
    const editor = await nextWindow;
    await editor.getByLabel("Titel",{exact:true}).waitFor();
    const updated = await call(writer,"update_note",{id:original.id,updatedAt:original.updatedAt,title:"Ändrad"});
    assert.equal(updated.bodyHtml, original.bodyHtml);
    await editor.waitForFunction(()=>document.querySelector("input[required]")?.value==="Ändrad",null,{timeout:2000});
    await page.getByText("Ändrad",{exact:true}).first().waitFor({timeout:2000});
    const conflict = await writer.callTool({name:"ditto_update_note",arguments:{id:original.id,updatedAt:original.updatedAt,title:"Stale"}});
    assert.ok(conflict.isError);
    await editor.getByLabel("Titel",{exact:true}).fill("Lokalt utkast");
    const comment = await call(writer,"add_comment",{
      id:original.id,
      bodyHtml:'<a href="https://example.com/guide">Guide</a><p>https://example.com/support</p>'
    });
    const editorLinks = editor.locator(".links-section");
    await editorLinks.getByRole("link").filter({hasText:"Guide"}).waitFor();
    const linkCount = page.locator(".links-meta");
    await page.getByRole("button",{name:"2 länkar",exact:true}).waitFor();
    await linkCount.click();
    const linkDialog = page.getByRole("dialog",{name:"Länkar"});
    await linkDialog.getByRole("link").filter({hasText:"Guide"}).waitFor();
    await call(writer,"update_comment",{id:comment.id,bodyText:"https://example.com/updated"});
    await linkDialog.getByText("https://example.com/updated",{exact:true}).waitFor();
    await editorLinks.getByText("https://example.com/updated",{exact:true}).waitFor();
    assert.equal(await editorLinks.getByRole("link").count(),1);
    await page.getByRole("button",{name:"1 länk",exact:true}).waitFor();
    await page.evaluate(id=>window.ditto.deleteComment(id),comment.id);
    await linkDialog.getByText("Anteckningen har inga länkar.").waitFor();
    await editorLinks.waitFor({state:"detached"});
    await linkCount.waitFor({state:"detached"});
    await page.keyboard.press("Escape");
    assert.equal(await editor.getByLabel("Titel",{exact:true}).inputValue(),"Lokalt utkast");
    await call(writer,"move_note_to_trash",{id:original.id});
    await editor.getByRole("button",{name:"Spara som ny anteckning"}).click();
    await page.getByText("Lokalt utkast",{exact:true}).first().waitFor();
    assert.equal((await call(reader,"list_trash")).length,1);
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(w => w.hide()));
    await call(writer,"restore_note",{id:original.id});
    await call(writer,"set_note_flag",{id:original.id,flagged:true});
    await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows()[0].show());
    await page.getByText("Ändrad",{exact:true}).first().waitFor({timeout:2000});
    await page.getByLabel("Sök",{exact:true}).fill("Ändrad");
    await page.getByRole("heading",{name:"Sökresultat för ”Ändrad”"}).waitFor();
    const active = await call(reader,"get_note",{id:original.id});
    await call(writer,"update_note",{id:active.id,updatedAt:active.updatedAt,title:"Ett annat namn"});
    await page.getByText("Ändrad",{exact:true}).waitFor({state:"detached"});
    await page.getByLabel("Sök",{exact:true}).fill("");
    await call(writer,"set_note_status",{id:active.id,status:"completed"});
    await page.getByRole("button",{name:/^Klara 1/}).click();
    await page.getByText("Ett annat namn",{exact:true}).waitFor();
    console.log("STDIO, verktyg, skrivskydd, två fönster och utkast verifierade.");
  } finally {
    if(app) {
      await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(w => w.destroy()));
      await app.close();
    }
    await Promise.allSettled(clients.map(client=>client.close()));
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
