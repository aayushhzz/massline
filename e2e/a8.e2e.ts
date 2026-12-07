import { test, expect, type ConsoleMessage } from "@playwright/test";

// A8: drag a vertex, change the road width and change the building type.
// The panels update, the page does not reload, and there are no console errors.
// Overpass is external, so resource-load failures (502, timeouts) are filtered out.
const EXTERNAL_NOISE = /Failed to load resource|overpass|502|Overpass/i;

test("A8: edit the plot, road and building type with no reload and no console errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m: ConsoleMessage) => {
    if (m.type() === "error" && !EXTERNAL_NOISE.test(m.text())) errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/");
  await page.getByRole("button", { name: "Example plot" }).click();
  await expect(page.locator("#panel")).toContainText("Plot 1,008 m²");

  // Marker survives only if the page is not reloaded.
  await page.evaluate(() => ((window as unknown as { __marker: number }).__marker = 1));

  // 1. Drag the first corner outward by 40 px.
  const corner = await page.evaluate(() => {
    const t = (window as unknown as { __test: { map: () => any; model: () => any } }).__test;
    const ring = t.model().valid.ring as { lon: number; lat: number }[];
    const pt = t.map().project([ring[0].lon, ring[0].lat]);
    const r = t.map().getCanvas().getBoundingClientRect();
    return { x: r.left + pt.x, y: r.top + pt.y };
  });
  await page.mouse.move(corner.x, corner.y);
  await page.mouse.down();
  await page.mouse.move(corner.x - 20, corner.y - 20, { steps: 8 });
  await page.mouse.move(corner.x - 40, corner.y - 40, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator("#panel")).not.toContainText("Plot 1,008 m²");
  const movedPlot = await page.locator("#panel").textContent();

  // 2. Change the road width of edge 1 from the default to 20 m.
  const width = page.locator('input[data-edge="0"]');
  await width.fill("20");
  await width.dispatchEvent("change");
  await expect(page.locator("#panel")).toContainText("Road 20.0 m");

  // 3. Change the building type to office; its ground side setback is 0.5 m.
  await page.locator("#btype").selectOption("office");
  await expect(page.locator("#panel")).toContainText("Ground side setback (office) = 0.5 m");

  // No reload: the marker from before the edits is still there.
  expect(await page.evaluate(() => (window as unknown as { __marker?: number }).__marker)).toBe(1);
  expect(movedPlot).toBeTruthy();
  expect(errors, `console errors:\n${errors.join("\n")}`).toEqual([]);
});
