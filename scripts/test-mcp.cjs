const assert = require("node:assert/strict");
const { mkdtempSync, realpathSync } = require("node:fs");
const { join } = require("node:path");
const { tmpdir } = require("node:os");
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
    app = await require("playwright-core")._electron.launch({executablePath:command,args});
    const page = await app.firstWindow();
    page.setDefaultTimeout(5000);
    await page.getByRole("button",{name:"Inställningar"}).click();
    const settings = page.locator(".mcp-settings");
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
