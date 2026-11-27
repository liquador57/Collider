// Renders the Collider icons (on/off) to PNGs with headless Edge, then packs Windows .ico files
// and copies PNGs into the extension. Run: node desktop/icons-src/render.mjs
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const edge = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const profile = join(here, ".edgeprofile");
const SIZES = [256, 128, 48, 32, 16];

function png(state, size) {
  const html = join(here, `${state}-${size}.html`);
  writeFileSync(html, `<!doctype html><html><body style="margin:0;background:transparent;overflow:hidden">` +
    `<img src="${state}.svg" width="${size}" height="${size}" style="display:block"></body></html>`);
  const out = join(here, `${state}-${size}.png`);
  execFileSync(edge, [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files",
    "--default-background-color=00000000", `--window-size=${size},${size}`,
    `--user-data-dir=${profile}`, `--screenshot=${out}`, pathToFileURL(html).href,
  ], { stdio: "ignore" });
  const buf = readFileSync(out);
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  if (w !== size || h !== size) throw new Error(`${state}-${size}.png is ${w}x${h}, expected ${size}x${size}`);
  return buf;
}

// ICO with embedded PNG images (supported since Windows Vista).
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, e);
    header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt8(0, e + 2); header.writeUInt8(0, e + 3);
    header.writeUInt16LE(1, e + 4); header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(data.length, e + 8); header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map((i) => i.data)]);
}

if (!existsSync(edge)) throw new Error("Microsoft Edge not found; it's used to render the icons.");
const extIcons = join(root, "extension", "static", "icons");
mkdirSync(extIcons, { recursive: true });
for (const state of ["on", "off"]) {
  const images = SIZES.map((size) => ({ size, data: png(state, size) }));
  writeFileSync(join(root, "desktop", `collider-${state}.ico`), ico(images));
  for (const size of [16, 32, 48, 128]) copyFileSync(join(here, `${state}-${size}.png`), join(extIcons, `${state}-${size}.png`));
  console.log(`collider-${state}.ico (${SIZES.join(", ")})`);
}
