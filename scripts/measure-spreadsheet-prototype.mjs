import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';

const grid = "import './beautiful-grid/style.css'; export { BGrid } from './beautiful-grid/index.tsx';";
const sheet = "export { BGridSheet } from './examples/spreadsheet-prototype/BGridSheet.tsx';";
const engine = /node_modules\/(fast-formula-parser|chevrotain|jstat|bessel|bahttext|regexp-to-ast)\//;
async function measure(name, contents) {
  const result = await build({
    stdin: { contents, resolveDir: process.cwd(), sourcefile: `${name}-consumer.js` },
    outdir: `.sheet-metrics/${name}`,
    bundle: true,
    write: false,
    minify: true,
    format: 'esm',
    target: 'es2020',
    platform: 'browser',
    splitting: true,
    external: ['react', 'react-dom', 'react/jsx-runtime'],
    metafile: true,
    logLevel: 'silent',
  });
  const outputs = result.metafile.outputs;
  const initial = new Set();
  const visit = path => {
    if (initial.has(path)) return;
    initial.add(path);
    for (const imported of outputs[path]?.imports ?? [])
      if (!imported.external && imported.kind === 'import-statement') visit(imported.path);
    if (outputs[path]?.cssBundle) initial.add(outputs[path].cssBundle);
  };
  visit(Object.keys(outputs).find(path => outputs[path].entryPoint === `${name}-consumer.js`));
  const files = new Map(result.outputFiles.map(file => [file.path.slice(process.cwd().length + 1), file.contents]));
  const bytes = type =>
    [...initial]
      .filter(path => path.endsWith(type))
      .reduce((sum, path) => sum + gzipSync(files.get(path), { level: 9 }).length, 0);
  const inputs = [...initial]
    .filter(path => path.endsWith('.js'))
    .flatMap(path => Object.keys(outputs[path]?.inputs ?? {}));
  return { name, js: bytes('.js'), css: bytes('.css'), inputs, allInputs: Object.keys(result.metafile.inputs) };
}
const [stable, experimental, both, lazy] = await Promise.all([
  measure('grid', grid),
  measure('sheet', sheet),
  measure('both', `${grid}\n${sheet}`),
  measure('lazy', `${grid}\nexport const loadSheet = () => import('./examples/spreadsheet-prototype/BGridSheet.tsx');`),
]);
if (stable.allInputs.some(path => engine.test(path))) throw new Error('Spreadsheet engine leaked into stable BGrid');
if (!experimental.inputs.some(path => path.includes('fast-formula-parser')))
  throw new Error('Sheet is missing the actual formula engine');
if (lazy.inputs.some(path => engine.test(path) || path.includes('spreadsheet-prototype')))
  throw new Error('Sheet JS leaked into the initial lazy consumer');
const extra = both.js + both.css - stable.js - stable.css;
if (extra > 100 * 1024)
  throw new Error(`Experimental sheet exceeds the proposed 100 KiB gzip incremental budget: ${extra} bytes`);
const kib = bytes => (bytes / 1024).toFixed(1);
for (const item of [stable, experimental, both])
  console.log(`${item.name}: initial JS ${kib(item.js)} KiB + CSS ${kib(item.css)} KiB gzip`);
console.log(`lazy: initial JS ${kib(lazy.js)} KiB gzip (esbuild combines CSS; route CSS is checked in site QA)`);
console.log(`both minus grid: ${kib(extra)} KiB gzip`);
console.log('Stable BGrid excludes spreadsheet dependencies; lazy entry excludes sheet JS/engine before import.');
console.log(
  'ES2020, gzip level 9, React peers excluded. The experiment bundles all candidate engine functions; the adapter permits only SUM/AVERAGE/IF.',
);
