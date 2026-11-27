import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const source = resolve(process.argv[2] || "");
const directory = resolve(process.argv[3] || "");
if (!process.argv[2] || !process.argv[3]) throw new Error("Provide the preview file and a new output directory.");
const page = await readFile(source, "utf8");
const match = page.match(/^([\s\S]*?<script type="application\/octet-stream" id="payload">)([A-Za-z0-9+/=]+)(<\/script>[\s\S]*)$/);
if (!match) throw new Error("The preview file has an unexpected format.");
const chunks = match[2].match(/.{1,18000}/g) || [];
await mkdir(directory);
for (let index = 0; index < chunks.length; index++) {
  const content = (index === 0 ? match[1] : "") + chunks[index] +
    (index === chunks.length - 1 ? match[3] : "");
  await writeFile(join(directory, `part-${String(index + 1).padStart(2, "0")}.txt`), content, { flag: "wx" });
}
console.log(`Created ${chunks.length} pieces in ${directory}`);
