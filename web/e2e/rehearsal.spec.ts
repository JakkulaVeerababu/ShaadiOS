import { expect, test, type Page } from "@playwright/test";

const button = (page:Page, name:string|RegExp) => page.getByRole("button",{name});
const revision = (page:Page) => page.locator(".stat.rev .stat-num");
async function sample(page:Page) {
  await page.goto("./#import");
  for (const name of ["Use sample sheets","Check sheets","Create wedding"])
    await button(page,name).click();
  await expect(revision(page)).toHaveText("1");
}

test("preview a repair, protect a party and try a split without changing the open proposal", async ({page}) => {
  await sample(page);
  await button(page,/Sharma family/).click();
  await button(page,"Confirm all 8 as one party").click();
  await expect(revision(page)).toHaveText("2");
  for(const [label,rows,pattern] of [
    [/Waiting list · 8/,8,/^waiting-8-/], [/Partial chart · 392\/400/,392,/^seating-partial-392-of-400-/],
  ] as const) {
    const pending=page.waitForEvent("download");
    await button(page,label).click();
    const file=await pending;
    expect(file.suggestedFilename()).toMatch(pattern);
    const stream=await file.createReadStream();
    let csv="";
    for await (const chunk of stream) csv+=chunk;
    expect(csv.trim().split("\r\n")).toHaveLength(rows+1);
    expect(csv).not.toMatch(/needsWarmth|separatePairs|wheelchair/i);
  }
  await button(page,"Find a plan").click();
  await expect(page.locator(".big-num")).toHaveText("6",{timeout:20000});
  await button(page,/Preview moves/).click();
  const replay=page.locator(".replay-modal");
  await expect(replay.locator(".replay-stats")).toContainText("392 seated");
  await button(page,"Full hall").click();
  await replay.getByRole("button",{name:"After",exact:true}).click();
  await expect(replay.locator(".replay-stats")).toContainText("400 seated");
  await button(page,"Restart preview").click();
  await expect(replay.getByRole("slider")).toHaveValue("0");
  await button(page,"Close preview").click();
  await button(page,/What if they stay at T02/).click();
  const lab=page.locator(".rehearsal");
  await button(page,"Run simulation").click();
  await expect(lab.locator(".lab-verdict")).toContainText("No valid plan",{timeout:20000});
  await expect(lab.locator(".lab-compare")).toContainText("Open proposal");
  await button(page,/Test with consent/).first().click();
  await expect(lab.locator(".lab-verdict")).toContainText("4 existing guests move",{timeout:20000});
  await lab.getByRole("button",{name:/Preview moves/}).click();
  await expect(replay).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(replay).not.toBeVisible();
  await expect(lab).toBeVisible();
  await button(page,"Close rehearsal").click();
  await expect(revision(page)).toHaveText("2");
  await expect(page.locator(".big-num")).toHaveText("6");
  await button(page,"Approve plan").click();
  await expect(revision(page)).toHaveText("3");
  await button(page,"Find a plan").click();
  await expect(page.locator(".decision")).toContainText("Already approved",{timeout:20000});
  await expect(button(page,"Approve plan")).toHaveCount(0);
  await page.getByRole("link",{name:"Usher",exact:true}).click();
  await expect(page.locator(".run-sheet li")).toHaveCount(3);
});

test("check every applicable table on a phone and inspect a failed heater", async ({page}) => {
  await page.setViewportSize({width:360,height:780});
  await sample(page);
  await button(page,"Resilience check").click();
  const lab=page.locator(".rehearsal");
  for (const failure of ["closure","wheelchair","heater"]) {
    await lab.getByLabel("Test each table").selectOption(failure);
    const run=lab.getByRole("button",{name:/Check \d+ tables?/});
    const n=Number((await run.innerText()).match(/\d+/)?.[0]);
    if(failure==="closure") expect(n).toBe(40);
    expect(n).toBeGreaterThan(0);
    await run.click();
    await expect(lab.locator(".lab-risks button")).toHaveCount(n,{timeout:30000});
    await expect(run).toBeEnabled();
    expect(await lab.locator(".lab-scroll").evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  }
  await lab.getByRole("button",{name:/T01.*No valid plan/}).click();
  await expect(lab.locator(".lab-verdict")).toContainText("Heater failure at T01",{timeout:20000});
  await button(page,/Test with consent/).first().click();
  await expect(lab.locator(".lab-verdict")).toContainText("2 existing guests move",{timeout:20000});
  await button(page,"Close rehearsal").click();
  await expect(revision(page)).toHaveText("1");
  await expect(page.locator(".banner.attention")).toHaveCount(0);
});

test("large fictional weddings return checked plans with no locked guests", async ({page}) => {
  await sample(page);
  await page.goto(page.url().replace("#plan", "#scale"));
  await page.reload();
  await expect(page.getByLabel("Generated wedding")).toHaveValue("1000");
  await expect(page.locator(".lab-empty")).toContainText("1,000 guests");
  for (const size of ["400","500","1000"]) {
    await page.getByLabel("Generated wedding").selectOption(size);
    await button(page,"Run simulation").click();
    await expect(page.locator(".lab-verdict")).toContainText(size+" fictional guests",{timeout:20000});
    await expect(page.locator(".lab-verdict")).toContainText("6 existing guests move");
    await expect(page.locator(".lab-proof")).toContainText("7 of 7 checks passed");
    for(const [row,value] of [["Total seated",size],["Locked","0"],["First assignments","8"]])
      await expect(page.locator(".lab-compare tr",{hasText:row}).locator("td").last()).toHaveText(value);
    console.log(size, await page.locator(".lab-verdict span").innerText(),await page.locator(".lab-proof").innerText());
  }
  await button(page,"Close rehearsal").click();
  await expect(page).toHaveURL(/#plan$/);
  await expect(revision(page)).toHaveText("1");
});

test("mixed RSVP group gets an explanation when no table fits the confirmed members", async ({page}) => {
  await page.goto("./#import");
  for(const [label,csv] of [
    ["Tables","id,capacity,wheelchairSpaces,warmth,x,y\nT01,3,0,warm,0,0\nT02,2,0,warm,1,0\n"],
    ["Guests","id,label,groupId,table,needsWheelchair\nG1,Anita,X,T01,no\nG2,Asha,X,T01,no\nG3,Bindu,X,T01,no\nG4,Meera,X,,no\n"],
  ]) await page.getByLabel(label+" sheet").setInputFiles({name:label+".csv",mimeType:"text/csv",buffer:Buffer.from(csv)});
  await button(page,"Check sheets").click();
  await page.getByLabel("Guests without a table").selectOption("pending");
  await page.getByLabel("Wedding name").fill("Partial RSVP");
  await button(page,"Create wedding").click();
  await button(page,/^T01, Warm/).click();
  await page.getByLabel("Usable places").fill("2");
  await button(page,/Record venue change/).click();
  await page.getByLabel(/venue team has/).check();
  await button(page,"Save venue change").click();
  await page.locator(".banner.attention button.btn-primary").click();
  await expect(page.locator(".decision")).toContainText("No plan meets all current requirements",{timeout:20000});
  await expect(page.locator(".reasons li").first()).toBeVisible();
  await expect(page.locator(".remedy")).toHaveCount(0);
  await expect(page.locator(".banner.bad")).toHaveCount(0);
  await expect(revision(page)).toHaveText("2");
});
