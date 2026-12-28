// RhosGFX chess pieces (CC0), painted with warm shading for this game.
const files = import.meta.glob('./pieces/painted/*.webp', { eager: true, query: '?url', import: 'default' });
export const PIECES = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.split('/').at(-1).replace('.webp', ''), url]));
