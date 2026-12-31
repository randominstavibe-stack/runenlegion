/* Runenlegion — Animationssheet. Vanilla JS, keine Abhängigkeiten. */
(() => {
  'use strict';

  const DATA = window.SHEET_DATA;
  const root = document.getElementById('sheet');
  const empty = document.getElementById('empty');
  const countEl = document.getElementById('count');
  const classFilter = document.getElementById('classFilter');
  const tierFilter = document.getElementById('tierFilter');
  const kindFilter = document.getElementById('kindFilter');
  const search = document.getElementById('search');
  const reset = document.getElementById('reset');
  const emptyReset = document.getElementById('emptyReset');
  const pauseToggle = document.getElementById('pauseToggle');

  if (!DATA || !Array.isArray(DATA.clips) || !root) {
    document.body.insertAdjacentHTML(
      'afterbegin',
      '<div style="padding:24px;color:#ffb9a8;background:#2a1014;font:14px system-ui">' +
        'sheet-data.js fehlt oder ist beschädigt. Bitte den Generator erneut ausführen.' +
        '</div>',
    );
    return;
  }

  const KIND_LABEL = { basic: 'Standardangriff', ability: 'Fähigkeit', ultimate: 'Ultimate' };
  const ELEMENT_COLOR = {
    physical: '#d6d9e4',
    fire: '#ff8a4c',
    ice: '#7fd9ff',
    lightning: '#ffe36e',
    shadow: '#c07bff',
    holy: '#ffe9a8',
    nature: '#7ee08a',
    arcane: '#9aa6ff',
  };
  const CLASS_ORDER = [];
  const CLASS_META = new Map();
  for (const clip of DATA.clips) {
    if (!CLASS_META.has(clip.classId)) {
      CLASS_META.set(clip.classId, {
        id: clip.classId,
        name: clip.className,
        role: clip.classRole,
        color: clip.classColor,
        tiers: new Map(),
      });
      CLASS_ORDER.push(clip.classId);
    }
    const meta = CLASS_META.get(clip.classId);
    if (!meta.tiers.has(clip.tier)) {
      meta.tiers.set(clip.tier, { tier: clip.tier, name: clip.tierName, title: clip.tierTitle, clips: [] });
    }
    meta.tiers.get(clip.tier).clips.push(clip);
  }

  const state = {
    classes: new Set(),
    tiers: new Set(),
    kinds: new Set(),
    query: '',
    visible: [],
    observer: null,
    paused:
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    lightboxIndex: 0,
    lastFocus: null,
  };

  const normalize = (value) =>
    String(value)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ß/g, 'ss');

  const esc = (value) =>
    String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const cooldownLabel = (clip) => (clip.cooldown > 0 ? `${clip.cooldown.toLocaleString('de-DE')} s` : 'Auto');
  // Keep the separator on the previous line when a target list wraps.
  const targetLabel = (clip) => String(clip.target).replace(/ · /g, '\u00a0· ');

  function matches(clip) {
    if (state.classes.size && !state.classes.has(clip.classId)) return false;
    if (state.tiers.size && !state.tiers.has(clip.tier)) return false;
    if (state.kinds.size && !state.kinds.has(clip.kind)) return false;
    if (!state.query) return true;
    const haystack = normalize(
      [
        clip.name,
        clip.desc,
        clip.className,
        clip.classRole,
        clip.tierName,
        clip.tierTitle,
        clip.kindLabel,
        clip.elementLabel,
        clip.target,
        ...(clip.tags || []),
        `t${clip.tier}`,
        `stufe ${clip.tier}`,
      ].join(' '),
    );
    return state.query.split(/\s+/).every((word) => haystack.includes(word));
  }

  function chip(label, value, selected, onToggle, dotColor) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'chip';
    button.setAttribute('aria-pressed', String(selected));
    button.dataset.value = value;
    button.innerHTML = (dotColor ? `<i class="chip-dot" style="background:${dotColor}"></i>` : '') + esc(label);
    button.addEventListener('click', () => onToggle(value));
    return button;
  }

  function scrollToSheet() {
    const sheet = document.getElementById('sheet');
    if (!sheet) return;
    const top = sheet.getBoundingClientRect().top + window.scrollY - 150;
    if (window.scrollY > top + 8) window.scrollTo({ top, behavior: 'smooth' });
  }

  // Rebuild the chips without losing keyboard focus, then jump back to the
  // start of the result list. Without this, filtering from deep in the page
  // leaves the viewport at the end of the shortened list.
  function refreshFilters() {
    const active = document.activeElement;
    const group = active instanceof HTMLElement ? active.closest('.chips')?.id : undefined;
    const value = active instanceof HTMLElement ? active.dataset.value : undefined;
    buildFilters();
    if (group && value !== undefined) {
      const next = [...document.querySelectorAll(`#${group} .chip`)].find(
        (element) => element.dataset.value === value,
      );
      if (next instanceof HTMLElement) next.focus({ preventScroll: true });
    }
    render(true);
  }

  function buildFilters() {
    classFilter.replaceChildren();
    classFilter.appendChild(
      chip('Alle', '', state.classes.size === 0, () => {
        state.classes.clear();
        refreshFilters();
      }),
    );
    for (const id of CLASS_ORDER) {
      const meta = CLASS_META.get(id);
      classFilter.appendChild(
        chip(meta.name, id, state.classes.has(id), (value) => {
          if (state.classes.has(value)) state.classes.delete(value);
          else state.classes.add(value);
          refreshFilters();
        }, meta.color),
      );
    }

    tierFilter.replaceChildren();
    tierFilter.appendChild(
      chip('Alle', '', state.tiers.size === 0, () => {
        state.tiers.clear();
        refreshFilters();
      }),
    );
    for (let tier = 1; tier <= 4; tier++) {
      tierFilter.appendChild(
        chip(`T${tier}`, String(tier), state.tiers.has(tier), (value) => {
          const number = Number(value);
          if (state.tiers.has(number)) state.tiers.delete(number);
          else state.tiers.add(number);
          refreshFilters();
        }),
      );
    }

    kindFilter.replaceChildren();
    kindFilter.appendChild(
      chip('Alle', '', state.kinds.size === 0, () => {
        state.kinds.clear();
        refreshFilters();
      }),
    );
    for (const kind of ['basic', 'ability', 'ultimate']) {
      kindFilter.appendChild(
        chip(KIND_LABEL[kind], kind, state.kinds.has(kind), (value) => {
          if (state.kinds.has(value)) state.kinds.delete(value);
          else state.kinds.add(value);
          refreshFilters();
        }),
      );
    }
  }

  function card(clip, index) {
    const elementColor = ELEMENT_COLOR[clip.element] || '#e8c98a';
    const tags = (clip.tags || []).slice(0, 4);
    const article = document.createElement('article');
    article.className = `clip kind-${clip.kind}`;
    article.style.setProperty('--accent', clip.classColor);
    article.dataset.id = clip.id;
    article.innerHTML = `
      <button class="clip-media" type="button" data-open="${index}" aria-label="${esc(clip.name)} als GIF vergrößern">
        <img src="${esc(clip.poster || clip.file)}" data-gif="${esc(clip.file)}" data-poster="${esc(
          clip.poster || clip.file,
        )}" alt="${esc(
          `${clip.name} — ${clip.kindLabel} von ${clip.tierName} (${clip.className} T${clip.tier})`,
        )}" width="${DATA.width}" height="${DATA.height}" loading="lazy" decoding="async" />
        <span class="kind-badge">${esc(clip.kindLabel)}</span>
        <span class="expand-mark" aria-hidden="true">⤢</span>
        <span class="element-badge" style="--element:${elementColor}"><i></i>${esc(clip.elementLabel)}</span>
        ${clip.targetNote ? `<span class="sample-badge">${esc(clip.targetNote)}</span>` : ''}
      </button>
      <div class="clip-body">
        <div class="clip-title-row">
          <h4>${esc(clip.name)}</h4>
          <span class="clip-cd">${esc(cooldownLabel(clip))}</span>
        </div>
        <p class="clip-desc">${esc(clip.desc)}</p>
        <div class="clip-tags">${tags.map((tag) => `<span class="tag">${esc(tag)}</span>`).join('')}</div>
        <div class="clip-meta">
          <span>${esc(targetLabel(clip))}</span>
          <span>${esc(clip.vfxForm)}</span>
        </div>
      </div>
    `;
    const image = article.querySelector('img');
    if (image) {
      const markLoaded = () => {
        image.classList.add('is-loaded');
        image.removeAttribute('width');
        image.removeAttribute('height');
      };
      if (image.complete) markLoaded();
      else image.addEventListener('load', markLoaded);
      image.addEventListener(
        'error',
        () => {
          if (image.dataset.gif && image.getAttribute('src') !== image.dataset.gif) {
            image.src = image.dataset.gif;
          }
        },
        { once: true },
      );
    }
    return article;
  }

  function showPoster(image) {
    if (image.dataset.poster && image.getAttribute('src') !== image.dataset.poster) {
      image.src = image.dataset.poster;
    }
  }

  function playImage(image) {
    if (state.paused || !image.dataset.gif) return;
    if (image.getAttribute('src') !== image.dataset.gif) image.src = image.dataset.gif;
  }

  // Only the cards near the viewport animate. Scrolling away swaps the GIF for
  // its still poster, so the page does not keep 144 decoders running.
  function observeImages() {
    if (state.observer) state.observer.disconnect();
    state.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const image = entry.target;
          if (entry.isIntersecting) {
            image.dataset.visible = '1';
            playImage(image);
          } else {
            image.dataset.visible = '0';
            showPoster(image);
          }
        }
      },
      { rootMargin: '300px 0px' },
    );
    for (const image of root.querySelectorAll('img[data-gif]')) state.observer.observe(image);
  }

  function setPaused(paused) {
    state.paused = paused;
    if (pauseToggle) {
      pauseToggle.setAttribute('aria-pressed', String(paused));
      pauseToggle.textContent = paused ? 'Animationen abspielen' : 'Animationen pausieren';
    }
    for (const image of root.querySelectorAll('img[data-gif]')) {
      if (paused) showPoster(image);
      else if (image.dataset.visible === '1') playImage(image);
    }
  }

  function render(scroll = false) {
    const filtered = DATA.clips.filter(matches);
    state.visible = filtered;
    root.replaceChildren();
    let index = 0;

    for (const classId of CLASS_ORDER) {
      const meta = CLASS_META.get(classId);
      const classClips = filtered.filter((clip) => clip.classId === classId);
      if (!classClips.length) continue;

      const section = document.createElement('section');
      section.className = 'class-section';
      section.id = `class-${classId}`;
      section.style.setProperty('--accent', meta.color);
      section.innerHTML = `
        <header class="class-head">
          <div class="class-mark" aria-hidden="true"></div>
          <div class="class-title">
            <div class="kicker">KLASSE</div>
            <h2>${esc(meta.name)}</h2>
          </div>
          <div class="class-role"><strong>${esc(meta.role)}</strong>${classClips.length} Clips in dieser Auswahl</div>
        </header>
      `;

      for (const tier of [...meta.tiers.values()].sort((a, b) => a.tier - b.tier)) {
        const clips = tier.clips.filter((clip) => filtered.includes(clip));
        if (!clips.length) continue;
        const block = document.createElement('div');
        block.className = 'tier-block';
        block.innerHTML = `
          <div class="tier-head">
            <span class="tier-badge">T${tier.tier}</span>
            <h3>${esc(tier.name)}</h3>
            <span class="tier-title">${esc(tier.title)}</span>
            <span class="tier-count">${clips.length} Clips</span>
          </div>
        `;
        const grid = document.createElement('div');
        grid.className = 'grid';
        for (const clip of clips) {
          const node = card(clip, index);
          index += 1;
          grid.appendChild(node);
        }
        block.appendChild(grid);
        section.appendChild(block);
      }
      root.appendChild(section);
    }

    observeImages();

    countEl.innerHTML = `<strong>${filtered.length}</strong> von ${DATA.clips.length} Clips`;
    empty.hidden = filtered.length > 0;
    root.hidden = filtered.length === 0;
    if (scroll) scrollToSheet();
  }

  function refreshStats() {
    const statClips = document.getElementById('statClips');
    const statClasses = document.getElementById('statClasses');
    const statTiers = document.getElementById('statTiers');
    const statUltimates = document.getElementById('statUltimates');
    if (statClips) statClips.textContent = String(DATA.clips.length);
    if (statClasses) statClasses.textContent = String(CLASS_ORDER.length);
    if (statTiers) statTiers.textContent = String(new Set(DATA.clips.map((c) => `${c.classId}:${c.tier}`)).size);
    if (statUltimates) statUltimates.textContent = String(DATA.clips.filter((c) => c.kind === 'ultimate').length);
  }

  /* ------------------------------------------------------------------ */
  /* Lightbox                                                            */
  /* ------------------------------------------------------------------ */

  const lightbox = document.getElementById('lightbox');
  const lightboxImage = document.getElementById('lightboxImage');
  const lightboxKicker = document.getElementById('lightboxKicker');
  const lightboxTitle = document.getElementById('lightboxTitle');
  const lightboxDesc = document.getElementById('lightboxDesc');
  const lightboxElement = document.getElementById('lightboxElement');
  const lightboxTarget = document.getElementById('lightboxTarget');
  const lightboxCooldown = document.getElementById('lightboxCooldown');
  const lightboxVfx = document.getElementById('lightboxVfx');
  const lightboxTags = document.getElementById('lightboxTags');
  const lightboxIndex = document.getElementById('lightboxIndex');
  const lightboxClose = document.getElementById('lightboxClose');
  const lightboxPrev = document.getElementById('lightboxPrev');
  const lightboxNext = document.getElementById('lightboxNext');

  function openLightbox(index) {
    const clip = state.visible[index];
    if (!clip) return;
    state.lightboxIndex = index;
    if (lightbox.hidden) state.lastFocus = document.activeElement;
    lightbox.hidden = false;
    document.body.classList.add('has-lightbox');
    lightboxImage.src = clip.file;
    lightboxImage.alt = `${clip.name} — ${clip.kindLabel} von ${clip.tierName} (${clip.className} T${clip.tier})`;
    const tierLabel = clip.tierName === clip.className ? '' : ` ${clip.tierName}`;
    lightboxKicker.textContent = `${clip.className} · T${clip.tier}${tierLabel} · ${clip.kindLabel}`;
    lightboxTitle.textContent = clip.name;
    lightboxDesc.textContent = clip.desc;
    lightboxElement.textContent = `${clip.elementLabel}`;
    lightboxTarget.textContent = `${targetLabel(clip)}${clip.targetNote ? `\u00a0· ${clip.targetNote}` : ''}`;
    lightboxCooldown.textContent = cooldownLabel(clip);
    lightboxVfx.textContent = `VFX · ${clip.vfxForm}${clip.support ? ' · Support' : ''}`;
    lightboxTags.innerHTML = (clip.tags || []).map((tag) => `<span class="tag">${esc(tag)}</span>`).join('');
    lightboxIndex.textContent = `${index + 1} / ${state.visible.length}`;
    lightboxPrev.disabled = state.visible.length < 2;
    lightboxNext.disabled = state.visible.length < 2;
    lightboxClose.focus({ preventScroll: true });
  }

  function closeLightbox() {
    lightbox.hidden = true;
    document.body.classList.remove('has-lightbox');
    lightboxImage.removeAttribute('src');
    lightboxImage.alt = '';
    if (state.lastFocus && typeof state.lastFocus.focus === 'function') {
      state.lastFocus.focus({ preventScroll: true });
    }
  }

  function stepLightbox(direction) {
    if (state.visible.length < 2) return;
    const next = (state.lightboxIndex + direction + state.visible.length) % state.visible.length;
    openLightbox(next);
  }

  root.addEventListener('click', (event) => {
    const button = event.target.closest('[data-open]');
    if (!button) return;
    openLightbox(Number(button.dataset.open));
  });

  lightboxClose.addEventListener('click', closeLightbox);
  lightboxPrev.addEventListener('click', () => stepLightbox(-1));
  lightboxNext.addEventListener('click', () => stepLightbox(1));
  lightbox.querySelectorAll('[data-close]').forEach((node) => node.addEventListener('click', closeLightbox));

  document.addEventListener('keydown', (event) => {
    if (lightbox.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeLightbox();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stepLightbox(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      stepLightbox(1);
    } else if (event.key === 'Tab') {
      const focusable = [lightboxClose, lightboxPrev, lightboxNext].filter((node) => !node.disabled);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  /* ------------------------------------------------------------------ */
  /* Eingaben                                                            */
  /* ------------------------------------------------------------------ */

  let searchTimer = 0;
  search.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      state.query = normalize(search.value.trim());
      render(true);
    }, 120);
  });

  function resetAll() {
    state.classes.clear();
    state.tiers.clear();
    state.kinds.clear();
    state.query = '';
    search.value = '';
    buildFilters();
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  reset.addEventListener('click', resetAll);
  emptyReset.addEventListener('click', resetAll);
  pauseToggle?.addEventListener('click', () => setPaused(!state.paused));

  refreshStats();
  buildFilters();
  render();
  setPaused(state.paused);
})();
