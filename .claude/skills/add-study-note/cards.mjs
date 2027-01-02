#!/usr/bin/env node
// cards.mjs: the 1200 x 630 picture that a link to a study note shows on X and
// elsewhere: the note's title over its thumbnail sketch from /study-notes/.
//
//   (cd docs && npm run build) && node .claude/skills/add-study-note/cards.mjs [slug ...]
//
// Without slugs it makes every note's card, in docs/static/images/cards/.
// It reads docs/dist/, so build first. CHROME_PATH picks the browser.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const DOCS = fileURLToPath(new URL("../../../docs/", import.meta.url));
const OUT = path.join(DOCS, "static/images/cards");

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const base = path.join(process.env.HOME || "/root", ".cache/puppeteer/chrome-headless-shell");
  for (const version of fs.existsSync(base) ? fs.readdirSync(base) : []) {
    const file = path.join(base, version, "chrome-headless-shell-linux64/chrome-headless-shell");
    if (fs.existsSync(file)) return file;
  }
  throw new Error("No Chrome: set CHROME_PATH, or run npx -y puppeteer browsers install chrome-headless-shell");
}

const STYLE = `
  body { margin: 0; background: #fff; }
  .card { box-sizing: border-box; width: 1200px; height: 630px; display: flex; flex-direction: column; background: #fff; }
  .card h1 { margin: 0; padding: 44px 64px 0; font: 500 66px/1.08 "STIX Two Text", serif; color: #17191c; letter-spacing: 0; text-wrap: balance; }
  .card p { margin: 0; padding: 12px 64px 0; font: 400 33px/1.25 "Source Sans 3", sans-serif; color: #5a605b; text-wrap: balance; }
  .card .note-thumb { flex: 1; min-height: 0; margin-top: 32px; border: 0; border-top: 1px solid #d5d9d3; }
  .card .note-thumb canvas { width: 1200px; height: 100%; }`;

const server = http.createServer((req, res) => {
  const file = path.join(DOCS, "dist", decodeURIComponent(req.url.split("?")[0]));
  const page = file.endsWith("/") ? file + "index.html" : file;
  if (!fs.existsSync(page)) return res.writeHead(404).end();
  res.writeHead(200, page.endsWith(".html") ? { "Content-Type": "text/html" } : {}).end(fs.readFileSync(page));
});
await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
const browser = await puppeteer.launch({ executablePath: findChrome(), args: ["--no-sandbox"] });
try {
  const page = await browser.newPage();
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
  await page.setViewport({ width: 1200, height: 630 });
  await page.goto(`http://127.0.0.1:${server.address().port}/study-notes/`, { waitUntil: "networkidle0" });
  const notes = await page.$$eval(".note-card", (cards) => cards.map((card) => ({
    slug: card.querySelector("canvas").dataset.slug, title: card.querySelector("h2").textContent.trim(),
  })));
  const wanted = process.argv.slice(2);
  const unknown = wanted.filter((slug) => !notes.some((note) => note.slug === slug));
  if (unknown.length) throw new Error(`No such note in docs/dist: ${unknown.join(", ")}`);
  fs.mkdirSync(OUT, { recursive: true });
  await page.addStyleTag({ content: STYLE });
  for (const note of notes.filter(({ slug }) => !wanted.length || wanted.includes(slug))) {
    await page.evaluate(async ({ slug, title }) => {
      const [head, ...rest] = title.split(": ");
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML = '<h1></h1><p></p><div class="note-thumb"><canvas></canvas></div>';
      card.querySelector("h1").textContent = head;
      if (rest.length) card.querySelector("p").textContent = rest.join(": ");
      else card.querySelector("p").remove();
      card.querySelector("canvas").dataset.slug = slug;
      document.body.replaceChildren(card);
      await Promise.all(['500 66px "STIX Two Text"', '400 33px "Source Sans 3"'].map((font) => document.fonts.load(font, title)));
      if (document.fonts.size === 0) throw new Error("The web fonts did not load");
      window.dispatchEvent(new Event("resize")); // the page draws its sketches again
    }, note);
    await page.screenshot({ path: path.join(OUT, `${note.slug}.jpg`), type: "jpeg", quality: 88 });
    console.log("wrote", `docs/static/images/cards/${note.slug}.jpg`);
  }
} finally {
  await browser.close();
  server.close();
}
