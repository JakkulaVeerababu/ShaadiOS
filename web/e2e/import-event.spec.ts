import { expect, test, type Page } from "@playwright/test";

const importPanel = (page: Page) => page.locator("#import-wedding");
const stat = (page: Page, label: string) =>
  page.locator(".stat", { has: page.locator(".stat-label", { hasText: label }) }).locator(".stat-num");
const open = async (page: Page) => {
  const panel = importPanel(page);
  await panel.locator("summary").click();
  await expect(panel.getByRole("button", { name: "Check sheets" })).toBeVisible();
  return panel;
};

test("fresh wedding from two CSV files starts with everyone waiting, then saves a first plan", async ({ page }) => {
  await page.goto("/?event=e2e-import#plan");
  const panel = await open(page);
  await expect(panel.getByRole("button", { name: "Create wedding" })).toHaveCount(0);
  for (const [label, file, csv] of [
    ["Tables", "tables.csv", "id,capacity,wheelchairSpaces,warmth,x,y\nT01,2,1,warm,0,0\nT02,2,0,sheltered,1,0\n"],
    ["Guests", "guests.csv", "id,label,groupId,needsWheelchair\nG1,Meena,A,yes\nG2,Preeti,A,no\nG3,Ravi,B,no\nG4,Ritu,B,no\n"],
  ]) {
    await panel.getByLabel(`${label} sheet`).setInputFiles({ name: file, mimeType: "text/csv", buffer: Buffer.from(csv) });
  }
  await panel.getByRole("button", { name: "Check sheets" }).click();
  await expect(panel.locator(".import-ok")).toContainText("4 without");
  await expect(panel.getByLabel("Guests without a table")).toHaveValue("confirmed");
  await panel.getByLabel("Wedding name").fill("Garden reception");
  await panel.getByRole("button", { name: "Create wedding" }).click();
  await expect(page).toHaveURL(/\?event=w-[a-f0-9]{32}#plan$/);
  const newPlan = page.url();
  await expect(stat(page, "Waiting")).toHaveText("4");
  await expect(stat(page, "Seated")).toHaveText("0");
  await page.getByRole("button", { name: "Find a plan" }).click();
  await page.getByRole("button", { name: "Approve plan" }).click();
  await expect(stat(page, "Seated")).toHaveText("4");
  await page.goto("/?event=e2e-import#plan");
  await expect(stat(page, "Seated")).toHaveText("392");
  await open(page);
  await panel.getByRole("link", { name: "Garden reception" }).click();
  await expect(page).toHaveURL(newPlan);
  await expect(stat(page, "Seated")).toHaveText("4");
});

test("sample downloads, revalidation and pending RSVPs work on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/?event=e2e-import#plan");
  const panel = await open(page);
  for (const [name, file] of [["Blank tables template", "tables.csv"], ["Sample guests CSV", "sample-guests.csv"]]) {
    const download = page.waitForEvent("download");
    await panel.getByRole("link", { name }).click();
    expect((await download).suggestedFilename()).toBe(file);
  }
  await panel.getByRole("button", { name: "Use sample sheets" }).click();
  await panel.getByRole("button", { name: "Check sheets" }).click();
  await expect(panel.locator(".import-ok")).toContainText("400 guests");
  await panel.getByLabel("Guests sheet").setInputFiles({
    name: "revised.csv", mimeType: "text/csv", buffer: Buffer.from("id,label,groupId\nG1,Guest,ABC\n"),
  });
  await expect(panel.getByRole("button", { name: "Create wedding" })).toHaveCount(0);
  await panel.getByRole("button", { name: "Use sample sheets" }).click();
  await panel.getByRole("button", { name: "Check sheets" }).click();
  await expect(panel.getByLabel("Guests without a table")).toHaveValue("pending");
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await panel.getByRole("button", { name: "Create wedding" }).click();
  await expect(page).toHaveURL(/\?event=w-[a-f0-9]{32}#plan$/);
  await expect(stat(page, "Confirmed")).toHaveText("392");
  await expect(page.getByRole("button", { name: /Sharma family/ })).toBeVisible();
  await open(page);
  await panel.getByRole("link", { name: "Open original demo" }).click();
  await expect(page).toHaveURL(/\?event=winter-wedding-demo#plan$/);
});
