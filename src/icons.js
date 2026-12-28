// One hand-drawn set: chunky, soft-cornered chess shapes in the current text colour, matching the pawn star.
const icon = (d, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${d ? `<path fill-rule="evenodd" d="${d}"/>` : ''}${extra}</svg>`;
const line = (d, width = 3.4) => `<path fill="none" stroke-width="${width}" d="${d}"/>`;

const pawn = (x, y, s = 1) => `M${x} ${y}a${2.6 * s} ${2.6 * s} 0 0 1 ${1.5 * s} ${4.7 * s}h${0.9 * s}v${1.2 * s}h-${1 * s}c${0.2 * s} ${2.2 * s} ${1 * s} ${3.6 * s} ${2.4 * s} ${4.6 * s}v${1.6 * s}h-${7.6 * s}v-${1.6 * s}c${1.4 * s}-${1 * s} ${2.2 * s}-${2.4 * s} ${2.4 * s}-${4.6 * s}h-${1 * s}v-${1.2 * s}h${0.9 * s}a${2.6 * s} ${2.6 * s} 0 0 1 ${1.5 * s}-${4.7 * s}z`;

// Rook: the board.
export const boardIcon = icon('M5 3h3v2.4h2.5V3h3v2.4H16V3h3v6l-2 1.6.8 6.4 1.7 1.3V21h-15v-2.7L6.2 17 7 10.6 5 9z');
// A chess clock with its two buttons.
export const clockIcon = icon('M4.5 7.5h15a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 19V9a1.5 1.5 0 0 1 1.5-1.5zM7.75 10.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8zM16.25 10.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z', `${line('M6 4.6h3.5M14.5 5.4h3.5', 2)}${line('M7.75 12.6v1.6M16.25 14h1.4', 1.3)}`);
// Knight: you.
export const profileIcon = icon('M9 3l2.2 2.2c4.800.6 7.6 4.300 7.6 9.300V18H8.6c0-2.9 1.6-4.2 3.6-5.600-1.500.9-3.200 1.100-4.400.7l-1.500 1.500-2.300-1.600 2.800-5.400C7.500 6.500 8.400 5.600 9 5.2zM6.5 19.5h13V21h-13z');
// A king knocked over: resign.
export const flagIcon = icon('', `<g transform="rotate(62 12 13)"><path d="M11 2.5h2v1.8h1.8v2H13v1.4c3 .2 4.2 3.3 2 5.4l-1 1 .8 4.400 2 1.5V21H7.200v-1l2-1.5.8-4.400-1-1c-2.200-2.100-1-5.200 2-5.400V6.300H9.200v-2H11z"/></g>${line('M3 21.5h18', 2)}`);
// Half each: draw.
export const drawIcon = icon('', `${line('M5.5 3.5l1.800-.8V10M4.8 10h5', 2.4)}${line('M19 4L5 20', 2.4)}${line('M14.2 15.2c.4-2.400 5-2.600 5 .2 0 1.800-3 3-5 5.100h5.200', 2.4)}`);
// Score sheet.
export const movesIcon = icon('M5.5 3h13A1.5 1.5 0 0 1 20 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19.5v-15A1.5 1.5 0 0 1 5.5 3zM7 7v2h2V7zM11 7v2h6V7zM7 11v2h2v-2zM11 11v2h6v-2zM7 15v2h2v-2zM11 15v2h6v-2z');
export const playIcon = icon('M7 4.500l12.500 7.5L7 19.5z');
// Two pawns: two players, one device.
export const pawnsIcon = icon(`${pawn(7, 5.2)}${pawn(17, 5.2)}`);
export const quickIcon = icon('M13.5 2.5L4.500 13.8h6L9.2 21.5l10.3-12h-6.4z');
// Cup with a star.
export const trophyIcon = icon('M7 3h10v6a5 5 0 0 1-10 0zM12 5.200l1 2.100 2.200.3-1.600 1.600.4 2.200-2-1.100-2 1.100.4-2.200-1.600-1.600 2.200-.3zM10.800 14h2.400v3.500l3 1.500v2H7.800v-2l3-1.500z', line('M6.500 5H4c0 3 1.300 4.600 3.500 5M17.500 5H20c0 3-1.300 4.600-3.500 5', 1.8));
export const closeIcon = icon('', line('M6 6l12 12M18 6L6 18'));
export const firstIcon = icon('', line('M16.5 5.500L10 12l6.500 6.500M7 5.500v13'));
export const lastIcon = icon('', line('M7.500 5.500L14 12l-6.500 6.500M17 5.500v13'));
export const prevIcon = icon('', line('M15 5.500L8.500 12l6.500 6.500'));
export const nextIcon = icon('', line('M9 5.500l6.500 6.500L9 18.500'));
