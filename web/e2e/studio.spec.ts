import {expect, test, type Page} from "@playwright/test";

const button=(p:Page,name:string)=>p.getByRole("button",{name,exact:true});
async function isolated(page:Page) {
  await page.goto("./#import");
  for(const text of ["Use sample sheets","Check sheets","Create wedding"])await button(page,text).click();
  await expect(button(page,"Quick search")).toBeVisible();
}

test("quick search finds a table, guest and planning tool from the keyboard",async({page})=>{
  await isolated(page);
  const field=page.getByRole("combobox",{name:"Search this wedding"});
  const search=async(q:string)=>{
    await page.keyboard.press("Control+k");
    await expect(field).toBeFocused();
    await field.fill(q);
    await page.keyboard.press("Enter");
  };
  await search("t02");
  await expect(page.locator(".roster")).toBeFocused();
  await expect(page.locator(".roster h2")).toHaveText("Table T02");
  await search("Nikhil");
  await expect(page.locator(".group-card")).toBeFocused();
  await expect(page.locator(".group-card")).toContainText("Nikhil");
  await button(page,"Move this party").click();
  await expect(page.locator(".seat-change").getByLabel("Party to move")).toHaveValue("FRIENDS");
  await page.keyboard.press("Escape");
  await search("1000");
  await expect(page.getByLabel("Generated wedding")).toHaveValue("1000");
  await page.keyboard.press("Escape");
  await button(page,"Quick search").click();
  await field.fill("nobody123456");
  await expect(page.locator(".find-none")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".stat.rev .stat-num")).toHaveText("1");
});

test("map layers reflect the displayed proposal and preserve the underlying seats",async({page})=>{
  await isolated(page);
  const note=page.locator(".view-switch>span");
  for (const [name,caption,tables] of [
    ["Free places","8 free places across 3 tables",3],
    ["Warmth","6 free places by heaters",4],
    ["Access","1 free place for wheelchairs",1],
  ] as const) {
    await button(page,name).click();
    await expect(note).toHaveText(caption);
    await expect(page.locator(".venue .tbl.standout")).toHaveCount(tables);
  }
  await page.getByRole("button",{name:/Sharma family/}).click();
  await button(page,"Confirm all 8 as one party").click();
  await button(page,"Find a plan").click();
  await expect(note).toHaveText("0 free places for wheelchairs",{timeout:20000});
  await button(page,"Current").click();
  await expect(note).toHaveText("1 free place for wheelchairs");
  await button(page,"Proposed").click();
  await button(page,"Free places").click();
  await expect(note).toHaveText("0 free places across 0 tables");
  await button(page,"Discard").click();
  await expect(note).toHaveText("8 free places across 3 tables");
  await page.setViewportSize({width:320,height:690});
  await expect(page.locator(".view-switch")).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320);
});

test("hall view compares charts, hides guest names and survives screen rotation",async({page})=>{
  await isolated(page);
  await page.getByRole("button",{name:/Sharma family/}).click();
  await button(page,"Confirm all 8 as one party").click();
  await button(page,"Find a plan").click();
  await expect(button(page,"Approve plan")).toBeVisible({timeout:20000});
  await button(page,"Hall view").click();
  const dialog=page.getByRole("dialog",{name:"Hall view"});
  await expect(dialog).toContainText("Proposal preview");
  await expect(dialog).not.toContainText(/Sharma|Nikhil|Riya/);
  await expect(dialog.locator(".tbl")).toHaveCount(40);
  await button(page,"Current").click();
  await button(page,"Access").click();
  await expect(dialog).toContainText("Unapproved chart");
  await page.keyboard.press("ArrowRight");
  await expect(dialog.getByRole("status")).toContainText("T01");
  await expect(dialog.getByRole("status")).toContainText("1 wheelchair place free");
  await page.setViewportSize({width:360,height:780});
  await expect(dialog).toContainText("Unapproved chart");
  await button(page,"Proposed").click();
  await expect(dialog.getByRole("status")).toContainText("0 wheelchair places free");
  expect(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth)).toBeTruthy();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(button(page,"Approve plan")).toBeVisible();
  await button(page,"Discard").click();
  await expect(page.locator(".stat.rev .stat-num")).toHaveText("2");
});

test("an entirely locked table stays selected when opening move or swap",async({page})=>{
  await isolated(page);
  await page.getByRole("button",{name:/^T03,/}).click();
  await button(page,"Move or swap").click();
  const dialog=page.getByRole("dialog",{name:"Move or swap"});
  await expect(dialog.locator("select").first().locator("option:checked")).toContainText("T03");
  await expect(dialog.getByRole("status")).toContainText(/unlock/);
  await expect(button(page,"Preview change")).toBeDisabled();
});

test("invitation and captioned demo film are usable on mobile",async({page})=>{
  await page.setViewportSize({width:360,height:760});
  await page.goto("./#welcome");
  await expect(page.getByRole("heading",{level:1})).toHaveText("A place for every guest.");
  await page.getByRole("button",{name:/Watch the demo/}).click();
  const film=page.locator(".welcome-film video");
  await expect(film).toBeVisible();
  await expect.poll(()=>film.evaluate(v=>(v as HTMLVideoElement).readyState)).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await expect(film).toHaveCount(0);
  await button(page,"See the repair").click();
  await expect(page.locator(".study-seats .seat-a")).toHaveCount(8);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(360);
  await page.getByRole("link",{name:/A thousand guests/}).click();
  await expect(page.getByLabel("Generated wedding")).toHaveValue("1000");
});
