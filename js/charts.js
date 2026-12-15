/*
 * SEDIMENT LAB — SD-101 · charts.js
 * Gráficas en Canvas 2D, sin dependencias: ejes, títulos, unidades,
 * leyenda seleccionable, consulta de coordenadas, zoom (rueda/arrastre),
 * marcador temporal, curva predictiva completa (discontinua) frente a la
 * historia recorrida (continua), exportación PNG y CSV.
 * Las series siempre se generan desde el motor (no hay datos estáticos).
 */
(function (root) {
  'use strict';
  const PAL = ['#83D4E5', '#D5AF78', '#7BE495', '#FF8A8A', '#B79CFF', '#FFD166', '#6FA8FF', '#F2A33A'];

  function niceTicks(min, max, n) {
    if (!(max > min)) { max = min + 1; }
    const span = max - min, step0 = span / Math.max(1, n);
    const mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const err = step0 / mag;
    const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
    const out = [];
    for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    return out;
  }
  function fmt(v) {
    const a = Math.abs(v);
    if (a === 0) return '0';
    if (a >= 1e4 || a < 1e-3) return v.toExponential(2);
    return Number(v.toPrecision(4)).toString();
  }

  class Chart {
    constructor(canvas, opts) {
      this.c = canvas; this.ctx = canvas.getContext('2d');
      this.o = Object.assign({ title: '', xLabel: '', yLabel: '', logX: false, logY: false, marker: null, note: '' }, opts || {});
      this.series = []; this.view = null; this.hover = null; this.hidden = new Set();
      this.bind(); this.resize();
    }
    setSeries(series) { this.series = series.map((s, i) => Object.assign({ color: PAL[i % PAL.length] }, s)); this.draw(); }
    setMarker(x) { this.o.marker = x; this.draw(); }
    setHistoryLimit(x) { this.o.historyX = x; }
    resize() {
      const r = this.c.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
      const w = Math.max(200, r.width), h = Math.max(150, r.height);
      this.c.width = Math.round(w * dpr); this.c.height = Math.round(h * dpr);
      this.W = w; this.H = h; this.dpr = dpr; this.draw();
    }
    bounds() {
      let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
      for (const s of this.series) {
        if (this.hidden.has(s.name)) continue;
        for (const [x, y] of s.data) {
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
          if (this.o.logX && x <= 0) continue;
          if (this.o.logY && y <= 0) continue;
          xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); ymin = Math.min(ymin, y); ymax = Math.max(ymax, y);
        }
      }
      if (!Number.isFinite(xmin)) return { xmin: 0, xmax: 1, ymin: 0, ymax: 1 };
      if (ymax === ymin) { const p = Math.abs(ymax) * 0.05 || 1; ymin -= p; ymax += p; }
      if (!this.o.logY) { const pad = (ymax - ymin) * 0.06; ymin -= pad; ymax += pad; if (this.o.yZero && ymin > 0 && ymin < pad * 3) ymin = 0; }
      return { xmin, xmax, ymin, ymax };
    }
    tx(x) { const v = this.v; const f = this.o.logX ? (Math.log10(x) - Math.log10(v.xmin)) / (Math.log10(v.xmax) - Math.log10(v.xmin)) : (x - v.xmin) / (v.xmax - v.xmin); return this.L + f * (this.W - this.L - this.Rm); }
    ty(y) { const v = this.v; const f = this.o.logY ? (Math.log10(y) - Math.log10(v.ymin)) / (Math.log10(v.ymax) - Math.log10(v.ymin)) : (y - v.ymin) / (v.ymax - v.ymin); return this.H - this.B - f * (this.H - this.T - this.B); }
    ix(px) { const v = this.v; const f = (px - this.L) / (this.W - this.L - this.Rm); return this.o.logX ? Math.pow(10, Math.log10(v.xmin) + f * (Math.log10(v.xmax) - Math.log10(v.xmin))) : v.xmin + f * (v.xmax - v.xmin); }
    draw() {
      const ctx = this.ctx; if (!this.W) return;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.L = 64; this.Rm = 14; this.T = 34; this.B = 44;
      this.v = this.view || this.bounds();
      ctx.fillStyle = '#122737'; ctx.fillRect(0, 0, this.W, this.H);
      ctx.fillStyle = '#EAF5FA'; ctx.font = '600 13px "IBM Plex Sans", "Segoe UI", sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(this.o.title, 10, 18);
      if (this.o.note) { ctx.fillStyle = '#9FB3C2'; ctx.font = '11px "IBM Plex Sans", sans-serif'; ctx.fillText(this.o.note, 10, 31); }
      // ejes y rejilla
      ctx.font = '11px "IBM Plex Mono", Consolas, monospace'; ctx.strokeStyle = '#2B465A'; ctx.fillStyle = '#B8CCD8'; ctx.lineWidth = 1;
      const v = this.v;
      const xt = this.o.logX ? this.logTicks(v.xmin, v.xmax) : niceTicks(v.xmin, v.xmax, Math.max(3, Math.floor(this.W / 90)));
      const yt = this.o.logY ? this.logTicks(v.ymin, v.ymax) : niceTicks(v.ymin, v.ymax, Math.max(3, Math.floor(this.H / 50)));
      ctx.textAlign = 'center';
      for (const x of xt) { if (x < v.xmin || x > v.xmax) continue; const px = this.tx(x); ctx.beginPath(); ctx.moveTo(px, this.T); ctx.lineTo(px, this.H - this.B); ctx.stroke(); ctx.fillText(fmt(x), px, this.H - this.B + 14); }
      ctx.textAlign = 'right';
      for (const y of yt) { if (y < v.ymin || y > v.ymax) continue; const py = this.ty(y); ctx.beginPath(); ctx.moveTo(this.L, py); ctx.lineTo(this.W - this.Rm, py); ctx.stroke(); ctx.fillText(fmt(y), this.L - 5, py + 4); }
      ctx.strokeStyle = '#6E8BA0'; ctx.strokeRect(this.L, this.T, this.W - this.L - this.Rm, this.H - this.T - this.B);
      ctx.fillStyle = '#D6E6EF'; ctx.font = '12px "IBM Plex Sans", sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(this.o.xLabel, (this.L + this.W - this.Rm) / 2, this.H - 8);
      ctx.save(); ctx.translate(13, (this.T + this.H - this.B) / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(this.o.yLabel, 0, 0); ctx.restore();
      // series
      ctx.save(); ctx.beginPath(); ctx.rect(this.L, this.T, this.W - this.L - this.Rm, this.H - this.T - this.B); ctx.clip();
      for (const s of this.series) {
        if (this.hidden.has(s.name)) continue;
        const hx = s.history === false ? null : this.o.historyX;
        const pathFor = (filter) => {
          ctx.beginPath(); let started = false;
          for (const [x, y] of s.data) {
            if (!Number.isFinite(x) || !Number.isFinite(y) || (this.o.logX && x <= 0) || (this.o.logY && y <= 0) || !filter(x)) { started = false; continue; }
            const px = this.tx(x), py = this.ty(y);
            if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
          }
          ctx.stroke();
        };
        ctx.strokeStyle = s.color; ctx.lineWidth = s.width || 2;
        if (s.points) {
          ctx.fillStyle = s.color;
          for (const [x, y] of s.data) { if (!Number.isFinite(y)) continue; ctx.beginPath(); ctx.arc(this.tx(x), this.ty(y), 3, 0, 2 * Math.PI); ctx.fill(); }
          if (!s.line) continue;
        }
        if (hx === null || hx === undefined) { ctx.setLineDash(s.dashed ? [6, 4] : []); pathFor(() => true); }
        else {
          ctx.setLineDash([5, 4]); ctx.globalAlpha = 0.55; pathFor(() => true); // curva predictiva completa
          ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.lineWidth = (s.width || 2) + 0.6; pathFor((x) => x <= hx + 1e-12); // historia recorrida
        }
        ctx.setLineDash([]);
      }
      // marcador temporal
      if (Number.isFinite(this.o.marker) && this.o.marker >= v.xmin && this.o.marker <= v.xmax) {
        const px = this.tx(this.o.marker);
        ctx.strokeStyle = '#EAF5FA'; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(px, this.T); ctx.lineTo(px, this.H - this.B); ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.restore();
      // leyenda
      let lx = this.L + 8, ly = this.T + 14; ctx.textAlign = 'left'; ctx.font = '11px "IBM Plex Sans", sans-serif';
      this.legendBoxes = [];
      for (const s of this.series) {
        if (s.legend === false) continue;
        const w = ctx.measureText(s.name).width + 26;
        if (lx + w > this.W - this.Rm) { lx = this.L + 8; ly += 15; }
        ctx.globalAlpha = this.hidden.has(s.name) ? 0.35 : 1;
        ctx.fillStyle = 'rgba(14,29,43,0.75)'; ctx.fillRect(lx - 3, ly - 10, w, 14);
        ctx.fillStyle = s.color; ctx.fillRect(lx, ly - 5, 14, 3);
        ctx.fillStyle = '#EAF5FA'; ctx.fillText(s.name, lx + 18, ly);
        this.legendBoxes.push({ x: lx - 3, y: ly - 10, w, h: 14, name: s.name });
        ctx.globalAlpha = 1; lx += w + 6;
      }
      // consulta de coordenadas
      if (this.hover) {
        const h = this.hover;
        ctx.fillStyle = h.color; ctx.beginPath(); ctx.arc(h.px, h.py, 4, 0, 2 * Math.PI); ctx.fill();
        const txt = `${h.name}: x = ${fmt(h.x)}, y = ${fmt(h.y)}`;
        ctx.font = '11px "IBM Plex Mono", monospace';
        const w = ctx.measureText(txt).width + 10;
        const bx = Math.min(h.px + 8, this.W - w - 4), by = Math.max(h.py - 24, this.T);
        ctx.fillStyle = 'rgba(14,29,43,0.92)'; ctx.fillRect(bx, by, w, 18); ctx.strokeStyle = h.color; ctx.strokeRect(bx, by, w, 18);
        ctx.fillStyle = '#EAF5FA'; ctx.textAlign = 'left'; ctx.fillText(txt, bx + 5, by + 13);
      }
      if (this.sel) { ctx.fillStyle = 'rgba(131,212,229,0.15)'; ctx.fillRect(Math.min(this.sel.a, this.sel.b), this.T, Math.abs(this.sel.b - this.sel.a), this.H - this.T - this.B); }
    }
    logTicks(a, b) { const out = []; for (let e = Math.floor(Math.log10(a)); e <= Math.ceil(Math.log10(b)); e++) out.push(Math.pow(10, e)); return out; }
    bind() {
      const c = this.c;
      c.addEventListener('mousemove', (e) => {
        const r = c.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top;
        if (this.sel) { this.sel.b = mx; this.draw(); return; }
        let best = null;
        for (const s of this.series) {
          if (this.hidden.has(s.name)) continue;
          for (const [x, y] of s.data) {
            if (!Number.isFinite(y) || (this.o.logX && x <= 0) || (this.o.logY && y <= 0)) continue;
            const px = this.tx(x), py = this.ty(y), dd = (px - mx) ** 2 + (py - my) ** 2;
            if (!best || dd < best.d) best = { d: dd, px, py, x, y, name: s.name, color: s.color };
          }
        }
        this.hover = best && best.d < 900 ? best : null; this.draw();
      });
      c.addEventListener('mouseleave', () => { this.hover = null; this.sel = null; this.draw(); });
      c.addEventListener('mousedown', (e) => {
        const r = c.getBoundingClientRect(); const mx = e.clientX - r.left, my = e.clientY - r.top;
        const lg = (this.legendBoxes || []).find((b) => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
        if (lg) { if (this.hidden.has(lg.name)) this.hidden.delete(lg.name); else this.hidden.add(lg.name); this.draw(); return; }
        if (mx > this.L) this.sel = { a: mx, b: mx };
      });
      c.addEventListener('mouseup', () => {
        if (this.sel && Math.abs(this.sel.b - this.sel.a) > 8) {
          const x1 = this.ix(Math.min(this.sel.a, this.sel.b)), x2 = this.ix(Math.max(this.sel.a, this.sel.b));
          const b = this.bounds();
          this.view = { xmin: x1, xmax: x2, ymin: b.ymin, ymax: b.ymax };
        }
        this.sel = null; this.draw();
      });
      c.addEventListener('dblclick', () => { this.view = null; this.draw(); });
      c.addEventListener('wheel', (e) => {
        e.preventDefault();
        const r = c.getBoundingClientRect(); const xm = this.ix(e.clientX - r.left);
        const v = this.view || this.bounds(); const f = Math.exp(e.deltaY * 0.0015);
        this.view = { xmin: xm - (xm - v.xmin) * f, xmax: xm + (v.xmax - xm) * f, ymin: v.ymin, ymax: v.ymax };
        this.draw();
      }, { passive: false });
    }
    resetZoom() { this.view = null; this.draw(); }
    toPNG() { return this.c.toDataURL('image/png'); }
    toCSV(sep, dec) {
      const s = sep || ';', d = dec || ',';
      const f = (v) => (Number.isFinite(v) ? String(v).replace('.', d) : '');
      const lines = [`# ${this.o.title}`, `# x: ${this.o.xLabel}; y: ${this.o.yLabel}`, ['serie', this.o.xLabel, this.o.yLabel].join(s)];
      for (const se of this.series) for (const [x, y] of se.data) lines.push([se.name, f(x), f(y)].join(s));
      return lines.join('\r\n');
    }
  }
  root.SD101Charts = { Chart, PAL, niceTicks };
})(typeof globalThis !== 'undefined' ? globalThis : this);
