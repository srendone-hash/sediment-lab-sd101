/* Pruebas de export.js y validation.js (Fase 07/09). */
'use strict';
const T = require('./harness');
const P = require('../js/physics.js');
const SIM = require('../js/simulation.js');
const EXP = require('../js/export.js');
const VAL = require('../js/validation.js');

function parse(csv, f) {
  const body = csv.replace(/^﻿/, '').split('\r\n').filter((l) => l && !l.startsWith('#') && !l.startsWith('"#'));
  return body.map((l) => splitRow(l, f.col));
}
/* Separación de una línea CSV respetando comillas (RFC 4180). */
function splitRow(l, sep) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (q) { if (c === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === sep) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur); return out;
}

module.exports = function () {
  const d = P.computeDesign(P.makeInputs());

  T.group('Exportación CSV (§85)');
  for (const k of ['es', 'int']) {
    const f = EXP.FORMATS[k];
    const csv = EXP.resultsCSV(d, k);
    T.check(`[${k}] BOM UTF-8 presente`, csv.charCodeAt(0) === 0xFEFF);
    T.check(`[${k}] separador documentado en cabecera`, csv.includes(`«${f.col}»`) && csv.includes(`«${f.dec}»`));
    const rows = parse(csv, f);
    T.check(`[${k}] todas las filas tienen 4 columnas`, rows.every((r) => r.length === 4), JSON.stringify(rows.find((r) => r.length !== 4)));
    const tf = rows.find((r) => r[0] === 'tf');
    const back = Number(tf[2].replace(f.dec, '.'));
    T.near(`[${k}] tf leído del CSV = tf del motor`, back, d.times.tf, 1e-14);
    const s = parse(EXP.seriesCSV(d, k), f);
    T.check(`[${k}] serie completa: cabecera + 101 estados`, s.length === 102, 'filas=' + s.length);
    T.check(`[${k}] serie: 22 columnas por fila`, s.every((r) => r.length === 22));
    const half = parse(EXP.seriesCSV(d, k, d.times.tf / 2), f);
    T.check(`[${k}] serie recorrida hasta tf/2 tiene 51 estados`, half.length === 52, 'filas=' + half.length);
    const tr = parse(EXP.tracersCSV(d, k), f);
    T.check(`[${k}] trazadoras: 101 estados × 12 columnas`, tr.length === 102 && tr.every((r) => r.length === 12));
    const cv = parse(EXP.convergenceCSV(d, k), f);
    T.check(`[${k}] convergencia: ${d.terminal.iterations} iteraciones`, cv.length - 1 === d.terminal.table.length);
    const sn = parse(EXP.sensitivityCSV(P.makeInputs(), 'dp', [10e-6, 50e-6, 200e-6], k, 'm'), f);
    T.check(`[${k}] sensibilidad: 3 filas × 10 columnas`, sn.length === 4 && sn.every((r) => r.length === 10));
  }
  T.check('[es] números con coma decimal no se citan', !/"2,22/.test(EXP.resultsCSV(d, 'es')));
  T.check('[int] texto con coma se cita', EXP.table(['a'], [['x, y']], 'int').includes('"x, y"'));
  T.check('[es] texto con punto y coma se cita', EXP.table(['a'], [['x; y']], 'es').includes('"x; y"'));

  T.group('Configuración JSON');
  const js = EXP.configToJSON(d.inputs);
  const r = EXP.configFromJSON(js);
  T.check('ida y vuelta conserva todas las entradas', r.ok && Object.keys(JSON.parse(js)).filter((k) => !['formato', 'version', 'unidades'].includes(k)).every((k) => r.inputs[k] === d.inputs[k]));
  T.check('JSON inválido se rechaza', EXP.configFromJSON('{nope').ok === false);
  T.check('formato ajeno se rechaza', EXP.configFromJSON('{"a":1}').ok === false);
  const bad = JSON.parse(js); bad.dp = -1;
  T.check('entrada fuera de dominio se rechaza', EXP.configFromJSON(JSON.stringify(bad)).ok === false);

  T.group('Panel de validación (runValidationTests)');
  const rows = VAL.runValidationTests();
  const cnt = (s) => rows.filter((x) => x.state === s).length;
  T.check('sin pruebas FALLIDO', cnt('FALLIDO') === 0, rows.filter((x) => x.state === 'FALLIDO').map((x) => x.id).join(','));
  T.check('al menos 60 pruebas APROBADO', cnt('APROBADO') >= 60, 'aprobadas=' + cnt('APROBADO'));
  T.check('pruebas manuales y experimental marcadas PENDIENTE', ['M-01', 'M-02', 'M-03', 'X-01'].every((id) => (rows.find((x) => x.id === id) || {}).state === 'PENDIENTE'));
  T.check('IDs únicos', new Set(rows.map((x) => x.id)).size === rows.length);
  const vcsv = EXP.validationCSV(rows, 'es');
  T.check('reporte CSV de validación con una fila por prueba', parse(vcsv, EXP.FORMATS.es).length === rows.length + 1);
  void SIM;
};
