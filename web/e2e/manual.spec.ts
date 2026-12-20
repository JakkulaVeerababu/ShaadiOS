import { expect, test, type Page } from "@playwright/test";

const button = (page:Page, name:string|RegExp) => page.getByRole("button",{name});
const revision = (page:Page) => page.locator(".stat.rev .stat-num");
const dialog = (page:Page) => page.getByRole("dialog",{name:"Move or swap"});

// Every test creates a separate event, including when the deployment uses browser storage.
async function sample(page:Page) {
  await page.goto("./#import");
  for (const name of ["Use sample sheets","Check sheets","Create wedding"]) await button(page,name).click();
  await expect(page).toHaveURL(/\?event=w-[a-f0-9]{32}#plan$/);
  await expect(revision(page)).toHaveText("1");
}

async function preview(page:Page, count:number) {
  await button(page,"Preview change").click();
  await expect(dialog(page)).toBeHidden();
  const proposal=page.locator(".decision");
  await expect(proposal).toContainText("Manual proposal");
  await expect(proposal.locator(".big-num")).toHaveText(String(count));
  await expect(proposal).not.toContainText(/proven fewest|no plan can move fewer|CP-SAT proved/i);
  await proposal.locator(".evidence summary").click();
  await expect(proposal.locator(".ev-checks li.ok")).toHaveCount(7);
  await expect(proposal.locator(".ev-foot")).toContainText("Manual seating change");
  await expect(proposal.locator(".ev-funnel")).toHaveCount(0);
  await expect(revision(page)).toHaveText("1");
}

test("a direct move fails capacity, but swapping two parties can be approved and handed off", async ({page}) => {
  await sample(page);
  await button(page,"Move or swap").click();
  const modal=dialog(page);
  await modal.getByLabel("Party to move").selectOption("COUSINS");
  await modal.getByLabel("Destination table").selectOption("T02");
  await expect(modal.getByRole("status")).toContainText("12 places but has 10");
  await expect(button(page,"Preview change")).toBeDisabled();
  await button(page,/^Swap$/).click();
  await modal.getByLabel("Party to swap with").selectOption("T02-KAPOOR");
  await expect(button(page,"Preview change")).toBeDisabled();
  await expect(modal.getByRole("status")).toContainText(/unlock/i);
  await modal.getByLabel("Party to swap with").selectOption("FRIENDS");
  await expect(modal.locator(".sc-place")).toHaveCount(2);
  await preview(page,6);
  await expect(page.locator(".timeline li")).toHaveCount(2);
  await expect(page.locator(".tbl.changed")).toHaveCount(2);
  await button(page,/Preview moves/).click();
  await expect(page.locator(".replay-stats")).toContainText("392 seated");
  await button(page,"Close preview").click();
  await button(page,"Approve plan").click();
  await expect(revision(page)).toHaveText("2");
  await page.reload();
  await expect(revision(page)).toHaveText("2");
  await page.getByRole("link",{name:"Usher",exact:true}).click();
  const steps=page.locator(".run-sheet li");
  await expect(steps).toHaveCount(2);
  await expect(steps.filter({hasText:"Riya"}).locator(".pill.to")).toHaveText("T02");
  await expect(steps.filter({hasText:"Nikhil"}).locator(".pill.to")).toHaveText("T01");
});

test("on a phone, find a party, check promises and pending RSVPs, discard or save a direct move", async ({page}) => {
  await page.setViewportSize({width:360,height:800});
  await sample(page);
  await page.goto(page.url().replace("#plan","#move"));
  const modal=dialog(page);
  await modal.getByLabel("Party to move").selectOption("DADI");
  await expect(modal.getByRole("status")).toContainText(/promised seat/i);
  await expect(button(page,"Preview change")).toBeDisabled();
  await modal.getByLabel("Party to move").selectOption("LATE");
  await expect(modal.getByRole("status")).toContainText(/confirm all RSVPs/i);
  await expect(button(page,"Preview change")).toBeDisabled();
  await modal.getByRole("searchbox").fill("Nikhil");
  await expect(modal.getByLabel("Party to move")).toHaveValue("FRIENDS");
  await modal.getByLabel("Destination table").selectOption("T03");
  expect(await modal.locator(".sc-scroll").evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await preview(page,2);
  await expect(page).toHaveURL(/#plan$/);
  await button(page,/^Discard$/).click();
  await expect(revision(page)).toHaveText("1");
  await button(page,"Move or swap").click();
  await modal.getByLabel("Party to move").selectOption("FRIENDS");
  await modal.getByLabel("Destination table").selectOption("T03");
  await preview(page,2);
  await button(page,"Approve plan").click();
  await expect(revision(page)).toHaveText("2");
  await page.getByRole("link",{name:"Usher",exact:true}).click();
  await expect(page.locator(".run-sheet li")).toHaveCount(1);
  await expect(page.locator(".run-sheet .pill.to")).toHaveText("T03");
});

test("a second organiser invalidates both an open manual editor and a pending approval", async ({page,context}) => {
  await sample(page);
  const editor=await context.newPage();
  const other=await context.newPage();
  await Promise.all([editor.goto(page.url()),other.goto(page.url())]);
  for(const tab of [page,editor]) {
    await button(tab,"Move or swap").click();
    await dialog(tab).getByLabel("Party to move").selectOption("FRIENDS");
    await dialog(tab).getByLabel("Destination table").selectOption("T03");
    await expect(button(tab,"Preview change")).toBeEnabled();
  }
  await preview(page,2);
  await button(other,/Sharma family/).click();
  await button(other,"Confirm all 8 as one party").click();
  await expect(revision(other)).toHaveText("2");
  await button(page,"Approve plan").click();
  await expect(button(page,"Load revision 2")).toBeVisible();
  await expect(button(editor,"Preview change")).toBeDisabled({timeout:12000});
  await expect(dialog(editor).getByRole("status")).toContainText(/chart changed/i);
  await button(editor,"Close seat change").click();
  await button(page,"Load revision 2").click();
  await expect(revision(page)).toHaveText("2");
  await expect(page.locator(".decision")).toHaveCount(0);
  await button(page,"Move or swap").click();
  await dialog(page).getByLabel("Party to move").selectOption("FRIENDS");
  await dialog(page).getByLabel("Destination table").selectOption("T03");
  await expect(dialog(page).getByRole("status")).toContainText(/other guests are still waiting/i);
  await expect(button(page,"Preview change")).toBeDisabled();
});
