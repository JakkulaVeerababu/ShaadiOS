import { expect, test, type Page } from "@playwright/test";

const shots = process.env.SHOTS ? "../docs/screenshots/" : null;
const snap = async (page: Page, name: string) => {
  if (shots) await page.waitForTimeout(1200);
  if (shots) await page.screenshot({ path: `${shots}${name}.png`, fullPage: false });
};
const URL = "/?event=e2e-live";

test("reloading a reset chart clears the old selection and blocks stale edits", async ({ page, request }) => {
  const endpoint = "http://127.0.0.1:3100/events/e2e-import";
  const original = await (await request.get(endpoint)).json();
  let revision = 8;
  await page.route(endpoint, route => route.fulfill({ json: { ...original, revision } }));
  await page.goto("/?event=e2e-import#plan");
  await page.getByRole("button", {name: /^T01, Warm/}).first().click();
  const places = page.getByLabel("Usable places");
  const wheel = page.getByLabel("Wheelchair places", {exact:true});
  await wheel.fill("3");
  await places.fill("2");
  await expect(wheel).toHaveValue("2");
  await wheel.fill("4");
  await expect(wheel).toHaveValue("2");
  const save = page.getByRole("button", {name:/Record venue change/});
  await expect(save).toBeEnabled();
  revision = 1;
  const banner = page.locator(".banner.live");
  await expect(banner).toContainText("reset to revision 1", { timeout: 12000 });
  await expect(save).toBeDisabled();
  await banner.getByRole("button", {name:"Show revision 1"}).click();
  await expect(places).toHaveCount(0);
  await expect(banner).toHaveCount(0);
  await expect(page.locator(".stat.rev .stat-num")).toHaveText("1");
});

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
  await expect(a.locator(".usher-card h2")).toHaveText("हर समूह को कहाँ ले जाना है");
  await a.getByRole("button", { name: "తెలుగు" }).click();
  await expect(a.locator(".usher-card h2")).toHaveText("ప్రతి బృందాన్ని ఎక్కడికి తీసుకెళ్లాలి");
  await a.reload();
  await expect(a.locator(".usher-card h2")).toHaveText("ప్రతి బృందాన్ని ఎక్కడికి తీసుకెళ్లాలి");
  await a.getByRole("button", { name: "English" }).click();
});

test("Hindi and Telugu usher sheets preserve routes, warnings and progress on a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  let paused = false;
  // Exercise both an arrival and a coordinated change without mutating the demo.
  await page.route("**/events/e2e-import/handoff", route => route.fulfill({ json: {
    eventId: "e2e-import", approvedRevision: 1, paused,
    instructions: paused ? [] : [
      { order: 1, from: "T02", to: "T03", labels: ["Nikhil"], coordinated: true },
      { order: 2, from: null, to: "T02", labels: ["रीना", "ప్రియ"], coordinated: false },
    ],
  } }));
  await page.goto("/?event=e2e-import#usher");
  const sheet = page.locator(".usher-card");
  const moves = sheet.locator(".run-sheet li");
  for (const [button, entry, one, two, warning, stopped] of [
    ["हिन्दी", "प्रवेश द्वार", "1 मेहमान", "2 मेहमान", "यहाँ रुकें", "कृपया रुकें"],
    ["తెలుగు", "ప్రవేశ ద్వారం", "1 అతిథి", "2 అతిథులు", "ఇక్కడ ఆగండి", "దయచేసి ఆగండి"],
  ]) {
    await sheet.getByRole("button", { name: button }).click();
    await expect(moves).toHaveCount(2);
    await expect(moves.first().locator(".pill")).toHaveText(["T02", "T03"]);
    await expect(moves.last().locator(".pill")).toHaveText([entry, "T02"]);
    await expect(sheet.locator(".run-count")).toHaveText([one, two]);
    await expect(sheet.locator(".run-body p")).toHaveText(["Nikhil", "रीना, ప్రియ"]);
    await expect(moves.first().locator(".warn-text")).toContainText(warning);
    await moves.first().getByRole("checkbox").check();
    await expect(sheet.locator(".run-progress")).toContainText("1/2");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.emulateMedia({ media: "print" });
    await expect(sheet.locator(".warn-text")).toBeVisible();
    await expect(sheet.locator(".lang-switch")).toBeHidden();
    await page.emulateMedia({ media: "screen" });
    paused = true;
    await page.reload();
    await expect(sheet.locator(".empty-state")).toContainText(stopped);
    await expect(sheet.locator(".usher-tools > button")).toBeDisabled();
    await expect(moves).toHaveCount(0);
    paused = false;
    await page.reload();
    await expect(moves.first().getByRole("checkbox")).toBeChecked();
  }
});
