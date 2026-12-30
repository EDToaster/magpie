import { test, expect } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";

let child: ChildProcess;
async function start(port = 0) {
  child = spawn(process.execPath, ["--import", "tsx", "server/core/main.ts"], {
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: String(port),
      MAGPIE_DB: ":memory:",
      MAGPIE_PREVIEW: "0",
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  for await (const line of createInterface({ input: child.stdout! })) {
    if (line.startsWith("Magpie is listening")) return line.split(" ").at(-1)!;
  }
  throw Error("Server did not start");
}
async function stop() {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exit = once(child, "exit");
  child.kill("SIGKILL");
  await exit;
}
test.afterEach(stop);

test("theme drafts stay local and apply only to the selected resident", async ({
  page,
  context,
}) => {
  const url = await start();
  const mirror = await context.newPage();
  await Promise.all([page.goto(url + "/?tab=themes#studio"), mirror.goto(url)]);
  await page.bringToFront();
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  const display = page.locator("main .composition");
  const peer = mirror.locator("main .composition");
  await expect(display).toHaveAttribute("data-theme", "original");
  for (const name of ["River Stones", "Soundings", "Daybreak", "Silk", "Afterglow"]) {
    await click(name);
    await expect(display).toHaveAttribute("data-theme", name.toLowerCase().replace(" ", "-"));
    await expect(display).toContainText("Design review");
    await expect(peer).toHaveAttribute("data-theme", "original");
    await expect
      .poll(() => display.locator("img").evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0);
    if (name === "Silk" || name === "River Stones") {
      const colour = await display.locator(".time").evaluate((el) => getComputedStyle(el).color);
      expect(colour).toBe(name === "Silk" ? "rgb(64, 35, 62)" : "rgb(34, 51, 49)");
    }
  }
  await click("Cancel");
  await expect(display).toHaveAttribute("data-theme", "original");
  await click("Daybreak");
  await click("Modules");
  await expect(display).toHaveAttribute("data-theme", "original");
  await click("Themes");
  await click("River Stones");
  await click("Apply theme");
  await expect(peer).toHaveAttribute("data-theme", "river-stones");
  await page.reload();
  await expect(display).toHaveAttribute("data-theme", "river-stones");
  await click("Silk");
  await click("Sam");
  await expect(display).toHaveAttribute("data-theme", "original");
  await click("Guest");
  await expect(page.getByRole("button", { name: "Themes" })).toHaveCount(0);
  await click("Alex");
  await expect(display).toHaveAttribute("data-theme", "river-stones");
  await page.setViewportSize({ width: 390, height: 844 });
  await click("Original");
  await click("Apply theme");
  await expect(peer).toHaveAttribute("data-theme", "original");
});

test("Studio can add and remove a private subscription without a Google client", async ({
  page,
}) => {
  const url = await start();
  const address = "https://calendar.google.com/calendar/ical/sample/private-example/basic.ics";
  const sample = {
    id: "example",
    slot: "Personal",
    name: "Family",
    synced: Date.now(),
    failed: false,
  };
  let subscribed = false;
  await page.routeWebSocket("**/session", (ws) => {
    const server = ws.connectToServer();
    server.onMessage((raw) => {
      const event = JSON.parse(raw.toString());
      if (event.type === "snapshot") {
        event.calendarSetup = true;
        event.residentLabels = { alex: "Avery", sam: "Jules" };
        event.period = "live";
      }
      ws.send(JSON.stringify(event));
    });
  });
  await page.route("**/api/calendar", async (route) => {
    const data = route.request().postDataJSON();
    if (data.action === "subscribe") {
      expect(data).toMatchObject({ slot: "Personal", name: "Family", url: address });
      subscribed = true;
    }
    if (data.action === "unsubscribe") {
      expect(data.id).toBe(sample.id);
      subscribed = false;
    }
    await route.fulfill({
      json: { admin: true, display: true, configured: false, feeds: subscribed ? [sample] : [] },
    });
  });
  await page.goto(url + "/?calendar=setup#studio");
  await page.getByRole("button", { name: "Add link" }).click();
  await page.getByLabel("Nickname (optional)").fill("Family");
  await page.getByLabel("Private iCal link").fill(address);
  await page.getByRole("button", { name: "Subscribe", exact: true }).click();
  await expect(page.getByText("Calendar added.", { exact: false })).toBeVisible();
  expect(await page.content()).not.toContain("private-example");
  await page.setViewportSize({ width: 390, height: 800 });
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Remove Family" }).click();
  await expect(page.getByText("Subscription removed.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove Family" })).toHaveCount(0);
});

test("a real server exit clears the view, allows sleep and reconnects to fresh guest data", async ({
  page,
}) => {
  const url = await start();
  await page.goto(url);
  const mirror = page.locator("main");
  await expect(mirror).toHaveAttribute("data-mode", "day");
  await expect(page.getByText("Design review")).toBeVisible();
  await stop();
  await expect(page.getByRole("alert")).toContainText("Server unavailable");
  await expect(page.getByText("Design review")).toHaveCount(0);
  await page.keyboard.press("Space");
  await expect(mirror).toHaveAttribute("data-mode", "rest");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.keyboard.press("Space");
  await expect(page.getByRole("alert")).toBeVisible();
  await start(Number(new URL(url).port));
  await expect(mirror).toHaveAttribute("data-audience", "guest");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(mirror).toContainText("Partly cloudy");
  await expect(mirror).not.toContainText("Alex");
});

test("Studio controls, saved pins, manual navigation, and mobile disconnect", async ({ page }) => {
  const url = await start();
  await page.goto(url + "/#studio");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const main = page.locator("main");
  await expect(main).toHaveAttribute("data-mode", "day");
  await button("Evening").click();
  await expect(main).toContainText("Recycling");
  await button("Pin Commute").click();
  await expect(main).toContainText("Heading home");
  await button("Next view").click();
  await expect(main).toContainText("Good evening, Alex");
  await button("Morning").click();
  await expect(main).toContainText("Good morning, Alex");
  await button("Home").click();
  await expect(main).toContainText("Next departures");
  await button("Edit Clock").click();
  await page.getByLabel("Time format").selectOption({ label: "24-hour" });
  await button("Save changes").click();
  await expect(main).toContainText("08:42");
  await page.reload();
  await expect(button("Pin Commute")).toHaveAttribute("aria-pressed", "true");
  await expect(main).toContainText("Next departures");
  await button("Sam").click();
  await expect(main).toHaveAttribute("data-audience", "sam");
  await expect(button("Pin Commute")).toHaveAttribute("aria-pressed", "false");
  await button("Guest").click();
  await expect(main).not.toContainText("Broadway");
  await button("Shared").click();
  await expect(main).toContainText("grocery");
  await button("Alex").click();
  await expect(main).toHaveAttribute("data-mode", "day");
  await button("Sense").click();
  await expect(main).toHaveAttribute("data-mode", "sense");
  await button("Reveal").click();
  await expect(main).toHaveAttribute("data-mode", "day");
  await page.setViewportSize({ width: 375, height: 812 });
  await button("Disconnect").click();
  await expect(main).toContainText("Server unavailable");
  await button("Reconnect").click();
  await expect(main).toHaveAttribute("data-mode", "day");
  await expect(main).toHaveAttribute("data-audience", "guest");
  await button("Close Studio").click();
  await page.keyboard.press("r");
  await expect(main).toHaveAttribute("data-mode", "sense");
  await expect(main).toHaveAttribute("data-mode", "day");
});

test("Studio adds a second weather instance and makes a custom view that survives reload", async ({
  page,
}) => {
  const url = await start();
  await page.goto(url + "/#studio");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).click();
  const mirror = page.locator("main");
  await click("Catalog");
  await click("Add Weather");
  await click("Edit Weather 2");
  await page.getByRole("combobox", { name: "City" }).selectOption({ label: "Tokyo" });
  await page.getByRole("combobox", { name: "Show" }).selectOption({ label: "Three-hour forecast" });
  await click("Save changes");
  await expect(page.getByRole("button", { name: "Edit Weather 2" })).toContainText("Tokyo");
  await click("Views");
  await click("New view");
  await page.getByLabel("View name").pressSequentially("Pacific hours");
  await page.getByLabel("Include Weather 2").check();
  await click("Save view");
  await click("Pacific hours");
  await expect(mirror).toContainText("Tokyo");
  await expect(mirror).toContainText("09:00");
  await expect(mirror).not.toContainText("Design review");
  await click("Modules");
  await click("Focus Calendar");
  await expect(mirror).toContainText("Design review");
  await click("Back");
  await expect(mirror).toContainText("Tokyo");
  await page.reload();
  await expect(mirror).toContainText("Design review");
  await page.getByLabel("Current view").selectOption({ label: "Pacific hours" });
  await expect(mirror).toContainText("Tokyo");
  await click("Home");
  await click("Dismiss Calendar");
  await expect(mirror).not.toContainText("Design review");
  await click("Home");
  await expect(mirror).toContainText("Design review");
  await click("Views");
  await click("Edit Pacific hours");
  await click("Delete view");
  await click("Confirm delete");
  await expect(page.getByRole("button", { name: "Pacific hours" })).toHaveCount(0);
  await click("Modules");
  await click("Edit Weather 2");
  await click("Remove module");
  await click("Confirm removal");
  await expect(page.getByRole("button", { name: "Edit Weather 2" })).toHaveCount(0);
});

test("a second Studio receives edits but not temporary navigation", async ({ page, context }) => {
  const url = await start();
  const other = await context.newPage();
  await Promise.all([page.goto(url + "/#studio"), other.goto(url + "/#studio")]);
  await expect(other.locator("main")).toContainText("Design review");
  await page.getByRole("button", { name: "Pin Commute", exact: true }).click();
  await expect(other.locator("main")).toContainText("Next departures");
  await page.getByRole("button", { name: "Focus Commute", exact: true }).click();
  await expect(page.locator("main")).not.toContainText("Design review");
  await expect(other.locator("main")).toContainText("Design review");
  await page.getByRole("button", { name: "Sleep", exact: true }).click();
  await expect(page.locator("main")).toHaveAttribute("data-audience", "guest");
  await expect(page.locator("main")).not.toContainText("Next departures");
  await page.getByRole("button", { name: "Wake", exact: true }).click();
  await expect(page.locator("main")).toContainText("Design review");
});
