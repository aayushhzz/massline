import { describe, expect, it } from "vitest";
import {
  CINEMATIC_PRESETS,
  formatClock12,
  formatClock24,
  getTimePhase,
  normalizeMinutes,
  sampleTimeState,
} from "./timeOfDay";

describe("timeOfDay continuous simulation engine", () => {
  it("normalizes wrapping minutes and formats 24h and 12h clocks cleanly", () => {
    expect(normalizeMinutes(0)).toBe(0);
    expect(normalizeMinutes(1440)).toBe(0);
    expect(normalizeMinutes(-30)).toBe(1410);
    expect(normalizeMinutes(1500)).toBe(60);

    expect(formatClock24(0)).toBe("00:00");
    expect(formatClock24(17 * 60 + 42)).toBe("17:42");
    expect(formatClock24(23 * 60 + 59)).toBe("23:59");

    expect(formatClock12(0)).toEqual({ time: "12:00", period: "AM" });
    expect(formatClock12(12 * 60 + 5)).toEqual({ time: "12:05", period: "PM" });
    expect(formatClock12(17 * 60 + 42)).toEqual({ time: "5:42", period: "PM" });
  });

  it("classifies phases accurately across a full 24h cycle", () => {
    expect(getTimePhase(6 * 60 + 15).id).toBe("dawn");
    expect(getTimePhase(9 * 60).id).toBe("morning");
    expect(getTimePhase(12 * 60 + 30).id).toBe("noon");
    expect(getTimePhase(17 * 60 + 15).id).toBe("golden");
    expect(getTimePhase(17 * 60 + 52).id).toBe("sunset");
    expect(getTimePhase(18 * 60 + 35).id).toBe("blue-hour");
    expect(getTimePhase(22 * 60).id).toBe("night");
  });

  it("produces physically coherent sun arc, warm sunset horizon, and glowing night windows", () => {
    const noon = sampleTimeState(12 * 60 + 30);
    const sunset = sampleTimeState(17 * 60 + 52);
    const night = sampleTimeState(22 * 60);

    // Sun is high at noon, near horizon at sunset, below horizon at night
    expect(noon.sunElevationDeg).toBeGreaterThan(50);
    expect(noon.sunVisibility).toBe(1);
    expect(sunset.sunElevationDeg).toBeLessThan(15);
    expect(night.sunElevationDeg).toBeLessThan(-20);
    expect(night.sunVisibility).toBe(0);

    // Window lights turn off at noon, glow warmly at sunset, peak at night
    expect(noon.windowGlow).toBe(0);
    expect(sunset.windowGlow).toBeGreaterThan(0.35);
    expect(night.windowGlow).toBeGreaterThan(0.85);

    // Sunset horizon is warmer (more red than blue) than noon horizon
    expect(sunset.skyHorizon.r).toBeGreaterThan(sunset.skyHorizon.b + 0.3);
    expect(noon.skyZenith.b).toBeGreaterThan(noon.skyZenith.r);

    // All cinematic presets produce finite, valid states
    expect(CINEMATIC_PRESETS.length).toBeGreaterThanOrEqual(5);
    for (const p of CINEMATIC_PRESETS) {
      const s = sampleTimeState(p.minutes);
      expect(Number.isFinite(s.exposure)).toBe(true);
      expect(s.skyZenithHex).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});
