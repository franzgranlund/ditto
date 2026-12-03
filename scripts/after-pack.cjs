const fs = require("node:fs");
const path = require("node:path");

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== "darwin") return;

  const resources = path.join(
    context.appOutDir,
    `${context.packager.appInfo.productFilename}.app`,
    "Contents",
    "Frameworks",
    "Electron Framework.framework",
    "Versions",
    "A",
    "Resources",
  );
  const keptLocalizations = new Set(["en.lproj", "sv.lproj"]);

  for (const entry of fs.readdirSync(resources, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name.endsWith(".lproj") && !keptLocalizations.has(entry.name)) {
      fs.rmSync(path.join(resources, entry.name), { recursive: true, force: true });
    }
  }
};
