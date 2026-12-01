"use strict";

async function enterTabletTheme(page) {
  await page.locator("#menu-themes").waitFor();
  const picker = page.getByRole("dialog", { name: "Choose a theme" });
  if (await picker.isVisible()) await picker.getByRole("button", { name: "Play Beach Day" }).click();
}

module.exports = { enterTabletTheme };
