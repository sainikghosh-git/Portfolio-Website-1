// Scroll-driven Canvas 2D portrait
(function () {
  'use strict';
  const canvas = document.querySelector('#sequence-canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const compact = innerWidth < 900 || navigator.deviceMemory <= 2;
  const folder = compact ? 'small' : 'wide';
  const capacity = compact ? 12 : 24;
  const limit = compact ? 3 : 5;
  const last = 191;
  const cache = new Map();
  // Reuse compressed WebPs on reverse scroll without retaining 192 decoded images.
  const files = new Map();
  const pending = new Set();
  const failed = new Set();
  const timeline = document.querySelector('#timeline-progress');
  const prompt = document.querySelector('#scroll-prompt');
  const hero = document.querySelector('#hero .hero-section');
  const title = hero.querySelector('.hero-title');
  const arc = document.querySelector('.portrait-arc');
  const stage = document.querySelector('#stage');
  const shade = stage.querySelector('.stage-shade');
  const nav = document.querySelector('#main-nav');
  const list = nav.querySelector('.nav-list');
  const links = [...nav.querySelectorAll('a')];
  const sections = links.map(a => document.querySelector(a.hash));
  const toggle = document.querySelector('#mobile-menu-toggle');
  const mobile = matchMedia('(max-width: 768px)');
  let target = 0, progress = 0, painted = -1, raf = 0;
  let queue = [], center = -1, direction = 1;

  function schedule() {
    if (!raf && !document.hidden) raf = requestAnimationFrame(tick);
  }

  // Give the visible pair priority, then look ahead in the direction of travel.
  function prioritize(index) {
    if (index === center) return;
    direction = index > center ? 1 : -1;
    center = index;
    queue = [index, index + direction, index - direction];
    const ahead = Math.round(frameAt(target));
    if (Math.abs(ahead - index) > 2 && !files.has(ahead)) queue.push(ahead);
    for (let i = 2; i <= capacity / 2; i++) {
      queue.push(index + i * direction);
      if (i <= capacity / 4) queue.push(index - i * direction);
    }
    queue = queue.filter(i => i >= 0 && i <= last);
    pump();
  }

  function pump() {
    if (motion.matches || document.hidden) return;
    while (queue.length && pending.size < limit) {
      const i = queue.shift();
      if (!cache.has(i) && !pending.has(i) && !failed.has(i)) load(i);
    }
  }

  async function load(i) {
    pending.add(i);
    try {
      const url = 'media/' + folder + '/' + (i + 1) + '.webp';
      let image;
      if (window.createImageBitmap) {
        if (!files.has(i)) {
          const response = await fetch(url);
          if (!response.ok) throw new Error('Frame unavailable');
          const file = await response.blob();
          if (motion.matches) return;
          files.set(i, file);
        }
        // A fast jump may have moved the playhead while the request was in flight.
        if (Math.abs(i - center) > capacity / 2 || document.hidden) return;
        image = await createImageBitmap(files.get(i));
      } else {
        image = new Image();
        image.src = url;
        await image.decode();
      }
      if (motion.matches) {
        image.close?.();
        return;
      }
      cache.set(i, image);
      if (cache.size > capacity) {
        const far = [...cache.keys()].reduce((a,b) =>
          Math.abs(a-center) > Math.abs(b-center) ? a : b);
        cache.get(far).close?.();
        cache.delete(far);
      }
      if (Math.abs(i - frameAt(progress)) <= 1 || !cache.has(center)) schedule();
    } catch {
      failed.add(i);
    } finally {
      pending.delete(i);
      pump();
    }
  }

  function paint(img) {
    const cw = canvas.width, ch = canvas.height;
    const scale = Math.max(cw / img.width, ch / img.height);
    const w = img.width * scale, h = img.height * scale;
    const x = (cw - w) / 2 + offset;
    // Extend the dark left edge under the copy.
    if (x > 0) ctx.drawImage(img, 0, 0, 1, img.height, 0, (ch-h)/2, Math.ceil(x), h);
    ctx.drawImage(img, x, (ch-h)/2, w, h);
  }

  function drawFrame(position) {
    if (!cache.size) return;
    const low = Math.floor(position), high = low + 1;
    // Blend only consecutive frames. Never dissolve between distant poses.
    if (!cache.has(low) || !cache.has(high)) {
      let nearest = -1;
      for (const i of cache.keys()) {
        if (nearest < 0 || Math.abs(i-position) < Math.abs(nearest-position)) nearest = i;
      }
      if (painted >= 0 && Math.abs(painted-position) <= Math.abs(nearest-position)) return;
      position = nearest;
    }
    if (painted === position) return;
    paint(cache.get(Math.floor(position)));
    if (!Number.isInteger(position)) {
      ctx.globalAlpha = position - low;
      paint(cache.get(high));
      ctx.globalAlpha = 1;
    }
    if (painted < 0) canvas.style.visibility = 'visible';
    painted = position;
  }

  let offset = 0, extent, heroHeight, stops, pills, active = -1, previousTime = 0;
  let hold = 0, opening = 0, scene = -1;

  // Give the visible portrait more of the sequence before About covers it.
  // The page progress bar and anchor navigation still follow native scrolling.
  function frameAt(fraction) {
    if (fraction < opening) return 46 * fraction / opening;
    return 46 + (last - 46) * (fraction - opening) / (1 - opening);
  }

  function composeHero(y) {
    const next = motion.matches ? 0 : Math.min(1, Math.max(0, y / (hold || heroHeight * .38)));
    if (next !== scene) {
      scene = next;
      title.style.setProperty('--scene', scene);
      canvas.style.transform = 'scale(' + (1 + scene * .13) + ')';
      arc.style.setProperty('--scene', scene);
    }
    const fade = Math.min(1, Math.max(0, (y - hold) / (heroHeight * .65)));
    if (arc.style.opacity !== String(1 - fade)) arc.style.opacity = 1 - fade;
  }
  let layoutDirty = true, scrollDirty = true;
  let preview = -1, destination = -1;
  function highlight() {
    const index = preview >= 0 ? preview : destination >= 0 ? destination : active;
    const pill = pills?.[index];
    links.forEach((link,i) => link.classList.toggle('lit', i === index));
    list.classList.toggle('gliding', !!pill && list.classList.contains('has-current'));
    list.classList.toggle('has-current', !!pill);
    if (!pill) return;
    list.style.setProperty('--pill-x', pill.x + 'px');
    list.style.setProperty('--pill-y', pill.y + 'px');
    list.style.setProperty('--pill-width', pill.width + 'px');
  }

  function measure() {
    const width = stage.clientWidth, height = stage.clientHeight;
    // Cap the backing store at source resolution, including on Retina displays.
    const scale = Math.min(devicePixelRatio || 1, (compact ? 720 : 1280) / width,
      (compact ? 405 : 720) / height);
    const w = Math.round(width * scale), h = Math.round(height * scale);
    const shift = w * (innerWidth > 1080 ? .14 : innerWidth > 768 ? .19 : 0);
    extent = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    heroHeight = hero.offsetHeight;
    hold = hero.parentElement.offsetHeight - heroHeight;
    opening = Math.min(.5, (hold + heroHeight * .64) / extent);
    stops = sections.map(section => section.getBoundingClientRect().top + scrollY - innerHeight * 0.35);
    pills = [...list.children].map(item => ({
      x: item.offsetLeft, y: item.offsetTop + item.offsetHeight / 2, width: item.offsetWidth
    }));
    highlight();
    if (w !== canvas.width || h !== canvas.height || shift !== offset) {
      canvas.width = w;
      canvas.height = h;
      offset = shift;
      painted = -1;
    }
    layoutDirty = false;
  }

  function updateScroll() {
    const y = scrollY;
    target = Math.min(1, Math.max(0, y / extent));
    const opacity = String(Math.min(0.76, Math.max(0, (y - hold) / heroHeight - 0.12)));
    if (shade.style.opacity !== opacity) shade.style.opacity = opacity;
    const next = target >= 0.995 ? stops.length - 1 :
      stops.reduce((a,stop,i) => y >= stop ? i : a, -1);
    if (next === destination) destination = -1;
    if (next !== active) {
      links[active]?.removeAttribute('aria-current');
      links[next]?.setAttribute('aria-current', 'location');
      active = next;
      highlight();
    }
    scrollDirty = false;
  }

  function tick(time) {
    raf = 0;
    if (layoutDirty) measure();
    if (scrollDirty) updateScroll();
    const dt = previousTime ? Math.min(time - previousTime, 50) : 16;
    const diff = target - progress;
    progress = motion.matches || Math.abs(diff) < 0.0001
      ? target : progress + diff * (1 - Math.exp(-dt / (compact ? 75 : 95)));
    composeHero(progress * extent);
    timeline.style.transform = 'scaleX(' + progress + ')';
    prompt.classList.toggle('is-hidden', progress > 0.015);
    if (ctx && !motion.matches) {
      const position = Math.round(frameAt(progress) * 32) / 32;
      prioritize(Math.round(position));
      drawFrame(position);
    }
    previousTime = progress === target ? 0 : time;
    if (progress !== target) schedule();
  }

  function onScroll() {
    if (preview !== -1) {
      preview = -1;
      highlight();
    }
    scrollDirty = true;
    schedule();
  }
  function resizeCanvas() {
    layoutDirty = true;
    onScroll();
  }
  motion.addEventListener('change', () => {
    if (motion.matches) {
      for (const img of cache.values()) img.close?.();
      cache.clear();
      files.clear();
      canvas.style.visibility = 'hidden';
      painted = center = -1;
      queue = [];
    }
    resizeCanvas();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else {
      center = -1;
      resizeCanvas();
    }
  });
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('load', resizeCanvas);
  window.addEventListener('hashchange', onScroll);
  window.addEventListener('pageshow', resizeCanvas);
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(resizeCanvas);
    observer.observe(document.body);
    observer.observe(list);
  }
  schedule();

  // Native anchors keep fragments, modifier clicks and browser history intact.
  function menu(open, restore = false) {
    toggle.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
    nav.inert = mobile.matches && !open;
    document.body.style.overflow = open ? 'hidden' : '';
    if (open) links[0].focus({ preventScroll: true });
    else if (restore) toggle.focus();
  }
  toggle.addEventListener('click', () => menu(!nav.classList.contains('is-open')));
  nav.querySelector('.nav-backdrop').addEventListener('click', () => menu(false, true));
  mobile.addEventListener('change', () => menu(false));
  // Keep the pill on the chosen link while native scrolling crosses other sections.
  function settleNavigation() {
    if (destination === -1) return;
    destination = -1;
    highlight();
  }
  for (const event of ['wheel', 'pointerdown', 'keydown']) {
    window.addEventListener(event, settleNavigation, { passive:true });
  }
  function showPreview(index) {
    preview = index;
    highlight();
  }
  list.addEventListener('pointerleave', () => showPreview(-1));
  list.addEventListener('focusout', () => showPreview(-1));
  links.forEach((a,i) => {
    a.addEventListener('pointerenter', e => {
      if (e.pointerType === 'mouse') showPreview(i);
    });
    a.addEventListener('focus', () => {
      if (a.matches(':focus-visible')) showPreview(i);
    });
  });
  links.forEach((a,i) => a.addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    destination = active === i ? -1 : i;
    showPreview(-1);
    if (!mobile.matches) return;
    menu(false);
    const section = document.querySelector(a.hash);
    section.tabIndex = -1;
    section.focus({ preventScroll: true });
  }));
  document.addEventListener('keydown', e => {
    if (!nav.classList.contains('is-open')) return;
    if (e.key === 'Escape') menu(false, true);
    if (e.key === 'Tab') {
      e.preventDefault();
      const items = [...links, toggle];
      const idx = items.indexOf(document.activeElement);
      items[(idx + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus();
    }
  });
  menu(false);
  document.body.classList.add('enhanced');

  // Keep native lazy loading. Only show a placeholder while a preview is pending.
  for (const image of document.querySelectorAll('.shot img')) {
    if (image.complete) continue;
    const shot = image.parentElement;
    shot.classList.add('loading');
    const reveal = () => shot.classList.remove('loading');
    image.addEventListener('load', () => image.decode ? image.decode().then(reveal, reveal) : reveal(), { once:true });
    image.addEventListener('error', reveal, { once:true });
  }

  // A small pointer pull only on the two main actions, with no animation loop.
  const finePointer = matchMedia('(hover:hover) and (pointer:fine)');
  for (const button of document.querySelectorAll('.hero-actions a')) {
    button.addEventListener('pointermove', e => {
      if (motion.matches || !finePointer.matches || e.pointerType !== 'mouse') return;
      const box = button.getBoundingClientRect();
      button.style.setProperty('--pull-x', (e.clientX - box.left - box.width / 2) * .04 + 'px');
      button.style.setProperty('--pull-y', (e.clientY - box.top - box.height / 2) * .08 + 'px');
    });
    button.addEventListener('pointerleave', () => {
      button.style.removeProperty('--pull-x');
      button.style.removeProperty('--pull-y');
    });
  }

  // Move one light at most once per frame, only over the active project.
  let lightFrame = 0;
  for (const card of document.querySelectorAll('#project-list .product')) {
    card.addEventListener('pointermove', e => {
      if (motion.matches || !finePointer.matches || e.pointerType !== 'mouse') return;
      cancelAnimationFrame(lightFrame);
      lightFrame = requestAnimationFrame(() => {
        const box = card.getBoundingClientRect();
        card.style.setProperty('--light-x', e.clientX - box.left + 'px');
        card.style.setProperty('--light-y', e.clientY - box.top + 'px');
      });
    });
    card.addEventListener('pointerleave', () => cancelAnimationFrame(lightFrame));
  }

  if ('IntersectionObserver' in window && !motion.matches) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        entry.target.classList.add('entered');
        observer.unobserve(entry.target);
      }
    });
    document.querySelectorAll('.work-card, .offer, .about-card, .process-step, .contact-banner, #skills .tools-group')
      .forEach(el => observer.observe(el));
  }

  // --- Minimal UI Sound Effects ---
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  let audioCtx = null;

  function ensureAudio() {
    if (!audioCtx) {
      try {
        audioCtx = new AudioContextClass();
      } catch (e) {
        return null;
      }
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  const sound = document.querySelector('#sound');
  let muted = true, playing;
  try { muted = localStorage.getItem('sg-muted') !== 'false'; } catch {}
  sound.hidden = !AudioContextClass;
  sound.setAttribute('aria-pressed', String(muted));
  sound.addEventListener('click', () => {
    muted = !muted;
    sound.setAttribute('aria-pressed', String(muted));
    try { localStorage.setItem('sg-muted', String(muted)); } catch {}
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('a,button,summary,.skill-badge,.work-card,.stat-card,.learning-card')) return;
    playing?.stop();
    if (muted) return;
    const audio = ensureAudio();
    if (!audio) return;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const now = audio.currentTime;
    osc.frequency.value = 329.63;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    osc.connect(gain).connect(audio.destination);
    playing = osc;
    osc.onended = () => { if (playing === osc) playing = null; };
    osc.start();
    osc.stop(now + 0.45);
  });
})();
