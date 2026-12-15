/*
 * SEDIMENT LAB — SD-101 · export.js
 * Exportación CSV compatible con Excel y configuraciones JSON (§85).
 * Separadores documentados:
 *   'es'  → columnas «;» y decimales «,» (Excel con configuración regional en español)
 *   'int' → columnas «,» y decimales «.» (configuración internacional)
 * Todos los archivos llevan BOM UTF-8 para que Excel lea las tildes.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./config.js'), require('./physics.js'), require('./simulation.js'));
  } else {
    root.SD101Export = factory(root.SD101Config, root.SD101Physics, root.SD101Simulation);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (CFG, P, SIM) {
  'use strict';
  const FORMATS = { es: { col: ';', dec: ',' }, int: { col: ',', dec: '.' } };

  function num(v, f) {
    if (v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v))) return '';
    if (typeof v !== 'number') return String(v);
    const s = Number(v.toPrecision(15)).toString();
    return f.dec === ',' ? s.replace('.', ',') : s;
  }
  function cell(v, f) {
    const s = typeof v === 'number' || v === null || v === undefined ? num(v, f) : String(v);
    const needs = s.includes(f.col) || /["\r\n]/.test(s); // solo se cita si contiene el separador de columnas, comillas o saltos
    return needs ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function table(headers, rows, fmtKey, meta) {
    const f = FORMATS[fmtKey] || FORMATS.es;
    const lines = [];
    (meta || []).forEach((m) => lines.push(cell('# ' + m, f)));
    lines.push(cell(`# Separador de columnas: «${f.col}» · separador decimal: «${f.dec}»`, f));
    lines.push(headers.map((h) => cell(h, f)).join(f.col));
    rows.forEach((r) => lines.push(r.map((v) => cell(v, f)).join(f.col)));
    return '﻿' + lines.join('\r\n') + '\r\n';
  }
  const stamp = (d, kind) => [`SEDIMENT LAB — SD-101 · ${kind}`, `Generado: ${new Date().toISOString()}`,
    `Modo: ${d.mode} · tf = ${d.times ? d.times.tf : '—'} s`, 'Resultados de un modelo matemático ideal; no son mediciones experimentales.'];

  function inputsCSV(d, fmt) {
    const p = d.inputs;
    const rows = [['T', 'Temperatura', p.T, '°C', 'Dato original (fija)'], ['ρf', 'Densidad del líquido', p.rhoF, 'kg/m³', p.fluidMode],
      ['μ', 'Viscosidad dinámica', p.mu, 'Pa·s', p.fluidMode], ['ρp', 'Densidad del sólido', p.rhoP, 'kg/m³', ''],
      ['dp', 'Diámetro de partícula', p.dp, 'm', ''], ['ψ', 'Esfericidad', p.psi, '—', 'Hipótesis'], ['D', 'Diámetro interno', p.D, 'm', ''],
      ['H0', 'Altura inicial de suspensión', p.H0, 'm', ''], ['α0', 'Fracción volumétrica inicial de sólidos', p.alpha0, '—', ''],
      ['εb', 'Porosidad del lecho', p.epsB, '—', 'Hipótesis'], ['g', 'Gravedad', p.g, 'm/s²', ''], ['Nt', 'Intervalos temporales', p.Nt, '—', ''],
      ['tad', 'Tiempo adicional de observación', p.tAdd, 's', '']];
    return table(['Símbolo', 'Variable', 'Valor', 'Unidad', 'Observación'], rows, fmt, stamp(d, 'Datos de entrada'));
  }

  function resultRows(d) {
    const G = d.geometry, F = d.forcesTerminal, t = d.times, h = d.hindered, fin = d.final || {};
    return [
      ['A', 'Área transversal', G.A, 'm²'], ['V0', 'Volumen inicial', G.V0, 'm³'], ['Vs0', 'Volumen inicial de sólidos', G.Vs0, 'm³'],
      ['ms0', 'Masa inicial de sólidos', G.ms0, 'kg'], ['ml0', 'Masa inicial de líquido', G.ml0, 'kg'], ['m0', 'Masa total', G.m0, 'kg'],
      ['N0', 'Número teórico de partículas', d.particle.N0, '—'], ['ρsus', 'Densidad de suspensión', G.rhoSus, 'kg/m³'],
      ['ν', 'Viscosidad cinemática', G.nu, 'm²/s'], ['H/D', 'Relación geométrica', G.HD, '—'], ['λ', 'dp/D', G.lambda, '—'],
      ['Δρ', 'Diferencia de densidades', G.drho, 'kg/m³'], ['Fg', 'Peso', F.Fg, 'N'], ['Fb', 'Empuje', F.Fb, 'N'], ['Fef', 'Peso efectivo', F.Fef, 'N'],
      ['FD', 'Arrastre terminal', F.FD, 'N'], ['a0', 'Aceleración inicial', d.forcesInitial.accel, 'm/s²'],
      ['vt,S', 'Velocidad de Stokes', d.stokes.vS, 'm/s'], ['Re,S', 'Reynolds de Stokes', d.stokes.ReS, '—'],
      ['vt', 'Velocidad terminal (Schiller–Naumann)', d.terminal.v, 'm/s'], ['Rep', 'Reynolds de partícula', d.terminal.Re, '—'],
      ['CD', 'Coeficiente de arrastre', d.terminal.CD, '—'], ['I', 'Iteraciones', d.terminal.iterations, '—'],
      ['Ar', 'Número de Arquímedes', d.archimedes, '—'], ['K', 'Criterio K de McCabe', d.mccabe.K, '—'],
      ['n', 'Exponente Richardson–Zaki', h.n, '—'], ['fh', 'Factor obstaculizado', h.fh, '—'], ['vh', 'Velocidad obstaculizada', h.vh, 'm/s'],
      ['δh', 'Reducción por concentración', h.dh, '%'], ['w', 'Velocidad efectiva', d.w, 'm/s'], ['vb', 'Crecimiento del lecho', t.vb, 'm/s'],
      ['tlibre', 'Tiempo libre H0/vt', t.tFree, 's'], ['th', 'Tiempo obstaculizado sin lecho', t.tHindered, 's'], ['tf', 'Tiempo final corregido', t.tf, 's'],
      ['hb,f', 'Altura final del lecho', t.hbf, 'm'], ['Vb,f', 'Volumen final del lecho', fin.Vb, 'm³'], ['Vc,f', 'Volumen clarificado final', fin.Vc, 'm³'],
      ['ml,b', 'Líquido retenido en el lecho', fin.mlB, 'kg'], ['mb,húmedo', 'Sedimento húmedo', fin.mWet, 'kg'],
      ['Rlíq', 'Recuperación teórica de líquido', fin.Rliq, '%'], ['ṁsed', 'Tasa de acumulación', d.massRate, 'kg/s'],
      ['τp', 'Constante de tiempo (Stokes)', d.acceleration.taup, 's'], ['t99', 'Tiempo al 99 % (Stokes)', d.acceleration.tTarget, 's']
    ];
  }
  function resultsCSV(d, fmt) { return table(['Símbolo', 'Variable', 'Valor', 'Unidad'], resultRows(d), fmt, stamp(d, 'Resultados calculados')); }

  function seriesCSV(d, fmt, uptoT) {
    const grid = SIM.timeGrid(d);
    const rows = grid.filter((g) => uptoT === undefined || g.t <= uptoT + 1e-9).map((g) => [g.step, g.t, g.F, g.hc, g.hs, g.hb, g.zi, g.Vc, g.Vsu, g.Vb,
      g.msB, g.msSu, g.mlC, g.mlSu, g.mlB, g.Rliq, g.residuals.solids, g.residuals.liquid, g.residuals.volume, g.residuals.height, g.residuals.global, g.status]);
    const kind = uptoT === undefined ? 'Serie temporal predictiva completa (101 estados)' : `Serie recorrida hasta t = ${uptoT} s`;
    return table(['i', 't [s]', 'Fsed [—]', 'hc [m]', 'hs [m]', 'hb [m]', 'zi [m]', 'Vc [m³]', 'Vsu [m³]', 'Vb [m³]', 'ms,b [kg]', 'ms,su [kg]',
      'ml,c [kg]', 'ml,su [kg]', 'ml,b [kg]', 'Rlíq [%]', 'Rs [kg]', 'Rl [kg]', 'RV [m³]', 'RH [m]', 'Rm [kg]', 'Estado'], rows, fmt, stamp(d, kind));
  }
  function tracersCSV(d, fmt) {
    const grid = SIM.timeGrid(d);
    const rows = grid.map((g) => [g.step, g.t, ...g.tracers.map((t) => t.y), ...g.tracers.map((t) => (t.deposited ? 'sedimentada' : 'suspendida'))]);
    return table(['i', 't [s]', 'y P1 [m]', 'y P2 [m]', 'y P3 [m]', 'y P4 [m]', 'y P5 [m]', 'P1', 'P2', 'P3', 'P4', 'P5'], rows, fmt, stamp(d, 'Trayectorias P1–P5'));
  }
  function convergenceCSV(d, fmt) {
    const rows = d.terminal.table.map((r) => [r.k, r.vPrev, r.Re, r.vNew, r.err, r.status]);
    return table(['Iteración', 'Velocidad anterior [m/s]', 'Reynolds [—]', 'Velocidad nueva [m/s]', 'Error relativo [—]', 'Estado'], rows, fmt, stamp(d, 'Convergencia de Schiller–Naumann'));
  }
  function sensitivityCSV(base, key, values, fmt, unit) {
    const c = P.generateSensitivityCurves(base, key, values);
    const rows = c.map((r) => [r.value, r.vS, r.vt, r.Re, r.n, r.vh, r.w, r.tf, r.hbf, r.canRun ? 'ejecutable' : r.errors.map((e) => e.code).join(' ')]);
    return table([`${key} [${unit}]`, 'vt,S [m/s]', 'vt [m/s]', 'Rep [—]', 'n [—]', 'vh [m/s]', 'w [m/s]', 'tf [s]', 'hb,f [m]', 'Estado'], rows, fmt,
      [`SEDIMENT LAB — SD-101 · Sensibilidad respecto a ${key}`, 'Las demás variables se mantienen en la configuración seleccionada.']);
  }
  function validationCSV(rows, fmt) {
    return table(['ID', 'Categoría', 'Descripción', 'Esperado', 'Obtenido', 'Error absoluto', 'Error relativo', 'Tolerancia', 'Estado'],
      rows.map((r) => [r.id, r.category, r.desc, r.expected, r.obtained, r.absErr, r.relErr, r.tol, r.state]), fmt,
      ['SEDIMENT LAB — SD-101 · Reporte de validación', 'La verificación numérica no equivale a validación experimental.']);
  }

  /* -------- Configuración JSON -------- */
  const KEYS = ['T', 'rhoF', 'mu', 'rhoP', 'dp', 'psi', 'D', 'H0', 'alpha0', 'epsB', 'g', 'Nt', 'tAdd', 'fluidMode', 'settlingMode'];
  function configToJSON(p) {
    const o = { formato: 'sd101-config', version: 1, unidades: 'SI' };
    KEYS.forEach((k) => { o[k] = p[k]; });
    return JSON.stringify(o, null, 2);
  }
  function configFromJSON(text) {
    let o;
    try { o = JSON.parse(text); } catch (e) { return { ok: false, error: 'El archivo no es JSON válido.' }; }
    if (!o || o.formato !== 'sd101-config') return { ok: false, error: 'El JSON no es una configuración SD-101 (falta formato: "sd101-config").' };
    const p = P.makeInputs();
    for (const k of KEYS) if (o[k] !== undefined) p[k] = o[k];
    const v = P.validateInputs(p);
    if (!v.valid) return { ok: false, error: 'Configuración inválida: ' + v.errors.map((e) => e.text).join(' '), inputs: p };
    return { ok: true, inputs: p };
  }

  return Object.freeze({ FORMATS, table, inputsCSV, resultRows, resultsCSV, seriesCSV, tracersCSV, convergenceCSV, sensitivityCSV,
    validationCSV, configToJSON, configFromJSON });
});
