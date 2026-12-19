import { expect, test, type Page } from "@playwright/test";

const shots = process.env.SHOTS ? "../docs/screenshots/" : null;
const snap = async (page: Page, name: string) => {
  if (shots) await page.waitForTimeout(1500);
  if (shots) await page.screenshot({ path: `${shots}${name}.png`, fullPage: false });
};

const stat = (page: Page, label: string) =>
  page.locator(".stat", { has: page.locator(".stat-label", { hasText: label }) }).locator(".stat-num");

test("late RSVP to approved plan, with a stale save from a second organiser", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();

  // 1. Floor plan with 392 seated; Dadi's place is locked.
  await a.goto("/#plan");
  await expect(stat(a, "Seated")).toHaveText("392");
  await expect(stat(a, "Current revision")).toHaveText("1");
  await snap(a, "01-overview");
  await a.getByPlaceholder(/Search a guest/).fill("Dadi");
  await a.getByRole("button", { name: /Dadi \(Kamala Mehra\)/ }).click();
  await expect(a.locator(".group-card")).toContainText("Locked");
  await expect(a.locator(".group-card")).toContainText("Requires warmth");
  await a.getByRole("button", { name: "Close group" }).click();
  await a.getByPlaceholder(/Search a guest/).fill("");

  // 2. Confirm the family of eight as one party.
  await a.getByRole("button", { name: /Sharma family/ }).click();
  await snap(a, "02-late-family");
  await a.getByRole("button", { name: "Confirm all 8 as one party" }).click();
  await expect(stat(a, "Waiting")).toHaveText("8");
  await expect(stat(a, "Confirmed")).toHaveText("400");

  // 3. Find a plan: six moves, proven fewest.
  await a.getByRole("button", { name: "Find a plan" }).click();
  await expect(a.locator(".big-num")).toHaveText("6");
  await expect(a.locator(".decision")).toContainText("386 of 392 keep their table");
  await expect(a.locator(".decision")).toContainText("proven fewest");
  await expect(a.locator(".timeline li")).toHaveCount(3);
  await expect(stat(a, "Waiting")).toHaveText("8"); // approved chart untouched
  await a.evaluate(() => window.scrollTo(0, 0));
  await snap(a, "03-six-moves");
  await expect(a.locator(".tbl.changed")).toHaveCount(3);
  await a.getByRole("button", { name: "Current", exact:true }).click();
  await expect(a.locator(".tbl.changed")).toHaveCount(0);
  await a.getByRole("button", { name: "Proposed", exact:true }).click();
  await expect(a.locator(".tbl.changed")).toHaveCount(3);
  const [download] = await Promise.all([
    a.waitForEvent("download"),
    a.getByRole("button", {name: "Partial chart · 392/400"}).click(),
  ]);
  const { readFile } = await import("node:fs/promises");
  const csv = await readFile(await download.path(), "utf8");
  expect(csv.trim().split("\r\n")).toHaveLength(393);
  expect(csv).not.toMatch(/wheelchair|warmth|locked|sharma family/i);

  // 4. A second organiser locks the friends (revision 3).
  await b.goto("/#plan");
  await expect(stat(b, "Current revision")).toHaveText("2");
  await b.getByPlaceholder(/Search a guest/).fill("FRIENDS");
  await b.getByRole("button", { name: /Nikhil/ }).click();
  await b.getByRole("button", { name: "Lock at T02" }).click();
  await expect(stat(b, "Current revision")).toHaveText("3");

  // 5. The old proposal is rejected; nothing is saved.
  await a.getByRole("button", { name: "Approve plan" }).click();
  await expect(a.getByRole("alert")).toContainText("Another organiser saved a change");
  await expect(a.getByRole("alert")).toContainText("Revision 3 is now current");
  await snap(a, "04-stale-rejected");
  // A slow refresh must never allow a solve on the old revision.
  let resume!: () => void;
  const delayed = new Promise<void>(resolve => { resume = resolve; });
  await a.route("**/events/winter-wedding-demo", async route => {
    await delayed;
    await route.continue();
  }, { times: 1 });
  await a.getByRole("button", { name: "Load revision 3" }).click();
  await expect(a.locator("#solve")).toBeDisabled();
  await expect(a.getByRole("button", { name: "Loading chart…" })).toBeDisabled();
  resume();
  await expect(stat(a, "Current revision")).toHaveText("3");

  // 6. No plan keeps the cousins together; a tested remedy is offered.
  await a.getByRole("button", { name: "Find a plan" }).click();
  await expect(a.locator(".decision")).toContainText("No plan meets all current requirements");
  await expect(a.locator(".decision")).toContainText("T01 is the only table");
  await expect(a.locator(".remedy")).toContainText("Can Cousins");
  await snap(a, "05-conflict");

  // 7. Consent is required before the split is saved.
  await a.getByRole("button", { name: /They agreed/ }).click();
  const save = a.getByRole("button", { name: "Save split" });
  await expect(save).toBeDisabled();
  await a.getByLabel("The family has agreed to this split.").check();
  await snap(a, "06-consent");
  await save.click();
  await expect(stat(a, "Current revision")).toHaveText("4");

  // 8. Four moves; approve.
  await a.getByRole("button", { name: "Find a plan" }).click();
  await expect(a.locator(".big-num")).toHaveText("4");
  await expect(a.locator(".decision")).toContainText("388 of 392");
  await snap(a, "07-four-moves");
  await a.getByText("Compare with revision 2").click();
  await expect(a.locator(".plan-comparison tbody tr").first().locator("td")).toHaveText(["6","4"]);
  await a.getByRole("button", { name: "Approve plan" }).click();
  if (shots) {
    await a.waitForTimeout(1100);
    await a.screenshot({ path: `${shots}07b-approved.png` });
  }
  await expect(stat(a, "Seated")).toHaveText("400");
  await expect(stat(a, "Waiting")).toHaveText("0");
  await expect(stat(a, "Current revision")).toHaveText("5");

  // 9. Reload keeps the saved chart; the usher sees approved destinations only.
  await a.reload();
  await expect(stat(a, "Seated")).toHaveText("400");
  await a.getByRole("link", { name: "Usher", exact: true }).click();
  await expect(a.locator(".usher-card")).toContainText("revision 5");
  await expect(a.locator(".usher-card .run-sheet li")).toHaveCount(3);
  await expect(a.locator(".usher-card")).not.toContainText("Requires");
  await snap(a, "08-usher");
  await a.setViewportSize({width: 360, height: 800});
  await a.getByRole("link", {name:"Skip to instructions"}).focus();
  await a.keyboard.press("Enter");
  await expect(a.locator("main.usher")).toBeFocused();
  await a.locator(".run-check input").first().check();
  await a.reload();
  await expect(a.locator(".run-check input").first()).toBeChecked();
  await a.getByRole("button", {name:"తెలుగు"}).click();
  expect(await a.evaluate(()=>document.documentElement.scrollWidth)).toBe(360);
  await a.emulateMedia({media:"print"});
  await expect(a.locator(".usher-tools")).toBeHidden();
  await expect(a.locator(".run-sheet li")).toHaveCount(3);
  await expect(a.locator(".run-check").first()).toBeHidden();
});

test("keyboard only: skip link, find a plan, open a table, discard", async ({ page }) => {
  // Runs on the state the first test left (no reset route is exposed); it checks keyboard operability.
  await page.goto("/#plan");
  await expect(stat(page, "Seated")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to planning" })).toBeFocused();
  const find = page.getByRole("button", { name: /Find a plan|Recalculate/ });
  await find.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".decision")).toBeVisible();
  const table = page.getByRole("button", { name: /^T01,/ });
  await table.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Table T01" })).toBeVisible();
  await page.getByRole("button", { name: "Discard" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".decision")).toHaveCount(0);
});
