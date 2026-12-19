import { expect, test } from "@playwright/test";

test("arrival desk identifies namesakes by QR, guards approval and remembers check-ins across tabs", async ({ page, context }) => {
  await page.goto("./#import");
  const button = (name: string | RegExp) => page.getByRole("button", { name });
  for (const [label, csv] of [
    ["Tables", "id,capacity,wheelchairSpaces,warmth\nT01,1,1,warm\nT02,1,0,warm\n"],
    ["Guests", "id,label,groupId,needsWheelchair\nG1,Aditi Shah,A,yes\nG2,Aditi Shah,B,no\n"],
  ]) {
    await page.getByLabel(label + " sheet").setInputFiles({
      name: label + ".csv", mimeType: "text/csv", buffer: Buffer.from(csv),
    });
  }
  await button("Check sheets").click();
  await expect(page.getByText(/2 guests share one name/)).toBeVisible();
  await page.getByLabel("Wedding name").fill("Garden reception");
  await button("Create wedding").click();
  await expect(page).toHaveURL(/\?event=w-[a-f0-9]{32}#plan$/);
  const desk = page.getByRole("dialog", { name: "Arrival desk" });
  await button("Arrival desk").click();
  await button(/Aditi Shah.*G1/).click();
  await expect(button("Check in guest")).toBeDisabled();
  await expect(desk).not.toContainText("T01");
  const png = await desk.getByRole("img", { name: "Invitation QR code" }).screenshot();
  await page.keyboard.press("Escape");
  await expect(desk).not.toBeVisible();
  await button("Find a plan").click();
  await button("Approve plan").click();
  await expect(page.locator(".stat.rev .stat-num")).toHaveText("2");

  await page.setViewportSize({width: 360, height: 800});
  await button("Arrival desk").click();
  await page.getByLabel("Invitation QR image").setInputFiles({ name: "pass.png", mimeType: "image/png", buffer: png });
  await expect(desk).toContainText("Table T01");
  await expect(desk).not.toContainText("wheelchair");
  expect(await desk.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  const other = await context.newPage();
  await other.goto(page.url());
  await other.getByRole("button", { name: "Arrival desk" }).click();
  await other.getByRole("button", { name: /Aditi Shah.*G1/ }).click();
  await button("Check in guest").click();
  await expect(desk).toContainText("1 of 2");
  await expect(other.getByText("Already checked in")).toBeVisible();
  await expect(other.getByRole("button", { name: "Check in guest" })).toHaveCount(0);
  await other.close();
  await page.reload();
  await button("Arrival desk").click();
  await expect(desk).toContainText("1 of 2");
  await desk.getByLabel("Find an invitation").fill("G2");
  await button(/Aditi Shah.*G2/).click();
  await expect(desk).toContainText("Table T02");
  await expect(button("Check in guest")).toBeEnabled();
  await button("Back to guests").click();
  // Simulate a device camera with the actual invitation image. No real camera access.
  await page.evaluate(async source => {
    const image = new Image();
    image.src = source;
    await image.decode();
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=440;
    const ctx=canvas.getContext("2d")!;
    const draw=()=>{
      ctx.fillStyle="#fff";
      ctx.fillRect(0,0,440,440);
      ctx.imageSmoothingEnabled=false;
      ctx.drawImage(image,60,60,320,320);
    };
    Object.defineProperty(navigator.mediaDevices,"getUserMedia",{value:async()=>{
      const stream=canvas.captureStream(8);
      const id=window.setInterval(()=>{
        if(stream.active) draw();
        else window.clearInterval(id);
      },100);
      draw();
      return stream;
    }});
  }, "data:image/png;base64,"+png.toString("base64"));
  await button("Scan QR").click();
  await expect(desk).toContainText("Already checked in");
  await expect(desk).toContainText("Table T01");
  await expect(desk.locator("video")).toHaveCount(0);
  await button("Undo check-in").click();
  await button("Remove check-in").click();
  await expect(desk).toContainText("0 of 2");
  await page.evaluate(()=>{ window.print=()=>{}; });
  await button("Print invitation").click();
  await page.emulateMedia({media:"print"});
  const passes=page.locator(".arrival-invites");
  await expect(passes.locator(".arrival-pass")).toHaveCount(1);
  await expect(passes).toBeVisible();
  await expect(passes).toContainText("G1");
  await expect(passes).not.toContainText("T01");
  await expect(desk).toBeHidden();
});
