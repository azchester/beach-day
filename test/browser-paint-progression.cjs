"use strict";

const { enterTabletTheme } = require("./tablet-theme.cjs");

const assert = require("node:assert/strict");
const { mkdir, readFile, writeFile } = require("node:fs/promises");
const { join } = require("node:path");
const { chromium, webkit } = require("playwright");
const Paint = require("../paint");
const PaintProgress = require("../paint-progress");

const typesByName = new Map(Object.values(PaintProgress.LABELS).flat().map(mark => [mark.name, mark.type]));
const sceneName = id => id[0].toUpperCase() + id.slice(1);

async function main() {
  const [fixturePath, evidenceDir] = process.argv.slice(2);
  if (!fixturePath || !evidenceDir) throw new Error("Usage: npm run test:browser:paint -- HOUSEHOLD_JSON EVIDENCE_DIR");
  const { origin, email, password, children: [child] } = JSON.parse(await readFile(fixturePath, "utf8"));
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || !email.endsWith(".test")) {
    throw new Error("Use a new loopback synthetic fixture.");
  }
  await mkdir(evidenceDir, { recursive: true });

  const engine = process.env.SNAPDLY_TEST_BROWSER === "webkit" ? "WebKit" : "Chromium";
  const browser = await (engine === "WebKit" ? webkit : chromium).launch();
  const context = await browser.newContext({
    viewport: { width: 1024, height: 700 }, isMobile: true, hasTouch: true, reducedMotion: "reduce"
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const pot = color => page.locator(`#paint-pots [data-color="${color}"]`);
  const label = region => page.locator(`#paint-labels [data-cell="${region}"]`);
  const pick = async id => {
    await page.getByRole("button", { name: sceneName(id), exact: true }).tap();
    await page.locator("#paint-screen").waitFor();
  };
  const gallery = () => page.getByRole("button", { name: "Pictures", exact: true }).tap();
  const finishGallery = () => page.getByRole("button", { name: "Pick a picture", exact: true }).tap();
  const labels = () => page.locator("#paint-pots button").evaluateAll(pots =>
    pots.map(button => button.getAttribute("aria-label").replace(/^Paint /, "").replace(/ complete$/, ""))
  );
  const frequencies = marks => marks.reduce((counts, mark) => {
    const type = typesByName.get(mark);
    assert.ok(type, "Unknown mark " + mark);
    counts[type] = (counts[type] || 0) + 1;
    return counts;
  }, {});

  async function finish(scene) {
    const cells = Paint.layout(Paint.PICTURES.indexOf(scene)).map(({ id, color }) => ({ id, color }));
    // Real taps are exercised independently below. Dispatch the remaining valid matches
    // through the same DOM handlers while keeping all threshold visits quick.
    await page.locator("#paint-screen").evaluate((screen, matches) => {
      for (const { id, color } of matches) {
        const selector = `#paint-labels [data-cell="${id}"]`;
        if (!screen.querySelector(selector)) continue;
        screen.querySelector(`#paint-pots [data-color="${color}"]`).click();
        screen.querySelector(selector).dispatchEvent(new MouseEvent("click", { bubbles: true }));
      }
    }, cells);
    await page.getByRole("button", { name: "Pick a picture", exact: true }).waitFor();
    assert.equal(await page.locator("#paint-labels [data-cell]").count(), 0);
  }

  async function facePoint(region, sharedOutline = false) {
    return page.locator(`#paint-blobs path[data-cell="${region}"]`).evaluate((target, shared) => {
      const paths = [...target.parentElement.querySelectorAll("path[data-cell]")];
      const other = paths.filter(path => path !== target);
      const bounds = target.getBBox();
      for (let row = 1; row < 60; row++) {
        for (let col = 1; col < 60; col++) {
          const local = new DOMPoint(bounds.x + bounds.width * col / 60, bounds.y + bounds.height * row / 60);
          const point = local.matrixTransform(target.getScreenCTM());
          if (document.elementFromPoint(point.x, point.y) !== target) continue;
          if (shared) {
            if (!target.isPointInStroke(local)) continue;
            if (!other.some(path => path.isPointInStroke(point.matrixTransform(path.getScreenCTM().inverse())))) continue;
          } else if (target.isPointInStroke(local)) continue;
          return { x: point.x, y: point.y };
        }
      }
      return null;
    }, sharedOutline);
  }

  try {
    await page.goto(origin + "/?tablet=1");
    await page.getByLabel("Email address", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("button", { name: "Play with default as " + child.nickname, exact: true }).click();
    await enterTabletTheme(page);
    await page.getByRole("option", { name: /Paint by Number/ }).tap();
    await pick("sun");
    assert.deepEqual(await labels(), [..."12345678"]);

    await page.locator("#app > [data-sound-toggle]").tap();
    const first = Paint.layout(0)[0];
    await label(first.id).tap();
    assert.equal(await label(first.id).count(), 1, "A tap without a selected pot has no effect.");
    await pot(first.color === 1 ? 2 : 1).tap();
    await label(first.id).tap();
    await page.locator("#paint-blobs .paint-mismatch").waitFor();
    assert.equal(await label(first.id).count(), 1, "A mismatch keeps the region open.");
    const border = await facePoint(first.id, true);
    const face = await facePoint(first.id);
    assert.ok(border && face, "Test scene must offer a shared edge and an interior touch point.");
    await pot(first.color).tap();
    await page.touchscreen.tap(border.x, border.y);
    assert.equal(await label(first.id).count(), 1, "The shared-outline tap must not fill the region.");
    await page.touchscreen.tap(face.x, face.y);
    assert.equal(await label(first.id).count(), 0, "A matching tap on the region face fills it.");

    await gallery();
    await pick("sun");
    assert.equal(await label(first.id).count(), 0, "The gallery preserves an unfinished scene.");
    await gallery();
    await pick("crab");
    assert.equal(await page.locator("#paint-labels [data-cell]").count(), Paint.layout(1).length);
    await gallery();
    await pick("sun");
    assert.equal(await label(first.id).count(), 1, "A different scene ends the held picture.");

    await context.setOffline(true);
    await finish("sun");
    await finishGallery();
    await pick("sun");
    assert.deepEqual(await labels(), PaintProgress.LABELS[PaintProgress.singleType(child.id, 1)].map(mark => mark.name));
    await gallery();
    await pick("crab");
    assert.deepEqual(await labels(), PaintProgress.LABELS[PaintProgress.singleType(child.id, 1)].map(mark => mark.name));

    await finish("crab");
    await finishGallery();
    await pick("sun");
    assert.deepEqual(await labels(), PaintProgress.LABELS[PaintProgress.singleType(child.id, 2)].map(mark => mark.name));
    await finish("sun");
    await finishGallery();
    await pick("sun");
    assert.deepEqual(Object.values(frequencies(await labels())).sort(), [4, 4]);
    await page.screenshot({ path: join(evidenceDir, "paint-two-types.png") });
    await finish("sun");
    await finishGallery();
    await pick("sun");
    assert.deepEqual(Object.values(frequencies(await labels())).sort(), [4, 4]);
    await finish("sun");
    await finishGallery();
    await pick("sun");
    assert.equal(Object.keys(frequencies(await labels())).length, 4);
    await page.screenshot({ path: join(evidenceDir, "paint-four-types.png") });

    const expected = [20, 18, 18, 17, 17, 18, 21, 19];
    for (const [index, id] of Paint.PICTURES.entries()) {
      await gallery();
      await pick(id);
      const marks = await labels();
      assert.equal(marks.length, 8);
      assert.equal(new Set(marks).size, 8);
      assert.equal(Object.keys(frequencies(marks)).length, 4);
      const regions = page.locator("#paint-labels [data-cell]");
      assert.equal(await regions.count(), expected[index]);
      assert.ok(await page.locator("#paint-blobs path[data-cell]").evaluateAll((paths, count) =>
        paths.length === count && paths.every((path, id) => path.dataset.cell === String(id)), expected[index]));
    }

    await page.locator("#paint-screen [data-back]").tap();
    await context.setOffline(false);
    await page.getByRole("option", { name: /Paint by Number/ }).tap();
    await pick("sun");
    assert.equal(Object.keys(frequencies(await labels())).length, 4);
    assert.deepEqual(errors, []);
    const result = [
      "PASS " + engine + " touch resolves an interior tap, ignores a shared edge and provides visible reduced-motion feedback with sound off.",
      "PASS Gallery resumes the same picture and ends it on a scene change.",
      "PASS Five offline finishes advance One Type → Two Types → Random Assortment at the approved thresholds.",
      "PASS All eight Random Assortment scenes preserve the expected geometry count and show eight unique marks across all four types.",
      "PASS Reconnection retains the earned Paint stage."
    ].join("\n");
    await writeFile(join(evidenceDir, "paint-progression-result.txt"), result + "\n");
    console.log(result);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
