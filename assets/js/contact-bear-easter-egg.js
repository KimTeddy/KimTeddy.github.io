/* contact-bear-easter-egg.js — Bottom-of-Page Pixel Bear Easter Egg on Contact Page
 *
 * When the user scrolls all the way to the bottom of contact.html:
 *  1. The pixel bear casually walks out from off-screen along the footer ledge,
 *     proudly carrying a decorated Easter Egg.
 *  2. Mid-walk (or immediately if clicked/tapped), the bear freezes as it realizes
 *     the user has spotted it — jumping into the air in shock ("!" alert + sweat drop +
 *     egg tossing up slightly and being caught back).
 *  3. The bear whips around in a panic with a cartoon wheel-spin dust burst and sprints
 *     back off-screen clutching the Easter Egg with speed afterimages.
 *  4. Scrolling back up and returning to the bottom re-arms the Easter Egg with fresh
 *     dialogue variations and alternating entry sides.
 */
(function () {
  'use strict';

  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!document.getElementById('contact-3d-container')) return;

  const BEAR_SIZE = 48;
  const BOTTOM_TRIGGER_PX = 28;
  const SETTLE_DELAY_MS = 260;
  const REPLAY_COOLDOWN_MS = 1600;

  const DIALOGUES = [
    {
      walk: '여긴 아무도 없겠지...? ♪',
      shock: '헉!! 들켰다!!',
      flee: ['도망쳐!! 💨', '돔황챠!! 💨']
    },
    {
      walk: '이번엔 몰래 숨겨야지... ♪',
      shock: '으악! 또 들켰어!!',
      flee: '아무것도 못 본 거예요!! 💨'
    },
    {
      walk: '이스터에그 배달 중... ♪',
      shock: '보, 보지 마세요!!',
      flee: '후다닥!! 💨'
    }
  ];

  // Build DOM stage & actor
  const stage = document.createElement('div');
  stage.className = 'contact-egg-stage';
  stage.setAttribute('aria-hidden', 'true');

  const actor = document.createElement('button');
  actor.type = 'button';
  actor.id = 'contactBearEasterEgg';
  actor.className = 'contact-egg-actor';
  actor.setAttribute('aria-label', '이스터에그를 들고 걷는 곰돌이');
  actor.setAttribute('aria-hidden', 'true');
  actor.tabIndex = -1;

  // Startled comic "!" alert emblem
  const alertEl = document.createElement('div');
  alertEl.className = 'contact-egg-alert';
  alertEl.setAttribute('aria-hidden', 'true');
  alertEl.innerHTML =
    '<span class="contact-egg-alert__rays"></span>' +
    '<span class="contact-egg-alert__mark">!</span>';

  // Sweat drop
  const sweatEl = document.createElement('span');
  sweatEl.className = 'contact-egg-sweat';
  sweatEl.setAttribute('aria-hidden', 'true');

  // Speech bubble
  const bubble = document.createElement('div');
  bubble.className = 'contact-egg-bubble';
  const bubbleText = document.createElement('span');
  bubbleText.className = 'contact-egg-bubble__text';
  bubble.appendChild(bubbleText);

  // Carried Easter Egg prop (decorated SVG egg without text label)
  const eggProp = document.createElement('div');
  eggProp.className = 'contact-egg-prop';
  eggProp.setAttribute('aria-hidden', 'true');
  eggProp.innerHTML =
    '<svg class="contact-egg-prop__svg" viewBox="0 0 36 44" fill="none" xmlns="http://www.w3.org/2000/svg">' +
      '<defs>' +
        '<linearGradient id="contactEggBase" x1="8" y1="4" x2="28" y2="40" gradientUnits="userSpaceOnUse">' +
          '<stop offset="0%" stop-color="#fff8d6"/>' +
          '<stop offset="52%" stop-color="#fde68a"/>' +
          '<stop offset="100%" stop-color="#f59e0b"/>' +
        '</linearGradient>' +
        '<clipPath id="contactEggClip">' +
          '<path d="M18 3C10.5 3 4 15.2 4 26.2C4 35.6 10.1 41 18 41C25.9 41 32 35.6 32 26.2C32 15.2 25.5 3 18 3Z"/>' +
        '</clipPath>' +
      '</defs>' +
      '<path d="M18 3C10.5 3 4 15.2 4 26.2C4 35.6 10.1 41 18 41C25.9 41 32 35.6 32 26.2C32 15.2 25.5 3 18 3Z" fill="url(#contactEggBase)"/>' +
      '<g clip-path="url(#contactEggClip)">' +
        '<rect x="2" y="12" width="32" height="5.5" fill="#00e5a0" opacity="0.92"/>' +
        '<path d="M2 23.5L7 19L12 23.5L17 19L22 23.5L27 19L32 23.5L35 21V28.5H2V23.5Z" fill="#ff6b8b"/>' +
        '<rect x="2" y="31.5" width="32" height="4.5" fill="#38bdf8" opacity="0.9"/>' +
        '<circle cx="11" cy="14.7" r="1.7" fill="#ffffff"/>' +
        '<circle cx="18" cy="14.7" r="1.7" fill="#ffffff"/>' +
        '<circle cx="25" cy="14.7" r="1.7" fill="#ffffff"/>' +
        '<circle cx="12.5" cy="33.7" r="1.5" fill="#fff8d6"/>' +
        '<circle cx="23.5" cy="33.7" r="1.5" fill="#fff8d6"/>' +
        '<ellipse cx="12.5" cy="10.5" rx="3.2" ry="5.2" transform="rotate(-18 12.5 10.5)" fill="#ffffff" opacity="0.45"/>' +
      '</g>' +
      '<path d="M18 3C10.5 3 4 15.2 4 26.2C4 35.6 10.1 41 18 41C25.9 41 32 35.6 32 26.2C32 15.2 25.5 3 18 3Z" stroke="#1e1510" stroke-width="2.4" stroke-linejoin="round"/>' +
    '</svg>';

  // Pixel Bear sprite
  const spriteWrap = document.createElement('span');
  spriteWrap.className = 'contact-egg-sprite-wrap';
  spriteWrap.setAttribute('aria-hidden', 'true');

  const sprite = document.createElement('span');
  sprite.className = 'contact-egg-sprite pose-idle';
  spriteWrap.appendChild(sprite);

  actor.appendChild(alertEl);
  actor.appendChild(sweatEl);
  actor.appendChild(bubble);
  actor.appendChild(eggProp);
  actor.appendChild(spriteWrap);
  stage.appendChild(actor);
  document.body.appendChild(stage);

  // State machine: 'idle' | 'walk-in' | 'notice' | 'shock' | 'flee'
  let state = 'idle';
  let armed = true;
  let runCount = 0;
  let cooldownUntil = 0;
  let settleTimer = null;
  let beatTimer = null;
  let animRafId = 0;
  let activeCancel = null;

  let bearX = -80;
  let bearY = 0;
  let bearDir = 1; // 1 = facing right, -1 = facing left
  let currentEnterDir = 1;
  let currentDialogue = DIALOGUES[0];

  function getScrollMetrics() {
    const docEl = document.documentElement;
    const scrollH = Math.max(
      (docEl && docEl.scrollHeight) || 0,
      (document.body && document.body.scrollHeight) || 0
    );
    const winH = window.innerHeight;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const maxScroll = Math.max(0, scrollH - winH);
    const remaining = Math.max(0, scrollH - (scrollY + winH));
    return { scrollH, winH, scrollY, maxScroll, remaining };
  }

  function isAtBottom() {
    const m = getScrollMetrics();
    if (m.maxScroll < 40) return false;
    return m.remaining <= BOTTOM_TRIGGER_PX;
  }

  function isFarFromBottom() {
    const m = getScrollMetrics();
    if (m.maxScroll < 40) return true;
    return m.remaining > Math.min(300, m.maxScroll * 0.24);
  }

  let cachedFooterEl = null;
  let cachedFloorY = window.innerHeight - 8;
  let floorDirty = true;

  function refreshFloorY() {
    floorDirty = false;
    const winH = window.innerHeight;
    if (!cachedFooterEl || !cachedFooterEl.isConnected || !cachedFooterEl.classList.contains('footer')) {
      cachedFooterEl =
        document.querySelector('#footer-placeholder .footer') ||
        document.getElementById('footer-placeholder');
    }
    if (cachedFooterEl) {
      const rect = cachedFooterEl.getBoundingClientRect();
      if (rect.height > 10 && rect.top <= winH + 16) {
        cachedFloorY = Math.min(winH - 6, Math.max(BEAR_SIZE + 80, rect.top + 2));
        return cachedFloorY;
      }
    }
    cachedFloorY = winH - 8;
    return cachedFloorY;
  }

  function getFloorY() {
    if (floorDirty) return refreshFloorY();
    return cachedFloorY;
  }

  function setDirection(dir) {
    bearDir = dir;
    sprite.style.setProperty('--bear-dir', String(dir));
    alertEl.style.setProperty('--alert-x', `${(-dir * 18).toFixed(0)}px`);
    alertEl.style.setProperty('--alert-rot', `${(-dir * 14).toFixed(0)}deg`);
    sweatEl.style.setProperty('--sweat-x', `${(-dir * 16).toFixed(0)}px`);
  }

  function setPose(poseName, dir) {
    if (typeof dir === 'number') setDirection(dir);
    sprite.className = `contact-egg-sprite pose-${poseName}`;
  }

  function placeActor(x, y, scaleX = 1, scaleY = 1) {
    bearX = x;
    bearY = y;
    const tx = x - BEAR_SIZE * 0.5;
    const ty = y - BEAR_SIZE;
    actor.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
    spriteWrap.style.transform = (scaleX === 1 && scaleY === 1)
      ? ''
      : `scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
  }

  function placeEgg(offsetX, offsetY, rotDeg = 0, scale = 1) {
    eggProp.style.setProperty('--egg-x', `${offsetX.toFixed(1)}px`);
    eggProp.style.setProperty('--egg-y', `${offsetY.toFixed(1)}px`);
    eggProp.style.setProperty('--egg-rot', `${rotDeg.toFixed(1)}deg`);
    eggProp.style.setProperty('--egg-scale', scale.toFixed(3));
  }

  function setBubble(text, { shown = true, mood = 'normal' } = {}) {
    if (typeof text === 'string') {
      bubbleText.textContent = text;
    }
    bubble.classList.toggle('is-shock', mood === 'shock');
    bubble.classList.toggle('is-flee', mood === 'flee');
    bubble.classList.toggle('is-shown', shown);
  }

  function spawnDust(x, y, count = 4, dirBias = 0) {
    if (typeof Element.prototype.animate !== 'function') return;
    for (let i = 0; i < count; i++) {
      const puff = document.createElement('span');
      puff.className = 'contact-egg-dust';
      puff.style.left = `${(x + (Math.random() - 0.5) * 14).toFixed(1)}px`;
      puff.style.top = `${(y - 4 + (Math.random() - 0.5) * 5).toFixed(1)}px`;
      stage.appendChild(puff);
      const dx = (Math.random() - 0.5) * 28 + dirBias * 20;
      const dy = -(8 + Math.random() * 18);
      puff.animate([
        { transform: 'translate(0, 0) scale(1)', opacity: 0.9 },
        { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(0.2)`, opacity: 0 }
      ], {
        duration: 280 + Math.random() * 160,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
        fill: 'forwards'
      }).onfinish = () => puff.remove();
    }
  }

  function spawnSparkle(x, y) {
    if (typeof Element.prototype.animate !== 'function') return;
    const star = document.createElement('span');
    star.className = 'contact-egg-sparkle';
    star.style.left = `${(x + (Math.random() - 0.5) * 18).toFixed(1)}px`;
    star.style.top = `${(y + (Math.random() - 0.5) * 14).toFixed(1)}px`;
    stage.appendChild(star);
    const dx = (Math.random() - 0.5) * 18;
    const dy = -(10 + Math.random() * 16);
    star.animate([
      { transform: 'translate(0, 0) scale(0.3) rotate(0deg)', opacity: 0 },
      { transform: `translate(${(dx * 0.4).toFixed(1)}px, ${(dy * 0.4).toFixed(1)}px) scale(1.1) rotate(45deg)`, opacity: 0.95, offset: 0.35 },
      { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(0.2) rotate(120deg)`, opacity: 0 }
    ], {
      duration: 520 + Math.random() * 180,
      easing: 'ease-out',
      fill: 'forwards'
    }).onfinish = () => star.remove();
  }

  function spawnAfterimage(x, y, dir) {
    if (typeof Element.prototype.animate !== 'function') return;
    const ghost = document.createElement('span');
    ghost.className = 'contact-egg-ghost';
    const tx = x - BEAR_SIZE * 0.5;
    const ty = y - BEAR_SIZE;
    ghost.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scaleX(${dir}) skewX(-11deg)`;
    stage.appendChild(ghost);
    ghost.animate([
      { opacity: 0.42 },
      { opacity: 0 }
    ], {
      duration: 240,
      easing: 'ease-out',
      fill: 'forwards'
    }).onfinish = () => ghost.remove();
  }

  function clearTimersAndRaf() {
    if (animRafId) {
      cancelAnimationFrame(animRafId);
      animRafId = 0;
    }
    if (beatTimer) {
      clearTimeout(beatTimer);
      beatTimer = null;
    }
    if (activeCancel) {
      const fn = activeCancel;
      activeCancel = null;
      fn();
    }
  }

  function runRafTween(durationMs, onStep, onDone) {
    if (animRafId) {
      cancelAnimationFrame(animRafId);
      animRafId = 0;
    }
    const start = performance.now();
    let cancelled = false;
    function frame(now) {
      if (cancelled) return;
      const t = Math.min(1, (now - start) / Math.max(1, durationMs));
      onStep(t);
      if (t < 1) {
        animRafId = requestAnimationFrame(frame);
      } else {
        animRafId = 0;
        if (onDone) onDone();
      }
    }
    animRafId = requestAnimationFrame(frame);
    activeCancel = () => {
      cancelled = true;
      if (animRafId) {
        cancelAnimationFrame(animRafId);
        animRafId = 0;
      }
    };
  }

  function resetActorHidden(rearm) {
    clearTimersAndRaf();
    state = 'idle';
    if (typeof rearm === 'boolean') {
      armed = rearm;
    }
    actor.classList.remove('is-visible', 'is-clickable');
    actor.setAttribute('aria-hidden', 'true');
    actor.tabIndex = -1;
    bubble.classList.remove('is-shown', 'is-shock', 'is-flee');
    alertEl.classList.remove('is-active');
    sweatEl.classList.remove('is-active');
    spriteWrap.style.transform = '';
    setPose('idle', 1);
  }

  function resolveLine(entry) {
    return Array.isArray(entry)
      ? entry[Math.floor(Math.random() * entry.length)]
      : entry;
  }

  // ── PHASE 1: Bear walks out casually carrying the Easter Egg ──
  function startSequence() {
    if (state !== 'idle' || document.hidden) return;

    armed = false;
    state = 'walk-in';
    const template = DIALOGUES[runCount % DIALOGUES.length];
    currentDialogue = {
      walk: resolveLine(template.walk),
      shock: resolveLine(template.shock),
      flee: resolveLine(template.flee)
    };
    currentEnterDir = runCount % 2 === 0 ? 1 : -1;
    runCount += 1;

    const clientW = document.documentElement.clientWidth || window.innerWidth;
    const startX = currentEnterDir === 1 ? -76 : clientW + 76;
    const targetOffset = Math.max(104, Math.min(clientW * 0.36, 380));
    const stopX = currentEnterDir === 1
      ? Math.min(clientW - 110, targetOffset)
      : Math.max(110, clientW - targetOffset);

    const walkDist = Math.abs(stopX - startX);
    const walkDur = Math.max(1500, Math.min(2250, walkDist * 4.8));
    const totalSteps = Math.max(6, Math.round(walkDist / 42));

    alertEl.classList.remove('is-active');
    sweatEl.classList.remove('is-active');
    setBubble(currentDialogue.walk, { shown: false, mood: 'normal' });
    setPose('walk', currentEnterDir);
    placeEgg(currentEnterDir * 21, 2, 0, 1);
    placeActor(startX, getFloorY(), 1, 1);

    actor.classList.add('is-visible', 'is-clickable');
    actor.setAttribute('aria-hidden', 'false');

    let bubbleShown = false;
    let lastSparkleT = 0;

    runRafTween(walkDur, (t) => {
      // Smooth slight slow-down as the bear casually strolls in
      const ease = 1 - Math.pow(1 - t, 1.35);
      const x = startX + (stopX - startX) * ease;
      const floorY = getFloorY();
      const stepPhase = t * Math.PI * totalSteps;
      const bob = Math.abs(Math.sin(stepPhase)) * 2.6;

      placeActor(x, floorY - bob, 1, 1);
      placeEgg(
        currentEnterDir * 21,
        2 - bob * 0.75,
        Math.sin(stepPhase) * 4.5,
        1
      );

      if (!bubbleShown && t >= 0.24) {
        bubbleShown = true;
        setBubble(currentDialogue.walk, { shown: true, mood: 'normal' });
      }

      if (t - lastSparkleT > 0.24) {
        lastSparkleT = t;
        spawnSparkle(x + currentEnterDir * 22, floorY - 26);
      }
    }, () => {
      if (state !== 'walk-in') return;
      startNoticePhase();
    });
  }

  // ── PHASE 2a: Brief comedic freeze when the bear notices the viewer ──
  function startNoticePhase() {
    state = 'notice';
    actor.classList.remove('is-clickable');
    setPose('idle', currentEnterDir);
    setBubble(currentDialogue.walk, { shown: false, mood: 'normal' });

    const holdX = bearX;
    runRafTween(300, (t) => {
      const floorY = getFloorY();
      // Subtle frozen double-take tilt
      const lean = t < 0.5 ? 1 - t * 0.08 : 0.96 + (t - 0.5) * 0.08;
      placeActor(holdX, floorY, lean, 2 - lean);
      placeEgg(currentEnterDir * 21, 2, -currentEnterDir * 3 * Math.sin(t * Math.PI), 1);
    }, () => {
      if (state !== 'notice') return;
      startShockPhase();
    });
  }

  // ── PHASE 2b: Startled jump in shock ("!") with Easter Egg toss & catch ──
  function startShockPhase() {
    clearTimersAndRaf();
    state = 'shock';
    actor.classList.remove('is-clickable');

    const anchorX = bearX;
    const dir = currentEnterDir;
    let landingDustDone = false;

    alertEl.classList.add('is-active');
    sweatEl.classList.add('is-active');
    setBubble(currentDialogue.shock, { shown: true, mood: 'shock' });
    spawnDust(anchorX, getFloorY(), 5, -dir);

    runRafTween(780, (t) => {
      const floorY = getFloorY();

      if (t < 0.12) {
        // Anticipation squash before leaping in fright
        const u = t / 0.12;
        setPose('idle', dir);
        placeActor(anchorX, floorY, 1 + 0.18 * u, 1 - 0.18 * u);
        placeEgg(dir * 21, 2 + 3 * u, -dir * 4 * u, 1);
      } else if (t < 0.45) {
        // Explosive startled leap with arms thrown up!
        const u = (t - 0.12) / 0.33;
        const ease = 1 - Math.pow(1 - u, 2.4);
        const jumpH = 46 * ease;
        const jitterX = Math.sin(u * Math.PI * 5) * 2.2;
        setPose('shock', dir);
        placeActor(anchorX + jitterX, floorY - jumpH, 0.88 + 0.12 * u, 1.16 - 0.16 * u);
        // Egg pops extra high from the sudden scare!
        const eggTossY = -18 * Math.sin(u * Math.PI * 0.78);
        const eggSpin = dir * 18 * Math.sin(u * Math.PI * 1.1);
        placeEgg(dir * 22, 2 + eggTossY, eggSpin, 1.05);
      } else if (t < 0.74) {
        // Drop back onto the footer ledge
        const u = (t - 0.45) / 0.29;
        const ease = u * u;
        const jumpH = 46 * (1 - ease);
        setPose(u < 0.5 ? 'shock' : 'fall', dir);
        placeActor(anchorX, floorY - jumpH, 0.96, 1.05);
        // Egg falls slightly behind bear then lands right back into paws
        const eggLagY = -20 * Math.sin((1 - u) * Math.PI * 0.75);
        const eggTilt = -dir * 12 * (1 - u);
        placeEgg(dir * 21, 2 + eggLagY, eggTilt, 1.02);
      } else {
        // Landing squash + panicked tremble before bolting
        const u = (t - 0.74) / 0.26;
        if (!landingDustDone) {
          landingDustDone = true;
          spawnDust(anchorX, floorY, 6, 0);
        }
        const squash = u < 0.4 ? Math.sin((u / 0.4) * Math.PI) : 0;
        const shiver = Math.sin(u * Math.PI * 8) * 2.6 * (1 - u * 0.5);
        setPose('idle', dir);
        placeActor(
          anchorX + shiver,
          floorY,
          1 + 0.2 * squash,
          1 - 0.18 * squash
        );
        // Bear clutches the Easter Egg tightly against chest
        placeEgg(dir * 18, 1 + 2 * squash, dir * 6, 0.98);
      }
    }, () => {
      if (state !== 'shock') return;
      startFleePhase();
    });
  }

  // ── PHASE 3: Panic U-turn, cartoon wheel-spin & sprint off-screen ──
  function startFleePhase() {
    state = 'flee';
    const fleeDir = -currentEnterDir;
    const startX = bearX;
    const clientW = document.documentElement.clientWidth || window.innerWidth;
    const exitX = fleeDir === -1 ? -115 : clientW + 115;

    setPose('flee', fleeDir);
    setBubble(currentDialogue.flee, { shown: true, mood: 'flee' });
    spawnDust(startX - fleeDir * 8, getFloorY(), 7, -fleeDir);

    // Phase 3a: 140ms cartoon wheel-spin in place before launching
    runRafTween(140, (t) => {
      const floorY = getFloorY();
      const leanStretch = Math.sin(t * Math.PI) * 0.08;
      placeActor(startX - fleeDir * 4 * Math.sin(t * Math.PI), floorY, 1 + leanStretch, 1 - leanStretch);
      placeEgg(fleeDir * 19, 1 - Math.abs(Math.sin(t * Math.PI * 3)) * 2, fleeDir * 12, 0.98);
    }, () => {
      if (state !== 'flee') return;

      alertEl.classList.remove('is-active');
      const fleeDist = Math.abs(exitX - startX);
      const fleeDur = Math.max(580, Math.min(860, fleeDist * 1.45));
      let lastDustT = 0;
      let lastGhostT = 0;
      let bubbleHidden = false;

      // Phase 3b: Full-speed panic dash off-screen!
      runRafTween(fleeDur, (t) => {
        const ease = Math.pow(t, 1.7);
        const x = startX + (exitX - startX) * ease;
        const floorY = getFloorY();
        const hop = Math.abs(Math.sin(t * Math.PI * 10)) * 4.2;

        placeActor(x, floorY - hop, 1.06, 0.95);
        placeEgg(fleeDir * 19, 0 - hop * 0.5, fleeDir * 15, 0.96);

        if (t - lastDustT > 0.14) {
          lastDustT = t;
          spawnDust(x - fleeDir * 14, floorY, 2, -fleeDir);
        }
        if (t > 0.12 && t - lastGhostT > 0.11) {
          lastGhostT = t;
          spawnAfterimage(x, floorY - hop, fleeDir);
        }
        if (!bubbleHidden && ((fleeDir === -1 && x < 68) || (fleeDir === 1 && x > clientW - 68))) {
          bubbleHidden = true;
          bubble.classList.remove('is-shown');
        }
      }, () => {
        cooldownUntil = performance.now() + REPLAY_COOLDOWN_MS;
        resetActorHidden(false);
      });
    });
  }

  // Clicking/tapping the sneaking bear triggers the startled reaction immediately!
  actor.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state === 'walk-in') {
      startShockPhase();
    }
  });

  function clearSettleTimer() {
    if (settleTimer) {
      clearTimeout(settleTimer);
      settleTimer = null;
    }
  }

  function evaluateScroll() {
    if (document.hidden) return;

    if (state === 'idle') {
      if (isFarFromBottom()) {
        armed = true;
        clearSettleTimer();
        return;
      }

      if (armed && isAtBottom() && performance.now() >= cooldownUntil) {
        if (!settleTimer) {
          settleTimer = setTimeout(() => {
            settleTimer = null;
            if (state === 'idle' && armed && isAtBottom() && !document.hidden) {
              startSequence();
            }
          }, SETTLE_DELAY_MS);
        }
      } else {
        clearSettleTimer();
      }
      return;
    }

    // If user scrolls far away before the bear finishes walking in, cleanly dismiss & re-arm
    if ((state === 'walk-in' || state === 'notice') && isFarFromBottom()) {
      resetActorHidden(true);
    }
  }

  let scrollEvalRaf = 0;
  function scheduleEvaluateScroll() {
    floorDirty = true;
    if (scrollEvalRaf) return;
    scrollEvalRaf = requestAnimationFrame(() => {
      scrollEvalRaf = 0;
      refreshFloorY();
      evaluateScroll();
    });
  }

  window.addEventListener('scroll', scheduleEvaluateScroll, { passive: true });
  window.addEventListener('resize', scheduleEvaluateScroll, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearSettleTimer();
      if (state !== 'idle') {
        resetActorHidden(true);
      }
    } else {
      evaluateScroll();
    }
  });

  // Initial check (handles direct bottom scroll restoration)
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(evaluateScroll, 500), { once: true });
  } else {
    setTimeout(evaluateScroll, 500);
  }
})();
