// Studio sidebar panel renderer and event bindings.
import { RULES } from "../rules/table";
import { sideSetbackAt, type BuildingType, type EnvelopeResult, type RuleId } from "../envelope/envelope";
import type { Design } from "../designs/designs";
import { roadsFor, ROAD_WIDTH_RANGE_M, type Model } from "../state/model";

const RULE_IDS: RuleId[] = ["FAR", "HEIGHT_CAP", "ROAD_SETBACK", "SKY_PLANE", "SIDE_REAR_SETBACK"];
const RULE_LABEL: Record<RuleId, string> = {
  FAR: "Floor area ratio (FAR)",
  HEIGHT_CAP: "Height cap",
  ROAD_SETBACK: "Road setback (by width)",
  SKY_PLANE: "Sky plane (road side)",
  SIDE_REAR_SETBACK: "Side and rear setback",
};

const RULES_MD = "https://github.com/aayushhzz/massline/blob/main/sources/rules.md";
const RULE_SRC: Record<RuleId, { ids: string; short: string }> = {
  FAR: { ids: "P01", short: `${RULES.FAR_MAX}:1` },
  HEIGHT_CAP: { ids: "80m", short: `${RULES.HEIGHT_CAP_M}m` },
  ROAD_SETBACK: { ids: "F02–F05", short: "Road" },
  SKY_PLANE: { ids: "K01", short: `${RULES.SKY_PLANE_RATIO}×` },
  SIDE_REAR_SETBACK: { ids: "S01–S03", short: "Side" },
};

const fmt = (n: number, d = 0) => n.toLocaleString("en", { maximumFractionDigits: d, minimumFractionDigits: d });

export type DesignView = "envelope" | "A" | "B";

export interface PanelState {
  model: Model;
  envResult: EnvelopeResult | null;
  designs: Design[];
  buildingType: BuildingType;
  disabledRules: ReadonlySet<RuleId>;
  showDesign: DesignView;
  recomputeMs: number;
  siteStatus: string;
  canExportSite: boolean;
}

export interface PanelCallbacks {
  onToggleRule: (rule: RuleId, enabled: boolean) => void;
  onChangeBuildingType: (type: BuildingType) => void;
  onSelectDesign: (view: DesignView) => void;
  onScalePlot: (factor: number) => void;
  onSetMode: (mode: "draw" | "edit") => void;
  onLoadExample: () => void;
  onClear: () => void;
  onChangeRoadWidth: (edgeIndex: number, widthM: number) => void;
  onExportSite: () => void;
}

function designHtml(d: Design, isOpen: boolean): string {
  return `
  <div class="design ${d.pass ? "pass" : "fail"}">
    <div class="design-top">
      <span class="design-name">${d.id} · ${d.name}</span>
      <span class="verdict">${d.pass ? "PASS" : "FAIL"}</span>
    </div>
    <div class="design-metrics">${d.floors.length}F · ${fmt(d.heightM, 1)}m · ${fmt(d.gfaM2)} m² · FAR ${d.farUsed.toFixed(2)}</div>
    <details data-acc="design-${d.id}"${isOpen ? " open" : ""}>
      <summary><span>Checklist (${d.checklist.filter((c) => c.pass === true).length}/${d.checklist.filter((c) => c.pass !== null).length})</span><span>▾</span></summary>
      <ul class="checks">${d.checklist
        .map((c) => `<li class="${c.pass === null ? "skip" : c.pass ? "ok" : "bad"}"><strong>${c.rule}</strong> · ${c.pass === null ? "rule off" : c.pass ? "pass" : "FAIL"} (${c.actual})</li>`)
        .join("")}</ul>
    </details>
  </div>`;
}

function ruleRow(r: RuleId, disabledRules: ReadonlySet<RuleId>): string {
  const src = RULE_SRC[r];
  const cite = r === "HEIGHT_CAP"
    ? src.ids
    : `<a href="${RULES_MD}" target="_blank" rel="noopener">${src.ids}</a>`;
  return `<div class="rule-row">
    <label><input type="checkbox" data-rule="${r}" ${disabledRules.has(r) ? "" : "checked"}> ${RULE_LABEL[r]}</label>
    <span class="rule-meta">${src.short} · ${cite}</span>
  </div>`;
}

export function renderPanel(panel: HTMLElement, state: PanelState, cb: PanelCallbacks): void {
  const activeEl = document.activeElement as HTMLInputElement | null;
  const activeEdge = activeEl?.dataset?.edge;
  const activeSelStart = activeEl && activeEdge !== undefined ? activeEl.selectionStart : null;
  const activeSelEnd = activeEl && activeEdge !== undefined ? activeEl.selectionEnd : null;

  // Preserve open <details> accordions across live panel re-renders.
  const openDetails = new Set<string>();
  panel.querySelectorAll<HTMLDetailsElement>("details[data-acc]").forEach((el) => {
    if (el.open && el.dataset.acc) openDetails.add(el.dataset.acc);
  });

  const { model, envResult, designs, buildingType, disabledRules, showDesign, recomputeMs, siteStatus, canExportSite } = state;
  const v = model.valid;
  const plotLine = v
    ? `Plot ${fmt(v.areaM2)} m² · ${v.ring.length} corners`
    : "No plot · click map to draw";
  const err = model.error ? `<p class="err" role="alert">${model.error}</p>` : "";
  const roadList = v ? roadsFor(model) : [];
  const roadCard = roadList.length
    ? `<section class="card">
        <div class="card-head"><span class="card-title">Roads</span><span class="rule-meta">${roadList.map((r) => `Road ${fmt(r.widthM, 1)} m`).join(" · ")}</span></div>
        ${roadList
          .map((r) => `<label class="road-row"><span>Edge ${r.edgeIndex + 1}</span><span><input type="number" data-edge="${r.edgeIndex}" min="${ROAD_WIDTH_RANGE_M.min}" max="${ROAD_WIDTH_RANGE_M.max}" step="0.5" value="${r.widthM}"> m</span></label>`)
          .join("")}
      </section>`
    : "";

  const envCard = envResult && v
    ? `<section class="card">
        <div class="card-head"><span class="card-title">Envelope</span><span class="rule-meta">${fmt(recomputeMs, 1)} ms</span></div>
        <div class="kpis">
          <div class="kpi"><div class="kpi-l">Floors</div><div class="kpi-v">${envResult.floors.length}</div></div>
          <div class="kpi"><div class="kpi-l">Height</div><div class="kpi-v">${fmt(envResult.heightM, 1)} m</div></div>
          <div class="kpi"><div class="kpi-l">Max GFA</div><div class="kpi-v">${fmt(envResult.gfaM2)} m²</div></div>
          <div class="kpi"><div class="kpi-l">FAR</div><div class="kpi-v">${fmt(envResult.gfaM2 / v.areaM2, 2)} / ${RULES.FAR_MAX}</div></div>
        </div>
      </section>`
    : "";

  const designsCard = designs.length
    ? `<section class="card">
        <div class="card-head"><span class="card-title">Designs</span></div>
        <div class="seg-3">
          <button id="show-env" class="${showDesign === "envelope" ? "on" : ""}">Envelope</button>
          <button id="show-A" class="${showDesign === "A" ? "on" : ""}">Show A</button>
          <button id="show-B" class="${showDesign === "B" ? "on" : ""}">Show B</button>
        </div>
        ${designs.map((d) => designHtml(d, openDetails.has(`design-${d.id}`))).join("")}
      </section>`
    : "";

  const xformRow = v
    ? `<div class="xform-row">
        <span class="xform-label">Resize / drag plot</span>
        <span class="xform-btns">
          <button id="plot-smaller" title="Shrink plot 10%">−</button>
          <button id="plot-bigger" title="Enlarge plot 10%">+</button>
        </span>
      </div>`
    : "";

  panel.innerHTML = `
    <div class="brand">
      <span class="brand-title">Massline</span>
      <span class="zone-pill">Bangkok ย.9</span>
    </div>
    <section class="card">
      <div class="card-head"><span class="card-title">Plot</span></div>
      <div class="stat-line">${plotLine}</div>
      ${err}
      <div class="seg">
        <button id="mode-draw" class="${model.mode === "draw" ? "on" : ""}">Draw</button>
        <button id="mode-edit" class="${model.mode === "edit" ? "on" : ""}">Roads</button>
      </div>
      <div class="btn-row">
        <button id="example" class="${v ? "" : "primary"}" style="flex:1">Example plot</button>
        <button id="clear" ${model.draft.length ? "" : "disabled"}>Clear</button>
      </div>
      ${xformRow}
    </section>
    ${envCard}
    ${roadCard}
    ${designsCard}
    <section class="card">
      <div class="card-head"><span class="card-title">Rules</span></div>
      <select id="btype" aria-label="Building type">
        <option value="condo"${buildingType === "condo" ? " selected" : ""}>Condo</option>
        <option value="office"${buildingType === "office" ? " selected" : ""}>Office</option>
      </select>
      <div class="setback-pill">Ground side setback (${buildingType}) = ${fmt(sideSetbackAt(0, buildingType, RULES), 1)} m</div>
      <details data-acc="rules" ${openDetails.has("rules") ? "open" : ""}>
        <summary><span>Toggle rules (${RULE_IDS.length - disabledRules.size}/${RULE_IDS.length})</span><span>▾</span></summary>
        ${RULE_IDS.map((r) => ruleRow(r, disabledRules)).join("")}
      </details>
    </section>
    <div class="panel-foot">
      <span id="site-status-text">${siteStatus}</span>
      <button id="export-site" ${canExportSite ? "" : "disabled"}>Export</button>
    </div>`;

  const exportBtn = document.getElementById("export-site");
  if (exportBtn) exportBtn.onclick = () => cb.onExportSite();

  panel.querySelectorAll<HTMLInputElement>("input[data-rule]").forEach((input) => {
    input.onchange = () => cb.onToggleRule(input.dataset.rule as RuleId, input.checked);
  });

  (document.getElementById("btype") as HTMLSelectElement).onchange = (e) => {
    cb.onChangeBuildingType((e.target as HTMLSelectElement).value as BuildingType);
  };

  const showEnvBtn = document.getElementById("show-env");
  if (showEnvBtn) showEnvBtn.onclick = () => cb.onSelectDesign("envelope");
  const showABtn = document.getElementById("show-A");
  if (showABtn) showABtn.onclick = () => cb.onSelectDesign("A");
  const showBBtn = document.getElementById("show-B");
  if (showBBtn) showBBtn.onclick = () => cb.onSelectDesign("B");

  const smallerBtn = document.getElementById("plot-smaller");
  if (smallerBtn) smallerBtn.onclick = () => cb.onScalePlot(0.9);
  const biggerBtn = document.getElementById("plot-bigger");
  if (biggerBtn) biggerBtn.onclick = () => cb.onScalePlot(1.1);

  document.getElementById("mode-draw")!.onclick = () => cb.onSetMode("draw");
  document.getElementById("mode-edit")!.onclick = () => cb.onSetMode("edit");
  document.getElementById("example")!.onclick = () => cb.onLoadExample();
  document.getElementById("clear")!.onclick = () => cb.onClear();

  panel.querySelectorAll<HTMLInputElement>("input[data-edge]").forEach((input) => {
    input.oninput = () => {
      const idx = Number(input.dataset.edge);
      const w = Number(input.value);
      if (!Number.isFinite(w) || w < ROAD_WIDTH_RANGE_M.min || w > ROAD_WIDTH_RANGE_M.max) return;
      cb.onChangeRoadWidth(idx, w);
    };
    input.onchange = () => {
      const idx = Number(input.dataset.edge);
      const w = Number(input.value);
      cb.onChangeRoadWidth(idx, w);
    };
  });

  if (activeEdge !== undefined) {
    const restored = panel.querySelector<HTMLInputElement>(`input[data-edge="${activeEdge}"]`);
    if (restored) {
      restored.focus();
      if (activeSelStart !== null && activeSelEnd !== null) {
        try {
          restored.setSelectionRange(activeSelStart, activeSelEnd);
        } catch {
          // number inputs may not support setSelectionRange in all browsers
        }
      }
    }
  }
}
