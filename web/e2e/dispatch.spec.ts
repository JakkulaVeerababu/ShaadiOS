import { expect, test } from "@playwright/test";

test("vendor updates require approval and consent before opening a draft or requesting a send", async ({page, request}) => {
  // A fresh two-person chart. Never open external apps or send a real message.
  const response = await request.post("http://127.0.0.1:3100/events/e2e-import/imports/create", {
    data: {
      name: "Vendor rehearsal", confirmUnseated: true,
      tablesCsv: "id,capacity,wheelchairSpaces,warmth,x,y\nT01,2,1,warm,0,0\n",
      guestsCsv: "id,label,groupId,needsWheelchair\nG1,Meena,A,yes\nG2,Preeti,A,no\n",
    },
  });
  expect(response.status()).toBe(201);
  const {eventId} = await response.json();
  const endpoint = "http://127.0.0.1:3100/events/" + eventId;
  const attempts: unknown[] = [];
  await page.route(endpoint + "/messages", async route => {
    attempts.push(route.request().postDataJSON());
    await route.fulfill({json: {status:"accepted", duplicate:false}});
  });
  await page.goto("/?event=" + eventId + "#plan");
  const panel = page.locator(".vendor-updates");
  await panel.locator("summary").click();
  await expect(panel).toContainText("Seat all confirmed guests");
  await expect(panel.getByLabel("Channel")).toHaveCount(0);
  await page.getByRole("button", {name:"Find a plan"}).click();
  await page.getByRole("button", {name:"Approve plan"}).click();
  await expect(panel.locator("summary")).toContainText("Approved revision 2");
  if (!(await panel.evaluate(el => el.hasAttribute("open")))) await panel.locator("summary").click();
  await page.setViewportSize({width:360, height:800});
  await expect(panel.locator("blockquote")).toContainText("2 guests seated");
  await expect(panel.locator("blockquote")).not.toContainText(/Meena|Preeti|wheelchair/i);
  await panel.getByLabel("Vendor phone").fill("+12025550147");
  await expect(panel.getByRole("button",{name:"Open WhatsApp draft"})).toBeDisabled();
  await panel.getByLabel(/agreed to receive/).check();
  await expect(panel.getByRole("link",{name:"Open WhatsApp draft"})).toHaveAttribute("href", /^https:\/\/wa\.me\/12025550147\?text=/);
  await panel.getByLabel("Channel").selectOption("sms");
  await expect(panel.getByLabel(/agreed to receive/)).not.toBeChecked();
  await panel.getByLabel(/agreed to receive/).check();
  await expect(panel.getByRole("link",{name:"Open SMS draft"})).toHaveAttribute("href", /^sms:\+12025550147\?body=/);
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  expect(attempts).toEqual([]);

  // Simulate an authenticated API with provider messaging enabled.
  await page.route(endpoint, async route => {
    const res = await route.fetch();
    await route.fulfill({response:res, json:{...await res.json(), messagingEnabled:true}});
  });
  await page.reload();
  await panel.locator("summary").click();
  await panel.getByLabel("Delivery method").selectOption("provider");
  await expect(panel.getByLabel("Vendor phone")).toHaveCount(0);
  await panel.getByLabel(/agreed to receive/).check();
  const send = panel.getByRole("button",{name:"Send via Twilio"});
  await expect(send).toBeDisabled();
  await panel.getByLabel(/I approve this message/).check();
  await send.click();
  await expect(panel).toContainText("Delivery is unconfirmed");
  await expect(send).toBeDisabled();
  expect(attempts).toEqual([{
    baseRevision:2, vendor:"catering", channel:"whatsapp", consentConfirmed:true, sendConfirmed:true,
  }]);
});
