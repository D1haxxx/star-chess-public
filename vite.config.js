// The server sends pictures and fonts as separate cached files; the single-file build inlines them all.
export default ({ mode }) => ({
  build: mode === 'standalone' ? { assetsInlineLimit: () => true, outDir: 'dist-standalone' } : {},
  server: { proxy: { '/ws': { target: 'ws://127.0.0.1:8787', ws: true } } },
});
