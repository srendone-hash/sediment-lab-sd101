#!/usr/bin/env node
/* Ejecuta todas las pruebas sin DOM: node tests/run-tests.js [--json salida.json] */
'use strict';
const fs = require('fs');
const path = require('path');
const T = require('./harness');

const suites = ['test-physics.js', 'test-simulation.js', 'test-modules.js'];
for (const s of suites) {
  const f = path.join(__dirname, s);
  if (fs.existsSync(f)) require(f)();
}
const sum = T.summary();
let lastGroup = '';
for (const r of sum.results) {
  if (r.group !== lastGroup) { console.log(`\n== ${r.group}`); lastGroup = r.group; }
  console.log(`  ${r.pass ? 'OK   ' : 'FALLA'} ${r.name}${r.pass ? '' : '  → ' + r.detail}`);
}
console.log(`\nTotal: ${sum.total} · Aprobadas: ${sum.passed} · Fallidas: ${sum.failed.length}`);
const i = process.argv.indexOf('--json');
if (i > 0) fs.writeFileSync(process.argv[i + 1], JSON.stringify({ date: new Date().toISOString(), node: process.version, ...sum }, null, 1));
process.exit(sum.failed.length ? 1 : 0);
