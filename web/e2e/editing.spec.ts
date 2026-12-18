import { expect, test, type Page } from "@playwright/test";

const shots = process.env.SHOTS ? "../docs/screenshots/" : null;
const snap = async (page: Page, name: string) => {
  if (shots) await page.waitForTimeout(1200);
  if (shots) await page.screenshot({ path: `${shots}${name}.png`, fullPage: false });
};
const stat = (page: Page, label: string) =>
  page.locator(".stat", { has: page.locator(".stat-label", { hasText: label }) }).locator(".stat-num");

test("edit needs, add a walk-in, keep two guests apart", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/?event=e2e-edit");
  await expect(stat(page, "Seated")).toHaveText("392");

  // A family tells us a seated guest now needs a wheelchair place.
  await page.getByPlaceholder(/Search a guest/).fill("G025");
  await page.locator(".results button").first().click();
  await page.locator(".members li").filter({ hasText: "G025" }).getByRole("button", { name: /^Edit / }).click();
  const editor = page.locator(".member-editor");
  await editor.locator("input.text-input").fill("Nikhil");
  await editor.getByRole("button", { name: /Keep apart from Nikhil/ }).click();
  await expect(page.locator(".members .tag.apart")).toHaveCount(1);
  await expect(editor.locator(".apart-list li")).toContainText("Nikhil");
  await editor.getByLabel("Requires a wheelchair place").check();
  await editor.getByRole("button", { name: "Save needs" }).click();
  await expect(page.locator(".banner.attention")).toContainText("wheelchair place");
  await expect(page.locator(".activity .act p").first()).toHaveText(/Updated seating needs for a guest in/);
  await page.evaluate(() => window.scrollTo(0, 0));
  await snap(page, "16-new-need");

  // The repair explains itself and offers a tested release.
  await page.locator(".banner.attention").getByRole("button", { name: "Find a plan" }).click();
  await expect(page.locator(".decision")).toContainText("No plan meets all current requirements.");
  await expect(page.locator(".remedy")).toContainText("Tested on a copy");

  // A walk-in forms a new party and waits for a table.
  await page.getByRole("button", { name: "Discard" }).click();
  await page.getByRole("button", { name: "+ A new party arrived" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Kiran Zachariah");
  await page.getByLabel("Party name").fill("Zachariah family");

  // Reject the first save at the API, then retry using the same form.
  const path = "**/events/e2e-edit";
  await page.route(path, (route) => {
    if (route.request().method() !== "PATCH") return route.continue();
    const payload = route.request().postDataJSON();
    payload.command.newGroupName = "";
    return route.continue({ postData: JSON.stringify(payload) });
  });
  await page.getByRole("button", { name: "Add guest" }).click();
  await expect(page.locator(".banner.bad")).toContainText("Some fields are invalid.");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Kiran Zachariah");
  await expect(page.getByLabel("Party name")).toHaveValue("Zachariah family");
  await page.unroute(path);
  await page.getByRole("button", { name: "Add guest" }).click();
  await expect(stat(page, "Waiting")).toHaveText("1");
  await expect(page.locator(".activity .act p").first()).toHaveText("Added a guest to Zachariah family; waiting for a table.");
  await expect(page.locator(".add-guest")).toHaveCount(0);

  // A spelling correction persists while the guest keeps the same place in the queue.
  await page.getByPlaceholder(/Search a guest/).fill("Kiran Zachariah");
  await page.getByRole("button", { name: /Kiran Zachariah/ }).click();
  await page.getByRole("button", { name: "Edit Kiran Zachariah" }).click();
  const name = editor.getByLabel("Guest name");
  await name.fill("   ");
  await expect(editor.getByRole("button", { name: "Save name" })).toBeDisabled();
  await name.fill("  Kiran Zacharia  ");
  await editor.getByRole("button", { name: "Save name" }).click();
  await expect(page.locator(".activity .act p").first()).toHaveText("Updated name for a guest in Zachariah family.");
  await page.reload();
  await page.getByPlaceholder(/Search a guest/).fill("Kiran Zacharia");
  await expect(page.locator(".result-text > span")).toHaveText("Kiran Zacharia");
  await expect(stat(page, "Waiting")).toHaveText("1");
});
