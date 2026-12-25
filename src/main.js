import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import './style.css';

import { Game } from './game.js';

function showFatal(message) {
  const loading = document.getElementById('loading');
  if (!loading) return;
  loading.classList.add('error');
  const badge = loading.querySelector('.loading-badge');
  if (badge) {
    badge.innerHTML = '';
    const star = document.createElement('span');
    star.className = 'loading-star';
    star.textContent = '✕';
    const text = document.createElement('span');
    text.textContent = message;
    badge.append(star, text);
  }
}

function boot() {
  try {
    const game = new Game();
    window.__game = game; // handy for debugging and automated checks
    game.start();
  } catch (err) {
    console.error('[Sleigh Bandit] Failed to start:', err);
    showFatal('Could not start the game. WebGL may be unavailable in this browser.');
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
