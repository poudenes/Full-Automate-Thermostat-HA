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
const CARD_VERSION = "0.2.2";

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
    half_life: "Half-life of cooling",
    equilibrium: "Max reachable now",
    heat_up: "Heat-up to comfort now",
    in: "in {d}",
    h_unit: "h",
    min_unit: "min",
    no_entity: "No Full Automate Thermostat status entity found.",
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
    half_life: "Halfwaardetijd afkoelen",
    equilibrium: "Max haalbaar nu",
    heat_up: "Opwarmen naar comfort nu",
    in: "over {d}",
    h_unit: "u",
    min_unit: "min",
    no_entity: "Geen Full Automate Thermostat status-entiteit gevonden.",
  },
};

const HISTORY_REFRESH_MS = 5 * 60 * 1000;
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

  static getConfigElement() {
    return undefined;
  }

  setConfig(config) {
    this._config = {
      hours_past: 12,
      hours_future: 12,
      show_header: true,
      show_chart: true,
      show_learning: true,
      ...(config || {}),
    };
    this._history = null;
    this._historyFetched = 0;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._renderSkeleton();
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
      (this._config.show_learning ? 4 : 0)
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
      const loss = -k * (t - tOut);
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
    const strip = ([s, e], cls, row) => {
      const xs = x(clampT(s));
      const xe = x(clampT(e));
      const yTop = plotBottom + 6 + row * 10;
      return xe > xs
        ? `<rect class="${cls}" x="${xs}" y="${yTop}" width="${Math.max(xe - xs, 1.5)}" height="7" rx="2"/>`
        : "";
    };
    const line = (pts, cls, step = false) => {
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
      return `<path class="${cls}" d="${d}"/>`;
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

    const comfortBands = [...hist.comfort, ...futureComfort].map((iv) => band(iv, "comfort")).join("");
    const heatStrips = hist.heating.map((iv) => strip(iv, "heat", 0)).join("");
    const plannedStrip = planned ? strip(planned, "planned", 0) : "";
    const comfortStrips = [...hist.comfort, ...futureComfort].map((iv) => strip(iv, "comfort-strip", 1)).join("");

    const comfortLine = num(a.comfort_temp) !== null
      ? `<line class="ref" x1="${pad.l}" x2="${W - pad.r}" y1="${y(num(a.comfort_temp))}" y2="${y(num(a.comfort_temp))}"/>`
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
              <stop offset="0" stop-color="var(--at-inside)" stop-opacity="0.16"/>
              <stop offset="1" stop-color="var(--at-inside)" stop-opacity="0"/>
            </linearGradient>
          </defs>
          ${comfortBands}
          ${future}
          ${grid}
          ${comfortLine}
          ${line(extendToNow(hist.setpoint), "setpoint", true)}
          ${line(extendToNow(hist.target), "target", true)}
          ${line(extendToNow(hist.outside), "outside")}
          ${line(hist.inside, "inside")}
          ${area(prediction, "predicted-area")}
          ${line(prediction, "predicted")}
          ${heatStrips}${plannedStrip}${comfortStrips}
          ${markers.join("")}
          ${dot}
          <line class="cursor" x1="0" x2="0" y1="${pad.t}" y2="${plotBottom}" visibility="hidden"/>
          <rect class="hit" x="${pad.l}" y="0" width="${W - pad.l - pad.r}" height="${H}"/>
        </svg>
        <div class="tooltip" hidden></div>
        <div class="legend">
          <span><i class="l inside"></i>${T.inside}</span>
          <span><i class="l predicted"></i>${T.predicted}</span>
          <span><i class="l outside"></i>${T.outside}</span>
          <span><i class="l setpoint"></i>${T.setpoint}</span>
          <span><i class="l target"></i>${T.target}</span>
          <span><i class="b heat"></i>${T.heating}</span>
          <span><i class="b planned"></i>${T.planned}</span>
          <span><i class="b comfort"></i>${T.comfort}</span>
        </div>
      </div>`;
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

  /* -------------------------------------------------------------- learning */
  _learning(a) {
    const T = this._t;
    const conf = Math.round((num(a.confidence) || 0) * 100);
    const r = 34;
    const circ = 2 * Math.PI * r;
    const cool = num(a.cooling_samples) || 0;
    const heat = num(a.heating_samples) || 0;
    const coolT = num(a.cooling_samples_target) || 48;
    const heatT = num(a.heating_samples_target) || 24;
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
  .svg .comfort { fill: var(--at-comfort); opacity: .13; }
  .svg .future { fill: var(--primary-text-color); opacity: .045; }
  .svg .ref { stroke: var(--at-comfort); stroke-width: 1.2; opacity: .55; }
  .svg path { fill: none; stroke-linejoin: round; stroke-linecap: round; }
  .svg .inside { stroke: var(--at-inside); stroke-width: 3; }
  .svg .predicted { stroke: var(--at-inside); stroke-width: 2.6; opacity: .6; }
  .svg .predicted-area { fill: url(#at-pred); stroke: none; }
  .svg .outside { stroke: var(--at-outside); stroke-width: 2.2; }
  .svg .setpoint { stroke: var(--at-setpoint); stroke-width: 2.2; }
  .svg .target { stroke: var(--at-target); stroke-width: 2.2; }
  .svg .heat { fill: var(--at-heat); }
  .svg .planned { fill: color-mix(in srgb, var(--at-heat) 35%, transparent); stroke: var(--at-heat); stroke-width: 1.2; }
  .svg .comfort-strip { fill: var(--at-comfort); opacity: .8; }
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
  .legend i { display: inline-block; }
  .legend .l { width: 18px; height: 0; border-top: 3px solid; border-radius: 2px; }
  .legend .l.inside { border-color: var(--at-inside); }
  .legend .l.predicted { border-color: color-mix(in srgb, var(--at-inside) 60%, transparent); }
  .legend .l.outside { border-color: var(--at-outside); }
  .legend .l.setpoint { border-color: var(--at-setpoint); }
  .legend .l.target { border-color: var(--at-target); }
  .legend .b { width: 14px; height: 8px; border-radius: 2px; }
  .legend .b.heat { background: var(--at-heat); }
  .legend .b.planned { background: color-mix(in srgb, var(--at-heat) 35%, transparent); border: 1.2px solid var(--at-heat); box-sizing: border-box; }
  .legend .b.comfort { background: color-mix(in srgb, var(--at-comfort) 80%, transparent); }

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
  .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 10px; margin-top: 14px; }
  .stat { border-radius: 12px; padding: 10px; background: color-mix(in srgb, var(--secondary-text-color) 8%, transparent); }
  .stat-value { font-weight: 600; font-size: 1.05em; color: var(--primary-text-color); }
  .stat-label { font-size: 0.75em; color: var(--secondary-text-color); }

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
