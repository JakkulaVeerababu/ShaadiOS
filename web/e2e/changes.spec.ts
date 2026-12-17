import { expect, test, type Page } from "@playwright/test";

// Each test opens its own seeded copy of the wedding (?event=…), so state never leaks between tests.
const shots = process.env.SHOTS ? "../docs/screenshots/" : null;
const snap = async (page: Page, name: string) => {
  if (shots) await page.waitForTimeout(1500);
  if (shots) await page.screenshot({ path: `${shots}${name}.png`, fullPage: false });
};
const stat = (page: Page, label: string) =>
  page.locator(".stat", { has: page.locator(".stat-label", { hasText: label }) }).locator(".stat-num");

test("heater fails at T01: settled guest flagged, tested release, two moves", async ({ page }) => {
  await page.goto("/?event=e2e-venue");
  await expect(stat(page, "Seated")).toHaveText("392");

  // The venue team reports T01's heater has failed.
  await page.getByRole("button", { name: /^T01, Warm/ }).click();
  await page.getByLabel("Warmth").selectOption("sheltered");
  await page.getByRole("button", { name: "Record venue change…" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Update T01?");
  await expect(dialog.getByRole("button", { name: "Save venue change" })).toBeDisabled();
  await dialog.getByLabel("The venue team has confirmed this change.").check();
  await dialog.getByRole("button", { name: "Save venue change" }).click();

  // The chart is unchanged, but Dadi is flagged: she requires warmth and is promised T01.
  const banner = page.locator(".banner.attention");
  await expect(banner).toContainText("T01 is no longer warm, but Dadi requires warmth.");
  await expect(banner).toContainText("Includes guests promised this table.");
  await expect(stat(page, "Seated")).toHaveText("392");
  await page.evaluate(() => window.scrollTo(0, 0));
  await snap(page, "10-heater-failed");

  // No plan keeps the promise; the app offers a release it has tested on a copy.
  await banner.getByRole("button", { name: "Find a plan" }).click();
  await expect(page.locator(".decision")).toContainText("No plan meets all current requirements.");
  await expect(page.locator(".reasons")).toContainText("Dadi and companion are promised T01, which is no longer warm");
  const remedy = page.locator(".remedy");
  await expect(remedy).toContainText("Can Dadi and companion move from T01?");
  await expect(remedy.locator(".compare")).toContainText("2 moves");
  await snap(page, "11-release-offer");

  await remedy.getByRole("button", { name: "They agreed — release the promise…" }).click();
  await page.getByRole("dialog").getByLabel(/have agreed to move/).check();
  await page.getByRole("dialog").getByRole("button", { name: "Release and recalculate" }).click();

  await expect(page.locator(".big-num")).toHaveText("2");
  await expect(page.locator(".timeline")).toContainText("Dadi (Kamala Mehra) and Suresh Mehra (companion)");
  await expect(page.locator(".timeline")).toContainText("T01 is no longer warm and Dadi requires warmth");
  await page.getByRole("button", { name: "Approve plan" }).click();
  await expect(stat(page, "Approved revision")).toHaveText("4");
  await expect(page.locator(".banner.attention")).toHaveCount(0);
});

test("a cancellation frees places and the repair moves fewer guests", async ({ page }) => {
  await page.goto("/?event=e2e-cancel");
  await page.getByRole("button", { name: /Sharma family/ }).click();
  await page.getByRole("button", { name: "Confirm all 8 as one party" }).click();
  await expect(stat(page, "Waiting")).toHaveText("8");

  await page.getByPlaceholder(/Search a guest/).fill("College friends");
  await page.getByRole("button", { name: /Nikhil/ }).click();
  await page.getByRole("button", { name: "Cancel attendance…" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Cancel College friends?");
  await dialog.getByLabel("The family has told us they are not coming.").check();
  await dialog.getByRole("button", { name: "Cancel attendance" }).click();
  await expect(stat(page, "Confirmed")).toHaveText("398");

  await page.getByRole("button", { name: "Find a plan" }).click();
  await expect(page.locator(".big-num")).toHaveText("4");
  await expect(page.locator(".timeline li")).toHaveCount(2);
  await snap(page, "12-cancellation");
});

test("CSV check reports problems by row without saving anything", async ({ page }) => {
  await page.goto("/?event=e2e-import");
  await expect(stat(page, "Approved revision")).toHaveText("1");
  await page.getByText("Check a guest list from a spreadsheet (CSV)").click();
  await page.getByLabel("Tables sheet").setInputFiles({
    name: "tables.csv", mimeType: "text/csv",
    buffer: Buffer.from("id,capacity,wheelchairSpaces,warmth,x,y\nT01,10,1,warm,0,0\nT02,ten,0,cosy,1,0\n"),
  });
  await page.getByLabel("Guests sheet").setInputFiles({
    name: "guests.csv", mimeType: "text/csv",
    buffer: Buffer.from(
      "id,label,groupId,groupName,table,locked,needsWarmth,needsWheelchair,prefersWarmth,separateFrom\n" +
      "G1,Dadi,DADI,Dadi,T01,yes,yes,no,no,\nG1,Twin,DADI,,T01,no,no,no,no,\nG3,Ravi,R,,T09,maybe,no,no,no,\n"),
  });
  await page.getByRole("button", { name: "Check sheets" }).click();
  const problems = page.locator(".problems");
  await expect(problems).toContainText("tables.csv row 3 · warmth");
  await expect(problems).toContainText("guests.csv row 3 · id");
  await expect(problems).toContainText("guests.csv row 4 · table");
  await expect(problems).toContainText("guests.csv row 4 · locked");
  await expect(page.locator(".import-bad")).toContainText("Nothing was imported.");
  await problems.scrollIntoViewIfNeeded();
  await snap(page, "13-csv-check");
  await page.reload();
  await expect(stat(page, "Approved revision")).toHaveText("1");
});

test("keyboard shortcuts: ? sheet, / search, F plan, U usher, never approve by key", async ({ page }) => {
  await page.goto("/?event=e2e-import");
  await expect(stat(page, "Seated")).toHaveText("392");
  await page.keyboard.press("?");
  const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  await expect(sheet).toContainText("Approving is never a single key");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await page.keyboard.press("/");
  await expect(page.locator("#guest-search")).toBeFocused();
  await page.keyboard.type("f");            // typing in search must not trigger shortcuts
  await expect(page.locator(".decision")).toHaveCount(0);
  await page.locator("#guest-search").fill("");
  await page.locator("body").click({ position: { x: 5, y: 400 } });
  await page.keyboard.press("f");
  await expect(page.locator(".decision")).toBeVisible();
  await page.keyboard.press("u");
  await expect(page).toHaveURL(/#usher/);
  await page.keyboard.press("p");
  await expect(page).toHaveURL(/#plan/);
});
