// Floating live city clock UI and continuous time-of-day simulation loop.
import type { Map as MaplibreMap } from "maplibre-gl";
import { applyBasemapTime } from "../map/bangkokBasemap";
import type { Stylized3DController } from "../map/stylized3d";
import {
  CINEMATIC_PRESETS,
  DEFAULT_SIM_MINUTES,
  currentLocalMinutes,
  formatClock12,
  formatClock24,
  normalizeMinutes,
  sampleTimeState,
  type TimeOfDayState,
  type TimePresetId,
} from "../map/timeOfDay";

const SPEED_STEPS = [1, 5, 20, 60] as const;
const BASE_SIM_MIN_PER_SEC = 0.85; // 1x glides smoothly (~1 sim minute every ~1.2s)

const PHASE_ICON: Record<TimeOfDayState["phase"]["icon"], string> = {
  sunrise: "🌅",
  sun: "☀️",
  sunset: "🌇",
  moon: "🌙",
};

function parseInitialTimeParam(): number {
  const param = new URLSearchParams(location.search).get("time");
  if (!param) return DEFAULT_SIM_MINUTES;
  const preset = CINEMATIC_PRESETS.find((p) => p.id === param.toLowerCase());
  if (preset) return preset.minutes;
  const match = /^(\d{1,2}):(\d{2})$/.exec(param.trim());
  if (match) {
    const h = Number(match[1]);
    const m = Number(match[2]);
    if (Number.isFinite(h) && Number.isFinite(m) && h >= 0 && h < 24 && m >= 0 && m < 60) {
      return h * 60 + m;
    }
  }
  return DEFAULT_SIM_MINUTES;
}

function basemapTimeOf(s: { phase: { id: string } }): "day" | "dusk" | "night" {
  const id = s.phase.id;
  if (id === "night" || id === "blue-hour") return "night";
  if (id === "golden" || id === "sunset" || id === "dawn") return "dusk";
  return "day";
}

export interface CityClockController {
  initOnMapLoad: () => TimeOfDayState;
  apply: (minutes: number, forceMapPaint?: boolean) => void;
  reapply: (forceMapPaint?: boolean) => void;
  startLoop: () => void;
}

export function createCityClock(opts: {
  map: MaplibreMap;
  stylized3D: Stylized3DController;
  isTest: boolean;
  isMapReady: () => boolean;
  isMotionActive: () => boolean;
}): CityClockController {
  const { map, stylized3D, isTest, isMapReady, isMotionActive } = opts;

  let simMinutes = DEFAULT_SIM_MINUTES;
  let simPlaying = !isTest;
  let simSpeedIdx = 0;
  let clockUse12h = false;
  let isScrubbingTime = false;
  let timeLoopStarted = false;
  let lastMapPaintUpdateMs = -Infinity;
  let lastBasemapPalette: string | null = null;
  let lastSkyUpdateMs = -Infinity;
  let lastRoadColorHex = "";
  let lastSidewalkColorHex = "";
  let lastSkyKey = "";
  let lastAppliedTimeMs = -Infinity;

  let clockDom: {
    card: HTMLElement | null;
    digits: HTMLElement | null;
    period: HTMLElement | null;
    phase: HTMLElement | null;
    icon: HTMLElement | null;
    liveText: HTMLElement | null;
    slider: HTMLInputElement | null;
    playBtn: HTMLElement | null;
    speedBtn: HTMLElement | null;
    presetBtns: HTMLButtonElement[];
  } | null = null;

  let lastClockDigits = "";
  let lastClockPeriod = "";
  let lastClockPhase = "";
  let lastClockIcon = "";
  let lastClockPaused: boolean | null = null;
  let lastClockNight: boolean | null = null;
  let lastClockSpeedIdx = -1;
  let lastClockSliderMin = -1;
  let lastClockPreset: TimePresetId | null | undefined = undefined;

  function getClockDom() {
    if (!clockDom) {
      clockDom = {
        card: document.getElementById("city-clock"),
        digits: document.getElementById("clock-digits"),
        period: document.getElementById("clock-period"),
        phase: document.getElementById("clock-phase"),
        icon: document.getElementById("clock-icon"),
        liveText: document.getElementById("clock-live-text"),
        slider: document.getElementById("time-slider") as HTMLInputElement | null,
        playBtn: document.getElementById("time-play"),
        speedBtn: document.getElementById("time-speed"),
        presetBtns: Array.from(document.querySelectorAll<HTMLButtonElement>("#city-clock button[data-preset]")),
      };
    }
    return clockDom;
  }

  function updateClockUI(state: TimeOfDayState) {
    const d = getClockDom();
    let digits: string;
    let period: string;
    if (clockUse12h) {
      const f = formatClock12(state.minutes);
      digits = f.time;
      period = f.period;
    } else {
      digits = formatClock24(state.minutes);
      period = "";
    }
    if (digits !== lastClockDigits) {
      lastClockDigits = digits;
      if (d.digits) d.digits.textContent = digits;
    }
    if (period !== lastClockPeriod) {
      lastClockPeriod = period;
      if (d.period) d.period.textContent = period;
    }
    const phaseStr = `${state.phase.label} · Simulated`;
    if (phaseStr !== lastClockPhase) {
      lastClockPhase = phaseStr;
      if (d.phase) d.phase.textContent = phaseStr;
    }
    const iconStr = PHASE_ICON[state.phase.icon];
    if (iconStr !== lastClockIcon) {
      lastClockIcon = iconStr;
      if (d.icon) d.icon.textContent = iconStr;
    }
    const paused = !simPlaying;
    if (paused !== lastClockPaused) {
      lastClockPaused = paused;
      if (d.card) d.card.classList.toggle("paused", paused);
      if (d.liveText) d.liveText.textContent = simPlaying ? "LIVE" : "PAUSED";
      if (d.playBtn) d.playBtn.textContent = simPlaying ? "Pause" : "Play";
    }
    const night = !state.phase.isDay;
    if (night !== lastClockNight) {
      lastClockNight = night;
      if (d.card) d.card.classList.toggle("night", night);
    }
    if (simSpeedIdx !== lastClockSpeedIdx) {
      lastClockSpeedIdx = simSpeedIdx;
      if (d.speedBtn) d.speedBtn.textContent = `${SPEED_STEPS[simSpeedIdx]}×`;
    }
    const sliderMin = Math.floor(state.minutes);
    if (d.slider && !isScrubbingTime && sliderMin !== lastClockSliderMin) {
      lastClockSliderMin = sliderMin;
      d.slider.value = String(sliderMin);
    }

    let activePreset: TimePresetId | null = null;
    for (const p of CINEMATIC_PRESETS) {
      const diff = Math.min(Math.abs(state.minutes - p.minutes), 1440 - Math.abs(state.minutes - p.minutes));
      if (diff <= 22) {
        activePreset = p.id;
        break;
      }
    }
    if (activePreset !== lastClockPreset) {
      lastClockPreset = activePreset;
      for (const btn of d.presetBtns) {
        btn.classList.toggle("on", btn.dataset.preset === activePreset);
      }
    }
  }

  function apply(nextMinutes: number, forceMapPaint = false) {
    simMinutes = normalizeMinutes(nextMinutes);
    const moving = isMotionActive();
    // During active camera motion / animations (Aerial, flyTo, pan, zoom, Tour), defer passive time-of-day
    // uniform & MapLibre paint updates until settled so every animation frame stays locked at 120+ FPS.
    if (!forceMapPaint && moving) return;
    const now = performance.now();
    if (!forceMapPaint && now - lastAppliedTimeMs < 50) return;
    lastAppliedTimeMs = now;

    const state = stylized3D.setTimeMinutes(simMinutes, forceMapPaint || !moving);
    updateClockUI(state);
    if (!isMapReady()) return;

    if (forceMapPaint || now - lastMapPaintUpdateMs >= 160) {
      lastMapPaintUpdateMs = now;
      const palette = basemapTimeOf(state);
      if (forceMapPaint || palette !== lastBasemapPalette) {
        lastBasemapPalette = palette;
        applyBasemapTime(map, palette);
      }
      if (forceMapPaint || state.roadColorHex !== lastRoadColorHex) {
        lastRoadColorHex = state.roadColorHex;
        map.setPaintProperty("site-roads", "line-color", state.roadColorHex);
      }
      if (forceMapPaint || state.sidewalkColorHex !== lastSidewalkColorHex) {
        lastSidewalkColorHex = state.sidewalkColorHex;
        map.setPaintProperty("site-roads-casing", "line-color", state.sidewalkColorHex);
      }
      if (forceMapPaint || now - lastSkyUpdateMs >= 1000) {
        lastSkyUpdateMs = now;
        const skyKey = `${state.mapSky["sky-color"]}|${state.mapSky["horizon-color"]}|${state.mapLight.color}|${state.mapLight.intensity.toFixed(2)}`;
        if (forceMapPaint || skyKey !== lastSkyKey) {
          lastSkyKey = skyKey;
          map.setSky(state.mapSky);
          map.setLight({ anchor: "map", ...state.mapLight });
        }
      }
    }
  }

  // Wire floating city clock DOM controls once on initialization.
  const timeSlider = document.getElementById("time-slider") as HTMLInputElement | null;
  if (timeSlider) {
    timeSlider.onpointerdown = () => { isScrubbingTime = true; };
    const endScrub = () => { isScrubbingTime = false; };
    timeSlider.onpointerup = endScrub;
    timeSlider.onpointercancel = endScrub;
    timeSlider.onblur = endScrub;
    timeSlider.onchange = endScrub;
    timeSlider.oninput = () => apply(Number(timeSlider.value), true);
  }
  const timePlay = document.getElementById("time-play");
  if (timePlay) {
    timePlay.onclick = () => {
      simPlaying = !simPlaying;
      apply(simMinutes, true);
    };
  }
  const timeSpeed = document.getElementById("time-speed");
  if (timeSpeed) {
    timeSpeed.onclick = () => {
      simSpeedIdx = (simSpeedIdx + 1) % SPEED_STEPS.length;
      if (!simPlaying) simPlaying = true;
      apply(simMinutes, false);
    };
  }
  const timeNow = document.getElementById("time-now");
  if (timeNow) {
    timeNow.onclick = () => apply(currentLocalMinutes(), true);
  }
  const formatToggle = document.getElementById("clock-format-toggle");
  if (formatToggle) {
    formatToggle.onclick = () => {
      clockUse12h = !clockUse12h;
      apply(simMinutes, false);
    };
  }
  document.querySelectorAll<HTMLButtonElement>("#city-clock button[data-preset]").forEach((btn) => {
    btn.onclick = () => {
      const preset = CINEMATIC_PRESETS.find((p) => p.id === btn.dataset.preset);
      if (preset) apply(preset.minutes, true);
    };
  });

  return {
    initOnMapLoad() {
      simMinutes = parseInitialTimeParam();
      return sampleTimeState(simMinutes);
    },
    apply,
    reapply(forceMapPaint = false) {
      apply(simMinutes, forceMapPaint);
    },
    startLoop() {
      if (timeLoopStarted || isTest) return;
      timeLoopStarted = true;
      let lastTs = performance.now();
      function tick(now: number) {
        const dtSec = Math.min(0.25, Math.max(0, (now - lastTs) / 1000));
        lastTs = now;
        if (simPlaying && dtSec > 0) {
          apply(simMinutes + dtSec * BASE_SIM_MIN_PER_SEC * SPEED_STEPS[simSpeedIdx], false);
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    },
  };
}
