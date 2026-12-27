// Liệt kê + kiểm tra 12 file ảnh nhân vật (SVG bọc WebP nền trong suốt,
// mỗi file riêng để nạp lười). Chạy: npm run nhan-vat
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "assets", "nhan-vat");
const files = readdirSync(dir).filter((f) => f.endsWith(".svg")).sort();
let total = 0, fail = 0;
for (const f of files) {
  const text = readFileSync(join(dir, f), "utf8");
  const m = text.match(/data:image\/webp;base64,([A-Za-z0-9+/=]+)/);
  const bytes = m ? Buffer.from(m[1], "base64") : Buffer.alloc(0);
  const valid = bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP";
  if (!valid) fail++;
  total += statSync(join(dir, f)).size;
  console.log((valid ? "✓ " : "✗ ") + f + " · " + statSync(join(dir, f)).size + " B · webp " + bytes.length + " B");
}
console.log(files.length + " nhân vật · tổng " + total + " B");
process.exit(files.length === 12 && !fail ? 0 : 1);
