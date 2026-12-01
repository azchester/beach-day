"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { join } = require("node:path");
const { chromium } = require("playwright");

module.exports = async function checkReportTemplates({ baseUrl, dir, cookie, reports, emptyWeek }) {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const page = await browser.newPage();
    const [name, value] = cookie.split("=");
    await page.context().addCookies([{ name, value, url: baseUrl }]);
    for (const [index, report] of [...reports, emptyWeek].entries()) {
      await page.setViewportSize(index === 0 ? { width: 1280, height: 900 } : { width: 375, height: 740 });
      await page.goto(baseUrl + "/");
      const link = page.locator(`#archive-list a[href="/reports/${report.id}"]`);
      await link.click();
      const article = page.locator("#saved-report-document");
      await article.waitFor();
      const normalized = text => text.replace(/\s+/gu, " ").trim();
      const visible = normalized(await article.innerText());
      const empty = report.id === emptyWeek.id;
      assert.ok(visible.includes(empty ? "Other sibling" : "Renée"));
      assert.ok(visible.includes(empty ? "No play was recorded" : "Matched 19 of 20"));
      assert.ok(!visible.includes(empty ? "Renée" : "Other sibling"));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      const download = page.waitForEvent("download");
      await page.getByRole("link", { name: "Download PDF" }).click();
      const file = await download;
      const output = join(dir, file.suggestedFilename());
      await file.saveAs(output);
      const docText = path => normalized(execFileSync("pdftotext", ["-raw", path, "-"], { encoding: "utf8" }));
      assert.equal(docText(output), visible);
      await page.emulateMedia({ media: "print" });
      assert.equal(await page.locator("#portal-nav").isVisible(), false);
      const printed = join(dir, "print-" + index + ".pdf");
      await page.pdf({ path: printed, preferCSSPageSize: true, tagged: true });
      assert.equal(docText(printed), visible);
      await page.emulateMedia({ media: "screen" });
    }
  } finally { await browser.close(); }
};
