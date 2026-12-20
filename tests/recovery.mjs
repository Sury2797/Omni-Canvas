import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const origin = process.env.BASE_URL || "http://127.0.0.1:3210";
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on("pageerror", (err) => console.log(err.message));
  const command = (p) => p.getByLabel("Command", { exact: true });
  await page.goto(origin, { waitUntil: "networkidle" });
  await command(page).fill("before");
  await page.locator(".saved", { hasText: "Saved locally" }).waitFor();
  // Hold writes from this document until it goes away. The next navigation has a fresh IndexedDB API.
  const interrupt = async (p) =>
    p.evaluate(() => {
      const transaction = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (names, mode, ...rest) {
        if (mode !== "readwrite")
          return transaction.call(this, names, mode, ...rest);
        const tx = transaction.call(this, names, mode, ...rest);
        tx.objectStore = () => ({ get: () => ({}) });
        tx.oncomplete = null;
        return new Proxy(tx, {
          set(target, k, v) {
            if (k === "oncomplete") return true;
            target[k] = v;
            return true;
          },
        });
      };
    });
  await interrupt(page);
  await command(page).fill("interrupted draft");
  await page
    .locator(".saved", { hasText: "Saving" })
    .waitFor({ timeout: 2500 });
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await command(page).inputValue(), "interrupted draft");
  const peer = await page.context().newPage();
  await peer.goto(origin, { waitUntil: "networkidle" });
  await interrupt(page);
  await command(page).fill("stale draft");
  await command(peer).fill("newer committed draft");
  await peer.locator(".saved", { hasText: "Saved locally" }).waitFor();
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await command(page).inputValue(), "newer committed draft");
  await page.bringToFront();
  await command(page).fill("winning edit");
  await page.locator(".saved", { hasText: "Saved locally" }).waitFor();
  const read = () =>
    page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const o = indexedDB.open("keyval-store");
        o.onsuccess = () => resolve(o.result);
        o.onerror = () => reject(o.error);
      });
      try {
        const v = await new Promise((resolve, reject) => {
          const o = db
            .transaction("keyval")
            .objectStore("keyval")
            .get("omni.v1");
          o.onsuccess = () => resolve(o.result);
          o.onerror = () => reject(o.error);
        });
        return v.tabs[0].draft;
      } finally {
        db.close();
      }
    });
  assert.equal(await read(), "winning edit");
  await peer.bringToFront();
  for (const text of ["stale edit", "another stale edit"]) {
    await command(peer).fill(text);
    await peer
      .locator(".saved", { hasText: "Unsaved" })
      .waitFor({ timeout: 5000 });
    assert.equal(await read(), "winning edit");
  }
  await peer.screenshot({ path: "../qa/evidence/conflict.png" });
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await command(page).inputValue(), "winning edit");
  console.log("Interrupted draft recovered and conflicting writer preserved");
} finally {
  await browser.close();
}
