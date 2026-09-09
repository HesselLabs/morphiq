import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [bundleDirectory, notesPath, outputDirectory] = process.argv.slice(2);
if (!bundleDirectory || !notesPath || !outputDirectory) {
  throw new Error("Usage: node scripts/prepare-release.mjs <bundle-directory> <notes-file> <output-directory>");
}
const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
const config = JSON.parse(await readFile(join(root, "src-tauri/tauri.conf.json"), "utf8"));
const cargo = await readFile(join(root, "src-tauri/Cargo.toml"), "utf8");
if (pkg.version !== config.version || !cargo.includes(`version = "${pkg.version}"`)) {
  throw new Error("Frontend, Tauri and Cargo versions must match.");
}
const name = `Morphiq_${pkg.version}_x64-setup.exe`;
const installer = await readFile(resolve(bundleDirectory, name));
if (installer.subarray(0, 2).toString() !== "MZ") throw new Error("Not a Windows installer.");
const signature = (await readFile(resolve(bundleDirectory, `${name}.sig`), "utf8")).trim();
if (!Buffer.from(signature, "base64").toString().startsWith("untrusted comment:")) {
  throw new Error("Missing or invalid Tauri signature file.");
}
const manifest = {
  version: pkg.version,
  notes: (await readFile(resolve(notesPath), "utf8")).trim(),
  pub_date: new Date().toISOString(),
  platforms: { "windows-x86_64": {
    signature,
    url: `https://github.com/Hessel2333/morphiq/releases/download/v${pkg.version}/${name}`,
  } },
};
await mkdir(resolve(outputDirectory), { recursive: true });
await writeFile(resolve(outputDirectory, "latest.json"), JSON.stringify(manifest, null, 2) + "\n");
await writeFile(resolve(outputDirectory, "SHA256SUMS.txt"), `${createHash("sha256").update(installer).digest("hex")}  ${name}\n`);
console.log(`Prepared signed update manifest for v${pkg.version}`);
