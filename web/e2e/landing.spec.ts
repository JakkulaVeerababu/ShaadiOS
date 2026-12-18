import { expect, test } from "@playwright/test";

test("first visit shows the landing page; About brings it back", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("A place for every guest.");
  await page.getByRole("button", { name: "See the repair" }).click();
  await expect(page.locator(".study-seats .seat-a")).toHaveCount(8);
  await page.getByRole("button", { name: "Show original" }).click();
  await expect(page.locator(".land-result")).toContainText("386");
  if (process.env.SHOTS) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(1000);
    await page.screenshot({ path: "../docs/screenshots/00-landing.png" });
  }
  await page.getByRole("button", { name: "Open the demo wedding" }).click();
  await expect(page).toHaveURL(/#plan/);
  await expect(page.locator(".stat-num").first()).toBeVisible();
  await page.reload();
  await expect(page.locator(".landing")).toHaveCount(0);   // remembered
  await page.goto("/");
  await expect(page.locator(".landing")).toHaveCount(0);
  await page.getByRole("link", { name: "About" }).click();
  await expect(page.locator(".landing")).toBeVisible();
});
