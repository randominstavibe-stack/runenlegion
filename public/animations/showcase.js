/*
 * Runenlegion — Pixel-FX Lab
 * Page controller: live loops, replay, export and GIF encoding.
 */

import {
  W,
  H,
  FPS,
  Scene,
  renderScene,
} from './scene.js';
import { loadAssets, createAnimations } from './animations.js';
import { GIFEncoder, quantize, applyPalette } from './lib/gifenc.esm.js';

const state = {
  animations: [],
  paused: false,
  speed: 1,
  last: 0,
  accumulator: 0,
};

const $ = (sel, root = document) => root.querySelector(sel);

function bootMessage(text, error = false) {
  const el = $('#boot');
  if (!el) return;
  el.classList.toggle('is-error', error);
  const label = $('.boot-label', el);
  if (label) label.textContent = text;
}

function makeCard(def, index, section) {
  const article = document.createElement('article');
  article.className = 'fx-card';
  article.dataset.id = def.id;
  article.dataset.kind = section;
  article.innerHTML = `
    <div class="fx-stage">
      <canvas width="${W}" height="${H}" aria-label="${def.label} Animation"></canvas>
      <div class="fx-index">${String(index + 1).padStart(2, '0')}</div>
      <div class="fx-replay">
        <button type="button" class="icon-btn" data-replay title="Neu abspielen" aria-label="Neu abspielen">↺</button>
      </div>
      <div class="fx-progress"><span></span></div>
    </div>
    <div class="fx-meta">
      <div class="fx-copy">
        <div class="fx-eyebrow">${def.kindLabel}</div>
        <h2>${def.label}</h2>
        <p>${def.note || ''}</p>
      </div>
      <div class="fx-actions">
        <button type="button" class="ghost-btn" data-gif>GIF</button>
      </div>
    </div>
  `;
  return article;
}

function group(title, subtitle, items, section) {
  const wrap = document.createElement('section');
  wrap.className = 'fx-group';
  wrap.innerHTML = `
    <div class="group-head">
      <div>
        <div class="section-kicker">${subtitle}</div>
        <h2>${title}</h2>
      </div>
      <div class="group-rule"></div>
    </div>
  `;
  const grid = document.createElement('div');
  grid.className = 'fx-grid';
  items.forEach((item, i) => {
    const card = makeCard(item, item._index, section);
    grid.appendChild(card);
    item._card = card;
  });
  wrap.appendChild(grid);
  return wrap;
}

async function encodeGif(def, onProgress = () => {}) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D ist nicht verfügbar.');

  const scene = new Scene(def);
  scene.exportMode = true;
  const EXPORT_FPS = 25; // GIF delays are centiseconds: 40 ms is exact, 33 ms is not.
  const total = Math.max(2, Math.round(def.duration * EXPORT_FPS));
  const frames = new Uint8Array(total * W * H * 4);

  for (let i = 0; i < total; i++) {
    renderScene(ctx, scene);
    const data = ctx.getImageData(0, 0, W, H).data;
    frames.set(data, i * W * H * 4);
    scene.update(1 / EXPORT_FPS);
    if (i % 4 === 0) {
      onProgress(i / total);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const palette = quantize(frames, 96, { format: 'rgb444' });
  const gif = GIFEncoder();
  onProgress(0.35);
  for (let i = 0; i < total; i++) {
    // gifenc reads .buffer directly; a subarray view would leak every frame into
    // the first one, so copy this frame into its own buffer.
    const rgbaFrame = frames.slice(i * W * H * 4, (i + 1) * W * H * 4);
    const index = applyPalette(rgbaFrame, palette, 'rgb444');
    gif.writeFrame(index, W, H, {
      palette: i === 0 ? palette : undefined,
      delay: Math.round(1000 / EXPORT_FPS),
      repeat: 0,
    });
    if (i % 8 === 0) {
      onProgress(0.35 + (i / total) * 0.6);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  gif.finish();
  onProgress(1);
  return new Blob([gif.bytes()], { type: 'image/gif' });
}

async function exportCard(item, button) {
  if (item._exporting) return;
  item._exporting = true;
  const original = button.textContent;
  button.disabled = true;
  button.classList.add('is-busy');
  try {
    const blob = await encodeGif(item.def, (p) => {
      button.textContent = `${Math.round(p * 100)}%`;
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `runenlegion-${item.def.id}.gif`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    button.textContent = '✓';
    window.__lastGif = { id: item.def.id, size: blob.size, blob };
    setTimeout(() => {
      button.textContent = original;
      button.classList.remove('is-busy');
    }, 1800);
  } catch (err) {
    console.error(err);
    button.textContent = 'Fehler';
    setTimeout(() => {
      button.textContent = original;
    }, 1600);
  } finally {
    item._exporting = false;
    button.disabled = false;
  }
}

function setupExportApi() {
  window.__lab = {
    exportBlob: async (id) => {
      const item = state.animations.find((a) => a.def.id === id);
      if (!item) throw new Error(`Unbekannte Animation: ${id}`);
      return encodeGif(item.def);
    },
    exportBase64: async (id) => {
      const item = state.animations.find((a) => a.def.id === id);
      if (!item) throw new Error(`Unbekannte Animation: ${id}`);
      const blob = await encodeGif(item.def);
      const buffer = await blob.arrayBuffer();
      let binary = '';
      const bytes = new Uint8Array(buffer);
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      return btoa(binary);
    },
    list: () => state.animations.map((a) => ({ id: a.def.id, duration: a.def.duration })),
    pause: () => {
      state.paused = true;
      state.accumulator = 0;
    },
    resume: () => {
      state.paused = false;
      state.accumulator = 0;
    },
  };
}

async function main() {
  try {
    bootMessage('Lade Helden, Monster und Licht …');
    const assets = await loadAssets();
    bootMessage('Baue Bühne …');
    const defs = createAnimations(assets);
    const characterDefs = defs.slice(0, 5);
    const ultimateDefs = defs.slice(5);
    characterDefs.forEach((d, i) => (d._index = i));
    ultimateDefs.forEach((d, i) => (d._index = i));

    const mainEl = $('#showcase');
    mainEl.appendChild(group('Helden & Monster', 'FÜNF HELDEN- & MONSTERANGRIFFE', characterDefs, 'character'));
    mainEl.appendChild(group('Ultimative Kräfte', 'FÜNF ULTIMATE-INSZENIERUNGEN', ultimateDefs, 'ultimate'));

    const all = [...characterDefs, ...ultimateDefs];
    for (const def of all) {
      const card = def._card;
      const canvas = $('canvas', card);
      state.animations.push({
        def,
        card,
        canvas,
        ctx: canvas.getContext('2d'),
        scene: new Scene(def),
        visible: true,
        duration: def.duration,
      });
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const item = state.animations.find((a) => a.card === entry.target);
          if (item) item.visible = entry.isIntersecting;
        }
      },
      { rootMargin: '140px' },
    );
    for (const item of state.animations) {
      observer.observe(item.card);
      $('[data-replay]', item.card).addEventListener('click', () => {
        item.scene = new Scene(item.def);
        drawItem(item);
      });
      $('[data-gif]', item.card).addEventListener('click', (e) => exportCard(item, e.currentTarget));
      drawItem(item);
    }

    const pauseBtn = $('#pause');
    if (pauseBtn) {
      pauseBtn.addEventListener('click', () => {
        state.paused = !state.paused;
        state.accumulator = 0;
        pauseBtn.textContent = state.paused ? 'Weiter' : 'Pause';
        pauseBtn.setAttribute('aria-pressed', String(state.paused));
      });
    }
    const speed = $('#speed');
    if (speed) {
      speed.addEventListener('change', () => {
        state.speed = Number(speed.value) || 1;
      });
    }

    setupExportApi();
    bootMessage('');
    $('#boot')?.classList.add('is-done');
    requestAnimationFrame(loop);
  } catch (err) {
    console.error(err);
    bootMessage(`Konnte die Bühne nicht laden: ${err.message}`, true);
  }
}

function drawItem(item) {
  renderScene(item.ctx, item.scene);
  const bar = $('.fx-progress span', item.card);
  if (bar) bar.style.transform = `scaleX(${Math.min(1, item.scene.t / item.def.duration)})`;
}

function loop(now) {
  const time = now / 1000;
  if (!state.last) state.last = time;
  let dt = Math.min(0.08, time - state.last);
  state.last = time;

  const fixed = 1 / FPS;
  if (!state.paused) {
    state.accumulator = Math.min(state.accumulator + dt, fixed * 2);
    let steps = 0;
    while (state.accumulator >= fixed && steps < 2) {
      state.accumulator -= fixed;
      for (const item of state.animations) {
        if (!item.visible) continue;
        item.scene.update(fixed * state.speed);
        if (item.scene.t >= item.def.duration) {
          item.scene = new Scene(item.def);
        }
      }
      steps++;
    }
  }

  for (const item of state.animations) {
    if (item.visible) drawItem(item);
  }
  requestAnimationFrame(loop);
}

main();
