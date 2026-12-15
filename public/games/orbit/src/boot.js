import { loading } from './loading.js';
// Paint the lightweight loader before downloading Three.js and the game bundle.
(async function bootOrbit() {
  await loading.paint();
  try { const main = await import('./main.js'); await main.ready; }
  catch (error) { console.error(error); loading.fail('Unable to load the game. Check your connection and reload.'); }
})();
