import { expect, test } from "@playwright/test";

test("seat pass isolates a guest, ranks sparse tables and closes after a revision change", async ({ page, context }) => {
  await page.goto("./#import");
  const button = (name: string|RegExp) => page.getByRole("button", { name });
  for (const [label,csv] of [
    ["Tables","id,capacity,wheelchairSpaces,warmth,x,y\nA,2,0,warm,0,0\nB,2,0,warm,2,4\nC,2,1,warm,7,4\n"],
    ["Guests","id,label,groupId,table,needsWheelchair\nG1,Ira Rao,Family,C,yes\nG2,Dev Shah,Other,A,no\n"],
  ]) {
    await page.getByLabel(label+" sheet").setInputFiles({name:label+".csv", mimeType:"text/csv", buffer:Buffer.from(csv)});
  }
  await button("Check sheets").click();
  await page.getByLabel("Wedding name").fill("Jasmine reception");
  await button("Create wedding").click();
  const pass=page.getByRole("dialog",{name:"Seat pass"});
  await button("Arrival desk").click();
  await button(/Ira Rao.*G1/).click();
  await expect(button("Show seat pass")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await button("Find a plan").click();
  await button("Approve plan").click();
  await expect(page.locator(".stat.rev .stat-num")).toHaveText("2");
  await button("Arrival desk").click();
  await button(/Ira Rao.*G1/).click();
  await button("Show seat pass").click();
  await expect(pass).toContainText("Ira Rao");
  await expect(pass).toContainText("G1");
  await expect(pass).not.toContainText(/Dev Shah|G2|wheelchair|Family/);
  await expect(pass.getByRole("img")).toHaveAccessibleName("Your table C, Row 2, Table from left 2");
  await page.setViewportSize({width:320, height:730});
  await button("हिन्दी").click();
  await expect(pass).toContainText("स्वागत है");
  await button("తెలుగు").click();
  await expect(pass).toContainText("స్వాగతం");
  expect(await pass.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await page.evaluate(()=>{window.print=()=>{document.body.dataset.printed="yes";};});
  await button("Print seat pass").click();
  await expect(page.locator("body")).toHaveAttribute("data-printed","yes");
  await page.emulateMedia({media:"print"});
  const paper=page.locator(".pass-sheet");
  await expect(paper).toBeVisible();
  await expect(paper).toContainText("స్వాగతం");
  await expect(paper).not.toContainText(/Dev Shah|G2|wheelchair|Family/);
  await expect(page.locator(".arrival-desk")).toBeHidden();
  await expect(page.locator(".app")).toBeHidden();
  await page.emulateMedia({media:"screen"});
  await page.keyboard.press("Escape");
  await expect(pass).toBeHidden();
  await expect(button("Show seat pass")).toBeVisible();
  await button("Show seat pass").click();
  await expect(pass).toBeVisible();

  const second=await context.newPage();
  await second.goto(page.url());
  await second.getByPlaceholder(/Search a guest/).fill("Ira");
  await second.getByRole("button",{name:/Ira Rao/}).click();
  await second.getByRole("button",{name:"Lock at C"}).click();
  await expect(second.locator(".stat.rev .stat-num")).toHaveText("3");
  await expect(pass).toBeHidden({timeout:12000});
  await expect(button("Show seat pass")).toHaveCount(0);
  await expect(page.locator(".pass-sheet")).toHaveCount(0);
  await expect(page.locator(".arrival-destination")).toContainText("On hold");
});
