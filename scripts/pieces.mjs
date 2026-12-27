// Turns the artwork in artwork/pieces (see CREDITS.md) into the PNGs the game uses.
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const SIZE = 240;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome' });
const page = await browser.newPage();
rmSync('src/pieces', { recursive: true, force: true });
for (const set of ['celtic', 'fantasy', 'cburnett', 'chessnut']) {
  mkdirSync(`src/pieces/${set}`, { recursive: true });
  const sprite = ['fantasy', 'celtic'].includes(set);
  for (const color of 'wb') {
    for (const [i, type] of [...'KQRBNP'].entries()) {
      const file = sprite ? `${set}.svg` : `${color}${type.toLowerCase()}.svg`;
      const svg = readFileSync(`artwork/pieces/${set}/${file}`, 'utf8');
      const url = await page.evaluate(async ({ svg, sprite, column, row, size }) => {
        const img = new Image();
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        await img.decode();
        const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
        const ctx = canvas.getContext('2d');
        // Sprites are six pieces wide and two high.
        if (sprite) ctx.drawImage(img, -column * size, -row * size, 6 * size, 2 * size);
        else ctx.drawImage(img, 0, 0, size, size);
        return canvas.toDataURL('image/png');
      }, { svg, sprite, column: i, row: color === 'w' ? 1 : 0, size: SIZE });
      writeFileSync(`src/pieces/${set}/${color}${type}.png`, Buffer.from(url.split(',')[1], 'base64'));
    }
  }
}
// Larger white Celtic pieces are the line art that scripts/shade_pieces.py turns into 3D wood.
mkdirSync('artwork/pieces/celtic/flat', { recursive: true });
const celtic = readFileSync('artwork/pieces/celtic/celtic.svg', 'utf8');
for (const [i, type] of [...'KQRBNP'].entries()) {
  const url = await page.evaluate(async ({ svg, column, size }) => {
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
    canvas.getContext('2d').drawImage(img, -column * size, -size, 6 * size, 2 * size);
    return canvas.toDataURL('image/png');
  }, { svg: celtic, column: i, size: 4 * SIZE / 2 });
  writeFileSync(`artwork/pieces/celtic/flat/${type}.png`, Buffer.from(url.split(',')[1], 'base64'));
}
await browser.close();
