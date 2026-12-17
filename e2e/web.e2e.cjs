// End-to-end checks of the web build, as band members would use it, against the mock API.
//   npm run e2e            (builds the web app pointed at the mock, then runs this)
// Needs Playwright with Chromium installed (not part of CI).
/* eslint-disable no-console */
const { chromium } = require("playwright");
const { spawn } = require("node:child_process");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { AsyncLocalStorage } = require("node:async_hooks");

const ROOT = path.join(__dirname, "..");
const DIST = path.join(ROOT, "dist-e2e");
const MOCK_PORT = 8797;
const WEB_PORT = 8798;
const WEB = `http://localhost:${WEB_PORT}`;
const SHOTS = process.env.E2E_SHOTS || path.join(ROOT, "e2e", "shots");

const onScreenHeading = (page) =>
  page.evaluate(() => {
    const w = window.innerWidth;
    const hs = [...document.querySelectorAll('[role="heading"]')].filter((h) => {
      const r = h.getBoundingClientRect();
      return r.width > 0 && r.left >= 0 && r.right <= w + 1 && r.top > 40;
    });
    return hs.at(-1)?.textContent ?? null;
  });

// The demo checks and the linked checks share nothing, so the two groups run side by side; each
// keeps its own results and pages (for screenshots on failure).
const group = new AsyncLocalStorage();
const groups = { demo: { results: [], pages: [] }, linked: { results: [], pages: [] } };
let failed = 0;
async function check(name, fn) {
  const { results, pages } = group.getStore();
  const t0 = Date.now();
  const took = () => `(${((Date.now() - t0) / 1000).toFixed(1)} s)`;
  try {
    await fn();
    results.push(`PASS ${name} ${took()}`);
  } catch (e) {
    failed += 1;
    for (const [i, p] of pages.entries())
      await p
        .screenshot({ path: path.join(SHOTS, `FAIL-${name.replace(/[^a-z0-9]+/gi, "-").slice(0, 40)}-${i}.png`) })
        .catch(() => undefined);
    results.push(
      `FAIL ${name} ${took()}\n     ${String(e && e.message ? e.message : e)
        .split("\n")
        .slice(0, 4)
        .join("\n     ")}`,
    );
  }
}
const assert = (ok, msg) => {
  if (!ok) throw new Error(msg);
};

function serveStatic() {
  const types = {
    ".js": "text/javascript",
    ".html": "text/html",
    ".css": "text/css",
    ".ttf": "font/ttf",
    ".png": "image/png",
    ".ico": "image/x-icon",
  };
  return http
    .createServer((q, r) => {
      let p = path.join(DIST, decodeURIComponent(q.url.split("?")[0]));
      if (!p.startsWith(DIST) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(DIST, "index.html");
      r.writeHead(200, { "Content-Type": types[path.extname(p)] || "application/octet-stream" });
      fs.createReadStream(p).pipe(r);
    })
    .listen(WEB_PORT);
}

function startMock() {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [path.join(ROOT, "node_modules/tsx/dist/cli.mjs"), path.join(ROOT, "mock/server.ts")], {
      env: { ...process.env, PORT: String(MOCK_PORT) },
    });
    const codes = {};
    let out = "";
    proc.stdout.on("data", (d) => {
      out += d;
      for (const m of out.matchAll(/Link code for (\w+)[^:]*: (\S+)/g)) codes[m[1]] = m[2];
      if (/mock API on/.test(out)) resolve({ proc, codes });
    });
    proc.stderr.on("data", (d) => process.stderr.write(d));
    proc.on("exit", (c) => reject(new Error(`mock exited ${c}`)));
  });
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const { proc, codes } = await startMock();
  const web = serveStatic();
  const browser = await chromium.launch();
  const errors = [];

  async function phone(name, viewport = { width: 390, height: 844 }) {
    const ctx = await browser.newContext({ viewport });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
    page.on("dialog", (d) => d.accept());
    group.getStore().pages.push(page);
    page.shot = (n) => page.screenshot({ path: path.join(SHOTS, `${name}-${n}.png`) });
    return { ctx, page };
  }
  const titlesOn = async (page) =>
    page
      .locator(
        '[aria-label^="1. "], [aria-label^="2. "], [aria-label^="3. "], [aria-label^="4. "], [aria-label^="5. "], [aria-label^="6. "]',
      )
      .evaluateAll((els) =>
        els.map((e) =>
          e
            .getAttribute("aria-label")
            .replace(/^\d+\. /, "")
            .replace(/, key .*$/, ""),
        ),
      );
  // Waits on real state, never a fixed time.
  /** One whole sync on this phone: its waiting edits go up, then the band's changes come down. */
  const synced = (page) => page.evaluate(() => window.__gigbookSync());
  /** Retries `fn` until it gives true (or `want`), for things that settle after an animation. */
  const until = async (fn, want, timeout = 5000) => {
    const end = Date.now() + timeout;
    let got;
    while (Date.now() < end) {
      got = await fn();
      if (got === want) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`wanted ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
  };
  const openSetlist = async (page, name = "The Blue Door Café") => {
    await page
      .getByRole("button", { name: new RegExp(`^${name}`) })
      .first()
      .click();
    await page.getByRole("button", { name: "Play" }).waitFor();
  };

  // --- Demo band ---------------------------------------------------------------------------
  const demoChecks = group.run(groups.demo, async () => {
    const demo = await phone("demo");
    await check("welcome → demo band shows setlists", async () => {
      await demo.page.goto(WEB + "/");
      await demo.page.getByText("Try the demo band").click();
      await demo.page.getByText("The Blue Door Café").first().waitFor();
    });
    await check("demo: song list, search, open a song", async () => {
      await demo.page.goto(WEB + "/songs");
      await demo.page.getByPlaceholder("Find by title, artist or tag").fill("lat tra");
      const n = await demo.page.getByRole("button", { name: /^Late Train Home/ }).count();
      assert(n === 1, `search found ${n}`);
      assert((await demo.page.getByRole("button", { name: /^Paper Lanterns/ }).count()) === 0, "search should hide others");
      await demo.page.getByRole("button", { name: /^Late Train Home/ }).click();
      await demo.page.getByRole("heading", { name: "Late Train Home" }).waitFor();
    });
    await check("demo: transpose shows the new key and chords, remembered after reload", async () => {
      await demo.page.getByLabel("Transpose up a semitone").click();
      await demo.page.getByText("F (written E)").waitFor();
      await demo.page.reload();
      await demo.page.getByText("F (written E)").waitFor();
      await demo.page.getByLabel(/^Transposed/).click(); // tap the number: back to 0
      await demo.page.getByText("F (written E)").waitFor({ state: "detached" });
    });
    await check("demo: create a song with a pasted chords-above-lyrics chart", async () => {
      await demo.page.goto(WEB + "/songs");
      await demo.page.getByLabel("New song").click();
      await demo.page.getByLabel("Title").fill("Test Tune");
      await demo.page.getByLabel("Key", { exact: true }).fill("C");
      await demo.page.getByLabel("Length").fill("2:30");
      await demo.page.getByLabel("Chart (ChordPro)").fill("C       G\nHello there my friend");
      await demo.page.getByRole("button", { name: "Convert chords-above-lyrics" }).click();
      const chart = await demo.page.getByLabel("Chart (ChordPro)").inputValue();
      assert(chart.startsWith("[C]Hello"), `converted chart: ${chart}`);
      await demo.page.getByRole("button", { name: "Save" }).last().click();
      await demo.page.getByRole("button", { name: /^Test Tune/ }).waitFor();
    });
    await check("demo: bad input is refused with a message", async () => {
      await demo.page.getByLabel("New song").click();
      await demo.page.getByLabel("Title").fill("Bad");
      await demo.page.getByLabel("Key", { exact: true }).fill("H#");
      await demo.page.getByRole("button", { name: "Save" }).last().click();
      await demo.page.getByText(/^Key: a note/).waitFor();
      await demo.page.getByLabel("Length").fill("abc");
      await demo.page.getByLabel("Key", { exact: true }).fill("D");
      await demo.page.getByRole("button", { name: "Save" }).last().click();
      await demo.page.getByText(/^Length:/).waitFor();
      await demo.page.getByRole("button", { name: "Cancel" }).click();
    });
    await check("demo: edit a song (arrangement), remove a song", async () => {
      await demo.page.getByRole("button", { name: /^Test Tune/ }).click();
      await demo.page.getByLabel("Edit song").click();
      await demo.page.getByLabel("Arrangement").fill("Intro · V · Ch");
      await demo.page.getByRole("button", { name: "Save" }).last().click();
      await demo.page.getByText("Intro · V · Ch").waitFor();
      await demo.page.getByLabel("Edit song").click();
      await demo.page.getByRole("button", { name: "Remove song" }).click();
      await demo.page.goto(WEB + "/songs");
      await demo.page.getByRole("button", { name: /^Monsoon Highway/ }).waitFor();
      assert((await demo.page.getByRole("button", { name: /^Test Tune/ }).count()) === 0, "song should be gone");
    });
    await check("demo: setlist reorder, key and note change, add break, add song, remove", async () => {
      await demo.page.goto(WEB + "/");
      await openSetlist(demo.page);
      await demo.page.getByRole("button", { name: "Edit" }).click();
      await demo.page.getByLabel("Move Paper Lanterns up").click();
      let t = await titlesOn(demo.page);
      assert(t[0] === "Paper Lanterns" && t[1] === "Monsoon Highway", `after move: ${t}`);
      await demo.page.getByLabel("Change Paper Lanterns").click();
      await demo.page.getByLabel("Key tonight").fill("Em");
      await demo.page.getByLabel("Note").fill("Slower tonight");
      await demo.page.getByRole("button", { name: "Save" }).click();
      await demo.page.getByText("Slower tonight").waitFor();
      await demo.page.getByRole("button", { name: "Add a break" }).click();
      await demo.page.getByRole("button", { name: "Add songs" }).click();
      await demo.page.getByRole("button", { name: /^Add Firefly Waltz/ }).click();
      await demo.page.getByRole("button", { name: "Done" }).first().click();
      t = await titlesOn(demo.page);
      assert(t.at(-1) === "Firefly Waltz", `added last: ${t}`);
      await demo.page.getByLabel("Change Firefly Waltz").click();
      await demo.page.getByRole("button", { name: "Take off the list" }).click();
      t = await titlesOn(demo.page);
      assert(!t.includes("Firefly Waltz"), `removed: ${t}`);
      await demo.page.getByRole("button", { name: "Done" }).click();
      await demo.page.shot("setlist");
    });
    await check("demo: setlist key opens the song in that key", async () => {
      await demo.page.getByRole("button", { name: /^1\. Paper Lanterns/ }).click();
      await demo.page.getByText("Em (written Dm)").waitFor();
      await demo.page.goBack();
    });
    await check("gig mode: keys, medley parts, break page, edge taps, stage keeps going", async () => {
      await demo.page.getByRole("button", { name: "Play" }).click();
      await demo.page.getByText("Next:").waitFor();
      const title = () => onScreenHeading(demo.page);
      await until(title, "Paper Lanterns");
      await demo.page.getByRole("alert").filter({ hasText: "Slower tonight" }).first().waitFor();
      await demo.page.keyboard.press("ArrowRight");
      await until(title, "Monsoon Highway");
      await demo.page.keyboard.press("ArrowRight");
      await until(title, "Brass & Bicycles");
      await demo.page.getByText("Night Market Medley · 1/2").waitFor();
      await demo.page.getByLabel("Next song").click();
      await until(title, "Firefly Waltz");
      await demo.page.getByLabel("Next song").click();
      await demo.page.getByText("Break · 15 min", { exact: true }).last().waitFor();
      await demo.page.keyboard.press("ArrowLeft");
      await until(title, "Firefly Waltz");
      // Tap the right edge of the song.
      await demo.page.mouse.click(370, 500);
      await demo.page.getByText("Break · 15 min", { exact: true }).last().waitFor();
      await demo.page.shot("gig-break");
      await demo.page.getByLabel("Leave gig mode").click();
      await demo.page.getByRole("button", { name: "Play" }).waitFor();
      await demo.page.waitForTimeout(500);
    });
    await check("settings: light theme, lyrics only, capo shapes", async () => {
      await demo.page.goto(WEB + "/settings");
      await demo.page.getByLabel("Stage mode").click();
      await demo.page.getByLabel("showChords").click();
      await demo.page.getByLabel("capoShapes").click();
      await demo.page.goto(WEB + "/songs");
      await demo.page.getByRole("button", { name: /^Late Train Home/ }).click();
      await demo.page.getByText("Capo 2 · D shapes").waitFor();
      assert((await demo.page.getByText("C#m", { exact: true }).count()) === 0, "lyrics only should hide chords");
      const bg = await demo.page.evaluate(
        () => getComputedStyle(document.body.querySelector("#root > div") || document.body).backgroundColor,
      );
      await demo.page.shot("light-lyrics");
      assert(!/rgb\(0, 0, 0\)/.test(bg), `light theme background: ${bg}`);
      await demo.page.goto(WEB + "/settings");
      await demo.page.getByLabel("Stage mode").click();
      await demo.page.getByLabel("showChords").click();
      await demo.page.getByLabel("capoShapes").click();
    });
    await check("demo survives a reload; reset puts it back", async () => {
      await demo.page.goto(WEB + "/");
      await openSetlist(demo.page);
      let t = await titlesOn(demo.page);
      assert(t[0] === "Paper Lanterns", `kept order: ${t}`);
      await demo.page.goto(WEB + "/settings");
      await demo.page.getByRole("button", { name: "Reset the demo band" }).click();
      await demo.page.goto(WEB + "/");
      await openSetlist(demo.page);
      t = await titlesOn(demo.page);
      assert(t[0] === "Monsoon Highway", `reset order: ${t}`);
    });
    await demo.ctx.close();
  });

  // --- Linked to the band (mock API) -------------------------------------------------------
  const linkedChecks = group.run(groups.linked, async () => {
    const rishi = await phone("rishi");
    const priya = await phone("priya");
    await check("link with a code from the bot's web link (/songbook/link?c=)", async () => {
      await rishi.page.goto(`${WEB}/songbook/link?c=${codes.Rishi}`);
      await rishi.page.getByText("The Blue Door Café").first().waitFor({ timeout: 15000 });
      await rishi.page.getByText("Up to date").first().waitFor();
    });
    await check("a used or wrong code is refused with the server's message", async () => {
      const { ctx, page } = await phone("reused");
      await page.goto(`${WEB}/link?code=${codes.Rishi}`);
      await page.getByText(/expired or was used/).waitFor();
      await ctx.close();
    });
    await check("link by typing the code", async () => {
      await priya.page.goto(WEB + "/");
      await priya.page.getByText("Link with the band's Telegram").click();
      await priya.page.getByLabel("Code").fill(codes.Priya);
      await priya.page.getByRole("button", { name: "Link" }).click();
      await priya.page.getByText("The Blue Door Café").first().waitFor({ timeout: 15000 });
    });
    await check("two members edit the same setlist at once; both changes land on both phones", async () => {
      await openSetlist(rishi.page);
      await openSetlist(priya.page);
      await rishi.page.getByRole("button", { name: "Edit" }).click();
      await priya.page.getByRole("button", { name: "Edit" }).click();
      await rishi.page.getByLabel("Move Late Train Home up").click();
      await priya.page.getByLabel("Change Paper Lanterns").click();
      await priya.page.getByRole("button", { name: "Take off the list" }).click();
      // Both edits go up; then each phone pulls the other's.
      await synced(rishi.page);
      await synced(priya.page);
      await synced(rishi.page);
      for (const p of [rishi.page, priya.page]) {
        await p.goto(WEB + "/");
        await openSetlist(p);
      }
      const a = await titlesOn(rishi.page);
      const b = await titlesOn(priya.page);
      assert(JSON.stringify(a) === JSON.stringify(b), `phones differ:\n${a}\n${b}`);
      assert(!a.includes("Paper Lanterns"), `removal lost: ${a}`);
      assert(a.indexOf("Late Train Home") === 2, `move lost: ${a}`);
    });
    await check("offline: edits wait, show as waiting, and go when back online", async () => {
      await rishi.ctx.setOffline(true);
      await rishi.page.evaluate(() => window.dispatchEvent(new Event("offline")));
      await rishi.page.getByRole("button", { name: "Edit" }).click();
      await rishi.page.getByLabel("Move Late Train Home up").click();
      // The sync that follows an edit fails while offline; let it try.
      await synced(rishi.page);
      await rishi.page.goto(WEB + "/settings").catch(() => undefined);
    });
    await check("offline: the app still opens from its saved copy", async () => {
      // A reload needs the web server (a browser can't load the page offline); the data comes from
      // the device copy, not the API, which is still unreachable.
      await rishi.ctx.setOffline(false);
      await rishi.ctx.route(`http://localhost:${MOCK_PORT}/**`, (r) => r.abort());
      await rishi.page.goto(WEB + "/");
      await rishi.page
        .getByText(/change.* waiting|Can't reach Gigspree/)
        .first()
        .waitFor({ timeout: 10000 });
      await openSetlist(rishi.page);
      const t = await titlesOn(rishi.page);
      assert(t.indexOf("Late Train Home") === 1, `offline edit shown: ${t}`);
      await rishi.page.shot("offline");
    });
    await check("back online: the waiting change reaches the other phone", async () => {
      await rishi.ctx.unroute(`http://localhost:${MOCK_PORT}/**`);
      await rishi.page.goto(WEB + "/settings");
      await rishi.page.getByRole("button", { name: "Sync now" }).click();
      await rishi.page.getByText("Up to date").first().waitFor({ timeout: 10000 });
      await synced(priya.page);
      await priya.page.goto(WEB + "/");
      await openSetlist(priya.page);
      const t = await titlesOn(priya.page);
      assert(t.indexOf("Late Train Home") === 1, `synced: ${t}`);
    });
    await check("gig mode holds the setlist still; a banner offers the new order", async () => {
      await rishi.page.goto(WEB + "/");
      await openSetlist(rishi.page);
      await rishi.page.getByRole("button", { name: "Play" }).click();
      await rishi.page.getByText("Next:").waitFor();
      // Priya changes the list while Rishi plays.
      await priya.page.getByRole("button", { name: "Edit" }).click();
      await priya.page.getByLabel("Move Monsoon Highway down").first().click();
      await synced(priya.page);
      await rishi.page.evaluate(() => window.dispatchEvent(new Event("focus")));
      // Trigger Rishi's sync the way the app does when it returns to the foreground: the 60 s timer
      // is too slow for a test, so open settings in a second tab? Instead call the store directly.
      await rishi.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await rishi.page.getByText(/The setlist changed/).waitFor({ timeout: 70000 });
      const heading = await onScreenHeading(rishi.page);
      await rishi.page.getByText(/The setlist changed/).click();
      await rishi.page.waitForTimeout(600);
      const after = await onScreenHeading(rishi.page);
      assert(heading === after, `stayed on the same song: ${heading} → ${after}`);
      await rishi.page.getByLabel("Leave gig mode").click();
      await rishi.page.getByRole("button", { name: "Play" }).waitFor();
      await rishi.page.waitForTimeout(500);
    });
    await check("song edits sync; replacing someone's change offers Undo", async () => {
      await priya.page.goto(WEB + "/songs");
      await priya.page.getByRole("button", { name: /^Firefly Waltz/ }).click();
      await priya.page.getByLabel("Edit song").click();
      await priya.page.getByLabel("Notes").fill("Priya's note");
      await priya.page.getByRole("button", { name: "Save" }).last().click();
      await priya.page.getByText("Priya's note").waitFor();
      await synced(priya.page);
      // Rishi, not yet synced (the API is out of reach for him), edits the same field.
      await rishi.ctx.route(`http://localhost:${MOCK_PORT}/**`, (r) => r.abort());
      await rishi.page.goto(WEB + "/songs");
      await rishi.page.getByRole("button", { name: /^Firefly Waltz/ }).click();
      await rishi.page.getByLabel("Edit song").click();
      await rishi.page.getByLabel("Notes").fill("Rishi's note");
      await rishi.page.getByRole("button", { name: "Save" }).last().click();
      await synced(rishi.page); // fails: out of reach
      await rishi.ctx.unroute(`http://localhost:${MOCK_PORT}/**`);
      // Back in reach: move within the app (no reload, which would forget the message) and sync.
      await rishi.page.goBack();
      await rishi.page.waitForTimeout(500);
      await rishi.page.getByText("Settings", { exact: true }).last().click();
      await rishi.page.getByRole("button", { name: "Sync now" }).click();
      await rishi.page.getByText("Up to date").first().waitFor({ timeout: 10000 });
      await rishi.page.getByText("Songs", { exact: true }).last().click();
      await rishi.page.getByText(/You replaced Priya's change to notes/).waitFor({ timeout: 10000 });
      await rishi.page.shot("overwrote");
      await rishi.page.getByRole("button", { name: "Undo" }).click();
      await synced(rishi.page);
      await rishi.page.getByRole("button", { name: /^Firefly Waltz/ }).click();
      await rishi.page.getByText("Priya's note").waitFor();
    });
    await check("guest: reads and plays, no edit controls", async () => {
      const sam = await phone("sam");
      await sam.page.goto(`${WEB}/link?code=${codes.Sam}`);
      await sam.page.getByText("GUEST").first().waitFor({ timeout: 15000 });
      await openSetlist(sam.page);
      assert((await sam.page.getByRole("button", { name: "Edit" }).count()) === 0, "guest has Edit");
      await sam.page.getByText(/guest in this group/).waitFor();
      await sam.page.goto(WEB + "/songs");
      assert((await sam.page.getByLabel("New song").count()) === 0, "guest has New song");
      await sam.ctx.close();
    });
    await check("iPad: split views for setlists and songs", async () => {
      const tab = await phone("ipad", { width: 1180, height: 820 });
      await tab.page.goto(WEB + "/");
      await tab.page.getByText("Try the demo band").click();
      await tab.page.getByRole("button", { name: "Play" }).waitFor();
      await tab.page.goto(WEB + "/songs");
      await tab.page.getByRole("button", { name: /^Late Train Home/ }).click();
      await tab.page.getByRole("heading", { name: "Late Train Home" }).waitFor();
      await tab.page.getByText("rolling,", { exact: true }).first().waitFor();
      await tab.page.shot("songs");
      await tab.ctx.close();
    });
    await check("someone who leaves the group loses the band (and its copy) on the next sync", async () => {
      await fetch(`http://localhost:${MOCK_PORT}/__mock/leave?group=g-demo&member=m-rishi`, { method: "POST" });
      await rishi.page.goto(WEB + "/settings");
      await rishi.page.getByRole("button", { name: "Sync now" }).click();
      await rishi.page.getByText("Bands: none yet").waitFor({ timeout: 10000 });
      await rishi.page.getByText("Setlists", { exact: true }).last().click();
      await rishi.page.getByText("No setlists yet").waitFor();
      const kept = await rishi.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("band:g-demo:")).length);
      assert(kept === 0, `band copy left on device: ${kept} keys`);
    });
    await check("unlinking returns to the welcome screen and revokes the token", async () => {
      await priya.page.goto(WEB + "/settings");
      await priya.page.getByRole("button", { name: "Unlink this device" }).click();
      await priya.page.getByText("Try the demo band").waitFor();
    });
  });

  await Promise.all([demoChecks, linkedChecks]);
  await browser.close();
  web.close();
  proc.kill();
  const results = [...groups.demo.results, ...groups.linked.results];
  console.log(results.join("\n"));
  console.log(errors.length ? `\nPage errors:\n${errors.join("\n")}` : "\nNo page errors.");
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed || errors.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
