import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const summaryPath = path.join(projectRoot, 'coverage', 'coverage-summary.json');
const groups = ['chofer', 'comercio', 'repartidor', 'soporte'];

function isInGroup(file, group) {
  const resolved = path.resolve(file).toLowerCase();
  const groupRoot = path.join(projectRoot, 'src', 'components', group).toLowerCase() + path.sep;
  return resolved.startsWith(groupRoot);
}

function main() {
  const summary = JSON.parse(readFileSync(summaryPath, 'utf8'));
  const failures = [];

  for (const group of groups) {
    const files = Object.entries(summary).filter(([file]) => isInGroup(file, group));
    if (files.length === 0) {
      failures.push(`${group}: no se encontraron archivos productivos en el reporte.`);
      continue;
    }

    const totals = {
      statements: { covered: 0, total: 0 },
      lines: { covered: 0, total: 0 },
    };

    for (const [file, coverage] of files) {
      for (const metric of ['statements', 'lines']) {
        totals[metric].covered += coverage[metric].covered;
        totals[metric].total += coverage[metric].total;
      }

      if (coverage.statements.total > 0 && coverage.statements.covered === 0) {
        failures.push(`${path.relative(projectRoot, file)}: 0% statements.`);
      }
      if (coverage.lines.total > 0 && coverage.lines.covered === 0) {
        failures.push(`${path.relative(projectRoot, file)}: 0% lines.`);
      }
    }

    const result = {};
    for (const metric of ['statements', 'lines']) {
      const percent = totals[metric].total
        ? 100 * totals[metric].covered / totals[metric].total
        : 0;
      result[metric] = Number(percent.toFixed(2));
      if (percent < 70) failures.push(`${group}: ${metric} ${percent.toFixed(2)}% < 70%.`);
    }
    console.log(JSON.stringify({ group, files: files.length, ...result }));
  }

  if (failures.length) {
    console.error(`UI coverage gate failed:\n- ${failures.join('\n- ')}`);
    process.exitCode = 1;
    return;
  }
  console.log('UI coverage gates passed for all four operational roles.');
}

try {
  main();
} catch (error) {
  console.error(`No se pudo validar la cobertura UI: ${error.message}`);
  process.exitCode = 1;
}
