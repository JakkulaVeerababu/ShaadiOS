import { expect, test, type Page } from "@playwright/test";

const shots = process.env.SHOTS ? "../docs/screenshots/" : null;
const snap = async (page: Page, name: string) => {
  if (shots) await page.waitForTimeout(1200);
  if (shots) await page.screenshot({ path: `${shots}${name}.png`, fullPage: false });
};
const URL = "/?event=e2e-live";

test("live awareness, solver evidence, activity history and usher languages", async ({ browser }) => {
  const a = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  const b = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  await a.goto(URL);
  await a.getByRole("button", { name: /Sharma family/ }).click();
  await a.getByRole("button", { name: "Confirm all 8 as one party" }).click();
  await a.getByRole("button", { name: /Find a plan/ }).first().click();
  await expect(a.locator(".decision .big-num")).toHaveText("6");

  // Evidence: proven lower bound and seven independent checks.
  const ev = a.locator(".evidence");
  await expect(ev).toContainText("7 of 7 independent checks passed");
  await expect(ev).toContainText("no plan can move fewer than 6");
  await ev.locator("summary").click();
  await expect(ev.locator(".ev-checks li.ok")).toHaveCount(7);
  await expect(ev).toContainText("every valid plan moves at least 6");
  await ev.scrollIntoViewIfNeeded();
  await snap(a, "14-evidence");

  // Tab B saves a lock; tab A notices without reloading and before trying to approve.
  await b.goto(URL);
  await b.getByPlaceholder(/Search a guest/).fill("FRIENDS");
  await b.getByRole("button", { name: /Nikhil/ }).click();
  await b.getByRole("button", { name: "Lock at T02" }).click();
  const live = a.locator(".banner.live");
  await expect(live).toContainText("Another organiser just saved revision 3.", { timeout: 10_000 });
  await expect(live).toContainText("Locked College friends at T02.");
  await expect(live).toContainText("Your proposal from revision 2 can no longer be approved.");
  await a.evaluate(() => window.scrollTo(0, 0));
  await snap(a, "15-live");
  await live.getByRole("button", { name: "Show revision 3" }).click();
  await expect(live).toHaveCount(0);
  await expect(a.locator(".decision")).toHaveCount(0);

  // Activity lists each saved revision, newest first.
  const items = a.locator(".activity .act p");
  await expect(items.nth(0)).toHaveText("Locked College friends at T02.");
  await expect(items.nth(1)).toHaveText("Confirmed Sharma family (8 people); waiting for a table.");
  await expect(items.nth(2)).toContainText("Wedding loaded");

  // Usher sheet in Hindi and Telugu; names and tables stay as they are.
  await a.getByRole("link", { name: "Usher", exact: true }).click();
  await a.getByRole("button", { name: "हिन्दी" }).click();
  await expect(a.locator(".usher-card h2")).toHaveText("हर दल को कहाँ ले जाना है");
  await a.getByRole("button", { name: "తెలుగు" }).click();
  await expect(a.locator(".usher-card h2")).toHaveText("ప్రతి బృందాన్ని ఎక్కడికి తీసుకెళ్లాలి");
  await a.reload();
  await expect(a.locator(".usher-card h2")).toHaveText("ప్రతి బృందాన్ని ఎక్కడికి తీసుకెళ్లాలి");
  await a.getByRole("button", { name: "English" }).click();
});
