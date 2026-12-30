// Small, scalable icons for time controls and the Play screen.
const paths = {
  bullet: '<path d="m13 2-9 12h7l-1 8 10-13h-7z"/>',
  blitz: '<path d="M12 2c1 5 6 7 6 13a6 6 0 0 1-12 0c0-3 2-6 4-8 0 3 2 4 2 4 2-3 2-6 0-9z"/>',
  rapid: '<path d="M4 17a9 9 0 1 1 16 0M12 12l5-4"/><circle cx="12" cy="12" r="1.5"/>',
  normal: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  friend: '<circle cx="9" cy="8" r="3"/><path d="M3 19v-2a6 6 0 0 1 12 0v2M17 6a3 3 0 0 1 0 6m1 2a5 5 0 0 1 3 5"/>',
  join: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h10M7 13h7"/>',
  computer: '<rect x="3" y="4" width="18" height="13" rx="3"/><path d="M8 21h8m-4-4v4"/>',
  play: '<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/>',
};
export const playIconFor = (name) => `<svg class="play-icon icon-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] ?? ''}</svg>`;
