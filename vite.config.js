// Everything is inlined so the single-file build works offline.
export default { build: { assetsInlineLimit: () => true }, server: { proxy: { '/ws': { target: 'ws://127.0.0.1:8787', ws: true } } } };
