import { expect, test } from "@playwright/test";

test("ushers see duplicate codes and share progress across two tabs and a reload", async ({page, context}) => {
  await page.goto("./#import");
  for (const [label, csv] of [
    ["Tables", "id,capacity,wheelchairSpaces,warmth,x,y\nT01,1,1,warm,0,0\nT02,1,0,warm,1,0\n"],
    ["Guests", "id,label,groupId,needsWheelchair\nG01,Aditi Shah,P,yes\nG02,Aditi Shah,Q,no\n"],
  ]) {
    await page.getByLabel(label + " sheet").setInputFiles({
      name:label + ".csv", mimeType:"text/csv", buffer:Buffer.from(csv),
    });
  }
  await page.getByRole("button", {name:"Check sheets"}).click();
  await page.getByLabel("Wedding name").fill("Two arrivals");
  await page.getByRole("button", {name:"Create wedding"}).click();
  await page.getByRole("button", {name:"Find a plan"}).click();
  await page.getByRole("button", {name:"Approve plan"}).click();
  await page.getByRole("link", {name:"Usher",exact:true}).click();
  const sheet = page.locator(".run-sheet");
  await expect(sheet.locator(".run-body p")).toHaveText(["Aditi Shah · G01", "Aditi Shah · G02"]);
  await expect(sheet.getByRole("checkbox").last()).toBeDisabled();
  const second = await context.newPage();
  await second.goto(page.url());
  await expect(second.locator(".run-sheet li")).toHaveCount(2);
  await sheet.getByRole("button", {name:"Acknowledge"}).click();
  await expect(second.locator(".usher-state").first()).toHaveText("Acknowledged", {timeout:12000});
  await second.locator(".run-check input").first().check();
  await expect(second.locator(".run-progress")).toContainText("1 of 2 done");
  await page.reload();
  await expect(sheet.getByRole("checkbox").first()).toBeChecked();
  await page.emulateMedia({media:"print"});
  await expect(sheet.getByText("Aditi Shah · G02")).toBeVisible();
  await expect(sheet.locator(".usher-actions").first()).toBeHidden();
});
