import { mkdir, readFile, writeFile } from 'node:fs/promises';
const read = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replace(/^\uFEFF/, '');
const [template, styles, app, worker, history2024, history2025, ballot2026, media2026] = await Promise.all([
  'page.html','style.css','app.js','worker.js','epa-2024.json','epa-2025.json','epa-2026.json','galerias-2026.json'
].map(read));
const html = template
  .replace('<link rel="stylesheet" href="style.css">', () => '<style>' + styles + '</style>')
  .replace('<script src="app.js" defer></script>', '')
  .replace('</body>', () => '<script>' + app.replace(/<\/script/gi, '<\\/script') + '</script>\n</body>');
await mkdir(new URL('dist/server/', import.meta.url), { recursive: true });
await writeFile(new URL('dist/server/index.js', import.meta.url),
  'const page = ' + JSON.stringify(html) + ';\nconst epa2024 = ' + JSON.stringify(JSON.parse(history2024)) +
  ';\nconst epa2025 = ' + JSON.stringify(JSON.parse(history2025)) +
  ';\nconst ballot2026 = ' + JSON.stringify(JSON.parse(ballot2026)) +
  ';\nconst media2026 = ' + JSON.stringify(JSON.parse(media2026)) + ';\n' + worker);
