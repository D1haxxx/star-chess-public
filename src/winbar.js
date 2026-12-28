// The win chance is stored for White. The bar shows the viewer's own share, on the left, with their own king.
export const shareFor = (side, white) => (side === 'w' ? white : 100 - white);
