/*
 * Full Automate Thermostat - control card
 *
 * A thermostat card in three layouts:
 *   compact: one row with a stepper and icon menus
 *   normal:  dial, mode buttons, presets and the smart control
 *   extra:   large dial, all controls, the smart controller and the last 24 hours
 *
 * Works with any climate entity. When the auto_thermostat integration is set
 * up for the same thermostat, its controller state is shown as well.
 *
 * Plain web component, no build step and no external dependencies.
 */

(() => {
const CARD_VERSION = "0.3.0";

const I18N = {
  en: {
    inside: "Inside",
    outside: "Outside",
    humidity: "Humidity",
    target: "Controller target",
    target_short: "Target",
    setpoint: "Setpoint",
    heat_up: "Heat-up to comfort",
    heating_24h: "Heating, last 24 h",
    avg_24h: "Average, last 24 h",
    mode: "Mode",
    preset_label: "Preset",
    fan: "Fan",
    swing: "Swing",
    target_humidity: "Target humidity",
    low: "Low",
    high: "High",
    smart: "Smart control",
    active_control: "Active control",
    last_24h: "Last 24 hours",
    manual_note: "A manual change pauses the controller until the next schedule change.",
    shadow_note: "Shadow mode: the controller watches and learns, but does not change the thermostat.",
    eco_note: "The thermostat uses its own eco temperatures.",
    no_entity: "No climate entity found.",
    unavailable: "Unavailable",
    in: "in {d}",
    h_unit: "h",
    min_unit: "min",
    preheat_start: "Preheat start",
    optimal_stop: "Optimal stop",
    next_change: "Next schedule change",
    confidence: "Model confidence",
    action: {
      heating: "Heating", idle: "Idle", off: "Off", cooling: "Cooling",
      drying: "Drying", fan: "Fan", preheating: "Preheating", defrosting: "Defrosting",
    },
    hvac: {
      off: "Off", heat: "Heat", cool: "Cool", heat_cool: "Heat/Cool",
      auto: "Auto", dry: "Dry", fan_only: "Fan only",
    },
    preset: {
      none: "None", home: "Home", away: "Away", eco: "Eco", sleep: "Sleep",
      comfort: "Comfort", boost: "Boost", activity: "Activity",
    },
    status: {
      shadow: "Shadow mode", learning: "Learning", active: "Active",
      manual_override: "Manual override", thermostat_not_heating: "Thermostat off",
      waiting_for_sensors: "Waiting for sensors",
    },
    reason: { eco: "Eco", preheat: "Preheating", comfort: "Comfort", optimal_stop: "Coasting" },
    next: {
      preheat_at: "Preheat starts at {t} ({in}), comfort {c} at {at}",
      preheating: "Preheating now, {c} at {at}",
      stop_at: "Heating stops early at {t}, comfort until {at}",
      comfort_until: "Comfort {c} until {at}",
      coasting: "Heating off, the house coasts until {at}",
      eco: "Eco {e}, no comfort period planned",
      unreachable: "Comfort {c} is not reachable at this outdoor temperature",
    },
  },
  nl: {
    inside: "Binnen",
    outside: "Buiten",
    humidity: "Vochtigheid",
    target: "Doel van de regeling",
    target_short: "Doel",
    setpoint: "Setpoint",
    heat_up: "Opwarmen naar comfort",
    heating_24h: "Gestookt, laatste 24 u",
    avg_24h: "Gemiddeld, laatste 24 u",
    mode: "Modus",
    preset_label: "Voorinstelling",
    fan: "Ventilator",
    swing: "Zwenken",
    target_humidity: "Doelvochtigheid",
    low: "Laag",
    high: "Hoog",
    smart: "Slimme regeling",
    active_control: "Actief sturen",
    last_24h: "Laatste 24 uur",
    manual_note: "Een handmatige wijziging pauzeert de regeling tot de volgende schemawissel.",
    shadow_note: "Schaduwmodus: de regeling kijkt mee en leert, maar past de thermostaat niet aan.",
    eco_note: "De thermostaat gebruikt zijn eigen eco-temperaturen.",
    no_entity: "Geen klimaat-entiteit gevonden.",
    unavailable: "Niet beschikbaar",
    in: "over {d}",
    h_unit: "u",
    min_unit: "min",
    preheat_start: "Start voorverwarmen",
    optimal_stop: "Optimaal stoppen",
    next_change: "Volgende schemawissel",
    confidence: "Zekerheid model",
    action: {
      heating: "Verwarmen", idle: "Inactief", off: "Uit", cooling: "Koelen",
      drying: "Drogen", fan: "Ventileren", preheating: "Voorverwarmen", defrosting: "Ontdooien",
    },
    hvac: {
      off: "Uit", heat: "Verwarmen", cool: "Koelen", heat_cool: "Verwarmen/koelen",
      auto: "Automatisch", dry: "Drogen", fan_only: "Alleen ventilator",
    },
    preset: {
      none: "Geen", home: "Thuis", away: "Afwezig", eco: "Eco", sleep: "Slapen",
      comfort: "Comfort", boost: "Boost", activity: "Activiteit",
    },
    status: {
      shadow: "Schaduwmodus", learning: "Leert nog", active: "Actief",
      manual_override: "Handmatig aangepast", thermostat_not_heating: "Thermostaat uit",
      waiting_for_sensors: "Wacht op sensoren",
    },
    reason: { eco: "Eco", preheat: "Voorverwarmen", comfort: "Comfort", optimal_stop: "Uitlopen" },
    next: {
      preheat_at: "Voorverwarmen start om {t} ({in}), comfort {c} om {at}",
      preheating: "Nu aan het voorverwarmen, {c} om {at}",
      stop_at: "Stookt niet meer na {t}, comfort tot {at}",
      comfort_until: "Comfort {c} tot {at}",
      coasting: "Ketel uit, het huis loopt uit tot {at}",
      eco: "Eco {e}, geen comfortperiode gepland",
      unreachable: "Comfort {c} is bij deze buitentemperatuur niet haalbaar",
    },
  },
};

const FORM_LABELS = {
  en: {
    entity: "Thermostat", mode: "Layout", name: "Name",
    status_entity: "Full Automate Thermostat status sensor (optional)",
    show_controller: "Show the smart controller",
  },
  nl: {
    entity: "Thermostaat", mode: "Weergave", name: "Naam",
    status_entity: "Full Automate Thermostat status-sensor (optioneel)",
    show_controller: "Toon de slimme regeling",
  },
};

const MODES = ["compact", "normal", "extra"];
const HOUR = 3600 * 1000;
const HISTORY_REFRESH_MS = 5 * 60 * 1000;

// ClimateEntityFeature
const F_TARGET = 1;
const F_RANGE = 2;
const F_HUMIDITY = 4;
const F_FAN = 8;
const F_PRESET = 16;
const F_SWING = 32;

const HVAC_ICONS = {
  off: "mdi:power",
  heat: "mdi:fire",
  cool: "mdi:snowflake",
  heat_cool: "mdi:sun-snowflake-variant",
  auto: "mdi:thermostat-auto",
  dry: "mdi:water-percent",
  fan_only: "mdi:fan",
};
const PRESET_ICONS = {
  none: "mdi:circle-off-outline",
  home: "mdi:home",
  away: "mdi:account-arrow-right",
  eco: "mdi:leaf",
  sleep: "mdi:bed",
  comfort: "mdi:sofa",
  boost: "mdi:rocket-launch",
  activity: "mdi:motion-sensor",
};
const ACTION_ICONS = {
  heating: "mdi:fire",
  cooling: "mdi:snowflake",
  idle: "mdi:thermostat",
  off: "mdi:power",
  drying: "mdi:water-percent",
  fan: "mdi:fan",
  preheating: "mdi:fire",
  defrosting: "mdi:snowflake-melt",
};

// dial colour ramp, cold to warm
const RAMP = [
  [0, [64, 169, 255]],
  [0.4, [41, 214, 196]],
  [0.68, [255, 193, 7]],
  [1, [255, 87, 34]],
];

function ramp(f) {
  f = Math.min(Math.max(f, 0), 1);
  for (let i = 1; i < RAMP.length; i++) {
    const [p1, c1] = RAMP[i];
    const [p0, c0] = RAMP[i - 1];
    if (f <= p1) {
      const u = (f - p0) / (p1 - p0);
      const c = c0.map((v, j) => Math.round(v + (c1[j] - v) * u));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    }
  }
  return "rgb(255,87,34)";
}

function fmt(template, values) {
  return template.replace(/\{(\w+)\}/g, (_, key) => (key in values ? values[key] : ""));
}

function num(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

function toMs(value) {
  if (value === null || value === undefined || value === "") return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function capitalize(value) {
  const s = String(value ?? "").replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

class AutoThermostatControlCard extends HTMLElement {
  static getStubConfig() {
    return { mode: "normal" };
  }

  static getConfigForm() {
    return {
      schema: [
        { name: "entity", selector: { entity: { domain: "climate" } } },
        {
          name: "mode",
          selector: {
            select: {
              mode: "box",
              options: [
                { value: "compact", label: "Compact" },
                { value: "normal", label: "Normal" },
                { value: "extra", label: "Extra" },
              ],
            },
          },
        },
        { name: "name", selector: { text: {} } },
        {
          name: "status_entity",
          selector: { entity: { domain: "sensor", integration: "auto_thermostat" } },
        },
        { name: "show_controller", selector: { boolean: {} } },
      ],
      computeLabel: (schema) => {
        const lang = (document.querySelector("home-assistant")?.hass?.language || "en").slice(0, 2);
        return (FORM_LABELS[lang] || FORM_LABELS.en)[schema.name] || schema.name;
      },
    };
  }

  setConfig(config) {
    const mode = (config && config.mode) || "normal";
    if (!MODES.includes(mode)) {
      throw new Error(`mode must be one of: ${MODES.join(", ")}`);
    }
    this._config = { show_controller: true, ...(config || {}), mode };
    this._climateId = null;
    this._statusId = null;
    this._switchId = null;
    this._discovered = false;
    this._history = null;
    this._historyFetched = 0;
    this._pending = null;
    this._menu = null;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._renderSkeleton();
    if (this._hass) this.hass = this._hass;
  }

  set hass(hass) {
    this._hass = hass;
    this._t = I18N[(hass.language || "en").slice(0, 2)] || I18N.en;
    if (!this._discovered) this._discover();
    const cs = this._climateId ? hass.states[this._climateId] : null;
    const ss = this._statusId ? hass.states[this._statusId] : null;
    const sw = this._switchId ? hass.states[this._switchId] : null;

    // drop an optimistic value once the thermostat reports it, or after 10 s
    if (this._pending && !this._commitTimer && cs) {
      const reached = Object.entries(this._pending).every(
        ([key, v]) => num(cs.attributes[key]) !== null && Math.abs(num(cs.attributes[key]) - v) < 0.01
      );
      if (reached || Date.now() - this._pendingAt > 10000) {
        this._pending = null;
        this._lastClimate = null;
      }
    }

    if (cs !== this._lastClimate || ss !== this._lastStatus || sw !== this._lastSwitch) {
      this._lastClimate = cs;
      this._lastStatus = ss;
      this._lastSwitch = sw;
      if (!this._dragging) this._render();
    }
    if (
      this._config.mode === "extra" &&
      cs &&
      Date.now() - this._historyFetched > HISTORY_REFRESH_MS
    ) {
      this._fetchHistory();
    }
  }

  getCardSize() {
    return { compact: 1, normal: 6, extra: 12 }[this._config.mode] || 6;
  }

  getGridOptions() {
    if (this._config.mode === "compact") return { columns: 12, rows: 2, min_columns: 6, min_rows: 2 };
    return { columns: 12, min_columns: 6 };
  }

  disconnectedCallback() {
    this._closeMenu(false);
    if (this._resizeObserver) this._resizeObserver.disconnect();
  }

  connectedCallback() {
    if (this._resizeObserver && this._wrap) this._resizeObserver.observe(this._wrap);
  }

  /* ------------------------------------------------------------ discovery */
  _discover() {
    const hass = this._hass;
    const regs = hass.entities || {};
    const reg = Object.values(regs);
    this._discovered = true;

    if (this._config.status_entity) {
      this._statusId = this._config.status_entity;
    } else {
      const statuses = reg.filter(
        (e) => e.platform === "auto_thermostat" && e.translation_key === "status"
      );
      // prefer the controller of the configured thermostat
      const match = statuses.find(
        (e) => hass.states[e.entity_id]?.attributes.climate_entity === this._config.entity
      );
      const found = match || (!this._config.entity ? statuses[0] : null);
      this._statusId = found ? found.entity_id : null;
    }
    const status = this._statusId ? hass.states[this._statusId] : null;

    this._climateId =
      this._config.entity ||
      status?.attributes.climate_entity ||
      Object.keys(hass.states).find((id) => id.startsWith("climate.")) ||
      null;

    if (this._statusId) {
      const deviceId = regs[this._statusId]?.device_id;
      const sw = reg.find(
        (e) =>
          e.platform === "auto_thermostat" &&
          e.translation_key === "active_control" &&
          (!deviceId || e.device_id === deviceId)
      );
      this._switchId = sw ? sw.entity_id : null;
    }
    if (!this._climateId || !hass.states[this._climateId]) this._discovered = false;
  }

  /* -------------------------------------------------------------- history */
  async _fetchHistory() {
    this._historyFetched = Date.now();
    const id = this._climateId;
    const start = new Date(Date.now() - 24 * HOUR).toISOString();
    try {
      const res = await this._hass.callWS({
        type: "history/history_during_period",
        start_time: start,
        end_time: new Date().toISOString(),
        entity_ids: [id],
        minimal_response: false,
        no_attributes: false,
        significant_changes_only: false,
      });
      const rows = res[id] || [];
      const now = Date.now();
      const current = [];
      const setpoint = [];
      const heating = [];
      let heatStart = null;
      let last = {};
      for (const r of rows) {
        const t = (r.lu ?? r.lc) * 1000;
        const a = { ...last, ...(r.a || {}) };
        last = a;
        const cur = num(a.current_temperature);
        const sp = r.s === "off" ? null : num(a.temperature);
        if (cur !== null) current.push({ t, v: cur });
        setpoint.push({ t, v: sp });
        const on = a.hvac_action === "heating" || a.hvac_action === "preheating";
        if (on && heatStart === null) heatStart = t;
        if (!on && heatStart !== null) {
          heating.push([heatStart, t]);
          heatStart = null;
        }
      }
      if (heatStart !== null) heating.push([heatStart, now]);
      this._history = { current, setpoint, heating, start: now - 24 * HOUR, end: now };
    } catch (err) {
      console.warn("auto-thermostat-control-card: history unavailable", err);
    }
    if (!this._dragging) this._render();
  }

  /* --------------------------------------------------------------- state */
  _climate() {
    return this._climateId ? this._hass.states[this._climateId] : null;
  }

  _features(cs) {
    return Number(cs.attributes.supported_features) || 0;
  }

  _isRange(cs) {
    const a = cs.attributes;
    if (!(this._features(cs) & F_RANGE)) return false;
    if (num(a.target_temp_low) === null || num(a.target_temp_high) === null) return false;
    return cs.state === "heat_cool" || num(a.temperature) === null;
  }

  /* the setpoints shown, with any optimistic change applied */
  _targets(cs) {
    const a = cs.attributes;
    const p = this._pending || {};
    if (this._isRange(cs)) {
      return {
        target_temp_low: p.target_temp_low ?? num(a.target_temp_low),
        target_temp_high: p.target_temp_high ?? num(a.target_temp_high),
      };
    }
    if (!(this._features(cs) & F_TARGET)) return {};
    return { temperature: p.temperature ?? num(a.temperature) };
  }

  _limits(cs) {
    const a = cs.attributes;
    const unitF = (a.temperature_unit || this._hass.config?.unit_system?.temperature) === "°F";
    const step = num(a.target_temp_step) || (unitF ? 1 : 0.5);
    const min = num(a.min_temp) ?? (unitF ? 45 : 7);
    const max = num(a.max_temp) ?? (unitF ? 95 : 35);
    return { min, max: max > min ? max : min + 1, step };
  }

  _snap(v, cs) {
    const { min, max, step } = this._limits(cs);
    const snapped = Math.round(v / step) * step;
    return Math.min(Math.max(Number(snapped.toFixed(2)), min), max);
  }

  _action(cs) {
    if (cs.state === "off") return "off";
    return cs.attributes.hvac_action || (cs.state === "heat" ? "idle" : cs.state);
  }

  _tone(cs) {
    const action = this._action(cs);
    if (action === "heating" || action === "preheating") return "heat";
    if (action === "cooling") return "cool";
    if (action === "off" || cs.state === "unavailable") return "off";
    if (action === "drying" || action === "fan") return "fan";
    return "idle";
  }

  /* ----------------------------------------------------------- formatting */
  _stateName(cs, value) {
    try {
      if (this._hass.formatEntityState) {
        const r = this._hass.formatEntityState(cs, value);
        if (r && r !== value) return r;
      }
    } catch (e) { /* fall back */ }
    return this._t.hvac[value] || capitalize(value);
  }

  _attrName(cs, attr, value, table) {
    try {
      if (this._hass.formatEntityAttributeValue) {
        const r = this._hass.formatEntityAttributeValue(cs, attr, value);
        if (r && r !== value) return r;
      }
    } catch (e) { /* fall back */ }
    return (table && table[value]) || capitalize(value);
  }

  _actionName(cs) {
    const action = this._action(cs);
    if (action === "off") return this._t.action.off;
    if (cs.attributes.hvac_action) {
      return this._attrName(cs, "hvac_action", action, this._t.action);
    }
    return this._t.action[action] || capitalize(action);
  }

  _temp(v, digits = 1) {
    const n = num(v);
    return n === null ? "–" : `${n.toFixed(digits)}°`;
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
          return { icon: "mdi:timer-sand", text: fmt(T.stop_at, { t: this._time(stop), at }), tone: "comfort" };
        }
        return { icon: "mdi:sofa", text: fmt(T.comfort_until, { c, at }), tone: "comfort" };
      default:
        if (next === null) return { icon: "mdi:leaf", text: fmt(T.eco, { e }), tone: "idle" };
        if (preheat === null) return { icon: "mdi:alert", text: fmt(T.unreachable, { c }), tone: "warn" };
        return {
          icon: "mdi:clock-start",
          text: fmt(T.preheat_at, {
            t: this._time(preheat),
            in: fmt(this._t.in, { d: this._duration(preheat - now) }),
            c,
            at,
          }),
          tone: "idle",
        };
    }
  }

  /* -------------------------------------------------------------- actions */
  _call(service, data) {
    return this._hass.callService("climate", service, { entity_id: this._climateId, ...data });
  }

  _setTarget(key, value, delay = 1000) {
    const cs = this._climate();
    if (!cs) return;
    const targets = this._targets(cs);
    let v = this._snap(value, cs);
    // keep low and high apart by one step
    const { step } = this._limits(cs);
    if (key === "target_temp_low" && targets.target_temp_high !== null) {
      v = Math.min(v, targets.target_temp_high - step);
    }
    if (key === "target_temp_high" && targets.target_temp_low !== null) {
      v = Math.max(v, targets.target_temp_low + step);
    }
    this._pending = { ...(this._pending || {}), ...targets, [key]: v };
    this._pendingAt = Date.now();
    clearTimeout(this._commitTimer);
    this._commitTimer = setTimeout(() => this._commit(), delay);
  }

  _commit() {
    this._commitTimer = null;
    const cs = this._climate();
    if (!cs || !this._pending) return;
    this._pendingAt = Date.now();
    const p = this._pending;
    const data = this._isRange(cs)
      ? { target_temp_low: p.target_temp_low, target_temp_high: p.target_temp_high }
      : { temperature: p.temperature };
    this._call("set_temperature", data);
  }

  _openMenu(name) {
    this._menu = this._menu === name ? null : name;
    if (this._menu && !this._outside) {
      this._outside = (evt) => {
        if (!evt.composedPath().includes(this)) this._closeMenu(true);
      };
      window.addEventListener("pointerdown", this._outside, true);
    }
    if (!this._menu) this._closeMenu(false);
    this._render();
  }

  _closeMenu(render) {
    if (this._outside) {
      window.removeEventListener("pointerdown", this._outside, true);
      this._outside = null;
    }
    if (this._menu) {
      this._menu = null;
      if (render) this._render();
    }
  }

  _moreInfo(entityId) {
    this.dispatchEvent(
      new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId } })
    );
  }

  _onClick(evt) {
    const el = evt.target.closest("[data-action]");
    if (!el || !this._wrap.contains(el)) return;
    const cs = this._climate();
    const { action, value, key } = el.dataset;
    switch (action) {
      case "step": {
        const targets = this._targets(cs);
        const { step } = this._limits(cs);
        const current = targets[key];
        if (current === null || current === undefined) return;
        this._setTarget(key, current + Number(value) * step);
        this._render();
        break;
      }
      case "hvac":
        this._closeMenu(false);
        this._call("set_hvac_mode", { hvac_mode: value });
        this._render();
        break;
      case "preset":
        this._closeMenu(false);
        this._call("set_preset_mode", { preset_mode: value });
        this._render();
        break;
      case "fan":
        this._closeMenu(false);
        this._call("set_fan_mode", { fan_mode: value });
        this._render();
        break;
      case "swing":
        this._closeMenu(false);
        this._call("set_swing_mode", { swing_mode: value });
        this._render();
        break;
      case "humidity": {
        const a = cs.attributes;
        const h = Math.min(
          Math.max((num(a.humidity) ?? 50) + Number(value), num(a.min_humidity) ?? 30),
          num(a.max_humidity) ?? 99
        );
        this._call("set_humidity", { humidity: h });
        break;
      }
      case "menu":
        this._openMenu(value);
        break;
      case "control":
        if (this._switchId) {
          this._hass.callService("switch", "toggle", { entity_id: this._switchId });
        }
        break;
      case "more-info":
        this._moreInfo(value);
        break;
      default:
        break;
    }
  }

  /* ----------------------------------------------------------------- dial */
  _bindDial() {
    for (const dial of this._wrap.querySelectorAll(".dial")) {
      dial.addEventListener("pointerdown", (evt) => this._dialDown(evt, dial));
      dial.addEventListener("pointermove", (evt) => this._dialMove(evt, dial));
      dial.addEventListener("pointerup", (evt) => this._dialUp(evt, dial));
      dial.addEventListener("pointercancel", (evt) => this._dialUp(evt, dial));
      dial.addEventListener("keydown", (evt) => this._dialKey(evt));
    }
  }

  _dialPoint(evt, dial) {
    const svg = dial.querySelector("svg");
    const rect = svg.getBoundingClientRect();
    const scale = DIAL.VIEW / rect.width;
    const x = (evt.clientX - rect.left) * scale + DIAL.ORIGIN - DIAL.C;
    const y = (evt.clientY - rect.top) * scale + DIAL.ORIGIN - DIAL.C;
    return { x, y, dist: Math.hypot(x, y) };
  }

  _valueAt(point, cs) {
    const { min, max } = this._limits(cs);
    let deg = (Math.atan2(point.y, point.x) * 180) / Math.PI;
    let rel = (deg - DIAL.START + 720) % 360;
    if (rel > DIAL.SWEEP) rel = rel > DIAL.SWEEP + (360 - DIAL.SWEEP) / 2 ? 0 : DIAL.SWEEP;
    return min + (rel / DIAL.SWEEP) * (max - min);
  }

  _dialDown(evt, dial) {
    const cs = this._climate();
    if (!cs || cs.state === "off") return;
    const targets = this._targets(cs);
    const keys = Object.keys(targets).filter((k) => targets[k] !== null);
    if (!keys.length) return;
    const p = this._dialPoint(evt, dial);
    if (p.dist < DIAL.R - 38 || p.dist > DIAL.R + 34) return;
    const v = this._valueAt(p, cs);
    // grab the knob nearest to the pointer
    this._dragKey = keys.reduce((best, k) =>
      Math.abs(targets[k] - v) < Math.abs(targets[best] - v) ? k : best
    );
    this._dragging = true;
    dial.setPointerCapture(evt.pointerId);
    dial.classList.add("dragging");
    evt.preventDefault();
    this._dialMove(evt, dial);
  }

  _dialMove(evt, dial) {
    if (!this._dragging) return;
    const cs = this._climate();
    const v = this._valueAt(this._dialPoint(evt, dial), cs);
    const before = JSON.stringify(this._pending);
    this._setTarget(this._dragKey, v, 60000);
    if (JSON.stringify(this._pending) !== before) {
      dial.innerHTML = this._dialInner(cs, dial.dataset.size);
    }
  }

  _dialUp(evt, dial) {
    if (!this._dragging) return;
    this._dragging = false;
    dial.classList.remove("dragging");
    try {
      dial.releasePointerCapture(evt.pointerId);
    } catch (e) { /* already released */ }
    clearTimeout(this._commitTimer);
    this._commitTimer = setTimeout(() => this._commit(), 300);
    this._render();
  }

  _dialKey(evt) {
    const cs = this._climate();
    const keys = Object.keys(this._targets(cs));
    if (!keys.length) return;
    const dir = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[evt.key];
    if (!dir) return;
    evt.preventDefault();
    const key = keys[keys.length - 1];
    this._setTarget(key, this._targets(cs)[key] + dir * this._limits(cs).step);
    this._render();
  }

  _dialInner(cs, size) {
    const T = this._t;
    const a = cs.attributes;
    const { min, max } = this._limits(cs);
    const targets = this._targets(cs);
    const off = cs.state === "off" || cs.state === "unavailable";
    const { C, R, START, SWEEP } = DIAL;
    const frac = (v) => (Math.min(Math.max(v, min), max) - min) / (max - min);
    const ang = (v) => START + frac(v) * SWEEP;
    const pt = (deg, r) => {
      const rad = (deg * Math.PI) / 180;
      return [C + r * Math.cos(rad), C + r * Math.sin(rad)];
    };
    const arc = (a0, a1, r) => {
      const [x0, y0] = pt(a0, r);
      const [x1, y1] = pt(a1, r);
      return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
    };

    // ticks and labels
    let ticks = "";
    const span = max - min;
    const major = span > 30 ? 10 : 5;
    for (let v = Math.ceil(min); v <= max; v += 1) {
      const deg = ang(v);
      const isMajor = v % major === 0;
      const [x0, y0] = pt(deg, R + 15);
      const [x1, y1] = pt(deg, R + (isMajor ? 24 : 19));
      ticks += `<line class="tick ${isMajor ? "major" : ""}" x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}"/>`;
      if (isMajor && size === "extra") {
        const [lx, ly] = pt(deg, R + 34);
        ticks += `<text class="tick-label" x="${lx}" y="${ly + 3.5}" text-anchor="middle">${v}</text>`;
      }
    }

    // coloured arc: from the bottom to the setpoint, or between the range knobs
    const keys = Object.keys(targets).filter((k) => targets[k] !== null);
    let from = null;
    let to = null;
    if (!off && keys.length === 1) {
      from = min;
      to = targets[keys[0]];
    } else if (!off && keys.length === 2) {
      from = targets.target_temp_low;
      to = targets.target_temp_high;
    }
    let colour = "";
    if (from !== null && to !== null && to > from) {
      const N = 90;
      const a0 = ang(from);
      const a1 = ang(to);
      for (let i = 0; i < N; i++) {
        const s0 = START + (i * SWEEP) / N;
        const s1 = START + ((i + 1) * SWEEP) / N;
        if (s1 <= a0 || s0 >= a1) continue;
        const b0 = Math.max(s0, a0);
        const b1 = Math.min(s1 + 0.6, a1);
        colour += `<path d="${arc(b0, b1, R)}" stroke="${ramp((s0 - START) / SWEEP)}" class="seg"/>`;
      }
      const [sx, sy] = pt(a0, R);
      colour = `<circle cx="${sx}" cy="${sy}" r="${DIAL.W / 2}" fill="${ramp(frac(from))}"/>` + colour;
    }

    // current temperature marker
    const cur = num(a.current_temperature);
    let curMark = "";
    if (cur !== null) {
      const [x, y] = pt(ang(cur), R);
      curMark = `<circle class="cur" cx="${x}" cy="${y}" r="5.5"/>`;
    }

    // the smart controller's target
    let ctrlMark = "";
    const status = this._statusId ? this._hass.states[this._statusId] : null;
    const ctrl = status && this._config.show_controller ? num(status.attributes.target_setpoint) : null;
    if (ctrl !== null && !off) {
      const deg = ang(ctrl);
      const [tx, ty] = pt(deg, R - 13);
      const [bx0, by0] = pt(deg - 3.6, R - 25);
      const [bx1, by1] = pt(deg + 3.6, R - 25);
      ctrlMark = `<path class="ctrl" d="M${tx} ${ty}L${bx0} ${by0}L${bx1} ${by1}Z"><title>${T.target}: ${this._temp(ctrl)}</title></path>`;
    }

    // knobs
    let knobs = "";
    if (!off) {
      for (const k of keys) {
        const v = targets[k];
        const [x, y] = pt(ang(v), R);
        knobs += `<g class="knob"><circle class="knob-ring" cx="${x}" cy="${y}" r="15"/>
                  <circle cx="${x}" cy="${y}" r="7" fill="${ramp(frac(v))}"/></g>`;
      }
    }

    // centre read-out
    const tone = this._tone(cs);
    let big;
    if (cs.state === "unavailable") big = `<span class="big-word">${T.unavailable}</span>`;
    else if (off) big = `<span class="big-word">${esc(this._stateName(cs, "off"))}</span>`;
    else if (keys.length === 2) {
      big = `<span class="big range">${targets.target_temp_low.toFixed(1)}<i>–</i>${targets.target_temp_high.toFixed(1)}<sup>°</sup></span>`;
    } else if (keys.length === 1) {
      const v = targets[keys[0]];
      const [whole, dec] = v.toFixed(1).split(".");
      big = `<span class="big">${whole}<small>.${dec}</small><sup>°</sup></span>`;
    } else {
      big = `<span class="big-word">${esc(this._attrName(cs, "preset_mode", a.preset_mode || "–", T.preset))}</span>`;
    }
    const hum = num(a.current_humidity);
    const icon = ACTION_ICONS[this._action(cs)] || "mdi:thermostat";
    return `
      <svg viewBox="${DIAL.ORIGIN} ${DIAL.ORIGIN} ${DIAL.VIEW} ${DIAL.VIEW}" class="dial-svg">
        <defs>
          <radialGradient id="dial-glow-${size}" cx="0.5" cy="0.5" r="0.5">
            <stop offset="0" stop-color="var(--mode-color)" stop-opacity="0.30"/>
            <stop offset="0.7" stop-color="var(--mode-color)" stop-opacity="0.06"/>
            <stop offset="1" stop-color="var(--mode-color)" stop-opacity="0"/>
          </radialGradient>
          <filter id="knob-shadow-${size}" x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="0" dy="2" stdDeviation="3" flood-opacity="0.35"/>
          </filter>
        </defs>
        <circle cx="${C}" cy="${C}" r="${R - 12}" fill="url(#dial-glow-${size})" class="glow"/>
        ${ticks}
        <path class="track" d="${arc(START, START + SWEEP, R)}"/>
        <g class="${off ? "dim" : ""}">${colour}</g>
        ${ctrlMark}
        ${curMark}
        <g filter="url(#knob-shadow-${size})">${knobs}</g>
      </svg>
      <div class="dial-center">
        <div class="dial-action"><ha-icon icon="${icon}"></ha-icon>${esc(this._actionName(cs))}</div>
        ${big}
        <div class="dial-sub">
          <span><ha-icon icon="mdi:home-thermometer-outline"></ha-icon>${this._temp(cur)}</span>
          ${hum !== null ? `<span><ha-icon icon="mdi:water-percent"></ha-icon>${Math.round(hum)}%</span>` : ""}
        </div>
      </div>`;
  }

  _dial(cs, size) {
    const keys = Object.keys(this._targets(cs));
    const off = cs.state === "off";
    const single = keys.length === 1 && !off;
    return `
      <div class="dial-box ${size}">
        <div class="dial" data-size="${size}" tabindex="0" role="slider"
             aria-label="${esc(this._name(cs))}">${this._dialInner(cs, size)}</div>
        ${single ? `
          <button class="round minus" data-action="step" data-key="${keys[0]}" data-value="-1" aria-label="-">
            <ha-icon icon="mdi:minus"></ha-icon></button>
          <button class="round plus" data-action="step" data-key="${keys[0]}" data-value="1" aria-label="+">
            <ha-icon icon="mdi:plus"></ha-icon></button>` : ""}
      </div>`;
  }

  /* ------------------------------------------------------------- controls */
  _name(cs) {
    return this._config.name || cs.attributes.friendly_name || this._climateId;
  }

  _stepper(cs, key, label) {
    const v = this._targets(cs)[key];
    return `
      <div class="stepper">
        ${label ? `<span class="stepper-label">${label}</span>` : ""}
        <button class="round small" data-action="step" data-key="${key}" data-value="-1" aria-label="-"><ha-icon icon="mdi:minus"></ha-icon></button>
        <span class="stepper-value">${this._temp(v)}</span>
        <button class="round small" data-action="step" data-key="${key}" data-value="1" aria-label="+"><ha-icon icon="mdi:plus"></ha-icon></button>
      </div>`;
  }

  _optionLists(cs) {
    const T = this._t;
    const a = cs.attributes;
    const f = this._features(cs);
    const lists = [];
    if ((a.hvac_modes || []).length > 1) {
      lists.push({
        name: "hvac", label: T.mode, current: cs.state,
        icon: HVAC_ICONS[cs.state] || "mdi:thermostat",
        options: a.hvac_modes.map((m) => ({
          value: m, label: this._stateName(cs, m), icon: HVAC_ICONS[m] || "mdi:thermostat",
        })),
      });
    }
    if (f & F_PRESET && (a.preset_modes || []).length) {
      lists.push({
        name: "preset", label: T.preset_label, current: a.preset_mode,
        icon: PRESET_ICONS[a.preset_mode] || "mdi:tune-variant",
        options: a.preset_modes.map((m) => ({
          value: m, label: this._attrName(cs, "preset_mode", m, T.preset), icon: PRESET_ICONS[m] || "mdi:tune-variant",
        })),
      });
    }
    if (f & F_FAN && (a.fan_modes || []).length) {
      lists.push({
        name: "fan", label: T.fan, current: a.fan_mode, icon: "mdi:fan",
        options: a.fan_modes.map((m) => ({
          value: m, label: this._attrName(cs, "fan_mode", m), icon: "mdi:fan",
        })),
      });
    }
    if (f & F_SWING && (a.swing_modes || []).length) {
      lists.push({
        name: "swing", label: T.swing, current: a.swing_mode, icon: "mdi:arrow-oscillating",
        options: a.swing_modes.map((m) => ({
          value: m, label: this._attrName(cs, "swing_mode", m), icon: "mdi:arrow-oscillating",
        })),
      });
    }
    return lists;
  }

  /* an icon button that opens a drop-down list */
  _menuButton(list, withLabel = false) {
    const open = this._menu === list.name;
    const currentLabel = list.options.find((o) => o.value === list.current)?.label ?? "–";
    return `
      <div class="menu-wrap ${open ? "open" : ""}">
        <button class="menu-btn ${withLabel ? "labelled" : ""} m-${list.name} v-${esc(list.current)}"
                data-action="menu" data-value="${list.name}" title="${esc(list.label)}: ${esc(currentLabel)}">
          <ha-icon icon="${list.icon}"></ha-icon>
          ${withLabel ? `<span class="menu-text"><small>${esc(list.label)}</small>${esc(currentLabel)}</span>` : ""}
          <ha-icon class="chev" icon="mdi:chevron-down"></ha-icon>
        </button>
        ${open ? `
          <div class="menu" role="listbox">
            <div class="menu-title">${esc(list.label)}</div>
            ${list.options.map((o) => `
              <button class="menu-item ${o.value === list.current ? "selected" : ""}"
                      data-action="${list.name}" data-value="${esc(o.value)}" role="option">
                <ha-icon icon="${o.icon}"></ha-icon><span>${esc(o.label)}</span>
                ${o.value === list.current ? `<ha-icon class="check" icon="mdi:check"></ha-icon>` : ""}
              </button>`).join("")}
          </div>` : ""}
      </div>`;
  }

  /* a row of buttons, one per option */
  _segments(list, big = false) {
    const crowded = !big && list.options.length > 4;
    return `
      <div class="segments ${big ? "large" : ""} ${crowded ? "icons" : ""} s-${list.name}">
        ${list.options.map((o) => `
          <button class="seg-btn v-${esc(o.value)} ${o.value === list.current ? "on" : ""}"
                  data-action="${list.name}" data-value="${esc(o.value)}" title="${esc(o.label)}">
            <ha-icon icon="${o.icon}"></ha-icon><span>${esc(o.label)}</span>
          </button>`).join("")}
      </div>`;
  }

  _humidityControl(cs) {
    const a = cs.attributes;
    if (!(this._features(cs) & F_HUMIDITY) || num(a.humidity) === null) return "";
    return `
      <div class="stepper">
        <span class="stepper-label">${this._t.target_humidity}</span>
        <button class="round small" data-action="humidity" data-value="-1" aria-label="-"><ha-icon icon="mdi:minus"></ha-icon></button>
        <span class="stepper-value">${Math.round(num(a.humidity))}%</span>
        <button class="round small" data-action="humidity" data-value="1" aria-label="+"><ha-icon icon="mdi:plus"></ha-icon></button>
      </div>`;
  }

  _controller() {
    if (!this._config.show_controller || !this._statusId) return null;
    const st = this._hass.states[this._statusId];
    if (!st) return null;
    const sw = this._switchId ? this._hass.states[this._switchId] : null;
    return { st, a: st.attributes, active: sw ? sw.state === "on" : !!st.attributes.active };
  }

  _toggle(active, withLabel = true) {
    if (!this._switchId) return "";
    return `
      <button class="toggle ${active ? "on" : ""}" data-action="control" title="${this._t.active_control}">
        <span class="knob"></span>${withLabel ? `<span class="label">${this._t.active_control}</span>` : ""}
      </button>`;
  }

  _chips(cs, ctrl) {
    const T = this._t;
    const tone = this._tone(cs);
    let out = `<span class="chip tone-${tone}"><ha-icon icon="${ACTION_ICONS[this._action(cs)] || "mdi:thermostat"}"></ha-icon>${esc(this._actionName(cs))}</span>`;
    if (ctrl) {
      out += `<span class="chip status-${ctrl.st.state}" data-action="more-info" data-value="${this._statusId}">
                <ha-icon icon="mdi:robot-outline"></ha-icon>${T.status[ctrl.st.state] || esc(ctrl.st.state)}</span>`;
    }
    return out;
  }

  /* -------------------------------------------------------------- render */
  _renderSkeleton() {
    this.shadowRoot.innerHTML = `
      <style>${STYLE}</style>
      <ha-card>
        <div class="wrap"></div>
      </ha-card>`;
    this._wrap = this.shadowRoot.querySelector(".wrap");
    this._wrap.addEventListener("click", (evt) => this._onClick(evt));
    if (this._resizeObserver) this._resizeObserver.disconnect();
    this._resizeObserver = new ResizeObserver((entries) => {
      const width = entries[0].contentRect.width;
      if (Math.abs(width - (this._width || 0)) > 4) {
        this._width = width;
        if (this._config.mode === "extra" && !this._dragging) this._render();
      }
    });
    this._resizeObserver.observe(this._wrap);
  }

  _render() {
    if (!this._wrap || !this._hass) return;
    const cs = this._climate();
    const mode = this._config.mode;
    this._wrap.className = `wrap mode-${mode}`;
    if (!cs) {
      this._wrap.innerHTML = `<div class="empty">${this._t.no_entity}</div>`;
      return;
    }
    const tone = this._tone(cs);
    this._wrap.dataset.tone = tone;
    this.classList.toggle("menu-open", !!this._menu);
    if (mode === "compact") this._wrap.innerHTML = this._compact(cs);
    else if (mode === "extra") this._wrap.innerHTML = this._extra(cs);
    else this._wrap.innerHTML = this._normal(cs);
    this._bindDial();
  }

  /* compact: one row */
  _compact(cs) {
    const T = this._t;
    const a = cs.attributes;
    const ctrl = this._controller();
    const targets = this._targets(cs);
    const keys = Object.keys(targets).filter((k) => targets[k] !== null);
    const off = cs.state === "off";
    const icon = ACTION_ICONS[this._action(cs)] || "mdi:thermostat";
    const sp = !off && keys.length === 1 ? ` → ${this._temp(targets[keys[0]])}` : "";
    const sub = `${this._temp(a.current_temperature)} · ${esc(this._actionName(cs))}${sp}`;
    const next = ctrl ? this._nextAction(ctrl.a) : null;
    const lists = this._optionLists(cs);
    let stepper = "";
    if (!off && keys.length === 1) stepper = this._stepper(cs, keys[0]);
    else if (!off && keys.length === 2) {
      stepper = this._stepper(cs, "target_temp_low") + this._stepper(cs, "target_temp_high");
    }
    return `
      <div class="compact">
        <button class="bubble" data-action="more-info" data-value="${this._climateId}" aria-label="${esc(this._name(cs))}">
          <ha-icon icon="${icon}"></ha-icon>
        </button>
        <div class="info" data-action="more-info" data-value="${this._climateId}">
          <div class="name">${esc(this._name(cs))}</div>
          <div class="sub">${sub}</div>
          ${next ? `<div class="sub next-mini tone-${next.tone}"><ha-icon icon="${next.icon}"></ha-icon><span>${next.text}</span></div>` : ""}
        </div>
        <div class="actions">
          ${stepper}
          ${lists.map((l) => this._menuButton(l)).join("")}
          ${ctrl && this._switchId ? `
            <button class="icon-btn auto ${ctrl.active ? "on" : ""}" data-action="control"
                    title="${T.active_control}: ${ctrl.active ? "on" : "off"}">
              <ha-icon icon="${ctrl.active ? "mdi:robot" : "mdi:robot-off-outline"}"></ha-icon>
            </button>` : ""}
        </div>
      </div>`;
  }

  /* normal: dial and the controls on screen */
  _normal(cs) {
    const T = this._t;
    const a = cs.attributes;
    const ctrl = this._controller();
    const lists = this._optionLists(cs);
    const hvac = lists.find((l) => l.name === "hvac");
    const preset = lists.find((l) => l.name === "preset");
    const others = lists.filter((l) => l.name === "fan" || l.name === "swing");
    const range = Object.keys(this._targets(cs)).length === 2 && cs.state !== "off";
    const next = ctrl ? this._nextAction(ctrl.a) : null;
    const mini = (icon, label, value, cls) => `
      <div class="mini ${cls}"><ha-icon icon="${icon}"></ha-icon>
        <div><div class="mini-value">${value}</div><div class="mini-label">${label}</div></div></div>`;
    const tiles = [
      mini("mdi:home-thermometer", T.inside, this._temp(a.current_temperature), "inside"),
      ctrl && num(ctrl.a.t_out) !== null ? mini("mdi:weather-partly-cloudy", T.outside, this._temp(ctrl.a.t_out), "outside") : "",
      num(a.current_humidity) !== null ? mini("mdi:water-percent", T.humidity, `${Math.round(num(a.current_humidity))}%`, "humidity") : "",
      ctrl && num(ctrl.a.target_setpoint) !== null ? mini("mdi:target", T.target_short, this._temp(ctrl.a.target_setpoint), "target") : "",
    ].join("");
    return `
      <div class="head">
        <div class="name big-name" data-action="more-info" data-value="${this._climateId}">${esc(this._name(cs))}</div>
        <div class="chips">${this._chips(cs, ctrl)}</div>
      </div>
      <div class="main">
        ${this._dial(cs, "normal")}
        <div class="side">
          <div class="minis">${tiles}</div>
          ${range ? `<div class="range-steppers">${this._stepper(cs, "target_temp_low", T.low)}${this._stepper(cs, "target_temp_high", T.high)}</div>` : ""}
        </div>
      </div>
      ${hvac ? this._segments(hvac) : ""}
      ${preset ? this._segments(preset) : ""}
      ${others.length || this._humidityControl(cs) ? `<div class="extras">${others.map((l) => this._menuButton(l, true)).join("")}${this._humidityControl(cs)}</div>` : ""}
      ${ctrl ? `
        <div class="smart-row">
          <div class="next tone-${next.tone}"><ha-icon icon="${next.icon}"></ha-icon><span>${next.text}</span></div>
          ${this._toggle(ctrl.active)}
        </div>` : ""}`;
  }

  /* extra: the full thermostat overview */
  _extra(cs) {
    const T = this._t;
    const a = cs.attributes;
    const ctrl = this._controller();
    const lists = this._optionLists(cs);
    const hvac = lists.find((l) => l.name === "hvac");
    const preset = lists.find((l) => l.name === "preset");
    const others = lists.filter((l) => l.name === "fan" || l.name === "swing");
    const range = Object.keys(this._targets(cs)).length === 2 && cs.state !== "off";
    const hist = this._history;
    const tile = (icon, label, value, cls) => `
      <div class="tile ${cls}"><ha-icon icon="${icon}"></ha-icon>
        <div class="tile-value">${value}</div><div class="tile-label">${label}</div></div>`;
    let heated = null;
    let avg = null;
    if (hist) {
      heated = hist.heating.reduce((sum, [s, e]) => sum + (e - s), 0);
      // time-weighted average of the measured temperature
      let area = 0;
      let span = 0;
      hist.current.forEach((p, i) => {
        const end = i + 1 < hist.current.length ? hist.current[i + 1].t : hist.end;
        const s = Math.max(p.t, hist.start);
        if (end > s) {
          area += p.v * (end - s);
          span += end - s;
        }
      });
      avg = span ? area / span : null;
    }
    const tiles = [
      tile("mdi:home-thermometer", T.inside, this._temp(a.current_temperature), "inside"),
      ctrl && num(ctrl.a.t_out) !== null ? tile("mdi:weather-partly-cloudy", T.outside, this._temp(ctrl.a.t_out), "outside") : "",
      num(a.current_humidity) !== null ? tile("mdi:water-percent", T.humidity, `${Math.round(num(a.current_humidity))}%`, "humidity") : "",
      ctrl && num(ctrl.a.target_setpoint) !== null ? tile("mdi:target", T.target_short, this._temp(ctrl.a.target_setpoint), "target") : "",
      ctrl && num(ctrl.a.heat_up_minutes_now) !== null ? tile("mdi:timer-outline", T.heat_up, this._duration(num(ctrl.a.heat_up_minutes_now) * 60000), "heatup") : "",
      heated !== null ? tile("mdi:fire", T.heating_24h, this._duration(heated), "heating") : "",
    ].filter(Boolean).join("");

    let smart = "";
    if (ctrl) {
      const ca = ctrl.a;
      const next = this._nextAction(ca);
      const now = Date.now();
      const rows = [];
      const preheat = toMs(ca.preheat_start);
      const stop = toMs(ca.stop_at);
      const change = toMs(ca.next_change);
      if (preheat !== null && preheat > now && !ca.in_comfort) {
        rows.push(["mdi:clock-start", T.preheat_start, `${this._time(preheat)} · ${fmt(T.in, { d: this._duration(preheat - now) })}`, "heat"]);
      }
      if (stop !== null && stop > now && ca.in_comfort) {
        rows.push(["mdi:timer-sand", T.optimal_stop, `${this._time(stop)} · ${fmt(T.in, { d: this._duration(stop - now) })}`, "coast"]);
      }
      if (change !== null) {
        rows.push(["mdi:calendar-clock", T.next_change, `${this._time(change)} · ${fmt(T.in, { d: this._duration(change - now) })}`, "idle"]);
      }
      const conf = num(ca.confidence);
      if (conf !== null) {
        rows.push(["mdi:brain", T.confidence, `${Math.round(conf * 100)}%`, "target"]);
      }
      smart = `
        <div class="section smart">
          <div class="section-head">
            <div class="section-title"><ha-icon icon="mdi:robot-outline"></ha-icon>${T.smart}</div>
            ${this._toggle(ctrl.active)}
          </div>
          <div class="chips">
            <span class="chip status-${ctrl.st.state}" data-action="more-info" data-value="${this._statusId}">${T.status[ctrl.st.state] || esc(ctrl.st.state)}</span>
            ${ca.reason ? `<span class="chip reason-${ca.reason}">${T.reason[ca.reason] || esc(ca.reason)}</span>` : ""}
          </div>
          <div class="next tone-${next.tone}"><ha-icon icon="${next.icon}"></ha-icon><span>${next.text}</span></div>
          <div class="rows">
            ${rows.map(([icon, label, value, cls]) => `
              <div class="row ${cls}"><ha-icon icon="${icon}"></ha-icon><span>${label}</span><b>${value}</b></div>`).join("")}
          </div>
          <div class="note">${ctrl.active ? T.manual_note : T.shadow_note}</div>
        </div>`;
    }

    const ecoNote = a.preset_mode === "eco" && num(a.temperature) === null && num(a.target_temp_low) === null
      ? `<div class="note center">${T.eco_note}</div>` : "";

    return `
      <div class="hero">
        <div class="head">
          <div class="name big-name" data-action="more-info" data-value="${this._climateId}">${esc(this._name(cs))}</div>
          <div class="chips">${this._chips(cs, null)}</div>
        </div>
        ${this._dial(cs, "extra")}
        ${range ? `<div class="range-steppers center">${this._stepper(cs, "target_temp_low", T.low)}${this._stepper(cs, "target_temp_high", T.high)}</div>` : ""}
        ${ecoNote}
      </div>
      <div class="tiles">${tiles}</div>
      ${hvac ? `<div class="section"><div class="section-title"><ha-icon icon="mdi:power-settings"></ha-icon>${T.mode}</div>${this._segments(hvac, true)}</div>` : ""}
      ${preset ? `<div class="section"><div class="section-title"><ha-icon icon="mdi:tune-variant"></ha-icon>${T.preset_label}</div>${this._segments(preset, true)}</div>` : ""}
      ${others.length || this._humidityControl(cs) ? `<div class="section extras">${others.map((l) => this._menuButton(l, true)).join("")}${this._humidityControl(cs)}</div>` : ""}
      ${smart}
      ${hist ? this._sparkline(hist, avg) : ""}`;
  }

  _sparkline(hist, avg) {
    const T = this._t;
    const W = Math.max(Math.round((this._width || 500) - 4), 260);
    const H = 120;
    const pad = { l: 30, r: 8, t: 10, b: 30 };
    const { start, end } = hist;
    const values = [...hist.current.map((p) => p.v), ...hist.setpoint.map((p) => p.v)].filter(
      (v) => v !== null
    );
    if (!values.length) return "";
    const lo = Math.floor(Math.min(...values) - 0.5);
    const hi = Math.ceil(Math.max(...values) + 0.5);
    const x = (t) => pad.l + ((Math.max(t, start) - start) / (end - start)) * (W - pad.l - pad.r);
    const bottom = H - pad.b;
    const y = (v) => pad.t + (1 - (v - lo) / (hi - lo || 1)) * (bottom - pad.t);
    const path = (pts, step) => {
      let d = "";
      let pen = false;
      for (const p of pts) {
        if (p.v === null) {
          pen = false;
          continue;
        }
        if (!pen) d += `M${x(p.t)},${y(p.v)}`;
        else d += step ? `H${x(p.t)}V${y(p.v)}` : `L${x(p.t)},${y(p.v)}`;
        pen = true;
      }
      return d;
    };
    const ext = (pts) => (pts.length ? [...pts, { t: end, v: pts[pts.length - 1].v }] : pts);
    const cur = ext(hist.current);
    let areaD = "";
    if (cur.length > 1) {
      areaD = `M${x(cur[0].t)},${bottom}` + cur.map((p) => `L${x(p.t)},${y(p.v)}`).join("") + `L${x(end)},${bottom}Z`;
    }
    let grid = "";
    for (const v of [lo, (lo + hi) / 2, hi]) {
      grid += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/>
               <text class="axis" x="${pad.l - 5}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}°</text>`;
    }
    const offset = new Date().getTimezoneOffset() * 60000;
    const tickH = W < 420 ? 6 : 3;
    const first = Math.ceil((start - offset) / (tickH * HOUR)) * tickH * HOUR + offset;
    for (let t = first; t <= end; t += tickH * HOUR) {
      grid += `<text class="axis" x="${x(t)}" y="${H - 4}" text-anchor="middle">${this._time(t)}</text>`;
    }
    const strips = hist.heating
      .map(([s, e]) => `<rect class="heat" x="${x(s)}" y="${bottom + 4}" width="${Math.max(x(e) - x(s), 1.5)}" height="6" rx="2"/>`)
      .join("");
    return `
      <div class="section">
        <div class="section-head">
          <div class="section-title"><ha-icon icon="mdi:chart-bell-curve-cumulative"></ha-icon>${T.last_24h}</div>
          ${avg !== null ? `<span class="muted">${T.avg_24h}: <b>${this._temp(avg)}</b></span>` : ""}
        </div>
        <svg class="spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
          <defs>
            <linearGradient id="spark-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="var(--at-inside)" stop-opacity="0.28"/>
              <stop offset="1" stop-color="var(--at-inside)" stop-opacity="0"/>
            </linearGradient>
          </defs>
          ${grid}
          <path class="area" d="${areaD}"/>
          <path class="sp" d="${path(ext(hist.setpoint), true)}"/>
          <path class="cur" d="${path(cur, false)}"/>
          ${strips}
        </svg>
        <div class="legend">
          <span><i class="l inside"></i>${T.inside}</span>
          <span><i class="l setpoint"></i>${T.setpoint}</span>
          <span><i class="b heat"></i>${T.action.heating}</span>
        </div>
      </div>`;
  }
}

const DIAL = {
  C: 130,
  R: 100,
  W: 16,
  START: 135,
  SWEEP: 270,
  ORIGIN: -12,
  VIEW: 284,
};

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
    --at-idle: #5c9ded;
    --at-off: #9e9e9e;
    display: block;
  }
  :host(.menu-open) { position: relative; z-index: 6; }
  ha-card { overflow: visible; height: 100%; box-sizing: border-box; }
  .wrap { padding: 16px; display: flex; flex-direction: column; gap: 16px; container-type: inline-size;
          border-radius: var(--ha-card-border-radius, 12px); color: var(--primary-text-color); }
  .wrap.mode-compact { padding: 10px 12px; }
  .wrap[data-tone="heat"] { --mode-color: var(--at-heat); }
  .wrap[data-tone="cool"] { --mode-color: var(--at-cool); }
  .wrap[data-tone="idle"] { --mode-color: var(--at-idle); }
  .wrap[data-tone="fan"] { --mode-color: var(--at-coast); }
  .wrap[data-tone="off"] { --mode-color: var(--at-off); }
  .empty { color: var(--secondary-text-color); }
  ha-icon { --mdc-icon-size: 20px; }
  button { font: inherit; color: inherit; }

  /* shared bits */
  .head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
  .name { font-weight: 600; color: var(--primary-text-color); cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .big-name { font-size: 1.3em; }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; }
  .chip {
    display: inline-flex; align-items: center; gap: 4px; font-size: 0.78em; font-weight: 600;
    padding: 4px 10px; border-radius: 999px; color: var(--primary-text-color);
    background: color-mix(in srgb, var(--chip-color, var(--secondary-text-color)) 18%, transparent);
    --mdc-icon-size: 15px;
  }
  .chip ha-icon { color: var(--chip-color, var(--secondary-text-color)); }
  .chip[data-action] { cursor: pointer; }
  .chip.tone-heat { --chip-color: var(--at-heat); }
  .chip.tone-cool { --chip-color: var(--at-cool); }
  .chip.tone-idle { --chip-color: var(--at-idle); }
  .chip.tone-fan { --chip-color: var(--at-coast); }
  .chip.tone-off { --chip-color: var(--at-off); }
  .chip.tone-heat ha-icon { animation: flicker 1.6s ease-in-out infinite; }
  .chip.status-active { --chip-color: var(--at-comfort); }
  .chip.status-shadow, .chip.status-learning { --chip-color: var(--at-target); }
  .chip.status-manual_override { --chip-color: var(--at-heat); }
  .chip.reason-preheat { --chip-color: var(--at-heat); }
  .chip.reason-comfort { --chip-color: var(--at-comfort); }
  .chip.reason-optimal_stop { --chip-color: var(--at-coast); }
  .chip.reason-eco { --chip-color: var(--at-cool); }
  @keyframes flicker { 50% { opacity: 0.55; transform: scale(0.9); } }

  .round {
    display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
    width: 42px; height: 42px; border-radius: 50%; border: none; padding: 0;
    background: color-mix(in srgb, var(--mode-color) 16%, var(--card-background-color, #fff));
    color: var(--primary-text-color); transition: transform .12s, background .2s;
    box-shadow: 0 1px 3px rgba(0,0,0,.12);
  }
  .round:hover { background: color-mix(in srgb, var(--mode-color) 28%, var(--card-background-color, #fff)); }
  .round:active { transform: scale(0.9); }
  .round.small { width: 32px; height: 32px; --mdc-icon-size: 18px; }
  .stepper { display: inline-flex; align-items: center; gap: 6px; }
  .stepper-value { min-width: 48px; text-align: center; font-weight: 600; font-size: 1.05em; color: var(--primary-text-color); }
  .stepper-label { font-size: 0.8em; color: var(--secondary-text-color); margin-right: 2px; }
  .range-steppers { display: flex; gap: 14px; flex-wrap: wrap; }
  .range-steppers.center { justify-content: center; }

  .toggle {
    display: inline-flex; align-items: center; gap: 8px; border: none; cursor: pointer; flex: none;
    background: color-mix(in srgb, var(--secondary-text-color) 14%, transparent);
    color: var(--primary-text-color); padding: 6px 12px 6px 6px; border-radius: 999px; font-size: 0.85em;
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

  .next {
    display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px;
    font-size: 0.92em; color: var(--primary-text-color);
    background: color-mix(in srgb, var(--next-color) 12%, transparent);
    border-left: 4px solid var(--next-color);
  }
  .next ha-icon { color: var(--next-color); flex: none; }
  .tone-heat { --next-color: var(--at-heat); }
  .tone-comfort { --next-color: var(--at-comfort); }
  .tone-coast { --next-color: var(--at-coast); }
  .tone-idle { --next-color: var(--at-cool); }
  .tone-warn { --next-color: var(--warning-color, #ffa000); }
  .note { font-size: 0.8em; color: var(--secondary-text-color); }
  .note.center { text-align: center; }
  .muted { font-size: 0.8em; color: var(--secondary-text-color); }
  .muted b { color: var(--primary-text-color); }

  /* drop-down menus */
  .menu-wrap { position: relative; }
  .menu-btn {
    display: inline-flex; align-items: center; gap: 2px; cursor: pointer; border: none;
    height: 36px; padding: 0 4px 0 9px; border-radius: 12px;
    background: color-mix(in srgb, var(--secondary-text-color) 12%, transparent);
    color: var(--primary-text-color);
  }
  .menu-btn .chev { --mdc-icon-size: 16px; opacity: .6; transition: transform .2s; }
  .menu-wrap.open .menu-btn .chev { transform: rotate(180deg); }
  .menu-btn.labelled { height: 44px; padding: 0 6px 0 10px; gap: 8px; }
  .menu-text { display: flex; flex-direction: column; text-align: left; font-size: 0.9em; line-height: 1.15; }
  .menu-text small { font-size: 0.75em; color: var(--secondary-text-color); }
  .menu-btn.m-hvac.v-heat ha-icon:first-child { color: var(--at-heat); }
  .menu-btn.m-hvac.v-cool ha-icon:first-child { color: var(--at-cool); }
  .menu-btn.m-preset.v-eco ha-icon:first-child { color: var(--at-comfort); }
  .menu-btn.m-preset.v-away ha-icon:first-child { color: var(--at-target); }
  .menu-btn.m-preset.v-home ha-icon:first-child { color: var(--at-idle); }
  .menu {
    position: absolute; right: 0; top: calc(100% + 6px); min-width: 190px; z-index: 10;
    background: var(--card-background-color, #fff); color: var(--primary-text-color);
    border: 1px solid var(--divider-color, rgba(127,127,127,.25)); border-radius: 14px;
    box-shadow: 0 10px 30px rgba(0,0,0,.25); padding: 6px; animation: pop .14s ease-out;
  }
  @keyframes pop { from { opacity: 0; transform: translateY(-4px) scale(.98); } }
  .menu-title { font-size: 0.75em; font-weight: 600; text-transform: uppercase; letter-spacing: .06em;
                color: var(--secondary-text-color); padding: 6px 10px 4px; }
  .menu-item {
    display: flex; align-items: center; gap: 10px; width: 100%; border: none; cursor: pointer;
    background: none; padding: 9px 10px; border-radius: 10px; text-align: left;
  }
  .menu-item:hover { background: color-mix(in srgb, var(--secondary-text-color) 12%, transparent); }
  .menu-item.selected { background: color-mix(in srgb, var(--mode-color) 16%, transparent); font-weight: 600; }
  .menu-item span { flex: 1; }
  .menu-item .check { color: var(--mode-color); }

  /* segmented buttons */
  .segments { display: flex; gap: 6px; flex-wrap: wrap; }
  .seg-btn {
    flex: 1 1 0; min-width: 0; display: flex; align-items: center; justify-content: center; gap: 6px;
    border: none; cursor: pointer; padding: 9px 10px; border-radius: 12px; font-size: 0.88em;
    background: color-mix(in srgb, var(--secondary-text-color) 10%, transparent);
    transition: background .2s, color .2s, box-shadow .2s;
  }
  .seg-btn span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .segments.icons .seg-btn { min-width: 40px; }
  .segments.icons .seg-btn span { display: none; }
  .segments.large .seg-btn span { white-space: normal; line-height: 1.15; font-size: 0.92em; text-align: center; }
  .segments.large .seg-btn { flex: 1 1 92px; }
  .seg-btn:hover { background: color-mix(in srgb, var(--secondary-text-color) 18%, transparent); }
  .seg-btn ha-icon { --mdc-icon-size: 18px; color: var(--secondary-text-color); }
  .seg-btn.on { --seg: var(--mode-color); font-weight: 600;
    background: color-mix(in srgb, var(--seg) 20%, transparent);
    box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--seg) 70%, transparent); }
  .seg-btn.on ha-icon { color: var(--seg); }
  .s-hvac .seg-btn.on.v-heat { --seg: var(--at-heat); }
  .s-hvac .seg-btn.on.v-cool { --seg: var(--at-cool); }
  .s-hvac .seg-btn.on.v-off { --seg: var(--at-off); }
  .s-preset .seg-btn.on.v-eco { --seg: var(--at-comfort); }
  .s-preset .seg-btn.on.v-away { --seg: var(--at-target); }
  .s-preset .seg-btn.on.v-home { --seg: var(--at-idle); }
  .s-preset .seg-btn.on.v-none { --seg: var(--at-off); }
  .segments.large .seg-btn { flex-direction: column; gap: 4px; padding: 12px 8px; }
  .segments.large .seg-btn ha-icon { --mdc-icon-size: 24px; }
  .extras { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }

  /* dial */
  .dial-box { position: relative; width: 100%; margin: 0 auto; }
  .dial-box.normal { max-width: 230px; }
  .dial-box.extra { max-width: 340px; }
  .dial { position: relative; touch-action: none; outline: none; border-radius: 50%; cursor: grab; }
  .dial.dragging { cursor: grabbing; }
  .dial:focus-visible { box-shadow: 0 0 0 2px var(--mode-color); }
  .dial-svg { width: 100%; height: auto; display: block; overflow: visible; }
  .dial-svg .track { fill: none; stroke: color-mix(in srgb, var(--secondary-text-color) 16%, transparent);
                     stroke-width: 16; stroke-linecap: round; }
  .dial-svg .seg { fill: none; stroke-width: 16; }
  .dial-svg .dim { opacity: .25; }
  .dial-svg .tick { stroke: color-mix(in srgb, var(--secondary-text-color) 45%, transparent); stroke-width: 1.4; stroke-linecap: round; }
  .dial-svg .tick.major { stroke: var(--secondary-text-color); stroke-width: 2; }
  .dial-svg .tick-label { fill: var(--secondary-text-color); font-size: 10px; }
  .dial-svg .cur { fill: var(--card-background-color, #fff); stroke: var(--primary-text-color); stroke-width: 2.5; }
  .dial-svg .ctrl { fill: var(--at-target); stroke: var(--card-background-color, #fff); stroke-width: 1.2; stroke-linejoin: round; }
  .dial-svg .knob-ring { fill: #fff; stroke: color-mix(in srgb, var(--mode-color) 45%, #fff); stroke-width: 2; }
  .dial-svg .glow { transition: opacity .4s; }
  .wrap[data-tone="heat"] .dial-svg .glow { animation: breathe 3.2s ease-in-out infinite; }
  @keyframes breathe { 50% { opacity: .55; } }
  .dial-center {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
    pointer-events: none; text-align: center; color: var(--primary-text-color);
  }
  .dial-action { display: inline-flex; align-items: center; gap: 4px; font-size: 0.78em; font-weight: 600;
                 text-transform: uppercase; letter-spacing: .08em; color: var(--mode-color); --mdc-icon-size: 16px; }
  .dial-action ha-icon { color: var(--mode-color); }
  .wrap[data-tone="heat"] .dial-action ha-icon { animation: flicker 1.6s ease-in-out infinite; }
  .big { font-size: 3.2em; font-weight: 300; line-height: 1.05; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
  .big small { font-size: 0.5em; font-weight: 400; }
  .big sup { font-size: 0.42em; font-weight: 400; vertical-align: super; margin-left: 1px; }
  .big.range { font-size: 2.2em; }
  .big.range i { font-style: normal; opacity: .5; margin: 0 2px; }
  .big-word { font-size: 2em; font-weight: 400; line-height: 1.3; }
  .dial-sub { display: flex; gap: 10px; font-size: 0.85em; color: var(--secondary-text-color); --mdc-icon-size: 15px; }
  .dial-sub span { display: inline-flex; align-items: center; gap: 2px; }
  .dial-box.normal .big { font-size: 2.5em; }
  .dial-box.normal .big.range { font-size: 1.7em; }
  .dial-box.normal .big-word { font-size: 1.5em; }
  .dial-box.extra .big { font-size: 4.2em; }
  .dial-box.extra .big.range { font-size: 2.8em; }
  .dial-box .round { position: absolute; bottom: 2%; }
  .dial-box .round.minus { left: 22%; }
  .dial-box .round.plus { right: 22%; }
  .dial-box.extra .round { width: 52px; height: 52px; --mdc-icon-size: 24px; bottom: 1%; left: auto; }
  .dial-box.extra .round.minus { left: 21%; }
  .dial-box.extra .round.plus { right: 21%; }

  /* compact */
  .compact { display: flex; align-items: center; gap: 12px; }
  .bubble {
    flex: none; width: 44px; height: 44px; border-radius: 50%; border: none; cursor: pointer;
    display: flex; align-items: center; justify-content: center;
    background: color-mix(in srgb, var(--mode-color) 20%, transparent); color: var(--mode-color);
    --mdc-icon-size: 24px;
  }
  .wrap[data-tone="heat"] .bubble { box-shadow: 0 0 0 0 color-mix(in srgb, var(--at-heat) 50%, transparent); animation: pulse 2.4s infinite; }
  .wrap[data-tone="heat"] .bubble ha-icon { animation: flicker 1.6s ease-in-out infinite; }
  @keyframes pulse { 70% { box-shadow: 0 0 0 10px transparent; } 100% { box-shadow: 0 0 0 0 transparent; } }
  .info { flex: 1; min-width: 0; cursor: pointer; }
  .info .name { font-size: 1em; }
  .sub { font-size: 0.82em; color: var(--secondary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .next-mini { display: flex; align-items: center; gap: 4px; --mdc-icon-size: 14px; }
  .next-mini ha-icon { color: var(--next-color); flex: none; }
  .next-mini span { overflow: hidden; text-overflow: ellipsis; }
  .actions { display: flex; align-items: center; gap: 6px; flex: none; }
  .icon-btn {
    width: 36px; height: 36px; border-radius: 12px; border: none; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center;
    background: color-mix(in srgb, var(--secondary-text-color) 12%, transparent);
  }
  .icon-btn.auto.on { background: color-mix(in srgb, var(--at-comfort) 22%, transparent); color: var(--at-comfort); }
  @container (max-width: 460px) {
    .compact { flex-wrap: wrap; }
    .compact .actions { width: 100%; justify-content: space-between; }
  }

  /* normal */
  .main { display: grid; grid-template-columns: minmax(170px, 230px) 1fr; gap: 16px; align-items: center; }
  .side { display: flex; flex-direction: column; gap: 12px; }
  .minis { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
  .mini {
    display: flex; align-items: center; gap: 8px; padding: 9px 10px; border-radius: 12px;
    background: color-mix(in srgb, var(--tile-color) 12%, transparent);
  }
  .mini ha-icon { color: var(--tile-color); flex: none; }
  .mini-value { font-weight: 600; color: var(--primary-text-color); }
  .mini-label { font-size: 0.72em; color: var(--secondary-text-color); }
  .inside { --tile-color: var(--at-inside); }
  .outside { --tile-color: var(--at-outside); }
  .humidity { --tile-color: var(--at-coast); }
  .target { --tile-color: var(--at-target); }
  .heatup { --tile-color: var(--at-setpoint); }
  .heating { --tile-color: var(--at-heat); }
  .smart-row { display: flex; align-items: center; gap: 10px; }
  .smart-row .next { flex: 1; }
  @container (max-width: 440px) {
    .main { grid-template-columns: 1fr; }
    .smart-row { flex-direction: column; align-items: stretch; }
    .smart-row .toggle { align-self: flex-end; }
  }

  /* extra */
  .mode-extra { gap: 14px; padding: 0 0 16px; }
  .mode-extra > *:not(.hero) { margin: 0 16px; }
  .hero {
    padding: 16px 16px 10px; border-radius: var(--ha-card-border-radius, 12px) var(--ha-card-border-radius, 12px) 22px 22px;
    background:
      radial-gradient(120% 80% at 50% 0%, color-mix(in srgb, var(--mode-color) 22%, transparent), transparent 70%),
      linear-gradient(180deg, color-mix(in srgb, var(--mode-color) 8%, transparent), transparent);
    display: flex; flex-direction: column; gap: 6px; transition: background .4s;
  }
  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(104px, 1fr)); gap: 10px; }
  .tile {
    border-radius: 14px; padding: 12px 8px; text-align: center;
    background: color-mix(in srgb, var(--tile-color) 12%, transparent); --mdc-icon-size: 22px;
  }
  .tile ha-icon { color: var(--tile-color); }
  .tile-value { font-size: 1.2em; font-weight: 600; margin-top: 2px; color: var(--primary-text-color); white-space: nowrap; }
  .tile-label { font-size: 0.74em; color: var(--secondary-text-color); }
  .section { display: flex; flex-direction: column; gap: 10px; }
  .section-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
  .section-title { display: flex; align-items: center; gap: 6px; font-weight: 600; color: var(--primary-text-color); --mdc-icon-size: 18px; }
  .section-title ha-icon { color: var(--secondary-text-color); }
  .smart {
    padding: 14px; border-radius: 16px;
    background: linear-gradient(135deg, color-mix(in srgb, var(--at-target) 10%, transparent), color-mix(in srgb, var(--at-inside) 8%, transparent));
    border: 1px solid color-mix(in srgb, var(--at-target) 22%, transparent);
  }
  .smart .section-title ha-icon { color: var(--at-target); }
  .rows { display: flex; flex-direction: column; gap: 6px; }
  .row { display: flex; align-items: center; gap: 8px; font-size: 0.88em; color: var(--secondary-text-color); --mdc-icon-size: 17px; }
  .row ha-icon { color: var(--tile-color, var(--secondary-text-color)); }
  .row.heat { --tile-color: var(--at-heat); }
  .row.coast { --tile-color: var(--at-coast); }
  .row.idle { --tile-color: var(--at-cool); }
  .row span { flex: 1; }
  .row b { color: var(--primary-text-color); font-weight: 600; }
  .spark { width: 100%; height: auto; display: block; overflow: visible; }
  .spark .grid { stroke: var(--divider-color, rgba(127,127,127,.2)); opacity: .6; }
  .spark .axis { fill: var(--secondary-text-color); font-size: 11px; }
  .spark path { fill: none; stroke-linejoin: round; stroke-linecap: round; }
  .spark .area { fill: url(#spark-area); stroke: none; }
  .spark .cur { stroke: var(--at-inside); stroke-width: 2.6; }
  .spark .sp { stroke: var(--at-setpoint); stroke-width: 2; }
  .spark .heat { fill: var(--at-heat); }
  .legend { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 0.75em; color: var(--secondary-text-color); }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .legend i { display: inline-block; }
  .legend .l { width: 18px; height: 0; border-top: 3px solid; border-radius: 2px; }
  .legend .l.inside { border-color: var(--at-inside); }
  .legend .l.setpoint { border-color: var(--at-setpoint); }
  .legend .b { width: 14px; height: 8px; border-radius: 2px; }
  .legend .b.heat { background: var(--at-heat); }
`;

if (!customElements.get("auto-thermostat-control-card")) {
  customElements.define("auto-thermostat-control-card", AutoThermostatControlCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "auto-thermostat-control-card",
    name: "Full Automate Thermostat control",
    description: "Thermostat card in three layouts (compact, normal, extra) with the smart controller built in.",
    preview: true,
    documentationURL: "https://github.com/poudenes/Full-Automate-Thermostat-HA",
  });
  console.info(
    `%c AUTO-THERMOSTAT-CONTROL-CARD %c ${CARD_VERSION} `,
    "color:white;background:#7c3aed;font-weight:600",
    "color:#7c3aed;background:white;font-weight:600"
  );
}
})();
