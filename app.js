// Scroll-driven Canvas 2D portrait
(function () {
  'use strict';
  const canvas = document.querySelector('#sequence-canvas');
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const compact = innerWidth < 900 || navigator.deviceMemory <= 2;
  const folder = compact ? 'small' : 'wide';
  const capacity = compact ? 12 : 24;
  const limit = compact ? 3 : 5;
  const last = 191;
  const cache = new Map();
  const pending = new Set();
  const failed = new Set();
  const timeline = document.querySelector('#timeline-progress');
  const prompt = document.querySelector('#scroll-prompt');
  const hero = document.querySelector('#hero');
  const stage = document.querySelector('#stage');
  const nav = document.querySelector('#main-nav');
  const links = [...nav.querySelectorAll('a')];
  const sections = links.map(a => document.querySelector(a.hash));
  const toggle = document.querySelector('#mobile-menu-toggle');
  const mobile = matchMedia('(max-width: 768px)');
  let target = 0, progress = 0, painted = -1, raf = 0;
  let queue = [], center = -1, direction = 1;

  function schedule() {
    if (!raf && !document.hidden) raf = requestAnimationFrame(tick);
  }

  // Reprioritize the window on a scroll jump. Retain the closest decoded frames.
  function prioritize(index) {
    if (index === center) return;
    direction = index > center ? 1 : -1;
    center = index;
    queue = [index];
    for (let i = 1; i < capacity / 2; i++) {
      queue.push(index + i * direction, index - i * direction);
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
        const response = await fetch(url);
        if (!response.ok) throw new Error('Frame unavailable');
        image = await createImageBitmap(await response.blob());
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
      schedule();
    } catch {
      failed.add(i);
    } finally {
      pending.delete(i);
      pump();
    }
  }

  function drawFrame(index) {
    let nearest = -1;
    for (const i of cache.keys()) {
      if (nearest < 0 || Math.abs(i-index) < Math.abs(nearest-index)) nearest = i;
    }
    if (nearest < 0 || nearest === painted) return;
    const img = cache.get(nearest);
    const cw = canvas.width, ch = canvas.height;
    const scale = Math.max(cw / img.width, ch / img.height);
    const w = img.width * scale, h = img.height * scale;
    const x = (cw - w) / 2 + (innerWidth >= 1024 ? cw * 0.14 : 0);
    // Extend the dark edge under the copy without moving or stretching the portrait.
    if (x > 0) ctx.drawImage(img, 0, 0, 1, img.height, 0, (ch-h)/2, Math.ceil(x), h);
    ctx.drawImage(img, x, (ch-h)/2, w, h);
    canvas.style.visibility = 'visible';
    painted = nearest;
  }

  function tick() {
    raf = 0;
    const diff = target - progress;
    progress = motion.matches || Math.abs(diff) < 0.0001
      ? target : progress + diff * (compact ? 0.16 : 0.11);
    timeline.style.width = progress * 100 + '%';
    prompt.classList.toggle('is-hidden', progress > 0.015);
    if (ctx && !motion.matches) {
      const index = Math.round(progress * last);
      prioritize(index);
      drawFrame(index);
    }
    if (progress !== target) schedule();
  }

  function onScroll() {
    const extent = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    target = Math.min(1, Math.max(0, scrollY / extent));
    stage.style.setProperty('--shade', Math.min(0.24, scrollY / hero.offsetHeight * 0.24));
    let active = target >= 0.995 ? sections.length - 1 :
      sections.reduce((a,s,i) => s.getBoundingClientRect().top <= innerHeight * 0.35 ? i : a, -1);
    // The two toolkit links share a row on desktop.
    if (active === 3 && innerWidth > 1080 && location.hash !== '#skills') active = 2;
    links.forEach((a,i) => {
      if (i === active) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
    schedule();
  }

  function resizeCanvas() {
    const dpr = Math.min(devicePixelRatio || 1, compact ? 1 : 2);
    canvas.width = Math.round(innerWidth * dpr);
    canvas.height = Math.round(innerHeight * dpr);
    painted = -1;
    canvas.style.visibility = 'hidden';
    onScroll();
  }
  motion.addEventListener('change', () => {
    if (motion.matches) {
      for (const img of cache.values()) img.close?.();
      cache.clear();
      center = -1;
      queue = [];
    }
    resizeCanvas();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else {
      pump();
      onScroll();
    }
  });
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', resizeCanvas);
  window.addEventListener('load', onScroll);
  window.addEventListener('hashchange', onScroll);
  document.addEventListener('toggle', onScroll, true);
  resizeCanvas();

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
  links.forEach(a => a.addEventListener('click', e => {
    if (!mobile.matches || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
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

  if ('IntersectionObserver' in window && !motion.matches) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        entry.target.classList.add('entered');
        observer.unobserve(entry.target);
      }
    });
    document.querySelectorAll('.work-card, .about-card, .process-step, .contact-banner')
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
  let muted = false, playing;
  try { muted = localStorage.getItem('sg-muted') === 'true'; } catch {}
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
