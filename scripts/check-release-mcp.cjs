const { execFileSync } = require("node:child_process");
const { join } = require("node:path");
const { build } = require("../package.json");

// npm run dist builds for the native architecture on each release host.
const dir = build.directories.output;
const name = build.productName;
const arch = process.arch === "x64" ? "" : "-" + process.arch;
let command;
if (process.platform === "darwin") command = join(dir, "mac" + arch, name + ".app", "Contents", "MacOS", name);
if (process.platform === "win32") command = join(dir, "win" + arch + "-unpacked", name + ".exe");
if (command) execFileSync(process.execPath, [require.resolve("./test-mcp.cjs"), require("node:path").resolve(command)], {stdio:"inherit"});
