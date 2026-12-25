/**
 * DOM-side presentation: HUD, overlays, toasts, screen flashes and tutorial.
 * Keeps game logic free of querySelector noise.
 */
const $ = (id) => document.getElementById(id);

const fmt = (n) => Math.floor(n).toLocaleString('en-US');

export class UI {
  constructor(isTouch) {
    this.isTouch = isTouch;
    this.body = document.body;

    this.loading = $('loading');
    this.startScreen = $('startScreen');
    this.pauseScreen = $('pauseScreen');
    this.caughtScreen = $('caughtScreen');
    this.hud = $('hud');
    this.tutorial = $('tutorial');
    this.toast = $('toast');

    this.score = $('score');
    this.gifts = $('gifts');
    this.distance = $('distance');
    this.multBadge = $('multBadge');
    this.chaseMeter = $('chaseMeter');
    this.chaseStatus = $('chaseStatus');
    this.chaseFill = $('chaseFill');
    this.chaseThumb = $('chaseThumb');
    this.chaseTrack = $('chaseTrack');

    this.powerHud = $('powerHud');
    this.powerFill = $('powerFill');
    this.soundBtn = $('soundBtn');
    this.pauseBtn = $('pauseBtn');

    this.bestScoreMenu = $('bestScoreMenu');
    this.finalScore = $('finalScore');
    this.finalDistance = $('finalDistance');
    this.finalGifts = $('finalGifts');
    this.finalBest = $('finalBest');
    this.newBest = $('newBest');
    this.caughtLine = $('caughtLine');
    this.againBtn = $('againBtn');
    this.resumeBtn = $('resumeBtn');

    this.fxDamage = $('fx-damage');
    this.fxFlash = $('fx-flash');

    this.toastTimer = null;
    this.powerVisible = false;
    this.tutorialOn = false;
    this.cache = {};

    this.body.classList.toggle('is-touch', isTouch);
  }

  setState(state) {
    this.body.dataset.state = state;
  }

  _text(el, value) {
    if (this.cache[el.id] !== value) {
      this.cache[el.id] = value;
      el.textContent = value;
    }
  }

  _hidden(el, hidden) {
    if (el.hidden !== hidden) el.hidden = hidden;
  }

  _blurActive() {
    const el = document.activeElement;
    if (el && typeof el.blur === 'function' && el !== this.body) el.blur();
  }

  // ------------------------------------------------------------ overlays

  hideOverlays() {
    this.startScreen.hidden = true;
    this.pauseScreen.hidden = true;
    this.caughtScreen.hidden = true;
    this._blurActive();
  }

  showStart(best) {
    this.pauseScreen.hidden = true;
    this.caughtScreen.hidden = true;
    this.startScreen.hidden = false;
    // Restart the entrance animation each time the menu is shown.
    const panel = this.startScreen.querySelector('.start-panel');
    if (panel) {
      panel.style.animation = 'none';
      void panel.offsetWidth;
      panel.style.animation = '';
    }
    this.setBest(best);
    this._blurActive();
  }

  showPause() {
    this.pauseScreen.hidden = false;
    window.setTimeout(() => {
      if (!this.pauseScreen.hidden) this.resumeBtn.focus({ preventScroll: true });
    }, 40);
  }

  hidePause() {
    this.pauseScreen.hidden = true;
    this._blurActive();
  }

  showCaught(data) {
    this._text(this.finalScore, fmt(data.score));
    this._text(this.finalDistance, `${fmt(data.distance)} m`);
    this._text(this.finalGifts, fmt(data.gifts));
    this._text(this.finalBest, fmt(data.best));
    this._hidden(this.newBest, !data.isNewBest);
    this.caughtLine.textContent = data.line;
    this.setBest(data.best);
    this.caughtScreen.hidden = false;
    this.finalScore.textContent = fmt(data.score);
    this.finalDistance.textContent = `${fmt(data.distance)} m`;
    this.finalGifts.textContent = fmt(data.gifts);
    this.finalBest.textContent = fmt(data.best);
    this.cache = {};
    window.setTimeout(() => {
      if (!this.caughtScreen.hidden) this.againBtn.focus({ preventScroll: true });
    }, 60);
  }

  setBest(best) {
    this.bestScoreMenu.textContent = fmt(best);
  }

  setMuted(muted) {
    this.soundBtn.classList.toggle('muted', muted);
    this.soundBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    this.soundBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  }

  dismissLoading() {
    this.loading.classList.add('done');
  }

  // ----------------------------------------------------------- fx & toast

  flash(which) {
    const el = which === 'gold' ? this.fxFlash : this.fxDamage;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  }

  showToast(text, duration = 1.2, variant = '') {
    window.clearTimeout(this.toastTimer);
    this.toast.textContent = text;
    this.toast.className = `toast show${variant ? ` ${variant}` : ''}`;
    this.toastTimer = window.setTimeout(() => {
      this.toast.classList.remove('show');
    }, duration * 1000);
  }

  hideToast() {
    window.clearTimeout(this.toastTimer);
    this.toast.classList.remove('show');
  }

  showTutorial() {
    if (this.isTouch) return;
    this.tutorialOn = true;
    this.tutorial.classList.add('show');
  }

  hideTutorial() {
    this.tutorialOn = false;
    this.tutorial.classList.remove('show');
  }

  // ---------------------------------------------------------------- HUD

  updateHud({ score, gifts, distance, gapPct, powerTimer, powerDuration }) {
    this._text(this.score, fmt(score));
    this._text(this.gifts, fmt(gifts));
    this._text(this.distance, fmt(distance));

    const pct = Math.max(0, Math.min(100, gapPct));
    const pctText = `${pct.toFixed(1)}%`;
    if (this.cache.fill !== pctText) {
      this.cache.fill = pctText;
      this.chaseFill.style.width = pctText;
      this.chaseThumb.style.left = pctText;
    }

    let tier = 'safe';
    let status = 'Cruising!';
    if (pct < 26) {
      tier = 'danger';
      status = 'Too close!';
    } else if (pct < 52) {
      tier = 'warn';
      status = "He's gaining!";
    } else if (pct < 80) {
      tier = 'safe';
      status = 'Hold your lead!';
    }
    if (this.cache.tier !== tier) {
      this.cache.tier = tier;
      this.chaseMeter.classList.toggle('danger', tier === 'danger');
      this.chaseMeter.classList.toggle('warn', tier === 'warn');
      this.chaseMeter.classList.toggle('safe', tier === 'safe');
    }
    this._text(this.chaseStatus, status);
    const ariaNow = String(Math.round(pct));
    if (this.cache.ariaNow !== ariaNow) {
      this.cache.ariaNow = ariaNow;
      this.chaseTrack.setAttribute('aria-valuenow', ariaNow);
    }

    const powered = powerTimer > 0;
    if (this.cache.powered !== powered) {
      this.cache.powered = powered;
      this._hidden(this.powerHud, !powered);
      this._hidden(this.multBadge, !powered);
      this.body.classList.toggle('power-active', powered);
    }
    if (powered) {
      const width = `${Math.max(0, Math.min(100, (powerTimer / powerDuration) * 100)).toFixed(1)}%`;
      if (this.cache.powerWidth !== width) {
        this.cache.powerWidth = width;
        this.powerFill.style.width = width;
      }
    }
  }
}
