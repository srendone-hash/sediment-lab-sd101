/* Arnés de pruebas mínimo, sin dependencias ni DOM. Uso: node tests/run-tests.js */
'use strict';
const results = [];
let current = '';

function group(name) { current = name; }

function record(name, pass, detail) {
  results.push({ group: current, name, pass: !!pass, detail: detail || '' });
}

function check(name, cond, detail) { record(name, cond, detail); }

/** Igualdad relativa: |a − b| ≤ tol·|b| (o ≤ tol si b = 0). */
function near(name, actual, expected, tol) {
  const ok = Number.isFinite(actual) && (expected === 0 ? Math.abs(actual) <= tol
    : Math.abs(actual - expected) <= tol * Math.abs(expected));
  const rel = expected === 0 ? Math.abs(actual) : Math.abs(actual - expected) / Math.abs(expected);
  record(name, ok, `obtenido=${actual} esperado=${expected} dif_rel=${rel.toExponential(2)} tol=${tol}`);
}

/** Igualdad absoluta. */
function nearAbs(name, actual, expected, tol) {
  const d = Math.abs(actual - expected);
  record(name, Number.isFinite(actual) && d <= tol, `obtenido=${actual} esperado=${expected} dif_abs=${d.toExponential(2)} tol=${tol}`);
}

/**
 * Compara con un valor de referencia publicado como texto con redondeo.
 * Tolerancia = media unidad de la última cifra publicada (+ margen de 1e-12 rel.).
 */
function nearRounded(name, actual, refText) {
  const ref = Number(refText);
  const m = refText.toLowerCase().split('e');
  const mant = m[0];
  const exp = m[1] ? Number(m[1]) : 0;
  const dec = mant.includes('.') ? mant.split('.')[1].length : 0;
  const halfUlp = 0.5 * Math.pow(10, -dec + exp);
  const tol = halfUlp + 1e-12 * Math.abs(ref);
  const d = Math.abs(actual - ref);
  record(name, Number.isFinite(actual) && d <= tol, `obtenido=${actual} ref=${refText} dif=${d.toExponential(2)} tol(½ulp)=${tol.toExponential(2)}`);
}

function summary() {
  const failed = results.filter((r) => !r.pass);
  return { total: results.length, passed: results.length - failed.length, failed, results };
}

module.exports = { group, check, near, nearAbs, nearRounded, summary };
