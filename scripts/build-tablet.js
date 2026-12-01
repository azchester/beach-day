"use strict";

const { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } = require("node:fs");
const { join, resolve } = require("node:path");

require("./check-sound-approvals").checkSoundApprovals();
const root = resolve(__dirname, "..");
const out = join(root, "mobile", "www");
const backend = new URL(process.env.SNAPDLY_API_ORIGIN || "https://pilot.example.test");
if (backend.protocol !== "https:" || backend.href !== backend.origin + "/") {
  throw new Error("SNAPDLY_API_ORIGIN must be the HTTPS backend origin with no path");
}
const files = readdirSync(root).filter(file => /\.(js|css|ico)$/.test(file) && file !== "capacitor.config.js");
if (!existsSync(join(root, "family.html"))) throw new Error("Missing tablet account entry");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const file of files) cpSync(join(root, file), join(out, file));
cpSync(join(root, "assets"), join(out, "assets"), {
  recursive: true,
  filter: source => source !== join(root, "assets", "marketing")
});
for (const file of ["native-runtime.js", "native-play.js"]) cpSync(join(root, "mobile", file), join(out, file));

const bundle = `<meta name="snapdly-backend" content="${backend.origin}">
    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; form-action 'self'; base-uri 'none'; object-src 'none'">
    <script src="native-runtime.js"></script>`;
const child = readFileSync(join(root, "index.html"), "utf8")
  .replace("<head>", "<head>\n    " + bundle)
  .replace('src="app.js"', 'src="native-play.js"');
const setup = readFileSync(join(root, "family.html"), "utf8")
  .replace("<head>", "<head>\n    " + bundle)
  .replaceAll('href="/privacy"', 'href="/privacy.html"')
  .replaceAll('href="/account-deletion"', 'href="/account-deletion.html"');
const setupScript = readFileSync(join(out, "family.js"), "utf8")
  .replaceAll('"/games"', '"/games.html"')
  .replaceAll('"/privacy"', '"/privacy.html"')
  .replaceAll('"/account-deletion"', '"/account-deletion.html"');
writeFileSync(join(out, "family.js"), setupScript);
writeFileSync(join(out, "games.html"), child);
writeFileSync(join(out, "index.html"), setup);
writeFileSync(join(out, "privacy.html"), setup);
writeFileSync(join(out, "account-deletion.html"), setup);
console.log("Bundled snapdly tablet assets in mobile/www");
