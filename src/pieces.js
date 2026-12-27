// Piece sets drawn by their authors (see CREDITS.md); PNGs are made by scripts/pieces.mjs.
const files = import.meta.glob('./pieces/*/*.png', { eager: true, query: '?url', import: 'default' });
export const SETS = { celtic: 'Celtic', fantasy: 'Fantasy', cburnett: 'Classic', chessnut: 'Chessnut' };
const sets = {};
for (const [path, url] of Object.entries(files)) {
  const [, , set, file] = path.split('/');
  (sets[set] ??= {})[file.slice(0, 2)] = url;
}
// Pieces of the chosen set; updated in place when the player switches.
export const PIECES = { ...sets.celtic };
export const preview = (set, code) => sets[set][code];
export const useSet = (set) => Object.assign(PIECES, sets[set] ?? sets.celtic);
