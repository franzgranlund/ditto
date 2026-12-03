const fs = require("node:fs");
const path = require("node:path");

const TIME_ZONE = "Europe/Helsinki";

function calendarVersion(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const value = (type) => Number(parts.find((part) => part.type === type).value);
  return `${value("year")}.${value("month")}.${value("day")}`;
}

function nextBuildNumber(value) {
  const current = Number.parseInt(String(value ?? "0"), 10);
  if (!Number.isSafeInteger(current) || current < 0) throw new Error(`Ogiltigt byggnummer: ${value}`);
  return String(current + 1);
}

function writeJsonAtomically(filePath, value) {
  const temporaryPath = `${filePath}.ditto-version.tmp`;
  fs.writeFileSync(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  fs.renameSync(temporaryPath, filePath);
}

function bumpVersion(projectRoot = path.resolve(__dirname, ".."), date = new Date()) {
  const packagePath = path.join(projectRoot, "package.json");
  const lockPath = path.join(projectRoot, "package-lock.json");
  const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));
  const packageLock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
  const version = calendarVersion(date);
  const buildNumber = nextBuildNumber(packageJson.build?.buildVersion);

  packageJson.version = version;
  packageJson.build = packageJson.build ?? {};
  packageJson.build.buildVersion = buildNumber;
  packageJson.build.extraMetadata = { ...(packageJson.build.extraMetadata ?? {}), buildNumber };
  packageLock.version = version;
  if (!packageLock.packages?.[""]) throw new Error("package-lock.json saknar rotpaket");
  packageLock.packages[""].version = version;

  writeJsonAtomically(packagePath, packageJson);
  writeJsonAtomically(lockPath, packageLock);
  return { version, buildNumber };
}

if (require.main === module) {
  const result = bumpVersion();
  process.stdout.write(`Ditto ${result.version} (build ${result.buildNumber})\n`);
}

module.exports = { TIME_ZONE, calendarVersion, nextBuildNumber, bumpVersion };
