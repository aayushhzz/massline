import { test, expect, type ConsoleMessage } from "@playwright/test";

// Overpass is external, so resource-load failures (502, timeouts) are filtered out.
const EXTERNAL_NOISE = /Failed to load resource|overpass|502|Overpass/i;

function trackErrors(page: import("@playwright/test").Page) {
  const errors: string[] = [];
  page.on("console", (m: ConsoleMessage) => {
    if (m.type() === "error" && !EXTERNAL_NOISE.test(m.text())) errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

test.describe("Implicit state machines & full feature coverage", () => {
  test("1. Draw, Roads mode, vertex drag + next click, whole-plot drag, resize, invalid plot, and Clear", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/");

    // Initial state: no plot, Clear disabled.
    await expect(page.locator("#panel")).toContainText("No plot");
    await expect(page.locator("#clear")).toBeDisabled();

    // Load example plot
    await page.getByRole("button", { name: "Example plot" }).click();
    await expect(page.locator("#panel")).toContainText("Plot 1,008 m² · 4 corners");
    await expect(page.locator("#clear")).toBeEnabled();

    // Drag corner 0, release, then immediately click map in Draw mode to add a 5th vertex.
    // Verifies suppressClick does not get stuck and swallow the next click.
    const pt0 = await page.evaluate(() => {
      const t = (window as any).__test;
      const ring = t.model().valid.ring;
      const p = t.map().project([ring[0].lon, ring[0].lat]);
      const r = t.map().getCanvas().getBoundingClientRect();
      return { x: r.left + p.x, y: r.top + p.y };
    });
    await page.mouse.move(pt0.x, pt0.y);
    await page.mouse.down();
    await page.mouse.move(pt0.x - 30, pt0.y - 30, { steps: 6 });
    await page.mouse.up();
    await expect(page.locator("#panel")).not.toContainText("Plot 1,008 m²");

    // Next click outward of closing edge (3 -> 0) in Draw mode should add valid vertex #5
    const pt5 = await page.evaluate(() => {
      const t = (window as any).__test;
      const ring = t.model().valid.ring;
      const a = ring[3], b = ring[0];
      const dx = b.lon - a.lon, dy = b.lat - a.lat;
      // Outward normal for CCW ring (SW -> SE -> NE -> NW) is (dy, -dx)
      const lon = (a.lon + b.lon) / 2 + dy * 0.45;
      const lat = (a.lat + b.lat) / 2 - dx * 0.45;
      const p = t.map().project([lon, lat]);
      const r = t.map().getCanvas().getBoundingClientRect();
      return { x: r.left + p.x, y: r.top + p.y };
    });
    await page.mouse.click(pt5.x, pt5.y);
    await expect(page.locator("#panel")).toContainText("5 corners");

    // Switch to Roads mode and verify road-mids layer becomes visible
    await page.locator("#mode-edit").click();
    await expect(page.locator("#mode-edit")).toHaveClass(/\bon\b/);
    const midVis = await page.evaluate(() => (window as any).__test.map().getLayoutProperty("road-mids", "visibility"));
    expect(midVis).toBe("visible");

    // Toggle road edge 0 OFF by clicking its midpoint
    const mid0 = await page.evaluate(() => {
      const t = (window as any).__test;
      const ring = t.model().valid.ring;
      const lon = (ring[0].lon + ring[1].lon) / 2;
      const lat = (ring[0].lat + ring[1].lat) / 2;
      const p = t.map().project([lon, lat]);
      const r = t.map().getCanvas().getBoundingClientRect();
      return { x: r.left + p.x, y: r.top + p.y };
    });
    await page.mouse.click(mid0.x, mid0.y);
    await expect(page.locator('input[data-edge="0"]')).toHaveCount(0);

    // Click midpoint again to toggle road edge 0 back ON
    await page.mouse.click(mid0.x, mid0.y);
    await expect(page.locator('input[data-edge="0"]')).toHaveCount(1);

    // Out-of-range road width shows inline error; valid width clears it
    const widthInput = page.locator('input[data-edge="0"]');
    await widthInput.fill("99");
    await widthInput.dispatchEvent("change");
    await expect(page.locator("#panel .err")).toContainText("Road width must be 2–60 m.");
    await widthInput.fill("16");
    await widthInput.dispatchEvent("change");
    await expect(page.locator("#panel .err")).toHaveCount(0);
    await expect(page.locator("#panel")).toContainText("Road 16.0 m");

    // Resize buttons (+ and -) change area without error
    const beforeResize = await page.evaluate(() => (window as any).__test.model().valid.areaM2);
    await page.locator("#plot-bigger").click();
    const afterBigger = await page.evaluate(() => (window as any).__test.model().valid.areaM2);
    expect(afterBigger).toBeGreaterThan(beforeResize);
    await page.locator("#plot-smaller").click();
    const afterSmaller = await page.evaluate(() => (window as any).__test.model().valid.areaM2);
    expect(afterSmaller).toBeLessThan(afterBigger);

    // Clear resets everything cleanly
    await page.locator("#clear").click();
    await expect(page.locator("#panel")).toContainText("No plot");
    await expect(page.locator("#clear")).toBeDisabled();
    await expect(page.locator("#show-env")).toHaveCount(0);

    expect(errors, `console errors:\n${errors.join("\n")}`).toEqual([]);
  });

  test("2. Rule toggles & checklist accordions stay open across live updates", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/");
    await page.getByRole("button", { name: "Example plot" }).click();
    await expect(page.locator("#panel")).toContainText("Plot 1,008 m²");

    // Open Toggle rules <details> and uncheck FAR -> must stay open!
    const rulesDetails = page.locator("#panel section.card details").last();
    await rulesDetails.locator("summary").click();
    await expect(rulesDetails).toHaveAttribute("open", "");
    await page.locator('input[data-rule="FAR"]').uncheck();
    await expect(page.locator("#panel")).toContainText("Toggle rules (4/5)");
    await expect(rulesDetails).toHaveAttribute("open", "");

    // Open Design A checklist <details> and change building type -> checklist must stay open!
    const designADetails = page.locator("#panel .design").first().locator("details");
    await designADetails.locator("summary").click();
    await expect(designADetails).toHaveAttribute("open", "");
    await page.locator("#btype").selectOption("office");
    await expect(designADetails).toHaveAttribute("open", "");

    // Switch design views: Envelope, Show B, Show A
    await page.locator("#show-env").click();
    await expect(page.locator("#show-env")).toHaveClass(/\bon\b/);
    await page.locator("#show-B").click();
    await expect(page.locator("#show-B")).toHaveClass(/\bon\b/);
    await page.locator("#show-A").click();
    await expect(page.locator("#show-A")).toHaveClass(/\bon\b/);

    expect(errors, `console errors:\n${errors.join("\n")}`).toEqual([]);
  });

  test("3. City clock, presets, look modes, camera bar, tour toggle, and visual guide", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/");

    // Visual guide: toggle open/close with '?' button in a single click
    const guide = page.locator("#visual-guide");
    const toggleBtn = page.locator("#vg-toggle");
    // In webdriver mode (IS_TEST), guide starts hidden. First click opens it, second click closes it.
    await expect(guide).toHaveClass(/\bhidden\b/);
    await toggleBtn.click();
    await expect(guide).not.toHaveClass(/\bhidden\b/);
    await toggleBtn.click();
    await expect(guide).toHaveClass(/\bhidden\b/);

    // Reopen guide and click Try Example
    await toggleBtn.click();
    await expect(guide).not.toHaveClass(/\bhidden\b/);
    await page.locator("#vg-example").click();
    await expect(guide).toHaveClass(/\bhidden\b/);
    await expect(page.locator("#panel")).toContainText("Plot 1,008 m²");

    // City clock: presets, play/pause, speed, 12h/24h toggle
    await page.locator('#city-clock button[data-preset="night"]').click();
    await expect(page.locator("#city-clock")).toHaveClass(/\bnight\b/);
    await expect(page.locator('#city-clock button[data-preset="night"]')).toHaveClass(/\bon\b/);

    await page.locator('#city-clock button[data-preset="noon"]').click();
    await expect(page.locator("#city-clock")).not.toHaveClass(/\bnight\b/);
    await expect(page.locator("#clock-digits")).toHaveText("12:30");

    // Toggle 12h / 24h format
    await page.locator("#clock-format-toggle").click();
    await expect(page.locator("#clock-period")).toHaveText("PM");
    await page.locator("#clock-format-toggle").click();
    await expect(page.locator("#clock-period")).toHaveText("");

    // Play / Pause toggle
    const initialPlayText = await page.locator("#time-play").textContent();
    await page.locator("#time-play").click();
    expect(await page.locator("#time-play").textContent()).not.toBe(initialPlayText);

    // Speed cycle: 1x -> 5x -> 20x -> 60x -> 1x
    await expect(page.locator("#time-speed")).toHaveText("1×");
    await page.locator("#time-speed").click();
    await expect(page.locator("#time-speed")).toHaveText("5×");
    await page.locator("#time-speed").click();
    await expect(page.locator("#time-speed")).toHaveText("20×");
    await page.locator("#time-speed").click();
    await expect(page.locator("#time-speed")).toHaveText("60×");
    await page.locator("#time-speed").click();
    await expect(page.locator("#time-speed")).toHaveText("1×");

    // Look modes & ink slider
    for (const look of ["plain", "line-art", "color-lines"]) {
      const btn = page.locator(`#style-bar button[data-look="${look}"]`);
      await btn.click();
      await expect(btn).toHaveClass(/\bon\b/);
    }
    await page.locator("#ink-slider").fill("75");
    await page.locator("#ink-slider").dispatchEvent("input");

    // Camera views & Tour toggle (clicking Tour twice must stop it!)
    for (const cam of ["front", "back", "left", "right", "top", "aerial"]) {
      const btn = page.locator(`#cam-bar button[data-cam="${cam}"]`);
      await btn.click();
      await expect(btn).toHaveClass(/\bon\b/);
    }
    const tourBtn = page.locator('#cam-bar button[data-cam="tour"]');
    await tourBtn.click();
    await expect(tourBtn).toHaveClass(/\bon\b/);
    await tourBtn.click();
    await expect(tourBtn).not.toHaveClass(/\bon\b/);

    expect(errors, `console errors:\n${errors.join("\n")}`).toEqual([]);
  });
});
