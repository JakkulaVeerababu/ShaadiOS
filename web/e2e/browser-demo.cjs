// Smoke-test the built GitHub Pages version against a local preview or the published site.
const {chromium,expect}=require("@playwright/test");
(async()=>{
 const b=await chromium.launch();
 try{
 const url=process.argv[2]||"http://localhost:5191/ShaadiOS/";
 const context=await b.newContext({viewport:{width:1400,height:920}});
 const a=await context.newPage(),other=await context.newPage();
 a.on("pageerror",e=>console.log("Page error",e));
 a.on("console",m=>{if(m.type()==="error")console.log(m.text().slice(0,210));});
 a.on("response",r=>{if(r.status()>=400)console.log(r.status(),r.url());});
 a.setDefaultTimeout(16000);
 const btn=(name,page=a)=>page.getByRole("button",{name});
 const check=async (v)=>expect(a.locator(".stat.rev .stat-num")).toHaveText(String(v),{timeout:15000});
 const solve=async n=>{
   await btn("Find a plan").click();
   try{await expect(a.locator(".decision .big-num")).toHaveText(String(n),{timeout:30000});}
   catch(e){console.log((await a.locator("body").innerText()).slice(0,810));throw e;}
   await expect(a.locator(".evidence")).toContainText("7 of 7");
   await expect(a.locator(".decision")).toContainText("proven fewest");
   console.log("verified",n,"moves");
 };
 await a.goto(url+"#plan"); await check(1);
 await btn(/Sharma family/).click(); await btn("Confirm all 8 as one party").click();
 await check(2);await solve(6);
 await other.goto(url+"#plan");
 await other.getByPlaceholder(/Search a guest/).fill("Friends");
 await btn(/Nikhil/,other).click();await btn("Lock at T02",other).click();
 await expect(other.locator(".stat.rev .stat-num")).toHaveText("3");
 await btn("Approve plan").click();await btn("Load revision 3").click();await check(3);
 await btn("Find a plan").click();await expect(a.locator(".remedy")).toContainText("Can Cousins",{timeout:30000});
 await expect(a.locator("body")).toContainText("12 places but it has 8 free");
 await btn(/They agreed/).click();await a.getByLabel("The family has agreed to this split.").check();await btn("Save split").click();
 await check(4);await solve(4);await btn("Approve plan").click();await check(5);await a.reload();await check(5);
 await a.getByRole("link",{name:"Usher",exact:true}).click();
 await expect(a.locator(".run-sheet li")).toHaveCount(3);
 await btn("తెలుగు").click();
 await a.getByRole("link",{name:"New wedding"}).click();await btn("Use sample sheets").click();await btn("Check sheets").click();await btn("Create wedding").click();await check(1);
 await btn(/^T01, Warm/).click();await a.getByLabel("Warmth").selectOption("sheltered");await btn("Record venue change…").click();
 await a.getByLabel("The venue team has confirmed this change.").check();await btn("Save venue change").click();await check(2);
 await a.locator(".banner.attention button.btn-primary").click();await btn(/They agreed/).first().click();await a.getByLabel(/have agreed to move/).check();await btn("Release and recalculate").click();
 await expect(a.locator(".big-num")).toHaveText("2",{timeout:30000});
 await btn("Start a fresh demo").click();await check(1);
 await expect(btn(/Sharma family/)).toBeVisible();
 await other.reload();await expect(other.locator(".stat.rev .stat-num")).toHaveText("5");
 console.log("PASS two tabs, stale write, consent, approval, reload, usher, import and heater repair");
 }finally{await b.close();}
})().catch(err=>{console.error(err);process.exitCode=1});
