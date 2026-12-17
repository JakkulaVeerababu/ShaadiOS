import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

test("phone: proposal leads, floor plan collapses", async ({ page }) => {
  await page.goto("/#plan");
  await expect(page.locator(".stat").first()).toBeVisible();
  await page.getByRole("button", { name: /Find a plan|Recalculate/ }).click();
  await expect(page.locator(".decision")).toBeVisible();
  const decisionTop = await page.locator(".decision").evaluate((e) => e.getBoundingClientRect().top);
  const hallTop = await page.locator(".hall").evaluate((e) => e.getBoundingClientRect().top);
  expect(decisionTop).toBeLessThan(hallTop);
  await expect(page.locator(".map-wrap")).not.toHaveAttribute("open", "");
  if (process.env.SHOTS) {
    await page.waitForTimeout(1200);
    await page.screenshot({ path: "../docs/screenshots/09-phone.png", fullPage: false });
  }
});
