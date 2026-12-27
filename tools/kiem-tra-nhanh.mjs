// Kiểm tra nhanh bằng Node (không thư viện): cú pháp JS, file tham chiếu,
// dung lượng HTML/CSS/ảnh nhân vật, HTML không chứa ảnh base64.
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let fail = 0;
const ok = (cond, msg) => { console.log((cond ? "✓ " : "✗ ") + msg); if (!cond) fail++; };
const size = (p) => statSync(join(root, p)).size;

for (const js of ["assets/js/cau-ca.js", "assets/js/phong-choi.js", "assets/js/nap-module.js", "api/og-image.js"]) {
  try { execFileSync(process.execPath, ["--check", join(root, js)]); ok(true, "cú pháp " + js); }
  catch { ok(false, "cú pháp " + js); }
}

const html = readFileSync(join(root, "index.html"), "utf8");
ok(!html.includes("data:image"), "index.html không chứa ảnh base64 (" + size("index.html") + " B)");
for (const ref of html.matchAll(/(?:href|src)="(assets\/[^"]+)"/g))
  ok(existsSync(join(root, ref[1])), "tham chiếu " + ref[1]);

const chars = readdirSync(join(root, "assets/nhan-vat")).filter((f) => f.endsWith(".svg")).sort();
ok(chars.length === 12, "đủ 12 ảnh nhân vật");
let total = 0;
for (const f of chars) { total += size("assets/nhan-vat/" + f); }
console.log("  tổng 12 ảnh nhân vật: " + total + " B");
for (const css of readdirSync(join(root, "assets/css")).sort())
  console.log("  css " + css + ": " + size("assets/css/" + css) + " B");

const game = readFileSync(join(root, "assets/js/cau-ca.js"), "utf8");
const room = readFileSync(join(root, "assets/js/phong-choi.js"), "utf8");
ok(game.includes('loading="lazy"'), "thu nhỏ tủ đồ nạp lười");
ok(game.includes("character: currentCharacter"), "nhân vật lưu trong hồ sơ");
ok(room.includes("character: info.character"), "nhân vật đồng bộ qua phòng");
ok(html.includes('id="honorPointsBadge"'), "huy hiệu áo còn nguyên");
process.exit(fail ? 1 : 0);
