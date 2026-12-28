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
  await button("Previous view").click();
  await expect(main).toContainText("Good evening, Alex");
  await button("Morning").click();
  await expect(main).toContainText("Good morning, Alex");
  await button("Home").click();
  await expect(main).toContainText("Next departures");
  await button("24 h").click();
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
