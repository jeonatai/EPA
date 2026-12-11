import { mkdir, readFile, writeFile } from 'node:fs/promises';
const read = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replace(/^\uFEFF/, '');
const [template, styles, app, worker, history2025] = await Promise.all(['page.html','style.css','app.js','worker.js','epa-2025.json'].map(read));
const html = template
  .replace('<link rel="stylesheet" href="style.css">', () => '<style>' + styles + '</style>')
  .replace('<script src="app.js" defer></script>', '')
  .replace('</body>', () => '<script>' + app.replace(/<\/script/gi, '<\\/script') + '</script>\n</body>');
await mkdir(new URL('dist/server/', import.meta.url), { recursive: true });
await writeFile(new URL('dist/server/index.js', import.meta.url),
  'const page = ' + JSON.stringify(html) + ';\nconst epa2025 = ' + JSON.stringify(JSON.parse(history2025)) + ';\n' + worker);
