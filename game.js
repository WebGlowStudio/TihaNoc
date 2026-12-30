(() => {
"use strict";
const stage = document.getElementById("stage");
const canvas = document.getElementById("scene");
const ctx = canvas.getContext("2d");
const fadeEl = document.getElementById("fade");
const introEl = document.getElementById("intro");
const endEl = document.getElementById("end");
const capTitle = document.getElementById("capTitle");
const capHint = document.getElementById("capHint");
const lvlNum = document.getElementById("lvlNum");
const lvlName = document.getElementById("lvlName");
const soundBtn = document.getElementById("soundBtn");
const levelBtns = [...document.querySelectorAll("#levels button")];

const LEVELS = [
  { name: "Tiha ulica", title: "Ugasi svetla", hint: "Dodirni svaki osvetljeni prozor" },
  { name: "Tihe zvezde", title: "Poveži sazvežđe", hint: "Dodiruj zvezde redom, od one koja svetli" },
  { name: "Oblaci preko meseca", title: "Prekrij mesec", hint: "Dodirni ili povuci oblak preko meseca" },
  { name: "Sveće u sobi", title: "Ugasi sveće", hint: "Dodirni sveću da je ugasiš. Mia i Molly spavaju" },
  { name: "Talasi disanja", title: "Uspavanka", hint: "Prati krug ili ga dodirni za sporiji dah" },
];

let W = 390, H = 844, DPR = 1;
let level = 1;
let mode = "intro"; // intro | play | done | end
let transitioning = false;
let t0 = performance.now();
const now = () => (performance.now() - t0) / 1000;

function resize() {
  const r = stage.getBoundingClientRect();
  W = Math.max(1, Math.round(r.width));
  H = Math.max(1, Math.round(r.height));
  DPR = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (state) state.layout();
}
window.addEventListener("resize", resize);

/* ---------------- audio ---------------- */
const Audio_ = {
  on: false, ctx: null, master: null, rain: null,
  ensure() {
    if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.master.connect(c.destination);
    // brown noise rain
    const len = c.sampleRate * 4;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.2;
    }
    // crossfade loop ends
    const src = c.createBufferSource();
    src.buffer = buf; src.loop = true;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass"; lp.frequency.value = 420; lp.Q.value = 0.4;
    const g = c.createGain(); g.gain.value = 0.55;
    // slow swell
    const lfo = c.createOscillator(); lfo.frequency.value = 0.06;
    const lfoG = c.createGain(); lfoG.gain.value = 0.18;
    lfo.connect(lfoG); lfoG.connect(g.gain); lfo.start();
    src.connect(lp); lp.connect(g); g.connect(this.master);
    src.start();
    this.rain = g;
  },
  set(on) {
    this.on = on;
    soundBtn.textContent = on ? "Zvuk: UKLJ" : "Zvuk: ISKLJ";
    soundBtn.setAttribute("aria-pressed", on ? "true" : "false");
    if (on) this.ensure();
    if (this.ctx) {
      const t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(on ? 0.16 : 0, t, 0.8);
    }
  },
  note(i = 0, vol = 0.5) {
    if (!this.on || !this.ctx) return;
    const c = this.ctx;
    const scale = [220.0, 261.63, 293.66, 329.63, 392.0, 440.0];
    const f = scale[((i % scale.length) + scale.length) % scale.length];
    const t = c.currentTime;
    const o = c.createOscillator(); o.type = "sine"; o.frequency.value = f;
    const o2 = c.createOscillator(); o2.type = "sine"; o2.frequency.value = f * 2.0;
    const g = c.createGain();
    const g2 = c.createGain(); g2.gain.value = 0.12;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22 * vol, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1200;
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(lp); lp.connect(this.master);
    o.start(t); o2.start(t); o.stop(t + 2.8); o2.stop(t + 2.8);
  },
  breath(inhale) {
    if (!this.on || !this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.type = "sine";
    o.frequency.setValueAtTime(inhale ? 146.83 : 196.0, t);
    o.frequency.linearRampToValueAtTime(inhale ? 196.0 : 146.83, t + (inhale ? 4 : 6));
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.08, t + 1.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (inhale ? 4.2 : 6.2));
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 6.5);
  }
};
soundBtn.addEventListener("click", (e) => { e.stopPropagation(); Audio_.set(!Audio_.on); });

/* ---------------- helpers ---------------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
function rand(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

function skyGradient(top, mid, bot) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, top); g.addColorStop(0.6, mid); g.addColorStop(1, bot);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
function glow(x, y, r, color, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color.replace("A)", alpha + ")"));
  g.addColorStop(1, color.replace("A)", "0)"));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}
const AMBER = "rgba(200,162,106,A)";
const SILVER = "rgba(141,153,174,A)";

function bgStars(t, count, seed, maxY) {
  const r = rand(seed);
  for (let i = 0; i < count; i++) {
    const x = r() * W, y = r() * maxY, s = 0.4 + r() * 0.9, ph = r() * 6.28;
    const a = 0.12 + 0.16 * (0.5 + 0.5 * Math.sin(t * 0.5 + ph));
    ctx.fillStyle = "rgba(141,153,174," + a.toFixed(3) + ")";
    ctx.beginPath(); ctx.arc(x, y, s, 0, Math.PI * 2); ctx.fill();
  }
}

/* ---------------- Level 1: street ---------------- */
class Street {
  constructor() {
    const r = rand(7);
    this.flies = Array.from({ length: 16 }, () => ({ x: r(), y: 0.25 + r() * 0.55, ph: r() * 6.28, sp: 0.3 + r() * 0.5, a: r() }));
    this.windows = [];
    this.notes = [];
    this.done = false; this.doneAt = 0;
    this.layout();
  }
  layout() {
    const prev = this.windows.map(w => ({ off: w.off, t: w.t }));
    const gy = H * 0.80;
    // houses: [x, width, top, roofH] in fractions of W / absolute
    const houses = [
      { x: -0.04, w: 0.30, top: 0.50, roof: 0.06, cols: 2, rows: 2 },
      { x: 0.27, w: 0.22, top: 0.42, roof: 0.07, cols: 2, rows: 2 },
      { x: 0.50, w: 0.28, top: 0.52, roof: 0.055, cols: 2, rows: 2 },
      { x: 0.79, w: 0.25, top: 0.45, roof: 0.065, cols: 2, rows: 2 },
    ];
    this.houses = houses.map(h => ({ ...h, X: h.x * W, Wd: h.w * W, T: h.top * H, R: h.roof * H }));
    const ws = [];
    this.houses.forEach((h, hi) => {
      const ww = Math.min(26, h.Wd * 0.24), wh = ww * 1.3;
      for (let rr = 0; rr < h.rows; rr++) for (let cc = 0; cc < h.cols; cc++) {
        const cx = h.X + h.Wd * (cc === 0 ? 0.31 : 0.69);
        const cy = h.T + (gy - h.T) * (rr === 0 ? 0.27 : 0.66);
        if (hi === 1 && rr === 1 && cc === 0) { ws.push({ door: true, x: cx - ww * 0.55, y: gy - wh * 1.5, w: ww * 1.1, h: wh * 1.5, off: false, t: 0 }); continue; }
        ws.push({ x: cx - ww / 2, y: cy - wh / 2, w: ww, h: wh, off: false, t: 0 });
      }
    });
    // 4 houses * 4 = 16 -> need 12. Remove 4 lower ones? We'll keep 12 by dropping some.
    this.windows = ws;
    this.trim();
    this.windows.forEach((w, i) => { if (prev[i]) { w.off = prev[i].off; w.t = prev[i].t; } });
    this.gy = gy;
  }
  trim() {
    // drop 4 windows to get exactly 12: last house lower row both, house 3 lower right, house 1 lower right -> choose indices
    const drop = new Set();
    // indices: house i has 4 windows
    [3, 7, 11, 14].forEach(i => drop.add(i));
    this.windows = this.windows.filter((_, i) => !drop.has(i));
  }
  tap(x, y) {
    if (this.done) return;
    let best = -1, bd = 1e9;
    this.windows.forEach((w, i) => {
      if (w.off) return;
      const cx = w.x + w.w / 2, cy = w.y + w.h / 2;
      const d = Math.hypot(x - cx, y - cy);
      if (d < bd) { bd = d; best = i; }
    });
    if (best >= 0 && bd < 46) {
      const w = this.windows[best];
      w.off = true; w.t = now();
      Audio_.note(best % 6, 0.8);
      // notes rise into the open night sky above the roofs; an earlier note gently gives way
      const tn = now();
      for (const n of this.notes) if (tn - n.t < 4.6) n.t = Math.min(n.t, tn - 4.6);
      const lanes = [0.30, 0.62, 0.44, 0.24, 0.70];
      this.noteCount = (this.noteCount || 0) + 1;
      this.notes.push({ x: lanes[this.noteCount % lanes.length] * W, y: H * 0.33, t: tn, text: "Novi klijent ✓", dx: 0 });
      if (this.windows.every(q => q.off)) { this.done = true; this.doneAt = now(); }
    }
  }
  draw(t) {
    const settle = this.done ? clamp((t - this.doneAt) / 3, 0, 1) : 0;
    skyGradient("#04060D", "#070C18", "#0A1020");
    bgStars(t, 70, 11, H * 0.5);
    // moon far
    glow(W * 0.78, H * 0.17, 70, SILVER, 0.10);
    ctx.fillStyle = "rgba(141,153,174,0.42)";
    ctx.beginPath(); ctx.arc(W * 0.78, H * 0.17, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#05080F";
    ctx.beginPath(); ctx.arc(W * 0.78 - 7, H * 0.17 - 4, 15, 0, Math.PI * 2); ctx.fill();

    const gy = this.gy;
    // houses
    for (const h of this.houses) {
      ctx.fillStyle = "#0B1120";
      ctx.beginPath();
      ctx.moveTo(h.X, gy);
      ctx.lineTo(h.X, h.T);
      ctx.lineTo(h.X + h.Wd / 2, h.T - h.R);
      ctx.lineTo(h.X + h.Wd, h.T);
      ctx.lineTo(h.X + h.Wd, gy);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "rgba(141,153,174,0.07)"; ctx.lineWidth = 1; ctx.stroke();
      // chimney
      ctx.fillStyle = "#0B1120";
      ctx.fillRect(h.X + h.Wd * 0.72, h.T - h.R * 0.75, h.Wd * 0.08, h.R * 0.8);
    }
    // Ana · Studio — her own quiet little lokal, sign on the third house
    {
      const h = this.houses[2];
      const sw = Math.min(92, h.Wd * 0.78), sh = 17;
      const sx = h.X + h.Wd / 2 - sw / 2, sy = h.T + (gy - h.T) * 0.40;
      glow(sx + sw / 2, sy + sh / 2, sw * 0.8, AMBER, 0.07);
      ctx.fillStyle = "#070A14";
      roundRect(sx, sy, sw, sh, 3); ctx.fill();
      ctx.strokeStyle = "rgba(200,162,106,0.28)"; ctx.lineWidth = 1; ctx.stroke();
      ctx.font = "500 11px Cormorant Garamond, serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(200,162,106,0.62)";
      ctx.fillText("Ana · Studio", sx + sw / 2, sy + sh / 2 + 0.5);
      ctx.textBaseline = "alphabetic";
    }
    // windows
    this.windows.forEach((w, i) => {
      const flick = 0.92 + 0.08 * Math.sin(t * 1.3 + i * 1.7);
      let lit = w.off ? clamp(1 - (t - w.t) / 1.4, 0, 1) : 1;
      lit *= flick;
      const cx = w.x + w.w / 2, cy = w.y + w.h / 2;
      if (lit > 0.01) glow(cx, cy, w.w * 2.6, AMBER, 0.22 * lit);
      ctx.fillStyle = lit > 0.01 ? "rgba(" + Math.round(lerp(20, 200, lit)) + "," + Math.round(lerp(24, 162, lit)) + "," + Math.round(lerp(40, 106, lit)) + "," + (0.35 + 0.6 * lit) + ")" : "#0A0E1A";
      if (w.door) {
        ctx.beginPath();
        ctx.moveTo(w.x, w.y + w.h); ctx.lineTo(w.x, w.y + w.w * 0.5);
        ctx.arc(w.x + w.w / 2, w.y + w.w * 0.5, w.w / 2, Math.PI, 0);
        ctx.lineTo(w.x + w.w, w.y + w.h); ctx.closePath(); ctx.fill();
      } else {
        ctx.fillRect(w.x, w.y, w.w, w.h);
        ctx.strokeStyle = "rgba(4,6,13,0.8)"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(cx, w.y); ctx.lineTo(cx, w.y + w.h); ctx.moveTo(w.x, cy); ctx.lineTo(w.x + w.w, cy); ctx.stroke();
      }
      if (!w.off) {
        // gentle hint ring, very dim
        const p = 0.5 + 0.5 * Math.sin(t * 0.9 + i);
        ctx.strokeStyle = "rgba(200,162,106," + (0.05 + 0.06 * p).toFixed(3) + ")";
        ctx.beginPath(); ctx.arc(cx, cy, w.w * 1.1, 0, Math.PI * 2); ctx.stroke();
      }
    });
    // street
    const g = ctx.createLinearGradient(0, gy, 0, H);
    g.addColorStop(0, "#080C17"); g.addColorStop(1, "#04060D");
    ctx.fillStyle = g; ctx.fillRect(0, gy, W, H - gy);
    ctx.strokeStyle = "rgba(141,153,174,0.06)";
    ctx.beginPath(); ctx.moveTo(0, gy + 0.5); ctx.lineTo(W, gy + 0.5); ctx.stroke();
    // lamp post
    const lx = W * 0.5;
    ctx.strokeStyle = "#0C1222"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(lx, gy + 6); ctx.lineTo(lx, H * 0.60); ctx.stroke();
    const lampLit = 1 - settle * 0.6;
    glow(lx, H * 0.60, 60, AMBER, 0.16 * lampLit);
    ctx.fillStyle = "rgba(200,162,106," + (0.55 * lampLit).toFixed(3) + ")";
    ctx.beginPath(); ctx.arc(lx, H * 0.60, 4, 0, Math.PI * 2); ctx.fill();
    // soft golden notes drifting into the night
    this.notes = this.notes.filter(n => t - n.t < 6);
    for (const n of this.notes) {
      const k = (t - n.t) / 6;
      const a = 0.6 * Math.sin(Math.min(1, k * 1.1) * Math.PI);
      ctx.font = "500 13px Cormorant Garamond, serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgba(214,184,128," + a.toFixed(3) + ")";
      ctx.fillText(n.text, clamp(n.x + n.dx * k, 44, W - 44), n.y - k * 70);
    }
    // fireflies
    for (const f of this.flies) {
      const x = ((f.x + Math.sin(t * 0.08 * f.sp + f.ph) * 0.08) % 1) * W;
      const y = f.y * H + Math.cos(t * 0.11 * f.sp + f.ph) * 18;
      const a = (0.15 + 0.35 * (0.5 + 0.5 * Math.sin(t * 0.7 + f.ph * 3))) * (1 - settle * 0.5);
      glow(x, y, 9, "rgba(214,196,140,A)", a * 0.5);
      ctx.fillStyle = "rgba(222,204,150," + a.toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(x, y, 1.3, 0, Math.PI * 2); ctx.fill();
    }
    if (settle > 0) { ctx.fillStyle = "rgba(2,3,7," + (settle * 0.35).toFixed(3) + ")"; ctx.fillRect(0, 0, W, H); }
  }
  progress() { return this.windows.filter(w => w.off).length + " / 12"; }
  targets() { return this.windows.map(w => ({ x: w.x + w.w / 2, y: w.y + w.h / 2, done: w.off })); }
}

/* ---------------- Level 2: stars ---------------- */
class Stars {
  constructor() { this.n = 0; this.done = false; this.doneAt = 0; this.links = []; this.layout(); }
  layout() {
    const cx = W * 0.5, cy = H * 0.43, R = Math.min(W * 0.36, H * 0.22);
    // gentle crescent arc of 8 stars
    this.pts = [];
    for (let i = 0; i < 8; i++) {
      const a = lerp(-Math.PI * 0.78, Math.PI * 0.62, i / 7);
      const rr = R * (1 + 0.08 * Math.sin(i * 1.9));
      this.pts.push({ x: cx + Math.cos(a) * rr * 0.95 + W * 0.04, y: cy + Math.sin(a) * rr * 1.15 });
    }
  }
  tap(x, y) {
    if (this.done) return;
    const p = this.pts[this.n];
    if (!p) return;
    if (Math.hypot(x - p.x, y - p.y) < 52) {
      this.links.push(now());
      Audio_.note(this.n, 0.8);
      this.n++;
      if (this.n >= 8) {
        // close shape softly with a last line to first
        this.done = true; this.doneAt = now();
      }
    } else {
      // wrong star? gently nudge hint by nothing punishing
      this.nudge = now();
    }
  }
  draw(t) {
    skyGradient("#03050B", "#050914", "#080D1A");
    bgStars(t, 140, 23, H);
    // milky band
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-0.5);
    const mg = ctx.createLinearGradient(0, -H * 0.2, 0, H * 0.2);
    mg.addColorStop(0, "rgba(141,153,174,0)"); mg.addColorStop(0.5, "rgba(141,153,174,0.035)"); mg.addColorStop(1, "rgba(141,153,174,0)");
    ctx.fillStyle = mg; ctx.fillRect(-W, -H * 0.2, W * 2, H * 0.4);
    ctx.restore();

    // lines
    for (let i = 1; i < this.links.length; i++) {
      const a = this.pts[i - 1], b = this.pts[i];
      const k = clamp((t - this.links[i]) / 1.6, 0, 1);
      const e = ease(k);
      ctx.strokeStyle = "rgba(190,170,130," + (0.42 * (this.done ? 1 : 0.9)).toFixed(3) + ")";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(lerp(a.x, b.x, e), lerp(a.y, b.y, e)); ctx.stroke();
    }
    if (this.done) {
      const k = clamp((t - this.doneAt - 0.4) / 2, 0, 1);
      const a = this.pts[7], b = this.pts[0];
      ctx.strokeStyle = "rgba(190,170,130," + (0.3 * k).toFixed(3) + ")";
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(lerp(a.x, b.x, ease(k)), lerp(a.y, b.y, ease(k))); ctx.stroke();
    }
    // tarot card revealed inside the constellation
    if (this.done) {
      const k = clamp((t - this.doneAt - 0.8) / 2.2, 0, 1);
      if (k > 0) this.tarot(W * 0.5, H * 0.43, ease(k), t);
    }
    this.pts.forEach((p, i) => {
      const on = i < this.n;
      const next = i === this.n && !this.done;
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.1 + i);
      if (next) {
        const hr = 20 + 6 * pulse + (this.nudge && t - this.nudge < 1 ? 6 * (1 - (t - this.nudge)) : 0);
        glow(p.x, p.y, hr * 1.6, AMBER, 0.16 + 0.08 * pulse);
        ctx.strokeStyle = "rgba(200,162,106," + (0.22 + 0.16 * pulse).toFixed(3) + ")";
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(p.x, p.y, hr, 0, Math.PI * 2); ctx.stroke();
      }
      if (on) glow(p.x, p.y, 22, AMBER, 0.28);
      const a = on ? 0.9 : next ? 0.8 : 0.46 + 0.14 * pulse;
      ctx.fillStyle = on ? "rgba(222,196,146," + a + ")" : "rgba(170,180,198," + a.toFixed(3) + ")";
      // four-point star
      const s = on ? 5 : 4;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - s * 1.8); ctx.quadraticCurveTo(p.x, p.y, p.x + s * 1.8, p.y);
      ctx.quadraticCurveTo(p.x, p.y, p.x, p.y + s * 1.8); ctx.quadraticCurveTo(p.x, p.y, p.x - s * 1.8, p.y);
      ctx.quadraticCurveTo(p.x, p.y, p.x, p.y - s * 1.8); ctx.fill();
    });
  }
  tarot(cx, cy, k, t) {
    const cw = Math.min(W * 0.34, 132), ch = cw * 1.62;
    ctx.save();
    ctx.globalAlpha = k;
    ctx.translate(cx, cy + (1 - k) * 10);
    glow(0, 0, cw * 1.3, AMBER, 0.10 + 0.03 * Math.sin(t * 0.6));
    ctx.fillStyle = "rgba(14,18,34,0.94)";
    roundRect(-cw / 2, -ch / 2, cw, ch, 7); ctx.fill();
    ctx.strokeStyle = "rgba(200,162,106,0.6)"; ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = "rgba(200,162,106,0.20)";
    roundRect(-cw / 2 + 5, -ch / 2 + 5, cw - 10, ch - 10, 5); ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(200,162,106,0.75)";
    ctx.font = "500 12px Cormorant Garamond, serif";
    ctx.fillText("XVII", 0, -ch / 2 + 22);
    const sy = -ch * 0.08, R1 = cw * 0.24, R2 = cw * 0.10;
    glow(0, sy, cw * 0.5, AMBER, 0.18);
    ctx.fillStyle = "rgba(214,184,128,0.85)";
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 8;
      const rr = i % 2 === 0 ? R1 : R2;
      const x = Math.cos(a) * rr, y = sy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(141,153,174,0.5)";
    [[-0.32, -0.2], [0.33, -0.16], [-0.28, 0.12], [0.3, 0.14], [0, -0.36], [-0.12, 0.24], [0.14, 0.26]].forEach(([a, b]) => {
      ctx.beginPath(); ctx.arc(a * cw, sy + b * cw, 1.3, 0, Math.PI * 2); ctx.fill();
    });
    ctx.fillStyle = "rgba(222,194,140,0.92)";
    ctx.font = "500 18px Cormorant Garamond, serif";
    ctx.fillText("Zvezda", 0, ch / 2 - 34);
    ctx.fillStyle = "rgba(160,170,190,0.8)";
    ctx.font = "400 11px Nunito, sans-serif";
    ctx.fillText("Mir i sreća", 0, ch / 2 - 17);
    ctx.restore();
  }
  progress() { return this.n + " / 8"; }
  targets() { return this.pts.map((p, i) => ({ x: p.x, y: p.y, done: i < this.n, next: i === this.n })); }
}

/* ---------------- Level 3: clouds ---------------- */
class Clouds {
  constructor() { this.covered = 0; this.done = false; this.doneAt = 0; this.drag = null; this.layout(); }
  layout() {
    const old = this.clouds;
    const spots = [
      [0.14, 0.20], [0.84, 0.22], [0.10, 0.47], [0.90, 0.50], [0.16, 0.62], [0.84, 0.62],
    ];
    this.moon = { x: W * 0.5, y: H * 0.40, r: Math.min(W * 0.17, H * 0.1) };
    this.clouds = spots.map((s, i) => {
      const o = old && old[i];
      return { hx: s[0] * W, hy: s[1] * H, x: s[0] * W, y: s[1] * H, w: W * 0.30, h: H * 0.07,
        state: o ? o.state : "idle", k: o ? o.k : 0, from: null, slot: o ? o.slot : -1, ph: i * 1.3 };
    });
    if (old) this.clouds.forEach((c, i) => { if (c.state === "idle") { c.x = c.hx; c.y = c.hy; } });
  }
  slotPos(i) {
    const m = this.moon;
    const offs = [[-0.5, -0.35], [0.5, -0.3], [-0.55, 0.3], [0.55, 0.35], [0, -0.05], [0.05, 0.55]];
    return { x: m.x + offs[i][0] * m.r * 1.3, y: m.y + offs[i][1] * m.r * 1.3 };
  }
  hit(x, y) {
    let best = null, bd = 1e9;
    for (const c of this.clouds) {
      if (c.state !== "idle" && c.state !== "drag") continue;
      const d = Math.hypot((x - c.x) / (c.w * 0.6), (y - c.y) / (c.h * 1.1));
      if (d < 1.25 && d < bd) { bd = d; best = c; }
    }
    return best;
  }
  send(c) {
    c.state = "moving"; c.k = 0; c.from = { x: c.x, y: c.y }; c.slot = this.covered; c.start = now();
    this.covered++;
    Audio_.note(c.slot + 1, 0.6);
    if (this.covered >= 6) { this.pendingDone = true; }
  }
  down(x, y) { const c = this.hit(x, y); if (c) { this.drag = { c, sx: x, sy: y, ox: c.x, oy: c.y, moved: false }; c.state = "drag"; } }
  move(x, y) {
    const d = this.drag; if (!d) return;
    if (Math.hypot(x - d.sx, y - d.sy) > 8) d.moved = true;
    d.c.x = d.ox + (x - d.sx); d.c.y = d.oy + (y - d.sy);
  }
  up(x, y) {
    const d = this.drag; if (!d) return;
    this.drag = null;
    const c = d.c;
    const m = this.moon;
    if (!d.moved) { this.send(c); return; }
    if (Math.hypot(c.x - m.x, c.y - m.y) < m.r * 2.2) { this.send(c); }
    else { c.state = "back"; c.from = { x: c.x, y: c.y }; c.start = now(); }
  }
  update(t) {
    for (const c of this.clouds) {
      if (c.state === "moving") {
        const k = clamp((t - c.start) / 3.2, 0, 1);
        const s = this.slotPos(c.slot);
        c.x = lerp(c.from.x, s.x, ease(k)); c.y = lerp(c.from.y, s.y, ease(k));
        if (k >= 1) { c.state = "placed"; c.placedAt = t; }
      } else if (c.state === "placed") {
        const s = this.slotPos(c.slot);
        c.x = s.x + Math.sin(t * 0.25 + c.ph) * 4; c.y = s.y + Math.cos(t * 0.2 + c.ph) * 3;
      } else if (c.state === "back") {
        const k = clamp((t - c.start) / 1.6, 0, 1);
        c.x = lerp(c.from.x, c.hx, ease(k)); c.y = lerp(c.from.y, c.hy, ease(k));
        if (k >= 1) c.state = "idle";
      } else if (c.state === "idle") {
        c.x = c.hx + Math.sin(t * 0.18 + c.ph) * 6; c.y = c.hy + Math.cos(t * 0.15 + c.ph) * 3;
      }
    }
    if (this.pendingDone && !this.done && this.clouds.every(c => c.state === "placed")) { this.done = true; this.doneAt = t; }
  }
  draw(t) {
    this.update(t);
    const placed = this.clouds.filter(c => c.state === "placed").length + this.clouds.filter(c => c.state === "moving").length * 0.5;
    const dim = clamp(placed / 6, 0, 1);
    skyGradient("#04060D", "#070C18", "#090E1B");
    bgStars(t, 110, 5, H * 0.75);
    const m = this.moon;
    const bright = 1 - dim * 0.82;
    glow(m.x, m.y, m.r * 3.2, SILVER, 0.16 * bright);
    ctx.fillStyle = "rgba(160,170,190," + (0.52 * bright + 0.05).toFixed(3) + ")";
    ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2); ctx.fill();
    // soft craters
    ctx.fillStyle = "rgba(90,100,120," + (0.16 * bright).toFixed(3) + ")";
    [[-0.3, -0.2, 0.18], [0.25, 0.1, 0.13], [-0.05, 0.4, 0.1], [0.35, -0.35, 0.09]].forEach(([a, b, r]) => {
      ctx.beginPath(); ctx.arc(m.x + a * m.r, m.y + b * m.r, r * m.r, 0, Math.PI * 2); ctx.fill();
    });
    // clouds
    const order = [...this.clouds].sort((a, b) => (a.state === "placed" || a.state === "moving") - (b.state === "placed" || b.state === "moving"));
    for (const c of order) this.cloud(c, t, bright);
    // hills
    ctx.fillStyle = "#060A14";
    ctx.beginPath(); ctx.moveTo(0, H);
    ctx.lineTo(0, H * 0.80);
    ctx.quadraticCurveTo(W * 0.25, H * 0.72, W * 0.5, H * 0.79);
    ctx.quadraticCurveTo(W * 0.75, H * 0.86, W, H * 0.76);
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#04060D";
    ctx.beginPath(); ctx.moveTo(0, H);
    ctx.lineTo(0, H * 0.88);
    ctx.quadraticCurveTo(W * 0.3, H * 0.82, W * 0.6, H * 0.88);
    ctx.quadraticCurveTo(W * 0.85, H * 0.92, W, H * 0.86);
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    this.jacuzzi(t, bright);
  }
  jacuzzi(t, bright) {
    // cozy terrace with a dim steamy jacuzzi
    const ty = H * 0.745;
    ctx.fillStyle = "#070A13";
    ctx.fillRect(0, ty, W, H * 0.075);
    ctx.strokeStyle = "rgba(141,153,174,0.06)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, ty + 0.5); ctx.lineTo(W, ty + 0.5); ctx.stroke();
    // railing posts
    ctx.strokeStyle = "rgba(14,21,40,0.95)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, ty - H * 0.035); ctx.lineTo(W, ty - H * 0.035); ctx.stroke();
    for (let x = W * 0.04; x < W; x += W * 0.12) { ctx.beginPath(); ctx.moveTo(x, ty - H * 0.035); ctx.lineTo(x, ty); ctx.stroke(); }
    const cx = W * 0.5, cy = ty + H * 0.028;
    const rw = W * 0.25, rh = H * 0.026;
    // tub body
    ctx.fillStyle = "#0C1120";
    ctx.beginPath();
    ctx.moveTo(cx - rw, cy - rh * 0.2);
    ctx.lineTo(cx - rw * 0.86, cy + rh * 1.5);
    ctx.quadraticCurveTo(cx, cy + rh * 2.1, cx + rw * 0.86, cy + rh * 1.5);
    ctx.lineTo(cx + rw, cy - rh * 0.2);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(141,153,174,0.10)"; ctx.lineWidth = 1; ctx.stroke();
    // water surface, faintly moonlit
    glow(cx, cy, rw * 1.2, SILVER, 0.05 + 0.05 * bright);
    ctx.fillStyle = "rgba(40,58,86," + (0.35 + 0.25 * bright).toFixed(3) + ")";
    ctx.beginPath(); ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(141,153,174," + (0.14 + 0.12 * bright).toFixed(3) + ")";
    ctx.beginPath(); ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2); ctx.stroke();
    // ripples
    for (let i = 0; i < 3; i++) {
      const k = ((t * 0.12 + i / 3) % 1);
      ctx.strokeStyle = "rgba(141,153,174," + (0.12 * (1 - k)).toFixed(3) + ")";
      ctx.beginPath(); ctx.ellipse(cx, cy, rw * (0.2 + 0.7 * k), rh * (0.2 + 0.7 * k), 0, 0, Math.PI * 2); ctx.stroke();
    }
    // bubbles
    ctx.fillStyle = "rgba(170,182,202,0.16)";
    for (let i = 0; i < 7; i++) {
      const bx = cx + Math.sin(i * 2.3) * rw * 0.7;
      const by = cy + Math.cos(i * 1.7) * rh * 0.5 + Math.sin(t * 0.8 + i) * 1.2;
      ctx.beginPath(); ctx.arc(bx, by, 1.2 + (i % 3) * 0.5, 0, Math.PI * 2); ctx.fill();
    }
    // steam wisps rising slowly
    for (let i = 0; i < 5; i++) {
      const k = ((t * 0.06 + i / 5) % 1);
      const bx = cx + (i - 2) * rw * 0.36;
      const a = 0.16 * Math.sin(k * Math.PI);
      ctx.strokeStyle = "rgba(160,172,194," + a.toFixed(3) + ")";
      ctx.lineWidth = 2.2 - k;
      ctx.beginPath();
      for (let s = 0; s <= 16; s++) {
        const u = s / 16;
        const yy = cy - 4 - u * H * 0.11 * (0.5 + k * 0.6) - k * H * 0.03;
        const xx = bx + Math.sin(u * 5 + t * 0.4 + i * 1.3) * (4 + u * 7) + k * 6;
        if (s === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
      }
      ctx.stroke();
    }
    // small lantern on the terrace edge
    const lx = W * 0.82, ly = ty - H * 0.012;
    glow(lx, ly, 26, AMBER, 0.10);
    ctx.fillStyle = "rgba(200,162,106,0.35)";
    roundRect(lx - 4, ly - 6, 8, 11, 2); ctx.fill();
  }
  cloud(c, t, bright) {
    const w = c.w, h = c.h;
    ctx.save();
    ctx.translate(c.x, c.y);
    const over = c.state === "placed" || c.state === "moving";
    const alpha = over ? 0.86 : 0.62;
    const blobs = [[-0.34, 0.08, 0.26, 0.62], [-0.12, -0.18, 0.30, 0.85], [0.14, -0.10, 0.28, 0.78], [0.36, 0.10, 0.24, 0.6], [0, 0.12, 0.5, 0.7]];
    for (const [bx, by, br, bs] of blobs) {
      const x = bx * w, y = by * h * 1.4, r = br * w;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(30,38,60," + alpha + ")");
      g.addColorStop(0.7, "rgba(22,28,46," + (alpha * 0.7).toFixed(3) + ")");
      g.addColorStop(1, "rgba(16,21,36,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(x, y, r, r * bs, 0, 0, Math.PI * 2); ctx.fill();
    }
    // faint moonlit rim
    ctx.strokeStyle = "rgba(141,153,174," + (0.10 + 0.06 * bright).toFixed(3) + ")";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(0, 0, w * 0.46, h * 0.62, 0, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    ctx.restore();
  }
  progress() { return this.covered + " / 6"; }
  targets() { return this.clouds.map(c => ({ x: c.x, y: c.y, done: c.state !== "idle" && c.state !== "drag" && c.state !== "back" })); }
}

/* ---------------- Level 4: candles ---------------- */
class Candles {
  constructor() { this.done = false; this.doneAt = 0; this.layout(); }
  layout() {
    const old = this.items;
    this.shelfY = H * 0.46;
    const xs = [0.12, 0.25, 0.38, 0.50, 0.62, 0.75, 0.88];
    const hs = [0.075, 0.10, 0.085, 0.115, 0.08, 0.10, 0.07];
    this.items = xs.map((x, i) => ({ x: x * W, h: hs[i] * H, w: W * 0.045, out: old && old[i] ? old[i].out : false, t: old && old[i] ? old[i].t : 0, ph: i * 2.1 }));
  }
  tap(x, y) {
    if (this.done) return;
    let best = -1, bd = 1e9;
    this.items.forEach((c, i) => {
      if (c.out) return;
      const fy = this.shelfY - c.h - 12;
      const d = Math.min(Math.hypot(x - c.x, y - fy), Math.hypot(x - c.x, y - (this.shelfY - c.h / 2)));
      if (d < bd) { bd = d; best = i; }
    });
    if (best >= 0 && bd < 50) {
      const c = this.items[best];
      c.out = true; c.t = now();
      Audio_.note(best, 0.55);
      if (this.items.every(q => q.out)) { this.done = true; this.doneAt = now(); }
    }
  }
  draw(t) {
    const outN = this.items.reduce((s, c) => s + (c.out ? clamp((t - c.t) / 1.2, 0, 1) : 0), 0);
    const light = 1 - outN / 7;
    // room
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#05070F"); g.addColorStop(1, "#030409");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // warm ambient from candles
    glow(W * 0.5, this.shelfY - H * 0.08, W * 0.9, AMBER, 0.13 * light);
    // window with moonlight on left wall
    const wx = W * 0.62, wy = H * 0.12, ww = W * 0.30, wh = H * 0.24;
    ctx.fillStyle = "#070C1A";
    ctx.fillRect(wx, wy, ww, wh);
    bgStarsWindow(t, wx, wy, ww, wh);
    glow(wx + ww * 0.7, wy + wh * 0.3, ww * 0.5, SILVER, 0.12 + 0.1 * (1 - light));
    ctx.fillStyle = "rgba(141,153,174," + (0.38 + 0.12 * (1 - light)).toFixed(3) + ")";
    ctx.beginPath(); ctx.arc(wx + ww * 0.7, wy + wh * 0.3, ww * 0.13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#070C1A";
    ctx.beginPath(); ctx.arc(wx + ww * 0.7 - ww * 0.05, wy + wh * 0.3 - ww * 0.03, ww * 0.115, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#0D1322"; ctx.lineWidth = 5; ctx.strokeRect(wx, wy, ww, wh);
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(wx + ww / 2, wy); ctx.lineTo(wx + ww / 2, wy + wh); ctx.moveTo(wx, wy + wh / 2); ctx.lineTo(wx + ww, wy + wh / 2); ctx.stroke();
    // moonlight beam grows as candles go out
    ctx.save();
    ctx.globalAlpha = 0.05 + 0.07 * (1 - light);
    ctx.fillStyle = "rgba(141,153,174,1)";
    ctx.beginPath(); ctx.moveTo(wx, wy + wh); ctx.lineTo(wx + ww, wy + wh); ctx.lineTo(wx + ww * 0.6, H * 0.86); ctx.lineTo(wx - ww * 0.5, H * 0.86); ctx.closePath(); ctx.fill();
    ctx.restore();

    // shelf
    const sy = this.shelfY;
    ctx.fillStyle = "#0C0F1A";
    ctx.fillRect(W * 0.04, sy, W * 0.92, 9);
    ctx.fillStyle = "#070911";
    ctx.fillRect(W * 0.04, sy + 9, W * 0.92, 4);

    this.items.forEach((c, i) => {
      const out = c.out ? clamp((t - c.t) / 0.9, 0, 1) : 0;
      const fl = 1 - out;
      const flick = 0.85 + 0.1 * Math.sin(t * 2.1 + c.ph) + 0.05 * Math.sin(t * 3.7 + c.ph * 2);
      const top = sy - c.h;
      // body
      ctx.fillStyle = "#15121A";
      roundRect(c.x - c.w / 2, top, c.w, c.h, 3); ctx.fill();
      ctx.fillStyle = "rgba(200,162,106," + (0.10 * fl * light + 0.02).toFixed(3) + ")";
      ctx.fillRect(c.x - c.w / 2, top, c.w * 0.35, c.h);
      // wick
      ctx.strokeStyle = "#1A1A22"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(c.x, top); ctx.lineTo(c.x, top - 5); ctx.stroke();
      if (fl > 0.01) {
        const fy = top - 6;
        const fh = 15 * fl * flick, fw = 4.5 * fl;
        glow(c.x, fy - fh * 0.4, 46 * fl, AMBER, 0.30 * fl * flick);
        const sway = Math.sin(t * 1.7 + c.ph) * 1.2;
        ctx.fillStyle = "rgba(214,172,110," + (0.75 * fl).toFixed(3) + ")";
        ctx.beginPath();
        ctx.moveTo(c.x, fy - fh);
        ctx.quadraticCurveTo(c.x + fw + sway, fy - fh * 0.35, c.x, fy + 2);
        ctx.quadraticCurveTo(c.x - fw + sway, fy - fh * 0.35, c.x, fy - fh);
        ctx.fill();
        ctx.fillStyle = "rgba(236,214,170," + (0.55 * fl).toFixed(3) + ")";
        ctx.beginPath(); ctx.ellipse(c.x, fy - fh * 0.3, fw * 0.4, fh * 0.28, 0, 0, Math.PI * 2); ctx.fill();
      } else {
        // smoke curl
        const k = (t - c.t - 0.5);
        if (k > 0 && k < 6) {
          const a = 0.22 * (1 - k / 6);
          ctx.strokeStyle = "rgba(141,153,174," + a.toFixed(3) + ")";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          for (let s = 0; s <= 20; s++) {
            const u = s / 20;
            const yy = top - 6 - u * (30 + k * 12);
            const xx = c.x + Math.sin(u * 6 + k * 0.8 + c.ph) * (3 + u * 6);
            if (s === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
          }
          ctx.stroke();
        }
        // ember fading
        if (k < 2 && k > -0.5) {
          ctx.fillStyle = "rgba(200,120,70," + (0.5 * clamp(1 - k / 2, 0, 1)).toFixed(3) + ")";
          ctx.beginPath(); ctx.arc(c.x, top - 5, 1.3, 0, Math.PI * 2); ctx.fill();
        }
      }
    });

    // floor
    const fy = H * 0.66;
    ctx.fillStyle = "#060810";
    ctx.fillRect(0, fy, W, H - fy);
    ctx.strokeStyle = "rgba(141,153,174,0.05)";
    ctx.beginPath(); ctx.moveTo(0, fy); ctx.lineTo(W, fy); ctx.stroke();

    this.sideTable(t, light);
    this.dogs(t, light);
    // overall dimming
    ctx.fillStyle = "rgba(2,3,6," + ((1 - light) * 0.28).toFixed(3) + ")";
    ctx.fillRect(0, 0, W, H);
  }
  sideTable(t, light) {
    const tx = W * 0.17, top = H * 0.585, tw = W * 0.24;
    // small round table
    ctx.fillStyle = "#0B0E19";
    ctx.beginPath(); ctx.ellipse(tx, top, tw / 2, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#080B14";
    ctx.fillRect(tx - tw / 2, top, tw, 4);
    ctx.fillRect(tx - 3, top + 4, 6, H * 0.66 - top - 4);
    ctx.beginPath(); ctx.ellipse(tx, H * 0.66, tw * 0.32, 4, 0, 0, Math.PI * 2); ctx.fill();
    // tarot card "Kolo sreće" leaning on the table
    const cw = W * 0.12, ch = cw * 1.6;
    ctx.save();
    ctx.translate(tx, top - 2);
    ctx.rotate(-0.06);
    ctx.fillStyle = "#0A0D1A";
    roundRect(-cw / 2, -ch, cw, ch, 3); ctx.fill();
    ctx.strokeStyle = "rgba(200,162,106," + (0.22 + 0.18 * light).toFixed(3) + ")"; ctx.lineWidth = 1; ctx.stroke();
    // wheel
    const wy = -ch * 0.56, wr = cw * 0.28;
    ctx.strokeStyle = "rgba(200,162,106," + (0.25 + 0.25 * light).toFixed(3) + ")";
    ctx.beginPath(); ctx.arc(0, wy, wr, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, wy, wr * 0.35, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + t * 0.03;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * wr * 0.35, wy + Math.sin(a) * wr * 0.35); ctx.lineTo(Math.cos(a) * wr, wy + Math.sin(a) * wr); ctx.stroke();
    }
    ctx.fillStyle = "rgba(200,162,106," + (0.35 + 0.25 * light).toFixed(3) + ")";
    ctx.font = "500 " + Math.round(cw * 0.2) + "px Cormorant Garamond, serif";
    ctx.textAlign = "center";
    ctx.fillText("Kolo sreće", 0, -ch * 0.12);
    ctx.restore();
    // tiny studio plant beside it
    ctx.strokeStyle = "#0C1118"; ctx.lineWidth = 1.5;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath(); ctx.moveTo(tx + tw * 0.36, top - 6);
      ctx.quadraticCurveTo(tx + tw * 0.36 + i * 5, top - 18, tx + tw * 0.36 + i * 9 + Math.sin(t * 0.5) * 1.2, top - 26 + Math.abs(i) * 4);
      ctx.stroke();
    }
    ctx.fillStyle = "#0D1019";
    ctx.beginPath(); ctx.moveTo(tx + tw * 0.36 - 6, top - 7); ctx.lineTo(tx + tw * 0.36 + 6, top - 7); ctx.lineTo(tx + tw * 0.36 + 4, top); ctx.lineTo(tx + tw * 0.36 - 4, top); ctx.closePath(); ctx.fill();
  }
  dogs(t, light) {
    const base = H * 0.735;
    const breath = Math.sin(t * 0.9) * 1.6;
    // rug
    ctx.fillStyle = "#0B0D17";
    ctx.beginPath(); ctx.ellipse(W * 0.5, base + H * 0.035, W * 0.46, H * 0.045, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "rgba(141,153,174,0.06)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(W * 0.5, base + H * 0.035, W * 0.40, H * 0.036, 0, 0, Math.PI * 2); ctx.stroke();

    const s = Math.min(W / 390, H / 844) * 1.0;
    // Mia: chocolate-brown, bigger, on the left, head to the right
    this.dog(W * 0.31, base, s * 1.12, "#1C130E", "#2A1C14", breath, 1, t, light);
    // Molly: curly, slightly lighter warm brown, on the right, head to the left
    this.dog(W * 0.68, base + 2, s * 0.92, "#221A14", "#33271D", -breath, -1, t, light);

    // labels, very dim
    ctx.font = "500 12px Nunito, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(141,153,174,0.38)";
    ctx.fillText("Mia", W * 0.31, base + H * 0.062);
    ctx.fillText("Molly", W * 0.68, base + H * 0.062);

    // z z z
    [[W * 0.40, base - 70 * s, 0], [W * 0.60, base - 62 * s, 2.3]].forEach(([zx, zy, ph]) => {
      for (let i = 0; i < 3; i++) {
        const k = ((t * 0.12 + i / 3 + ph / 6) % 1);
        const a = 0.32 * Math.sin(k * Math.PI);
        const size = 9 + i * 3;
        ctx.font = "500 " + size + "px Cormorant Garamond, serif";
        ctx.fillStyle = "rgba(141,153,174," + a.toFixed(3) + ")";
        ctx.fillText("z", zx + k * 22 + i * 4, zy - k * 60);
      }
    });
  }
  dog(cx, cy, s, body, curl, breath, dir, t, light) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(dir * s, s);
    // tail curled
    ctx.strokeStyle = body; ctx.lineWidth = 9; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-52, -8); ctx.quadraticCurveTo(-78, -6, -70, -24); ctx.quadraticCurveTo(-64, -34, -56, -26); ctx.stroke();
    // body
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.ellipse(-6, -26 - breath * 0.3, 56, 26 + breath * 0.4, 0, 0, Math.PI * 2); ctx.fill();
    // head resting
    ctx.beginPath(); ctx.ellipse(44, -20, 24, 19, -0.15, 0, Math.PI * 2); ctx.fill();
    // snout
    ctx.beginPath(); ctx.ellipse(64, -14, 12, 8, 0.1, 0, Math.PI * 2); ctx.fill();
    // ear floppy
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.ellipse(36, -14, 9, 18, 0.35, 0, Math.PI * 2); ctx.fill();
    // front paw
    ctx.beginPath(); ctx.ellipse(30, -4, 20, 6, 0, 0, Math.PI * 2); ctx.fill();
    // curls: bumps along the outline
    ctx.fillStyle = curl;
    const bumps = [];
    for (let i = 0; i < 16; i++) {
      const a = Math.PI + (i / 15) * Math.PI;
      bumps.push([-6 + Math.cos(a) * 54, -26 + Math.sin(a) * 25 - breath * 0.3, 6.5]);
    }
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * 1.05 + (i / 8) * Math.PI * 0.95;
      bumps.push([44 + Math.cos(a) * 23, -22 + Math.sin(a) * 18, 5.5]);
    }
    [[-40, -20], [-22, -30], [-4, -22], [12, -32], [-30, -12], [-10, -12], [8, -16], [50, -30], [60, -22]].forEach(([x, y]) => bumps.push([x, y, 5]));
    bumps.forEach(([x, y, r], i) => {
      ctx.beginPath(); ctx.arc(x, y + Math.sin(i) * 0.5, r, 0, Math.PI * 2); ctx.fill();
    });
    // rim light from remaining candles / moon
    ctx.strokeStyle = "rgba(200,162,106," + (0.05 + 0.10 * light).toFixed(3) + ")";
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.ellipse(-6, -26 - breath * 0.3, 57, 27 + breath * 0.4, 0, Math.PI * 1.1, Math.PI * 1.85); ctx.stroke();
    // closed eye
    ctx.strokeStyle = "rgba(141,153,174,0.28)"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(50, -22, 4, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    // nose
    ctx.fillStyle = "rgba(60,48,40,0.9)";
    ctx.beginPath(); ctx.ellipse(74, -15, 3, 2.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  progress() { return this.items.filter(c => c.out).length + " / 7"; }
  targets() { return this.items.map(c => ({ x: c.x, y: this.shelfY - c.h - 10, done: c.out })); }
}
function bgStarsWindow(t, x, y, w, h) {
  const r = rand(3);
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  for (let i = 0; i < 14; i++) {
    const sx = x + r() * w, sy = y + r() * h, ph = r() * 6;
    ctx.fillStyle = "rgba(141,153,174," + (0.2 + 0.2 * Math.sin(t * 0.6 + ph)).toFixed(3) + ")";
    ctx.beginPath(); ctx.arc(sx, sy, 0.8, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/* ---------------- Level 5: breathing ---------------- */
class Breath {
  constructor() {
    this.start = now(); this.cycles = 0; this.done = false; this.doneAt = 0;
    this.phase = ""; this.lastPhase = ""; this.speed = 1; this.elapsed = 0; this.lastT = now();
    this.ripples = [];
    this.layout();
  }
  layout() {}
  tap() {
    if (this.done) return;
    this.ripples.push({ t: now() });
    Audio_.note(2, 0.3);
  }
  update(t) {
    const dt = t - this.lastT; this.lastT = t;
    this.elapsed += dt * this.speed;
    const C = 12;
    const cyc = Math.floor(this.elapsed / C);
    const u = this.elapsed % C;
    let phase, k;
    if (u < 4) { phase = "Udahni polako..."; k = ease(u / 4); }
    else if (u < 6) { phase = "Zadrži..."; k = 1; }
    else { phase = "Izdahni..."; k = 1 - ease((u - 6) / 6); }
    this.cycles = Math.min(4, cyc);
    if (cyc >= 4 && !this.done) { this.done = true; this.doneAt = t; phase = ""; k = 0.2; }
    if (phase !== this.lastPhase && !this.done) {
      if (phase.startsWith("Udahni")) Audio_.breath(true);
      if (phase.startsWith("Izdahni")) Audio_.breath(false);
      this.lastPhase = phase;
    }
    this.phase = phase; this.k = k;
    if (capTitle.textContent !== phase && mode === "play" && level === 5) {
      capTitle.style.opacity = 0;
      setTimeout(() => { if (level === 5) { capTitle.textContent = this.done ? "Mirno..." : this.phase; capTitle.style.opacity = 1; } }, 500);
    }
  }
  draw(t) {
    this.update(t);
    skyGradient("#03050B", "#050914", "#070C18");
    bgStars(t, 60, 9, H * 0.35);
    // water
    const wy = H * 0.62;
    for (let i = 0; i < 9; i++) {
      const y = wy + (H - wy) * (i / 9) + 10;
      ctx.strokeStyle = "rgba(141,153,174," + (0.05 + 0.025 * Math.sin(t * 0.4 + i)).toFixed(3) + ")";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= W; x += 6) {
        const yy = y + Math.sin(x * 0.018 + t * 0.35 + i * 0.9) * (2 + i * 0.5) + Math.sin(x * 0.041 - t * 0.22 + i) * 1.5;
        if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    // moon reflection shimmer
    for (let i = 0; i < 7; i++) {
      const y = wy + 18 + i * 16;
      const w = 26 - i * 2 + Math.sin(t * 0.5 + i) * 5;
      ctx.fillStyle = "rgba(141,153,174," + (0.05 - i * 0.005).toFixed(3) + ")";
      ctx.fillRect(W * 0.5 - w / 2 + Math.sin(t * 0.3 + i) * 4, y, w, 1.5);
    }
    const cx = W * 0.5, cy = H * 0.42;
    const k = this.k ?? 0;
    const R = lerp(Math.min(W, H) * 0.13, Math.min(W, H) * 0.27, k);
    // tap ripples
    this.ripples = this.ripples.filter(r => t - r.t < 4);
    for (const r of this.ripples) {
      const u = (t - r.t) / 4;
      ctx.strokeStyle = "rgba(200,162,106," + (0.18 * (1 - u)).toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(cx, cy, R + u * 90, 0, Math.PI * 2); ctx.stroke();
    }
    glow(cx, cy, R * 2.2, AMBER, 0.10 + 0.06 * k);
    // outer guide ring (full inhale size)
    ctx.strokeStyle = "rgba(200,162,106,0.08)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, Math.min(W, H) * 0.27, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = "rgba(200,162,106," + (0.35 + 0.25 * k).toFixed(3) + ")";
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = "rgba(200,162,106," + (0.10 + 0.08 * k).toFixed(3) + ")";
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    // inner soft disc
    glow(cx, cy, R, AMBER, 0.08 + 0.05 * k);

    // progress: 4 tiny dim stars
    const py = H * 0.42 + Math.min(W, H) * 0.27 + 46;
    for (let i = 0; i < 4; i++) {
      const x = cx + (i - 1.5) * 26;
      const on = i < this.cycles || this.done;
      if (on) glow(x, py, 12, AMBER, 0.25);
      ctx.fillStyle = on ? "rgba(200,162,106,0.75)" : "rgba(141,153,174,0.25)";
      star4(x, py, on ? 5 : 4);
    }
  }
  progress() { return this.cycles + " / 4"; }
  targets() { return []; }
}
function star4(x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y - s * 1.8); ctx.quadraticCurveTo(x, y, x + s * 1.8, y);
  ctx.quadraticCurveTo(x, y, x, y + s * 1.8); ctx.quadraticCurveTo(x, y, x - s * 1.8, y);
  ctx.quadraticCurveTo(x, y, x, y - s * 1.8); ctx.fill();
}

/* ---------------- flow ---------------- */
let state = null;
const makers = { 1: Street, 2: Stars, 3: Clouds, 4: Candles, 5: Breath };

function setCaption(l) {
  const L = LEVELS[l - 1];
  lvlNum.textContent = "Nivo " + l;
  lvlName.textContent = L.name;
  capTitle.textContent = L.title;
  capTitle.style.opacity = 1;
  capHint.textContent = L.hint;
  levelBtns.forEach(b => b.classList.toggle("active", +b.dataset.lvl === l));
}
function loadLevel(l) {
  level = l;
  state = new makers[l]();
  state.layout();
  setCaption(l);
  mode = "play";
  completedAt = 0;
}
let completedAt = 0;

function fadeTo(fn, hold = 0) {
  if (transitioning) return;
  transitioning = true;
  fadeEl.style.opacity = 1;
  setTimeout(() => {
    fn();
    setTimeout(() => { fadeEl.style.opacity = 0; transitioning = false; }, 80 + hold);
  }, 1350);
}
function goLevel(l) {
  endEl.classList.add("hidden");
  stage.classList.remove("ended");
  fadeTo(() => loadLevel(l));
}

document.getElementById("startBtn").addEventListener("click", () => {
  introEl.classList.add("hidden");
  stage.classList.remove("intro");
  loadLevel(1);
  Audio_.note(0, 0.5);
});
document.getElementById("againBtn").addEventListener("click", () => {
  fadeTo(() => {
    endEl.classList.add("hidden");
    stage.classList.remove("ended");
    loadLevel(1);
  });
});
levelBtns.forEach(b => b.addEventListener("click", () => {
  const l = +b.dataset.lvl;
  if (mode === "intro") return;
  goLevel(l);
}));

function finishLevel() {
  if (level < 5) {
    fadeTo(() => loadLevel(level + 1));
  } else {
    transitioning = true;
    fadeEl.style.transitionDuration = "4s";
    fadeEl.style.opacity = 1;
    setTimeout(() => {
      mode = "end";
      stage.classList.add("ended");
      endEl.classList.remove("hidden");
      fadeEl.style.opacity = 0;
      setTimeout(() => { fadeEl.style.transitionDuration = ""; transitioning = false; }, 4100);
    }, 4200);
  }
}

/* pointer */
let downAt = null;
canvas.addEventListener("pointerdown", (e) => {
  if (mode !== "play" || transitioning) return;
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) * (W / r.width), y = (e.clientY - r.top) * (H / r.height);
  downAt = { x, y };
  if (level === 3) state.down(x, y);
  canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (mode !== "play" || level !== 3 || !downAt) return;
  const r = canvas.getBoundingClientRect();
  state.move((e.clientX - r.left) * (W / r.width), (e.clientY - r.top) * (H / r.height));
});
function release(e) {
  if (!downAt) return;
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) * (W / r.width), y = (e.clientY - r.top) * (H / r.height);
  const d = downAt; downAt = null;
  if (mode !== "play" || transitioning) return;
  if (level === 3) { state.up(x, y); return; }
  if (Math.hypot(x - d.x, y - d.y) > 30) return;
  if (level === 5) state.tap(x, y);
  else state.tap(x, y);
}
canvas.addEventListener("pointerup", release);
canvas.addEventListener("pointercancel", () => { if (level === 3 && state.up) state.up(-999, -999); downAt = null; });

/* loop */
function frame() {
  const t = now();
  ctx.clearRect(0, 0, W, H);
  if (state) state.draw(t);
  else { skyGradient("#04060D", "#060914", "#080D1A"); bgStars(t, 80, 4, H); }
  if (state && mode === "play" && state.done && !transitioning) {
    if (!completedAt) completedAt = t;
    const wait = level === 5 ? 2.5 : level === 2 ? 7 : 3.2;
    if (t - completedAt > wait) { completedAt = 0; finishLevel(); }
  }
  requestAnimationFrame(frame);
}

stage.classList.add("intro");
resize();
state = new Street();
requestAnimationFrame(frame);

window.__tiha = {
  get level() { return level; },
  get mode() { return mode; },
  get done() { return state && state.done; },
  get transitioning() { return transitioning; },
  progress() { return state && state.progress ? state.progress() : ""; },
  targets() {
    const r = canvas.getBoundingClientRect();
    return (state && state.targets ? state.targets() : []).map(p => ({ ...p, x: r.left + p.x * (r.width / W), y: r.top + p.y * (r.height / H) }));
  },
  fastBreath() { if (state instanceof Breath) state.speed = 12; },
};
})();
