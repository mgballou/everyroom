// Checks that a build for the public can't measure its visitors.
//   node site-hero/check-public.mjs [folder]
// It reads every file of the page, then builds one page with --measure and one without, to show that it can tell them apart.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url)), marks = ["measure.js", "\"measure\"", "UNMASKED_RENDERER", "WEBGL_debug_renderer_info", "sendBeacon", "method:\"POST\""];
/** Each sign of measuring in a built page. three.js has none of them. */
function signs(folder) {
  const found = [];
  for (const name of readdirSync(folder, { recursive: true })) {
    const file = join(folder, name);
    if (/measure\.js$/.test(name)) found.push(name);
    if (!/\.(js|html)$/.test(name) || !statSync(file).isFile()) continue;
    const text = readFileSync(file, "utf8");
    for (const mark of marks) if (text.includes(mark)) found.push(`${name} has ${mark}`);
  }
  return found;
}
if (process.argv[2]) {
  const found = signs(process.argv[2]);
  console.log(found.length ? `BAD  ${process.argv[2]}: ${found.join(", ")}` : `ok   ${process.argv[2]} measures nobody`);
  process.exit(found.length ? 1 : 0);
}
const spare = mkdtempSync(join(tmpdir(), "everyroom-public-")), build = (...more) => execFileSync(process.execPath, [join(HERE, "build.mjs"), "--out", spare, ...more], { stdio: "pipe" });
try {
  build("--measure");
  const preview = signs(spare);
  // Over the preview, in the same folder: nothing of it may stay behind.
  build("--url", "https://example.com/");
  const left = signs(spare);
  let both = false;
  try { build("--measure", "--url", "https://example.com/"); both = true; } catch { /* As it should. */ }
  if (!preview.length) console.log("BAD  the check sees nothing in a page that does measure");
  if (left.length) console.log(`BAD  the public page: ${left.join(", ")}`);
  if (both) console.log("BAD  one page can be public and measure");
  if (preview.length && !left.length && !both) console.log(`ok   the public page measures nobody. The preview shows ${preview.length} signs of it.`);
  else process.exitCode = 1;
} finally { rmSync(spare, { recursive: true, force: true }); }
