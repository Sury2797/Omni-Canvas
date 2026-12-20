import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const origin = process.env.OMNI_ROOM_TEST;
test(
  "live room across independent host, guest and remote browsers",
  { skip: !origin, timeout: 180000 },
  async () => {
    const browser = await chromium.launch({
      channel: "chrome",
      headless: true,
    });
    try {
      const host = await browser.newPage({
        viewport: { width: 840, height: 920 },
      });
      const errors: string[] = [];
      host.on("pageerror", (e) => errors.push(e.message));
      await host.goto(origin + "/room");
      await host
        .getByRole("button", { name: "Play", exact: true })
        .click({ timeout: 45000 });
      const player = host.locator("video");
      await host.waitForFunction(
        () => (document.querySelector("video")?.currentTime || 0) > 0.4,
      );
      const initial = await player.evaluate(
        (v: HTMLVideoElement) => v.currentTime,
      );
      const connect = async (scope: string) => {
        await host.getByRole("button", { name: "Share", exact: true }).click();
        await host
          .getByRole("button", { name: "Create " + scope + " link" })
          .click();
        const link = await host
          .getByLabel(scope + " link", { exact: true })
          .inputValue();
        assert.ok(link.startsWith(origin + "/room#"));
        const page = await browser.newPage({
          viewport: { width: 360, height: 780 },
        });
        await page.goto(link);
        return page;
      };
      const guest = await connect("guest");
      await guest.getByLabel("Song title").fill("Tidal Stair");
      await guest.getByLabel("Private message").fill("Birthday song");
      await guest.getByRole("button", { name: "Send request" }).click();
      await guest.getByText(/Request sent/).waitFor();
      await host.getByRole("button", { name: /Requests/ }).click();
      await host.getByText("Birthday song").waitFor();
      await host.getByRole("button", { name: "Approve" }).click();
      await host.getByLabel("Cooldown in seconds").fill("30");
      await host.getByRole("button", { name: "Apply cooldown" }).click();
      await guest.getByRole("button", { name: /Wait \d+s/ }).waitFor();
      const remote = await connect("remote");
      await remote.getByText("Crossing Glass").waitFor();
      assert.doesNotMatch(
        await remote.locator("body").innerText(),
        /Birthday song|Tidal Stair/,
      );
      assert.equal(
        await player.evaluate(
          (v: HTMLVideoElement) => !v.paused && v.currentTime > 0,
        ),
        true,
      );
      assert.ok(initial > 0);
      await remote.getByRole("button", { name: "Next" }).click();
      await remote.getByText("Tidal Stair").waitFor();
      await host.getByRole("button", { name: "Revoke remote" }).click();
      await remote.getByText(/revoked/).waitFor();
      await host.getByRole("button", { name: "Pause", exact: true }).click();
      await host.locator("input[aria-label='Seek']").press("ArrowRight");
      const position = await player.evaluate(
        (v: HTMLVideoElement) => v.currentTime,
      );
      await host.reload();
      await host.waitForFunction(
        () => (document.querySelector("video")?.currentTime || 0) > 0,
      );
      assert.ok(
        Math.abs(
          (await player.evaluate((v: HTMLVideoElement) => v.currentTime)) -
            position,
        ) < 1,
      );
      for (const page of [host, guest, remote])
        assert.equal(
          await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth,
          ),
          false,
        );
      assert.deepEqual(errors, []);
    } catch (e) {
      console.log(
        (await browser.contexts()[0].pages()[0].locator("body").innerText())
          .replace(/#.*/g, "")
          .slice(0, 800),
      );
      throw e;
    } finally {
      await browser.close();
    }
  },
);
