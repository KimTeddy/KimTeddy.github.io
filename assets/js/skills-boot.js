/* skills-boot.js — PCB Power-Rail Sweep & SMT Pick-and-Place Chip Mounting Sequence */
(function () {
  'use strict';

  const bento = document.querySelector('.skills-bento');
  if (!bento) return;

  const cards = Array.from(bento.querySelectorAll('.skill-category'));
  const allChips = Array.from(bento.querySelectorAll('.skill-chip'));
  if (!cards.length) return;

  const statusTextEl = document.getElementById('skillsBootText');
  const statusDotEl = document.getElementById('skillsBootDot');
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const HEX_CHARS = '0123456789ABCDEF';
  let timers = [];
  let rafIds = [];
  let mountedCount = 0;

  // Store original titles so replay can decode cleanly every time
  cards.forEach((card) => {
    card.removeAttribute('data-animate');
    card.removeAttribute('data-delay');
    const titleEl = card.querySelector('.skill-category__title');
    if (titleEl && !titleEl.dataset.origText) {
      titleEl.dataset.origText = titleEl.textContent.trim();
    }
  });

  function clearScheduled() {
    timers.forEach(clearTimeout);
    timers = [];
    rafIds.forEach(cancelAnimationFrame);
    rafIds = [];
  }

  function decodeTitle(el, durationMs) {
    if (!el || !el.dataset.origText) return;
    const orig = el.dataset.origText;
    const start = performance.now();
    function step(now) {
      const p = Math.min(1, (now - start) / durationMs);
      const locked = Math.floor(p * orig.length);
      let out = '';
      for (let i = 0; i < orig.length; i++) {
        const ch = orig[i];
        if (i < locked || ch === ' ' || ch === '&' || ch === '/') {
          out += ch;
        } else {
          out += HEX_CHARS[(Math.random() * HEX_CHARS.length) | 0];
        }
      }
      el.textContent = out;
      if (p < 1) {
        rafIds.push(requestAnimationFrame(step));
      } else {
        el.textContent = orig;
      }
    }
    rafIds.push(requestAnimationFrame(step));
  }

  function setStatus(mounted, done) {
    const total = allChips.length;
    if (statusTextEl) {
      statusTextEl.textContent = done
        ? `SYS READY · ${total} ICs MOUNTED`
        : `SMT MOUNT · ${String(mounted).padStart(2, '0')}/${total} ICs`;
    }
    if (statusDotEl) {
      statusDotEl.classList.toggle('is-ready', done);
    }
  }

  function runBootSequence() {
    clearScheduled();
    mountedCount = 0;

    if (reduceMotion) {
      bento.classList.remove('is-boot-prep');
      cards.forEach((c) => {
        c.classList.add('is-powered', 'is-settled');
        const t = c.querySelector('.skill-category__title');
        if (t && t.dataset.origText) t.textContent = t.dataset.origText;
      });
      allChips.forEach((ch) => ch.classList.add('is-mounted'));
      setStatus(allChips.length, true);
      return;
    }

    // Reset state cleanly before replay
    bento.classList.add('is-boot-prep');
    cards.forEach((c) => c.classList.remove('is-powered', 'is-settled'));
    allChips.forEach((ch) => ch.classList.remove('is-mounted', 'is-glint'));
    setStatus(0, false);

    // Force style flush so animations restart crisply on replay
    void bento.offsetWidth;

    let maxFinishMs = 0;

    cards.forEach((card, cardIdx) => {
      const cardDelay = 70 + cardIdx * 115;
      const chips = Array.from(card.querySelectorAll('.skill-chip'));
      const titleEl = card.querySelector('.skill-category__title');

      timers.push(setTimeout(() => {
        card.classList.add('is-powered');
        decodeTitle(titleEl, 210);
      }, cardDelay));

      timers.push(setTimeout(() => {
        card.classList.add('is-settled');
      }, cardDelay + 480));

      // High-speed SMT Pick-and-Place mounting for each chip inside this board
      chips.forEach((chip, chipIdx) => {
        const chipDelay = cardDelay + 120 + chipIdx * 24;
        if (chipDelay > maxFinishMs) maxFinishMs = chipDelay;
        timers.push(setTimeout(() => {
          chip.classList.add('is-mounted', 'is-glint');
          mountedCount++;
          setStatus(mountedCount, mountedCount >= allChips.length);
        }, chipDelay));

        timers.push(setTimeout(() => {
          chip.classList.remove('is-glint');
        }, chipDelay + 420));
      });
    });

    timers.push(setTimeout(() => {
      setStatus(allChips.length, true);
      // Release boot classes once all chips finish glinting so native .card:hover & tilt work untouched
      bento.classList.remove('is-boot-prep');
      cards.forEach((c) => c.classList.remove('is-powered', 'is-settled'));
      allChips.forEach((ch) => ch.classList.remove('is-mounted', 'is-glint'));
    }, maxFinishMs + 460));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runBootSequence, { once: true });
  } else {
    runBootSequence();
  }
})();
