import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

function collectTests(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectTests(full));
    } else if (
      entry.isFile() &&
      /\.test\.tsx?$/.test(entry.name) &&
      !/\.ui\.test\.tsx$/.test(entry.name)
    ) {
      out.push(full);
    }
  }
  return out;
}

const files = collectTests("src").sort();
if (files.length === 0) {
  console.error("No test files found under src/");
  process.exit(1);
}

const tsxBin = process.platform === "win32" ? "tsx.cmd" : "tsx";
const result = spawnSync(join("node_modules", ".bin", tsxBin), ["--test", ...files], {
  stdio: "inherit",
});
process.exit(result.status ?? 1);
