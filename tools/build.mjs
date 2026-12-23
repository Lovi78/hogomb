// Folds everything into one HTML file that opens with a double click.
// The modules here use only `import { … }`, `import * as` and named exports,
// so a few lines are enough; there is nothing to install.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const root = new URL('..', import.meta.url), read = (p) => readFile(new URL(p, root), 'utf8');
const done = new Map();
const ident = (f) => '$' + f.replace(/\W/g, '_');
async function fold(file) {
  if (done.has(file)) return;
  done.set(file, '');
  let src = await read('src/' + file); const deps = [], names = [];
  src = src.replace(/^import\s+(?:\{([^}]*)\}|\*\s+as\s+(\w+))\s+from\s+'\.\/([\w.]+)';?\s*$/gm, (_, list, star, from) => { deps.push(from); return star ? `const ${star} = ${ident(from)};` : `const {${list.replace(/\sas\s/g, ': ')}} = ${ident(from)};`; });
  src = src.replace(/^export\s+(async\s+function|function|class|const)\s+(\w+)/gm, (_, kind, name) => { names.push(name); return `${kind} ${name}`; });
  if (/^\s*(import|export)\s/m.test(src)) throw new Error(`${file}: unsupported import or export`);
  for (const d of deps) await fold(d);
  done.delete(file); // re-insert after its dependencies
  done.set(file, `const ${ident(file)} = (() => {\n${src}\nreturn { ${names.join(', ')} };\n})();`);
}
await fold('main.js');
const js = [...done.values()].join('\n').replace(/<\/script/gi, '<\\/script'), css = await read('style.css');
const html = (await read('index.html')).replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${css}</style>`).replace('<script type="module" src="src/main.js"></script>', () => `<script type="module">\n${js}\n</script>`);
await mkdir(new URL('dist/', root), { recursive: true });
await writeFile(new URL('dist/hogomb.html', root), html);
console.log(`dist/hogomb.html, ${(Buffer.byteLength(html) / 1024).toFixed(0)} kB`);
