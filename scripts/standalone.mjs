// Packs the built game into one HTML file (pass and play only, no server or engine).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const read = (ext) => readFileSync(`dist/assets/${readdirSync('dist/assets').find((f) => f.endsWith(ext))}`, 'utf8');
let html = readFileSync('dist/index.html', 'utf8')
  .replace(/<script type="module"[^>]*><\/script>/, '')
  .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${read('.css')}</style>`);
html = html.replace('</body>', () => `<script type="module">${read('.js').replace(/<\/script/g, '<\\/script')}</script></body>`);
writeFileSync('star-chess-play.html', html);
console.log('Wrote star-chess-play.html');
