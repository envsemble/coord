// The version of the layout this copy of the library draws: a fingerprint of
// the code that lays diagrams out (lib/, the canvas modules it loads and the
// package's manifest, which pins its layout engines), so a host can keep
// prepared payloads across restarts and drop them when the code changes.
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

let version = null;
function layoutVersion() {
  if (version) return version;
  const root = path.resolve(__dirname, "..");
  const files = [path.join(root, "package.json")];
  const walk = (folder, pattern) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(file, pattern);
      else if (pattern.test(entry.name)) files.push(file);
    }
  };
  walk(path.join(root, "lib"), /\.(cjs|mjs|js|peggy)$/);
  walk(path.join(root, "src/canvas"), /\.(cjs|mjs)$/);
  const hash = createHash("sha256");
  for (const file of files.sort()) {
    hash.update(path.relative(root, file).replace(/\\/g, "/") + "\0");
    hash.update(fs.readFileSync(file));
    hash.update("\0");
  }
  version = hash.digest("hex").slice(0, 32);
  return version;
}

module.exports = { layoutVersion };
