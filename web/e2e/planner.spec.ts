import { test, expect } from "@playwright/test";

test("planner filters and map zoom work on a phone", async ({page}) => {
  await page.setViewportSize({width: 360, height: 780});
  await page.goto("/?event=e2e-import#plan");
  await page.getByRole("button",{name:"Review pending RSVPs"}).click();
  await expect(page.locator(".rsvp").first()).toBeFocused();
  await page.getByLabel("Guest directory").selectOption("access");
  await expect(page.locator(".result").first()).toBeVisible();
  await page.getByRole("button",{name:"Zoom in"}).click();
  await expect(page.getByRole("button",{name:"Reset zoom"})).toHaveText("125%");
  await page.getByRole("button",{name:"Reset zoom"}).click();
  await expect(page.getByRole("button",{name:"Zoom out"})).toBeDisabled();
  await page.getByText("All 40 tables as a list").click();
  await page.getByLabel("Filter tables").selectOption("free");
  await expect(page.locator("#tables tbody tr")).toHaveCount(3);
  await page.getByLabel("Search table ID").fill("T02");
  await page.locator("#tables").getByRole("button",{name:"T02"}).click();
  await expect(page.locator(".roster")).toBeFocused();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(360);
});

test("welcome page opens import without changing the demo", async ({page}) => {
  await page.goto("/#welcome");
  await page.getByRole("button",{name:"Import guest list"}).click();
  await expect(page.getByRole("heading",{level:1})).toHaveText("Start a new wedding");
  await page.getByRole("button",{name:"Use sample sheets"}).click();
  await page.getByRole("button",{name:"Check sheets"}).click();
  await expect(page.locator(".import-ok")).toContainText("400 guests");
  if (process.env.SHOTS) await page.screenshot({path:"../docs/screenshots/17-import.png"});
  await page.getByRole("link",{name:"Back to planner"}).click();
  await expect(page.locator(".hall")).toBeVisible();
});

test("missing wedding offers recovery and the usher view pauses offline", async ({page}) => {
  await page.goto("/?event=no-such-wedding#plan");
  await page.getByRole("link",{name:"Open the demo wedding"}).click();
  await expect(page.locator(".hall")).toBeVisible();
  await page.route("**/handoff", r=>r.abort());
  await page.getByRole("link",{name:"Usher", exact:true}).click();
  await expect(page.locator(".banner.bad").first()).toContainText("Offline");
  await expect(page.locator(".run-sheet")).toHaveCount(0);
  await expect(page.locator(".usher-tools > button")).toBeDisabled();
  await page.unroute("**/handoff");
  const restored = page.waitForResponse(res => res.url().endsWith("/handoff") && res.ok());
  await page.getByRole("button",{name:"Retry"}).click();
  await restored;
  await expect(page.locator(".banner.bad")).toHaveCount(0);
});
