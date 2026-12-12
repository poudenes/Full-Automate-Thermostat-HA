/*
 * Full Automate Thermostat card
 *
 * Shows the whole process of the auto_thermostat integration:
 *   - current state and the next planned action
 *   - a 24h timeline: history (left of "now") and model prediction (right)
 *   - what the model has learned so far
 *
 * Plain web component, no build step and no external dependencies.
 */

(() => {
const CARD_VERSION = "0.6.0";

const I18N = {
  en: {
    title: "Smart heating",
    inside: "Inside",
    outside: "Outside",
    target: "Target",
    thermostat: "Thermostat",
    status: {
      shadow: "Shadow mode",
      learning: "Learning",
      active: "Active",
      manual_override: "Manual override",
      thermostat_not_heating: "Thermostat off",
      waiting_for_sensors: "Waiting for sensors",
    },
    reason: {
      eco: "Eco",
      preheat: "Preheating",
      comfort: "Comfort",
      optimal_stop: "Coasting",
    },
    next: {
      preheat_at: "Preheat starts at {t} ({in}), comfort {c} at {at}",
      preheating: "Preheating now, {c} at {at}",
      stop_at: "Heating stops early at {t}, comfort until {at}",
      comfort_until: "Comfort {c} until {at}",
      coasting: "Heating off, the house coasts until {at}",
      eco: "Eco {e}, no comfort period planned",
      unreachable: "Comfort {c} is not reachable at this outdoor temperature",
    },
    shadow_note: "Shadow mode: the thermostat is not controlled",
    active_control: "Active control",
    chart: {
      inside: "Inside",
      predicted: "Predicted",
      outside: "Outside",
      setpoint: "Thermostat setpoint",
      target: "Controller target",
      heating: "Heating",
      planned: "Planned preheat",
      comfort: "Comfort",
      now: "now",
      stop: "stop",
      start: "start",
    },
    learning: "What the model learned",
    confidence: "Confidence",
    cooling_samples: "Cooling samples",
    heating_samples: "Heating samples",
    k: "Heat loss",
    h: "Heating power",
    g: "Free heat (day)",
    half_life: "Half-life of cooling",
    equilibrium: "Max reachable now",
    heat_up: "Heat-up to comfort now",
    in: "in {d}",
    h_unit: "h",
    min_unit: "min",
    no_entity: "No Full Automate Thermostat status entity found.",
    sun: {
      title: "Sun on the windows",
      on_windows: "Sun on the windows",
      heat_now: "Sun heat now",
      heat_full: "Sun heat at full sun",
      light: "Light inside",
      leaves: "Sun leaves the windows",
      sunny: "Sun is shining in",
      not_sunny: "No sun inside",
      skyline: "Learned skyline",
      prior: "Estimate (not learned yet)",
      path: "Sun path today",
      dirs: ["N", "NE", "E", "SE", "S", "SW", "W", "NW"],
    },
  },
  nl: {
    title: "Slim stoken",
    inside: "Binnen",
    outside: "Buiten",
    target: "Doel",
    thermostat: "Thermostaat",
    status: {
      shadow: "Schaduwmodus",
      learning: "Leert nog",
      active: "Actief",
      manual_override: "Handmatig aangepast",
      thermostat_not_heating: "Thermostaat uit",
      waiting_for_sensors: "Wacht op sensoren",
    },
    reason: {
      eco: "Eco",
      preheat: "Voorverwarmen",
      comfort: "Comfort",
      optimal_stop: "Uitlopen",
    },
    next: {
      preheat_at: "Voorverwarmen start om {t} ({in}), comfort {c} om {at}",
      preheating: "Nu aan het voorverwarmen, {c} om {at}",
      stop_at: "Stookt niet meer na {t}, comfort tot {at}",
      comfort_until: "Comfort {c} tot {at}",
      coasting: "Ketel uit, het huis loopt uit tot {at}",
      eco: "Eco {e}, geen comfortperiode gepland",
      unreachable: "Comfort {c} is bij deze buitentemperatuur niet haalbaar",
    },
    shadow_note: "Schaduwmodus: de thermostaat wordt niet aangestuurd",
    active_control: "Actief sturen",
    chart: {
      inside: "Binnen",
      predicted: "Voorspeld",
      outside: "Buiten",
      setpoint: "Setpoint thermostaat",
      target: "Doel van de regeling",
      heating: "Stoken",
      planned: "Gepland voorverwarmen",
      comfort: "Comfort",
      now: "nu",
      stop: "stop",
      start: "start",
    },
    learning: "Wat het model geleerd heeft",
    confidence: "Zekerheid",
    cooling_samples: "Afkoelmonsters",
    heating_samples: "Opwarmmonsters",
    k: "Warmteverlies",
    h: "Verwarmingsvermogen",
    g: "Gratis warmte (dag)",
    half_life: "Halfwaardetijd afkoelen",
    equilibrium: "Max haalbaar nu",
    heat_up: "Opwarmen naar comfort nu",
    in: "over {d}",
    h_unit: "u",
    min_unit: "min",
    no_entity: "Geen Full Automate Thermostat status-entiteit gevonden.",
    sun: {
      title: "Zon op de ramen",
      on_windows: "Zon op de ramen",
      heat_now: "Zonnewarmte nu",
      heat_full: "Zonnewarmte bij volle zon",
      light: "Licht binnen",
      leaves: "Zon weg van de ramen",
      sunny: "Zon schijnt binnen",
      not_sunny: "Geen zon binnen",
      skyline: "Geleerde skyline",
      prior: "Schatting (nog niet geleerd)",
      path: "Zonnebaan vandaag",
      dirs: ["N", "NO", "O", "ZO", "Z", "ZW", "W", "NW"],
    },
  },
};

const FORM_LABELS = {
  labels: {
    entity: "Status sensor (optional)",
    switch: "Active control switch (optional)",
    title: "Title",
    hours_past: "Hours of history",
    hours_future: "Hours of prediction",
    show_header: "Header",
    show_chart: "Timeline",
    show_learning: "Learning",
    show_sun: "Sun",
    line_settings: "Line settings",
    inside_color: "Inside colour", inside_line: "Inside line",
    predicted_color: "Predicted colour", predicted_line: "Predicted line",
    outside_color: "Outside colour", outside_line: "Outside line",
    thermostat_setpoint_color: "Thermostat setpoint colour", thermostat_setpoint_line: "Thermostat setpoint line",
    controlled_target_color: "Controller target colour", controlled_target_line: "Controller target line",
    heating_color: "Heating colour", heating_line: "Heating line",
    planned_preheat_color: "Planned preheat colour", planned_preheat_line: "Planned preheat line",
    comfort_color: "Comfort colour", comfort_line: "Comfort line",
  },
  styles: { solid: "Solid", dotted: "Dotted", dashed: "Dashed", dashdot: "Dash-dot", none: "Hidden" },
};

const HISTORY_REFRESH_MS = 5 * 60 * 1000;

/* chart series that can be styled with line_settings */
const SERIES = {
  inside: { color: "#29b6f6", width: 3 },
  predicted: { color: null, width: 2.6 }, // null: same as inside
  outside: { color: "#8fa3ad", width: 2.2 },
  thermostat_setpoint: { color: "#ffb300", width: 2.2 },
  controlled_target: { color: "#d946ef", width: 2.2 },
  heating: { color: "#ff6e40", width: 7 },
  planned_preheat: { color: "#ff6e40", width: 7 },
  comfort: { color: "#4caf50", width: 1.4 },
};
const LINE_STYLES = ["solid", "dotted", "dashed", "dashdot", "none"];
// accepted spellings, English and Dutch
const LINE_ALIASES = {
  solid: "solid", line: "solid", lijn: "solid",
  dotted: "dotted", dot: "dotted", dots: "dotted", punt: "dotted", stippel: "dotted",
  dashed: "dashed", dash: "dashed", stip: "dashed", streep: "dashed",
  dashdot: "dashdot", "dash dot": "dashdot", "dash-dot": "dashdot", "stip dot": "dashdot",
  "streep punt": "dashdot", "streep-punt": "dashdot",
  none: "none", hidden: "none", hide: "none", off: "none", geen: "none",
};

function parseColor(value) {
  if (Array.isArray(value) && value.length >= 3) return `rgb(${value[0]}, ${value[1]}, ${value[2]})`;
  if (typeof value !== "string" || !value.trim()) return null;
  const v = value.trim();
  if (window.CSS && CSS.supports && !CSS.supports("color", v)) return null;
  return v;
}

function parseLine(value) {
  if (typeof value !== "string") return "solid";
  return LINE_ALIASES[value.trim().toLowerCase().replace(/_/g, " ")] || "solid";
}

/* stroke-dasharray and line cap for a line style at a stroke width */
function dash(style, w) {
  switch (style) {
    case "dotted":
      return { da: `0.01 ${(w * 2.2).toFixed(1)}`, cap: "round" };
    case "dashed":
      return { da: `${(w * 3.5).toFixed(1)} ${(w * 2.4).toFixed(1)}`, cap: "butt" };
    case "dashdot":
      return { da: `${(w * 3.5).toFixed(1)} ${(w * 2).toFixed(1)} 0.01 ${(w * 2).toFixed(1)}`, cap: "round" };
    default:
      return null;
  }
}
const HOUR = 3600 * 1000;

function fmt(template, values) {
  return template.replace(/\{(\w+)\}/g, (_, key) => (key in values ? values[key] : ""));
}

function num(value) {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

function toMs(value) {
  if (value === null || value === undefined || value === "") return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

/* Build a step series [{t, v}] from compressed history rows. */
function seriesFrom(rows, pick) {
  const out = [];
  for (const row of rows || []) {
    const t = (row.lu ?? row.lc) * 1000;
    const v = pick(row);
    if (Number.isFinite(t)) out.push({ t, v });
  }
  return out;
}

/* Turn a step series of booleans into [start, end] intervals. */
function intervals(series, isOn, end) {
  const out = [];
  let start = null;
  for (const p of series) {
    if (isOn(p.v) && start === null) start = p.t;
    if (!isOn(p.v) && start !== null) {
      out.push([start, p.t]);
      start = null;
    }
  }
  if (start !== null) out.push([start, end]);
  return out;
}

function valueAt(series, t) {
  let v = null;
  for (const p of series) {
    if (p.t > t) break;
    v = p.v;
  }
  return v;
}

class AutoThermostatCard extends HTMLElement {
  static getStubConfig() {
    return {};
  }

  static getConfigForm() {
    const colour = (key) => ({ name: `${key}_color`, selector: { color_rgb: {} } });
    const style = (key) => ({
      name: `${key}_line`,
      selector: {
        select: {
          mode: "dropdown",
          options: LINE_STYLES.map((v) => ({ value: v, label: FORM_LABELS.styles[v] })),
        },
      },
    });
    return {
      schema: [
        { name: "entity", selector: { entity: { domain: "sensor", integration: "auto_thermostat" } } },
        { name: "switch", selector: { entity: { domain: "switch", integration: "auto_thermostat" } } },
        { name: "title", selector: { text: {} } },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "hours_past", selector: { number: { min: 1, max: 72, mode: "box", unit_of_measurement: "h" } } },
            { name: "hours_future", selector: { number: { min: 1, max: 48, mode: "box", unit_of_measurement: "h" } } },
          ],
        },
        {
          type: "grid",
          name: "",
          schema: [
            { name: "show_header", selector: { boolean: {} } },
            { name: "show_chart", selector: { boolean: {} } },
            { name: "show_learning", selector: { boolean: {} } },
            { name: "show_sun", selector: { boolean: {} } },
          ],
        },
        {
          type: "expandable",
          name: "line_settings",
          title: "Line settings",
          icon: "mdi:chart-line",
          schema: Object.keys(SERIES).map((key) => ({
            type: "grid",
            name: "",
            schema: [colour(key), style(key)],
          })),
        },
      ],
      computeLabel: (schema) => FORM_LABELS.labels[schema.name] || schema.name,
    };
  }

  setConfig(config) {
    this._config = {
      hours_past: 12,
      hours_future: 12,
      show_header: true,
      show_chart: true,
      show_learning: true,
      show_sun: true,
      ...(config || {}),
    };
    this._history = null;
    this._historyFetched = 0;
    this._styles = this._lineSettings(this._config.line_settings);
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._renderSkeleton();
    this._applyColours();
  }

  /* resolve line_settings into {series: {color, line}} */
  _lineSettings(settings) {
    const cfg = settings && typeof settings === "object" ? settings : {};
    const out = {};
    for (const [key, def] of Object.entries(SERIES)) {
      out[key] = {
        color: parseColor(cfg[`${key}_color`]) || def.color,
        line: parseLine(cfg[`${key}_line`]),
        width: def.width,
      };
    }
    if (!out.predicted.color) out.predicted.color = out.inside.color;
    return out;
  }

  _applyColours() {
    const st = this._styles;
    const set = (name, value) => this.style.setProperty(name, value);
    set("--at-inside", st.inside.color);
    set("--at-outside", st.outside.color);
    set("--at-setpoint", st.thermostat_setpoint.color);
    set("--at-target", st.controlled_target.color);
    set("--c-predicted", st.predicted.color);
    set("--c-heating", st.heating.color);
    set("--c-planned", st.planned_preheat.color);
    set("--c-comfort", st.comfort.color);
  }

  /* svg attributes for a series' line style */
  _strokeAttrs(key) {
    const st = this._styles[key];
    const d = dash(st.line, st.width);
    return d ? ` stroke-dasharray="${d.da}" stroke-linecap="${d.cap}"` : "";
  }

  _visible(key) {
    return this._styles[key].line !== "none";
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    this._t = I18N[(hass.language || "en").slice(0, 2)] || I18N.en;
    if (!this._entityId) this._discover();
    const st = this._entityId ? hass.states[this._entityId] : null;
    const sw = this._switchId ? hass.states[this._switchId] : null;
    const key = st ? `${st.last_updated}|${sw ? sw.state : ""}` : "none";
    if (key !== this._lastKey || first) {
      this._lastKey = key;
      this._update();
    }
    if (st && Date.now() - this._historyFetched > HISTORY_REFRESH_MS) {
      this._fetchHistory();
    }
  }

  getCardSize() {
    return (
      (this._config.show_header ? 3 : 0) +
      (this._config.show_chart ? 5 : 0) +
      (this._config.show_learning ? 4 : 0) +
      (this._config.show_sun ? 4 : 0)
    );
  }

  /* ------------------------------------------------------------ discovery */
  _discover() {
    const hass = this._hass;
    if (this._config.entity) {
      this._entityId = this._config.entity;
    } else {
      const reg = Object.values(hass.entities || {});
      const found = reg.find(
        (e) => e.platform === "auto_thermostat" && e.translation_key === "status"
      );
      if (found) this._entityId = found.entity_id;
      if (!this._entityId) {
        this._entityId = Object.keys(hass.states).find(
          (id) =>
            id.startsWith("sensor.") &&
            hass.states[id].attributes.cooling_samples_target !== undefined
        );
      }
    }
    if (!this._entityId) return;
    if (this._config.switch) {
      this._switchId = this._config.switch;
      return;
    }
    const regs = hass.entities || {};
    const deviceId = regs[this._entityId]?.device_id;
    const sw = Object.values(regs).find(
      (e) =>
        e.platform === "auto_thermostat" &&
        e.translation_key === "active_control" &&
        (!deviceId || e.device_id === deviceId)
    );
    this._switchId = sw ? sw.entity_id : null;
  }

  /* -------------------------------------------------------------- history */
  async _fetchHistory() {
    this._historyFetched = Date.now();
    const a = this._hass.states[this._entityId].attributes;
    const start = new Date(Date.now() - this._config.hours_past * HOUR).toISOString();
    const end = new Date().toISOString();
    const plain = [a.inside_sensor, a.outside_sensor, a.heating_sensor, a.schedule_entity]
      .filter(Boolean);
    const targetId = this._findTargetEntity();
    if (targetId) plain.push(targetId);
    try {
      const [h1, h2] = await Promise.all([
        this._hass.callWS({
          type: "history/history_during_period",
          start_time: start,
          end_time: end,
          entity_ids: plain,
          minimal_response: true,
          no_attributes: true,
          significant_changes_only: false,
        }),
        a.climate_entity
          ? this._hass.callWS({
              type: "history/history_during_period",
              start_time: start,
              end_time: end,
              entity_ids: [a.climate_entity],
              minimal_response: false,
              no_attributes: false,
              significant_changes_only: false,
            })
          : Promise.resolve({}),
      ]);
      const now = Date.now();
      const numeric = (r) => num(r.s);
      this._history = {
        inside: seriesFrom(h1[a.inside_sensor], numeric).filter((p) => p.v !== null),
        outside: seriesFrom(h1[a.outside_sensor], numeric).filter((p) => p.v !== null),
        heating: intervals(
          seriesFrom(h1[a.heating_sensor], numeric),
          (v) => v !== null && v > 0,
          now
        ),
        comfort: intervals(
          seriesFrom(h1[a.schedule_entity], (r) => r.s),
          (v) => v === "on",
          now
        ),
        target: targetId
          ? seriesFrom(h1[targetId], numeric).filter((p) => p.v !== null)
          : [],
        setpoint: seriesFrom(h2[a.climate_entity], (r) =>
          r.a ? num(r.a.temperature) : null
        ),
      };
      // carry the last known setpoint forward over rows without attributes
      let last = null;
      for (const p of this._history.setpoint) {
        if (p.v === null) p.v = last;
        last = p.v;
      }
      this._history.setpoint = this._history.setpoint.filter((p) => p.v !== null);
    } catch (err) {
      // history is optional; the card still works without it
      console.warn("auto-thermostat-card: history unavailable", err);
      this._history = this._history || null;
    }
    this._update();
  }

  _findTargetEntity() {
    const regs = this._hass.entities || {};
    const deviceId = regs[this._entityId]?.device_id;
    const e = Object.values(regs).find(
      (r) =>
        r.platform === "auto_thermostat" &&
        r.translation_key === "target_setpoint" &&
        (!deviceId || r.device_id === deviceId)
    );
    return e ? e.entity_id : null;
  }

  /* ------------------------------------------------------------ prediction */
  _predict(a, now, horizonEnd) {
    const k = num(a.k);
    const h = num(a.h);
    let t = num(a.t_in);
    const tOut = num(a.t_out);
    if (k === null || h === null || t === null || tOut === null) return [];
    const comfort = num(a.comfort_temp);
    const eco = num(a.eco_temp);
    const next = toMs(a.next_change);
    const preheat = toMs(a.preheat_start);
    const stop = toMs(a.stop_at);
    const g = num(a.g) || 0;
    const dayStart = num(a.day_start_hour) ?? 8;
    const dayEnd = num(a.day_end_hour) ?? 22;
    // free heat (people, appliances) only during the day; the sun only
    // while it shines now, for at most two hours, along today's sun path
    const s = num(a.s) || 0;
    const path = Array.isArray(a.sun_path) ? a.sun_path : [];
    const sunAt = (ms) => {
      if (!a.sunny || !s || !path.length || ms - now > 2 * HOUR) return 0;
      // the path has one point per 15 minutes while the sun is up
      return this._sunPointAt(path, ms, now, a);
    };
    const gainAt = (ms) => {
      const hour = new Date(ms).getHours();
      return (hour >= dayStart && hour < dayEnd ? g : 0) + s * sunAt(ms);
    };
    const stepH = 5 / 60;
    const points = [{ t: now, v: t }];
    for (let ms = now + stepH * HOUR; ms <= horizonEnd; ms += stepH * HOUR) {
      let target;
      if (a.in_comfort) {
        if (next !== null && ms >= next) target = eco;
        else if (stop !== null && ms >= stop) target = eco;
        else target = comfort;
      } else if (preheat !== null && ms >= preheat) target = comfort;
      else if (next !== null && ms >= next) target = comfort;
      else target = eco;
      const loss = -k * (t - tOut) + gainAt(ms);
      if (t < target - 0.05) {
        t = Math.min(t + (loss + h) * stepH, target);
      } else if (t > target + 0.05) {
        t = Math.max(t + loss * stepH, target);
      } else {
        t = target;
      }
      points.push({ t: ms, v: t });
    }
    return points;
  }

  /* Potential sun on the windows at a moment, from today's sun path. The path
     only lists points while the sun is up, so find the point closest in
     azimuth to where the sun will be (it moves ~15° per hour). */
  _sunPointAt(path, ms, now, a) {
    const az0 = num(a.sun_azimuth);
    if (az0 === null) return 0;
    const az = az0 + ((ms - now) / HOUR) * 15;
    let best = null;
    for (const p of path) {
      if (best === null || Math.abs(p[0] - az) < Math.abs(best[0] - az)) best = p;
    }
    return best && Math.abs(best[0] - az) < 6 ? best[2] : 0;
  }

  /* -------------------------------------------------------------- render */
  _renderSkeleton() {
    this.shadowRoot.innerHTML = `
      <style>${STYLE}</style>
      <ha-card>
        <div class="wrap"></div>
      </ha-card>`;
    this._wrap = this.shadowRoot.querySelector(".wrap");
    if (this._resizeObserver) this._resizeObserver.disconnect();
    this._resizeObserver = new ResizeObserver((entries) => {
      const width = entries[0].contentRect.width;
      if (Math.abs(width - (this._width || 0)) > 4) {
        this._width = width;
        this._update();
      }
    });
    this._resizeObserver.observe(this._wrap);
  }

  _update() {
    if (!this._wrap || !this._hass) return;
    const T = this._t;
    const st = this._entityId ? this._hass.states[this._entityId] : null;
    if (!st) {
      this._wrap.innerHTML = `<div class="empty">${T.no_entity}</div>`;
      return;
    }
    const a = st.attributes;
    const parts = [];
    if (this._config.show_header) parts.push(this._header(st, a));
    if (this._config.show_chart) parts.push(this._chart(a));
    if (this._config.show_learning) parts.push(this._learning(a));
    if (this._config.show_sun && a.sun_enabled) parts.push(this._sun(a));
    this._wrap.innerHTML = parts.join("");
    const toggle = this._wrap.querySelector(".toggle");
    if (toggle) {
      toggle.addEventListener("click", () =>
        this._hass.callService("switch", "toggle", { entity_id: this._switchId })
      );
    }
    this._bindTooltip(a);
  }

  _time(ms) {
    return new Date(ms).toLocaleTimeString(this._hass.locale?.language || this._hass.language, {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  _duration(ms) {
    const T = this._t;
    const mins = Math.max(0, Math.round(ms / 60000));
    if (mins < 60) return `${mins} ${T.min_unit}`;
    const hh = Math.floor(mins / 60);
    const mm = mins % 60;
    return mm ? `${hh} ${T.h_unit} ${mm} ${T.min_unit}` : `${hh} ${T.h_unit}`;
  }

  _temp(v, digits = 1) {
    const n = num(v);
    return n === null ? "–" : `${n.toFixed(digits)}°`;
  }

  _nextAction(a) {
    const T = this._t.next;
    const now = Date.now();
    const next = toMs(a.next_change);
    const preheat = toMs(a.preheat_start);
    const stop = toMs(a.stop_at);
    const c = this._temp(a.comfort_temp);
    const e = this._temp(a.eco_temp);
    const at = next !== null ? this._time(next) : "–";
    switch (a.reason) {
      case "preheat":
        return { icon: "mdi:fire", text: fmt(T.preheating, { c, at }), tone: "heat" };
      case "optimal_stop":
        return { icon: "mdi:sine-wave", text: fmt(T.coasting, { at }), tone: "coast" };
      case "comfort":
        if (stop !== null && next !== null && stop < next - 60000) {
          return {
            icon: "mdi:timer-sand",
            text: fmt(T.stop_at, { t: this._time(stop), at }),
            tone: "comfort",
          };
        }
        return { icon: "mdi:sofa", text: fmt(T.comfort_until, { c, at }), tone: "comfort" };
      default:
        if (next === null) return { icon: "mdi:leaf", text: fmt(T.eco, { e }), tone: "eco" };
        if (preheat === null)
          return { icon: "mdi:alert", text: fmt(T.unreachable, { c }), tone: "warn" };
        return {
          icon: "mdi:clock-start",
          text: fmt(T.preheat_at, {
            t: this._time(preheat),
            in: fmt(this._t.in, { d: this._duration(preheat - now) }),
            c,
            at,
          }),
          tone: "eco",
        };
    }
  }

  _header(st, a) {
    const T = this._t;
    const sw = this._switchId ? this._hass.states[this._switchId] : null;
    const active = sw ? sw.state === "on" : !!a.active;
    const climate = a.climate_entity ? this._hass.states[a.climate_entity] : null;
    const setpoint = climate ? climate.attributes.temperature : null;
    const heating = climate && climate.attributes.hvac_action === "heating";
    const status = st.state;
    const next = this._nextAction(a);
    const title = this._config.title || T.title;
    return `
      <div class="header">
        <div class="title-row">
          <div class="title">${title}</div>
          <div class="chips">
            <span class="chip status-${status}">${T.status[status] || status}</span>
            <span class="chip reason reason-${a.reason}">${T.reason[a.reason] || a.reason || "–"}</span>
          </div>
        </div>
        <div class="tiles">
          ${this._tile("mdi:home-thermometer", T.inside, this._temp(a.t_in), "inside")}
          ${this._tile("mdi:weather-partly-cloudy", T.outside, this._temp(a.t_out), "outside")}
          ${this._tile("mdi:target", T.target, this._temp(a.target_setpoint), "target")}
          ${this._tile(
            heating ? "mdi:fire" : "mdi:thermostat",
            T.thermostat,
            this._temp(setpoint),
            heating ? "heating" : "thermostat"
          )}
        </div>
        <div class="next tone-${next.tone}">
          <ha-icon icon="${next.icon}"></ha-icon>
          <span>${next.text}</span>
        </div>
        ${
          this._switchId
            ? `<div class="control">
                 <span class="note">${active ? "" : T.shadow_note}</span>
                 <button class="toggle ${active ? "on" : ""}" title="${T.active_control}">
                   <span class="knob"></span><span class="label">${T.active_control}</span>
                 </button>
               </div>`
            : ""
        }
      </div>`;
  }

  _tile(icon, label, value, cls) {
    return `
      <div class="tile ${cls}">
        <ha-icon icon="${icon}"></ha-icon>
        <div class="tile-value">${value}</div>
        <div class="tile-label">${label}</div>
      </div>`;
  }

  /* ---------------------------------------------------------------- chart */
  _chart(a) {
    const T = this._t.chart;
    const now = Date.now();
    const t0 = now - this._config.hours_past * HOUR;
    const t1 = now + this._config.hours_future * HOUR;
    const W = Math.max(Math.round(this._width || 600), 280);
    const H = W < 460 ? 210 : 250;
    const pad = { l: 38, r: 12, t: 14, b: 46 };
    const hist = this._history || {
      inside: [], outside: [], heating: [], comfort: [], setpoint: [], target: [],
    };
    const prediction = this._predict(a, now, t1);

    // future comfort band, as far as the schedule tells us
    const next = toMs(a.next_change);
    const futureComfort = [];
    if (a.in_comfort) futureComfort.push([now, next ?? t1]);
    else if (next !== null) futureComfort.push([next, t1]);
    const preheat = toMs(a.preheat_start);
    const planned = !a.in_comfort && preheat !== null && next !== null && preheat < next
      ? [Math.max(preheat, now), next]
      : null;
    const stop = toMs(a.stop_at);

    const values = [
      ...hist.inside.map((p) => p.v),
      ...hist.outside.map((p) => p.v),
      ...hist.setpoint.map((p) => p.v),
      ...hist.target.map((p) => p.v),
      ...prediction.map((p) => p.v),
      num(a.t_out),
      num(a.comfort_temp),
      num(a.eco_temp),
    ].filter((v) => v !== null && Number.isFinite(v));
    let lo = Math.floor(Math.min(...values) - 1);
    let hi = Math.ceil(Math.max(...values) + 1);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      lo = 0;
      hi = 25;
    }
    const x = (t) => pad.l + ((t - t0) / (t1 - t0)) * (W - pad.l - pad.r);
    const plotBottom = H - pad.b;
    const y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * (plotBottom - pad.t);
    const clampT = (t) => Math.min(Math.max(t, t0), t1);

    const band = ([s, e], cls) => {
      const xs = x(clampT(s));
      const xe = x(clampT(e));
      return xe > xs
        ? `<rect class="${cls}" x="${xs}" y="${pad.t}" width="${xe - xs}" height="${plotBottom - pad.t}"/>`
        : "";
    };
    // a timeline row under the chart, drawn as a thick line so it can be dotted or dashed
    const strip = ([s, e], cls, row, key) => {
      const xs = x(clampT(s));
      const xe = x(clampT(e));
      const yMid = plotBottom + 9.5 + row * 10;
      if (!(xe > xs) || !this._visible(key)) return "";
      const d = dash(this._styles[key].line, 7);
      const width = d ? xe - xs : Math.max(xe - xs, 1.5);
      return `<line class="${cls}" x1="${xs}" x2="${xs + width}" y1="${yMid}" y2="${yMid}"${
        d ? ` stroke-dasharray="${d.da}" stroke-linecap="${d.cap}"` : ""}/>`;
    };
    const line = (pts, cls, step = false, key = null) => {
      if (key && !this._visible(key)) return "";
      const vis = pts.filter((p) => p.t >= t0 - HOUR && p.t <= t1);
      if (vis.length < 1) return "";
      let d = "";
      vis.forEach((p, i) => {
        const px = x(clampT(p.t));
        const py = y(p.v);
        if (i === 0) d += `M${px},${py}`;
        else if (step) d += `H${px}V${py}`;
        else d += `L${px},${py}`;
      });
      return `<path class="${cls}" d="${d}"${key ? this._strokeAttrs(key) : ""}/>`;
    };
    const area = (pts, cls) => {
      if (pts.length < 2) return "";
      let d = `M${x(pts[0].t)},${plotBottom}`;
      for (const p of pts) d += `L${x(clampT(p.t))},${y(p.v)}`;
      d += `L${x(clampT(pts[pts.length - 1].t))},${plotBottom}Z`;
      return `<path class="${cls}" d="${d}"/>`;
    };
    const extendToNow = (pts) =>
      pts.length ? [...pts, { t: now, v: pts[pts.length - 1].v }] : pts;

    // grid
    let grid = "";
    const stepV = hi - lo > 12 ? 4 : 2;
    for (let v = Math.ceil(lo / stepV) * stepV; v <= hi; v += stepV) {
      grid += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/>
               <text class="axis" x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end">${v}°</text>`;
    }
    // roughly one label per 90 px
    const span = (t1 - t0) / HOUR;
    const tickH = [1, 2, 3, 4, 6, 12].find((n) => (span / n) * 90 <= W) || 24;
    const offset = new Date().getTimezoneOffset() * 60000;
    const firstTick = Math.ceil((t0 - offset) / (tickH * HOUR)) * tickH * HOUR + offset;
    for (let t = firstTick; t <= t1; t += tickH * HOUR) {
      grid += `<line class="grid v" x1="${x(t)}" x2="${x(t)}" y1="${pad.t}" y2="${plotBottom}"/>
               <text class="axis" x="${x(t)}" y="${H - 6}" text-anchor="middle">${this._time(t)}</text>`;
    }

    const showComfort = this._visible("comfort");
    const comfortBands = showComfort
      ? [...hist.comfort, ...futureComfort].map((iv) => band(iv, "comfort")).join("")
      : "";
    const heatStrips = hist.heating.map((iv) => strip(iv, "heat", 0, "heating")).join("");
    const plannedStrip = planned ? strip(planned, "planned", 0, "planned_preheat") : "";
    const comfortStrips = [...hist.comfort, ...futureComfort]
      .map((iv) => strip(iv, "comfort-strip", 1, "comfort"))
      .join("");

    const comfortLine = showComfort && num(a.comfort_temp) !== null
      ? `<line class="ref" x1="${pad.l}" x2="${W - pad.r}" y1="${y(num(a.comfort_temp))}" y2="${y(num(a.comfort_temp))}"${this._strokeAttrs("comfort")}/>`
      : "";

    // the future gets a soft tint instead of a vertical "now" line
    const future = `<rect class="future" x="${x(now)}" y="${pad.t}" width="${W - pad.r - x(now)}" height="${plotBottom - pad.t}"/>`;
    const pill = (px, label, cls) => {
      const w = label.length * 6.6 + 14;
      const left = Math.min(Math.max(px - w / 2, pad.l), W - pad.r - w);
      return `<g class="pill ${cls}"><rect x="${left}" y="${pad.t - 13}" width="${w}" height="17" rx="8.5"/>
              <text x="${left + w / 2}" y="${pad.t - 1}" text-anchor="middle">${label}</text></g>`;
    };
    // a labelled dot on the predicted curve
    const event = (t, label, cls) => {
      const v = valueAt(prediction, t);
      if (v === null) return "";
      return `<circle class="event ${cls}" cx="${x(t)}" cy="${y(v)}" r="5.5"/>${pill(x(t), label, cls)}`;
    };
    const markers = [];
    if (planned && planned[0] > now) markers.push(event(planned[0], T.start, "heat"));
    if (a.in_comfort && stop !== null && next !== null && stop > now && stop < next - 60000) {
      markers.push(event(stop, T.stop, "coast"));
    }
    markers.push(pill(x(now), T.now, "now"));

    const lastInside = hist.inside.length ? hist.inside[hist.inside.length - 1] : null;
    const dot = num(a.t_in) !== null
      ? `<circle class="dot" cx="${x(now)}" cy="${y(num(a.t_in))}" r="5"/>`
      : lastInside
        ? `<circle class="dot" cx="${x(now)}" cy="${y(lastInside.v)}" r="5"/>`
        : "";

    this._chartGeom = { t0, t1, W, pad, x, prediction, hist, now };

    return `
      <div class="chart">
        <svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="svg">
          <defs>
            <linearGradient id="at-pred" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="var(--c-predicted)" stop-opacity="0.16"/>
              <stop offset="1" stop-color="var(--c-predicted)" stop-opacity="0"/>
            </linearGradient>
          </defs>
          ${comfortBands}
          ${future}
          ${grid}
          ${comfortLine}
          ${line(extendToNow(hist.setpoint), "setpoint", true, "thermostat_setpoint")}
          ${line(extendToNow(hist.target), "target", true, "controlled_target")}
          ${line(extendToNow(hist.outside), "outside", false, "outside")}
          ${line(hist.inside, "inside", false, "inside")}
          ${this._visible("predicted") ? area(prediction, "predicted-area") : ""}
          ${line(prediction, "predicted", false, "predicted")}
          ${heatStrips}${plannedStrip}${comfortStrips}
          ${markers.join("")}
          ${dot}
          <line class="cursor" x1="0" x2="0" y1="${pad.t}" y2="${plotBottom}" visibility="hidden"/>
          <rect class="hit" x="${pad.l}" y="0" width="${W - pad.l - pad.r}" height="${H}"/>
        </svg>
        <div class="tooltip" hidden></div>
        <div class="legend">
          ${this._legend("inside", "inside", T.inside)}
          ${this._legend("predicted", "predicted", T.predicted)}
          ${this._legend("outside", "outside", T.outside)}
          ${this._legend("thermostat_setpoint", "setpoint", T.setpoint)}
          ${this._legend("controlled_target", "target", T.target)}
          ${this._legend("heating", "heat", T.heating)}
          ${this._legend("planned_preheat", "planned", T.planned)}
          ${this._legend("comfort", "comfort-strip", T.comfort)}
        </div>
      </div>`;
  }

  _legend(key, cls, label) {
    if (!this._visible(key)) return "";
    const strip = key === "heating" || key === "planned_preheat" || key === "comfort";
    const w = strip ? 7 : Math.max(this._styles[key].width, 2.6);
    const d = dash(this._styles[key].line, w);
    const attrs = d ? ` stroke-dasharray="${d.da}" stroke-linecap="${d.cap}"` : "";
    return `<span><svg class="swatch" width="26" height="10" viewBox="0 0 26 10">
      <line class="${cls}" x1="${d && d.cap === "round" ? w / 2 : 0}" x2="${d && d.cap === "round" ? 26 - w / 2 : 26}"
            y1="5" y2="5" style="stroke-width:${w}px"${attrs}/></svg>${label}</span>`;
  }

  _bindTooltip() {
    const svg = this._wrap.querySelector(".svg");
    const tip = this._wrap.querySelector(".tooltip");
    const hit = this._wrap.querySelector(".hit");
    const cursor = this._wrap.querySelector(".cursor");
    if (!svg || !tip || !hit || !this._chartGeom) return;
    const g = this._chartGeom;
    const T = this._t.chart;
    const show = (evt) => {
      const rect = svg.getBoundingClientRect();
      const px = ((evt.clientX - rect.left) / rect.width) * g.W;
      const frac = (px - g.pad.l) / (g.W - g.pad.l - g.pad.r);
      const t = g.t0 + Math.min(Math.max(frac, 0), 1) * (g.t1 - g.t0);
      const future = t > g.now;
      const rows = [];
      const inside = future ? valueAt(g.prediction, t) : valueAt(g.hist.inside, t);
      if (inside !== null) rows.push([future ? T.predicted : T.inside, this._temp(inside)]);
      if (!future) {
        const out = valueAt(g.hist.outside, t);
        if (out !== null) rows.push([T.outside, this._temp(out)]);
        const sp = valueAt(g.hist.setpoint, t);
        if (sp !== null) rows.push([T.setpoint, this._temp(sp)]);
        const heating = g.hist.heating.some(([s, e]) => t >= s && t <= e);
        if (heating) rows.push([T.heating, "●"]);
      }
      tip.innerHTML = `<div class="tip-time">${this._time(t)}</div>` +
        rows.map(([k, v]) => `<div class="tip-row"><span>${k}</span><b>${v}</b></div>`).join("");
      tip.hidden = false;
      const left = evt.clientX - rect.left;
      tip.style.left = `${Math.min(Math.max(left + 12, 0), rect.width - 150)}px`;
      cursor.setAttribute("x1", px);
      cursor.setAttribute("x2", px);
      cursor.setAttribute("visibility", "visible");
    };
    const hide = () => {
      tip.hidden = true;
      cursor.setAttribute("visibility", "hidden");
    };
    hit.addEventListener("pointermove", show);
    hit.addEventListener("pointerleave", hide);
  }

  /* ------------------------------------------------------------------- sun */
  _sun(a) {
    const T = this._t.sun;
    const facing = num(a.window_azimuth) ?? 180;
    const W = 360, H = 150, padL = 26, padB = 18, padT = 6;
    const elMax = Math.max(30, ...((a.sun_path || []).map((p) => p[1] + 5)));
    const x = (az) => padL + ((az - (facing - 90)) / 180) * (W - padL - 4);
    const y = (el) => padT + (1 - Math.min(el, elMax) / elMax) * (H - padT - padB);
    const inView = (az) => az >= facing - 90 && az <= facing + 90;
    const norm = (az) => {
      let v = az;
      while (v < facing - 180) v += 360;
      while (v > facing + 180) v -= 360;
      return v;
    };
    // skyline: grey below `lower` (buildings), grey above `upper` (overhang)
    const cols = (a.skyline || []).map((c) => ({ ...c, az: norm(c.az) })).filter((c) => inView(c.az));
    cols.sort((p, q) => p.az - q.az);
    const half = 5;
    const blocks = cols.map((c) => {
      const x0 = x(Math.max(c.az - half, facing - 90));
      const x1 = x(Math.min(c.az + half, facing + 90));
      const cls = c.learned ? "sky-block learned" : "sky-block";
      if (c.lower === null) return "";
      const low = c.lower;
      let out = `<rect class="${cls}" x="${x0}" y="${y(low)}" width="${x1 - x0}" height="${y(0) - y(low)}"/>`;
      if (c.upper !== null && c.upper !== undefined && c.upper < elMax) {
        out += `<rect class="${cls}" x="${x0}" y="${y(elMax)}" width="${x1 - x0}" height="${y(c.upper) - y(elMax)}"/>`;
      }
      return out;
    }).join("");
    const pts = (a.sun_path || []).map((p) => ({ az: norm(p[0]), el: p[1], pot: p[2] })).filter((p) => inView(p.az));
    const path = pts.map((p) => `<circle class="path-dot${p.pot > 0.02 ? " lit" : ""}" cx="${x(p.az)}" cy="${y(p.el)}" r="${p.pot > 0.02 ? 2.6 : 1.8}"/>`).join("");
    const el = num(a.sun_elevation);
    const az = num(a.sun_azimuth);
    let sunDot = "";
    if (el !== null && az !== null && el > 0 && inView(norm(az))) {
      sunDot = `<circle class="sun-dot${a.sunny ? " sunny" : ""}" cx="${x(norm(az))}" cy="${y(el)}" r="7"/>`;
    }
    const grid = [10, 20, 30, 40, 50, 60].filter((v) => v < elMax).map((v) =>
      `<line class="sky-grid" x1="${padL}" x2="${W - 4}" y1="${y(v)}" y2="${y(v)}"/><text class="sky-label" x="${padL - 4}" y="${y(v) + 3}" text-anchor="end">${v}°</text>`
    ).join("");
    const dirs = [-90, -45, 0, 45, 90].map((d) => {
      const azd = ((facing + d) % 360 + 360) % 360;
      const name = T.dirs[Math.round(azd / 45) % 8];
      return `<text class="sky-label" x="${x(facing + d)}" y="${H - 4}" text-anchor="middle">${name}</text>`;
    }).join("");
    const pct = num(a.sun_input);
    const heatNow = num(a.sun_heat_now);
    const s = num(a.s);
    const light = num(a.light);
    const end = toMs(a.sun_end);
    const stat = (label, value) => `
      <div class="stat"><div class="stat-value">${value}</div><div class="stat-label">${label}</div></div>`;
    return `
      <div class="sun-section">
        <div class="section-title">${T.title}
          <span class="sun-state${a.sunny ? " on" : ""}">${a.sunny ? T.sunny : T.not_sunny}</span>
        </div>
        <svg class="sky" viewBox="0 0 ${W} ${H}">
          ${grid}
          <line class="sky-ground" x1="${padL}" x2="${W - 4}" y1="${y(0)}" y2="${y(0)}"/>
          ${blocks}
          ${path}
          ${sunDot}
          ${dirs}
        </svg>
        <div class="legend">
          <span><svg class="swatch" width="14" height="10"><rect class="sky-block learned" width="14" height="10"/></svg>${T.skyline}</span>
          <span><svg class="swatch" width="14" height="10"><rect class="sky-block" width="14" height="10"/></svg>${T.prior}</span>
          <span><svg class="swatch" width="14" height="10"><circle class="path-dot lit" cx="7" cy="5" r="3"/></svg>${T.path}</span>
        </div>
        <div class="stats">
          ${stat(T.on_windows, pct !== null ? `${Math.round(pct * 100)}%` : "–")}
          ${stat(T.heat_now, heatNow !== null ? `+${heatNow.toFixed(2)} °/${this._t.h_unit}` : "–")}
          ${stat(T.heat_full, s !== null ? `+${s.toFixed(2)} °/${this._t.h_unit}` : "–")}
          ${stat(T.light, light !== null ? `${Math.round(light).toLocaleString()} lx` : "–")}
          ${end !== null ? stat(T.leaves, this._time(end)) : ""}
        </div>
      </div>`;
  }

  /* -------------------------------------------------------------- learning */
  _learning(a) {
    const T = this._t;
    const conf = Math.round((num(a.confidence) || 0) * 100);
    const r = 34;
    const circ = 2 * Math.PI * r;
    const cool = num(a.cooling_samples) || 0;
    const heat = num(a.heating_samples) || 0;
    const coolT = num(a.cooling_samples_target) || 8;
    const heatT = num(a.heating_samples_target) || 12;
    const k = num(a.k);
    const h = num(a.h);
    const halfLife = k ? (Math.LN2 / k) : null;
    const heatUp = num(a.heat_up_minutes_now);
    const bar = (label, v, target, cls) => `
      <div class="bar-row">
        <div class="bar-label"><span>${label}</span><b>${v} / ${target}</b></div>
        <div class="bar"><div class="fill ${cls}" style="width:${Math.min(100, (v / target) * 100)}%"></div></div>
      </div>`;
    const stat = (label, value) => `
      <div class="stat"><div class="stat-value">${value}</div><div class="stat-label">${label}</div></div>`;
    return `
      <div class="learning">
        <div class="section-title">${T.learning}</div>
        <div class="learn-grid">
          <div class="ring">
            <svg viewBox="0 0 80 80">
              <circle class="ring-bg" cx="40" cy="40" r="${r}"/>
              <circle class="ring-fg" cx="40" cy="40" r="${r}"
                stroke-dasharray="${(conf / 100) * circ} ${circ}"
                transform="rotate(-90 40 40)"/>
              <text x="40" y="44" text-anchor="middle" class="ring-text">${conf}%</text>
            </svg>
            <div class="ring-label">${T.confidence}</div>
          </div>
          <div class="bars">
            ${bar(T.cooling_samples, cool, coolT, "cool")}
            ${bar(T.heating_samples, heat, heatT, "heat")}
          </div>
        </div>
        <div class="stats">
          ${stat(T.k, k !== null ? `${k.toFixed(3)} /${T.h_unit}` : "–")}
          ${stat(T.h, h !== null ? `${h.toFixed(2)} °/${T.h_unit}` : "–")}
          ${stat(T.g, num(a.g) !== null ? `${num(a.g) >= 0 ? "+" : ""}${num(a.g).toFixed(2)} °/${T.h_unit}` : "–")}
          ${stat(T.half_life, halfLife !== null ? `${halfLife.toFixed(1)} ${T.h_unit}` : "–")}
          ${stat(T.equilibrium, this._temp(a.equilibrium_now))}
          ${stat(T.heat_up, heatUp !== null ? this._duration(heatUp * 60000) : "–")}
        </div>
      </div>`;
  }
}

const STYLE = `
  :host {
    --at-heat: #ff6e40;
    --at-cool: #40a9ff;
    --at-inside: #29b6f6;
    --at-outside: #8fa3ad;
    --at-setpoint: #ffb300;
    --at-target: #d946ef;
    --at-comfort: #4caf50;
    --at-coast: #14b8a6;
    --c-predicted: var(--at-inside);
    --c-heating: var(--at-heat);
    --c-planned: var(--at-heat);
    --c-comfort: var(--at-comfort);
  }
  ha-card { overflow: hidden; }
  .wrap { padding: 16px; display: flex; flex-direction: column; gap: 18px; container-type: inline-size; }
  .empty { color: var(--secondary-text-color); }
  .title-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
  .title { font-size: 1.35em; font-weight: 600; color: var(--primary-text-color); }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; }
  .chip {
    font-size: 0.78em; font-weight: 600; padding: 4px 10px; border-radius: 999px;
    background: color-mix(in srgb, var(--secondary-text-color) 14%, transparent);
    color: var(--primary-text-color);
  }
  .chip.status-active { background: color-mix(in srgb, var(--at-comfort) 22%, transparent); }
  .chip.status-shadow, .chip.status-learning { background: color-mix(in srgb, var(--at-target) 20%, transparent); }
  .chip.status-manual_override { background: color-mix(in srgb, var(--at-heat) 22%, transparent); }
  .chip.reason-preheat { background: color-mix(in srgb, var(--at-heat) 24%, transparent); }
  .chip.reason-comfort { background: color-mix(in srgb, var(--at-comfort) 22%, transparent); }
  .chip.reason-optimal_stop { background: color-mix(in srgb, var(--at-coast) 22%, transparent); }
  .chip.reason-eco { background: color-mix(in srgb, var(--at-cool) 20%, transparent); }

  .tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 14px; }
  .tile {
    border-radius: 14px; padding: 12px 8px; text-align: center;
    background: color-mix(in srgb, var(--tile-color) 12%, transparent);
    --mdc-icon-size: 22px;
  }
  .tile ha-icon { color: var(--tile-color); }
  .tile.inside { --tile-color: var(--at-inside); }
  .tile.outside { --tile-color: var(--at-outside); }
  .tile.target { --tile-color: var(--at-target); }
  .tile.thermostat { --tile-color: var(--secondary-text-color); }
  .tile.heating { --tile-color: var(--at-heat); }
  .tile.heating ha-icon { animation: flicker 1.6s ease-in-out infinite; }
  @keyframes flicker { 50% { opacity: 0.55; transform: scale(0.92); } }
  .tile-value { font-size: 1.45em; font-weight: 600; margin-top: 2px; color: var(--primary-text-color); }
  .tile-label { font-size: 0.78em; color: var(--secondary-text-color); }

  .next {
    display: flex; align-items: center; gap: 10px; margin-top: 12px; padding: 10px 12px;
    border-radius: 12px; font-size: 0.95em; color: var(--primary-text-color);
    background: color-mix(in srgb, var(--next-color) 12%, transparent);
    border-left: 4px solid var(--next-color);
  }
  .next ha-icon { color: var(--next-color); }
  .tone-heat { --next-color: var(--at-heat); }
  .tone-comfort { --next-color: var(--at-comfort); }
  .tone-coast { --next-color: var(--at-coast); }
  .tone-eco { --next-color: var(--at-cool); }
  .tone-warn { --next-color: var(--warning-color, #ffa000); }

  .control { display: flex; justify-content: space-between; align-items: center; margin-top: 10px; gap: 8px; }
  .note { font-size: 0.8em; color: var(--secondary-text-color); }
  .toggle {
    display: inline-flex; align-items: center; gap: 8px; border: none; cursor: pointer;
    background: color-mix(in srgb, var(--secondary-text-color) 14%, transparent);
    color: var(--primary-text-color); padding: 6px 12px 6px 6px; border-radius: 999px; font: inherit; font-size: 0.85em;
  }
  .toggle .knob {
    width: 30px; height: 18px; border-radius: 999px; position: relative;
    background: color-mix(in srgb, var(--secondary-text-color) 40%, transparent); transition: background .2s;
  }
  .toggle .knob::after {
    content: ""; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%;
    background: white; transition: transform .2s;
  }
  .toggle.on .knob { background: var(--at-comfort); }
  .toggle.on .knob::after { transform: translateX(12px); }

  .chart { position: relative; }
  .svg { width: 100%; height: auto; display: block; overflow: visible; }
  .svg .grid { stroke: var(--divider-color, rgba(127,127,127,.2)); stroke-width: 1; opacity: .6; }
  .svg .grid.v { opacity: .35; }
  .svg .axis { fill: var(--secondary-text-color); font-size: 12px; }
  .svg .comfort { fill: var(--c-comfort); opacity: .13; }
  .svg .future { fill: var(--primary-text-color); opacity: .045; }
  .svg .ref { stroke: var(--c-comfort); stroke-width: 1.4; opacity: .6; }
  .svg path { fill: none; stroke-linejoin: round; stroke-linecap: round; }
  .svg .inside { stroke: var(--at-inside); stroke-width: 3; }
  .svg .predicted { stroke: var(--c-predicted); stroke-width: 2.6; opacity: .6; }
  .svg .predicted-area { fill: url(#at-pred); stroke: none; }
  .svg .outside { stroke: var(--at-outside); stroke-width: 2.2; }
  .svg .setpoint { stroke: var(--at-setpoint); stroke-width: 2.2; }
  .svg .target { stroke: var(--at-target); stroke-width: 2.2; }
  .svg line.heat, .legend line.heat { stroke: var(--c-heating); stroke-width: 7; }
  .svg line.planned, .legend line.planned { stroke: var(--c-planned); stroke-width: 7; opacity: .5; }
  .svg line.comfort-strip, .legend line.comfort-strip { stroke: var(--c-comfort); stroke-width: 7; opacity: .8; }
  .svg .event { stroke: var(--card-background-color, #fff); stroke-width: 2.5; }
  .svg .event.heat { fill: var(--at-heat); }
  .svg .event.coast { fill: var(--at-coast); }
  .svg .pill rect { fill: var(--pill, var(--secondary-text-color)); }
  .svg .pill text { fill: #fff; font-size: 11px; font-weight: 600; }
  .svg .pill.now { --pill: color-mix(in srgb, var(--primary-text-color) 55%, transparent); }
  .svg .pill.now text { fill: var(--card-background-color, #fff); }
  .svg .pill.heat { --pill: var(--at-heat); }
  .svg .pill.coast { --pill: var(--at-coast); }
  .svg .dot { fill: var(--at-inside); stroke: var(--card-background-color, #fff); stroke-width: 3; }
  .svg .cursor { stroke: var(--primary-text-color); stroke-width: 1; opacity: .35; vector-effect: non-scaling-stroke; }
  .svg .hit { fill: transparent; cursor: crosshair; }
  .tooltip {
    position: absolute; top: 8px; min-width: 130px; pointer-events: none; z-index: 2;
    background: var(--card-background-color, #fff); color: var(--primary-text-color);
    border: 1px solid var(--divider-color, rgba(127,127,127,.25)); border-radius: 10px;
    padding: 8px 10px; font-size: 0.8em; box-shadow: 0 4px 14px rgba(0,0,0,.18);
  }
  .tip-time { font-weight: 600; margin-bottom: 4px; }
  .tip-row { display: flex; justify-content: space-between; gap: 12px; }
  .legend { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 0.75em; color: var(--secondary-text-color); margin-top: 6px; }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .legend .swatch { flex: none; overflow: visible; }
  .legend line { fill: none; }
  .legend line.inside { stroke: var(--at-inside); }
  .legend line.predicted { stroke: var(--c-predicted); opacity: .6; }
  .legend line.outside { stroke: var(--at-outside); }
  .legend line.setpoint { stroke: var(--at-setpoint); }
  .legend line.target { stroke: var(--at-target); }

  .section-title { font-weight: 600; color: var(--primary-text-color); margin-bottom: 10px; }
  .learn-grid { display: grid; grid-template-columns: 96px 1fr; gap: 16px; align-items: center; }
  .ring { text-align: center; }
  .ring svg { width: 84px; height: 84px; }
  .ring-bg { fill: none; stroke: color-mix(in srgb, var(--secondary-text-color) 18%, transparent); stroke-width: 8; }
  .ring-fg { fill: none; stroke: var(--at-target); stroke-width: 8; stroke-linecap: round; transition: stroke-dasharray .6s; }
  .ring-text { fill: var(--primary-text-color); font-size: 17px; font-weight: 600; }
  .ring-label { font-size: 0.78em; color: var(--secondary-text-color); }
  .bars { display: flex; flex-direction: column; gap: 12px; }
  .bar-label { display: flex; justify-content: space-between; gap: 8px; font-size: 0.85em; color: var(--secondary-text-color); margin-bottom: 4px; }
  .bar-label b { color: var(--primary-text-color); font-weight: 600; }
  .bar { height: 8px; border-radius: 999px; background: color-mix(in srgb, var(--secondary-text-color) 15%, transparent); overflow: hidden; }
  .fill { height: 100%; border-radius: 999px; transition: width .6s; }
  .fill.cool { background: linear-gradient(90deg, var(--at-cool), var(--at-coast)); }
  .fill.heat { background: linear-gradient(90deg, #ffa726, var(--at-heat)); }
  .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(124px, 1fr)); gap: 10px; margin-top: 14px; }
  .stat { border-radius: 12px; padding: 10px; background: color-mix(in srgb, var(--secondary-text-color) 8%, transparent); }
  .stat-value { font-weight: 600; font-size: 1.05em; color: var(--primary-text-color); }
  .stat-label { font-size: 0.75em; color: var(--secondary-text-color); overflow-wrap: anywhere; }

  .sun-section { margin-top: 18px; }
  .sun-state { float: right; font-weight: 500; font-size: 0.8em; padding: 2px 10px; border-radius: 999px;
    color: var(--secondary-text-color); background: color-mix(in srgb, var(--secondary-text-color) 12%, transparent); }
  .sun-state.on { color: #7a4f00; background: #ffd54f; }
  .sky { width: 100%; height: auto; max-height: 220px; display: block; border-radius: 12px;
    background: linear-gradient(180deg, color-mix(in srgb, #4fc3f7 22%, transparent), color-mix(in srgb, #4fc3f7 6%, transparent)); }
  .sky-grid { stroke: var(--secondary-text-color); stroke-width: .5; opacity: .25; }
  .sky-ground { stroke: var(--secondary-text-color); stroke-width: 1; opacity: .6; }
  .sky-label { fill: var(--secondary-text-color); font-size: 9px; }
  .sky-block { fill: color-mix(in srgb, var(--secondary-text-color) 22%, transparent); }
  .sky-block.learned { fill: color-mix(in srgb, var(--secondary-text-color) 55%, transparent); }
  .path-dot { fill: var(--secondary-text-color); opacity: .45; }
  .path-dot.lit { fill: #ffb300; opacity: .9; }
  .sun-dot { fill: #bdbdbd; stroke: var(--card-background-color, #fff); stroke-width: 2; }
  .sun-dot.sunny { fill: #ffca28; filter: drop-shadow(0 0 6px #ffca28); }

  @container (max-width: 420px) {
    .tiles { grid-template-columns: repeat(2, 1fr); }
    .learn-grid { grid-template-columns: 84px 1fr; gap: 12px; }
  }
`;

if (!customElements.get("auto-thermostat-card")) {
  customElements.define("auto-thermostat-card", AutoThermostatCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "auto-thermostat-card",
    name: "Full Automate Thermostat",
    description: "Timeline, prediction and learning progress of the self-learning thermostat.",
    preview: true,
    documentationURL: "https://github.com/poudenes/Full-Automate-Thermostat-HA",
  });
  console.info(
    `%c AUTO-THERMOSTAT-CARD %c ${CARD_VERSION} `,
    "color:white;background:#ff7043;font-weight:600",
    "color:#ff7043;background:white;font-weight:600"
  );
}
})();
