import { copyFile, mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const source = process.argv[2];
if (!source || source === "--check") {
  throw new Error("Usage: npm run contract:sync -- /path/to/platform [--check]");
}
const destination = fileURLToPath(new URL("../src/platform/", import.meta.url));
const check = process.argv.includes("--check");
for (const name of ["mail-views.ts", "mcp-contract.ts"]) {
  const from = resolve(source, "packages/shared/src/types", name);
  const to = resolve(destination, name);
  if (check) {
    if (!Buffer.from(await readFile(from)).equals(await readFile(to))) {
      throw new Error(`Platform contract drift: ${name}. Run contract:sync without --check.`);
    }
  } else {
    await mkdir(destination, { recursive: true });
    await copyFile(from, to);
  }
}
console.log(check ? "Platform contract matches." : "Platform contract synchronized.");
