// Copies the Stockfish build out of node_modules so the server can serve it for game review.
import { copyFileSync, mkdirSync } from 'node:fs';
mkdirSync('public/engine', { recursive: true });
copyFileSync('node_modules/stockfish/bin/stockfish-19-lite-single.js', 'public/engine/stockfish.js');
copyFileSync('node_modules/stockfish/bin/stockfish-19-lite-single.wasm', 'public/engine/stockfish.wasm');
