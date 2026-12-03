// Шифрует содержимое календаря паролем → secret.js (только он публикуется).
//
// Запуск из папки проекта:
//     node tools/encrypt.mjs
// Пароль спросит в терминале (или можно передать: ADVENT_PASSWORD=... node tools/encrypt.mjs).
//
// Флаги:
//     --no-preview   выключить режим превью (?preview=true перестанет открывать все окошки)
//
// Что делает:
//   1. читает content/days.js;
//   2. вшивает все картинки и звуки, на которые он ссылается, прямо в данные;
//   3. шифрует всё AES-256-GCM ключом из пароля (PBKDF2-SHA256, 600 000 итераций);
//   4. пишет secret.js — в нём нет ни пароля, ни его хэша, ни открытого текста.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { webcrypto as crypto } from "node:crypto";
import vm from "node:vm";
import readline from "node:readline";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CONTENT = join(ROOT, "content");
const ITERATIONS = 600_000;
const MIME = { ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".ogg": "audio/ogg", ".wav": "audio/wav",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".gif": "image/gif" };

function askPassword() {
  if (process.env.ADVENT_PASSWORD) return Promise.resolve(process.env.ADVENT_PASSWORD);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((r) => rl.question("Пароль: ", (p) => { rl.close(); r(p); }));
}

// Файл → data:URL, чтобы он попал внутрь зашифрованного блока
function inline(path) {
  const type = MIME[extname(path).toLowerCase()];
  if (!type) throw new Error(`Неизвестный тип файла: ${path}`);
  const b64 = readFileSync(join(CONTENT, path)).toString("base64");
  return `data:${type};base64,${b64}`;
}

// 1. Читаем content/days.js (он присваивает window.ADVENT)
const sandbox = { window: {} };
vm.runInNewContext(readFileSync(join(CONTENT, "days.js"), "utf8"), sandbox);
const advent = JSON.parse(JSON.stringify(sandbox.window.ADVENT));

// Режим превью: включён, если не передан --no-preview
advent.preview = !process.argv.includes("--no-preview");

// 2. Вшиваем файлы
if (advent.intro) advent.intro = inline(advent.intro);
let files = advent.intro ? 1 : 0;
for (const d of [...Object.values(advent.days), advent.bonus].filter(Boolean)) {
  if (d.image) { d.image = inline(d.image); files++; }
  if (d.sound) { d.sound = inline(d.sound); files++; }
}

// 3. Шифруем
const password = (await askPassword()).normalize("NFC").trim();
if (!password) throw new Error("Пустой пароль");
const salt = crypto.getRandomValues(new Uint8Array(16));
const iv = crypto.getRandomValues(new Uint8Array(12));
const baseKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
const key = await crypto.subtle.deriveKey(
  { name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS },
  baseKey, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
const plain = new TextEncoder().encode(JSON.stringify(advent));
const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));

// 4. Пишем secret.js
const b64 = (u8) => Buffer.from(u8).toString("base64");
const out = `// Зашифрованное содержимое календаря. Сгенерировано tools/encrypt.mjs — не редактировать вручную.
window.ADVENT_LOCKED = ${JSON.stringify({ v: 1, iterations: ITERATIONS, salt: b64(salt), iv: b64(iv), data: b64(cipher) })};
`;
writeFileSync(join(ROOT, "secret.js"), out);
console.log(`Готово: secret.js (${(out.length / 1024).toFixed(0)} КБ, вшито файлов: ${files}, превью: ${advent.preview ? "включено" : "выключено"})`);
