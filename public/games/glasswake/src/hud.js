// The DOM layer: the HUD bars, the banner, and the four screens (title,
// refraction, pause, and the fall). It only reads state and writes text/styles —
// it never touches the simulation.

import { commas } from './utils.js';

const $ = (id) => document.getElementById(id);

export class Hud {
  constructor(onPickCard) {
    this.el = {
      hud: $('hud'),
      hullFill: $('hull-fill'),
      hullBar: $('hull-fill').parentElement,
      hullText: $('hull-text'),
      dashFill: $('dash-fill'),
      wardRow: $('ward-row'),
      wardFill: $('ward-fill'),
      waveLabel: $('wave-label'),
      waveFill: $('wave-fill'),
      waveSub: $('wave-sub'),
      score: $('score'),
      best: $('best-line'),
      combo: $('combo'),
      comboMult: $('combo-mult'),
      comboFill: $('combo-fill'),
      banner: $('banner'),
      bannerMain: $('banner-main'),
      bannerSub: $('banner-sub'),
      flash: $('flash'),
      reticle: $('reticle'),
      title: $('screen-title'),
      upgrade: $('screen-upgrade'),
      upgradeEyebrow: $('upgrade-eyebrow'),
      cards: $('cards'),
      pause: $('screen-pause'),
      tally: $('pause-tally'),
      dead: $('screen-dead'),
      deadScore: $('dead-score'),
      deadWave: $('dead-wave'),
      deadKills: $('dead-kills'),
      deadBest: $('dead-best'),
      deadNote: $('dead-note'),
      titleBest: $('title-best'),
      status: $('status'),
      prompt: $('title-prompt'),
    };
    this.onPickCard = onPickCard;
    this.bannerTimer = 0;
    this.flashTimer = 0;
    this.lastScore = -1;
    this.lastWave = -1;
  }

  setScreen(name) {
    for (const key of ['title', 'upgrade', 'pause', 'dead']) {
      this.el[key].classList.toggle('is-open', key === name);
    }
    const playing = name === null;
    document.body.classList.toggle('is-playing', playing);
    this.el.hud.classList.toggle('is-hidden', !playing);
  }

  banner(main, sub = '', duration = 1.9) {
    this.el.bannerMain.textContent = main;
    this.el.bannerSub.textContent = sub;
    this.el.banner.classList.add('show');
    this.bannerTimer = duration;
  }

  flash(kind = 'hit') {
    this.el.flash.className = kind;
    // Force a reflow so a repeated flash restarts the transition.
    void this.el.flash.offsetWidth;
    this.el.flash.classList.add(kind);
    this.flashTimer = 0.16;
  }

  reticle(x, y, visible) {
    this.el.reticle.style.transform = `translate(${x}px, ${y}px)`;
    this.el.reticle.style.opacity = visible ? '1' : '0';
  }

  /** A floating "+120" over a kill, in the game's own palette. */
  pop(x, y, text, hot = false) {
    if (!this.popPool) this.popPool = [];
    let el = this.popPool.find((node) => !node.dataset.busy);
    if (!el) {
      el = document.createElement('div');
      el.className = 'score-pop';
      document.body.appendChild(el);
      this.popPool.push(el);
    }
    el.dataset.busy = '1';
    el.textContent = text;
    el.style.color = hot ? '#ff9ec0' : '#ffd27a';
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.classList.remove('go');
    void el.offsetWidth;
    el.classList.add('go');
    window.setTimeout(() => {
      el.dataset.busy = '';
      el.classList.remove('go');
    }, 800);
  }

  announce(text) {
    this.el.status.textContent = text;
  }

  update(state) {
    const hullPct = Math.max(0, state.hull / state.maxHull);
    this.el.hullFill.style.width = `${hullPct * 100}%`;
    this.el.hullText.textContent = String(Math.ceil(state.hull));
    this.el.hullBar.classList.toggle('low', hullPct < 0.34);

    this.el.dashFill.style.width = `${state.dash * 100}%`;

    if (state.wardMax > 0) {
      this.el.wardRow.classList.remove('is-hidden');
      this.el.wardFill.style.width = `${Math.max(0, state.ward / state.wardMax) * 100}%`;
    } else {
      this.el.wardRow.classList.add('is-hidden');
    }

    if (state.wave !== this.lastWave) {
      this.el.waveLabel.textContent = `WAVE ${String(state.wave).padStart(2, '0')}`;
      this.lastWave = state.wave;
    }
    const cleared = state.total ? (state.total - state.remaining) / state.total : 0;
    this.el.waveFill.style.width = `${Math.max(0, Math.min(1, cleared)) * 100}%`;
    this.el.waveSub.textContent = state.remaining > 0
      ? `SHARDS ADRIFT ${state.remaining}`
      : 'THE GLASS IS QUIET';

    const score = commas(state.score);
    if (score !== this.lastScore) {
      this.el.score.textContent = score;
      this.lastScore = score;
    }
    this.el.best.textContent = `BEST ${commas(state.best)}`;

    const mult = state.multiplier;
    this.el.combo.classList.toggle('active', mult > 1.01);
    this.el.comboMult.textContent = `x${mult.toFixed(1)}`;
    this.el.comboFill.style.width = `${Math.min(1, state.comboTimer / state.comboWindow) * 100}%`;
  }

  tick(dt) {
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.el.banner.classList.remove('show');
    }
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.el.flash.className = '';
    }
  }

  showTitle(best, bestWave) {
    this.el.titleBest.textContent = best > 0
      ? `BEST ${commas(best)} · WAVE ${String(bestWave).padStart(2, '0')} REACHED`
      : 'BEST 0 · NO WAVE REACHED';
    this.setScreen('title');
  }

  showUpgrade(cards, levels, wave) {
    this.el.upgradeEyebrow.textContent = `WAVE ${String(wave).padStart(2, '0')} CLEARED`;
    this.el.cards.innerHTML = '';
    cards.forEach((card, index) => {
      const level = levels.get(card.id) ?? 0;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'card';
      const pips = Array.from({ length: card.max }, (_, i) => `<span class="pip${i < level ? ' on' : ''}"></span>`).join('');
      el.innerHTML = `
        <span class="card-key">${index + 1}</span>
        <span class="card-level">LV ${level}/${card.max}</span>
        <div class="card-name">${card.name}</div>
        <div class="card-text">${card.text}</div>
        <div class="card-pips">${pips}</div>
      `;
      el.addEventListener('click', () => this.onPickCard(index));
      this.el.cards.appendChild(el);
    });
    this.setScreen('upgrade');
  }

  showPause(items) {
    this.el.tally.innerHTML = items.length
      ? items.map((item) => `<span class="tally-item">${item.name} <b>${item.level}</b>/${item.max}</span>`).join('')
      : '<span class="tally-item">NO REFRACTIONS TAKEN YET</span>';
    this.setScreen('pause');
  }

  showDead({ score, wave, kills, best, isBest }) {
    this.el.deadScore.textContent = commas(score);
    this.el.deadWave.textContent = String(wave);
    this.el.deadKills.textContent = commas(kills);
    this.el.deadBest.textContent = commas(best);
    this.el.deadNote.textContent = isBest
      ? 'A NEW BEST — THE DOME REMEMBERS YOU.'
      : `BEST ${commas(best)} — THE DOME WAITS FOR ANOTHER KEEPER.`;
    this.setScreen('dead');
  }
}
