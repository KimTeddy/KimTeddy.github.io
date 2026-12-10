/* theme.js — Dark/Light mode toggle with cross-page persistence */
(function() {
  const STORAGE_KEY = 'teddy-theme';

  function getSavedTheme() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch (_) { /* ignore storage restrictions */ }
    return 'dark';
  }

  function saveTheme(theme) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch (_) { /* ignore storage restrictions */ }
  }

  function applyTheme(theme) {
    if (theme === 'light') {
      document.body.classList.add('light-mode');
    } else {
      document.body.classList.remove('light-mode');
    }
    // Update toggle button icon
    const toggleBtn = document.querySelector('.theme-toggle');
    if (toggleBtn) {
      toggleBtn.innerHTML = theme === 'light' ? '<span class="theme-icon">🌙</span>' : '<span class="theme-icon">☀️</span>';
      toggleBtn.setAttribute('aria-label', theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode');
    }
  }

  function toggleTheme(e) {
    const isLight = document.body.classList.contains('light-mode');
    const newTheme = isLight ? 'dark' : 'light';
    saveTheme(newTheme);
    
    // Respect OS reduced-motion preference (skip white flash & radial clip-path transition)
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!document.startViewTransition || reduceMotion) {
      applyTheme(newTheme);
      return;
    }

    // Always query the button directly from DOM for reliable positioning
    // (event delegation can cause e.target to be a child element with different rect)
    const toggle = document.querySelector('.theme-toggle');
    if (!toggle) return;
    const rect = toggle.getBoundingClientRect();
    // getBoundingClientRect() returns layout-viewport coords, but the
    // view-transition pseudo-elements live in visual-viewport space.
    // On mobile the two diverge when the dynamic URL bar collapses/expands
    // or when the user pinch-zooms — compensate with visualViewport offsets.
    const vvOffsetX = window.visualViewport ? window.visualViewport.offsetLeft : 0;
    const vvOffsetY = window.visualViewport ? window.visualViewport.offsetTop  : 0;
    const x = rect.left + rect.width  / 2 - vvOffsetX;
    const y = rect.top  + rect.height / 2 - vvOffsetY;
    const endRadius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

    // Disable nav's own CSS transition to prevent double-animation flicker
    const nav = document.querySelector('.nav');
    if (nav) nav.style.transition = 'none';

    const transition = document.startViewTransition(() => {
      applyTheme(newTheme);
    });

    transition.finished.then(() => {
      if (nav) nav.style.transition = '';
    });

    transition.ready.then(() => {
      // Add a quick flash if switching to light mode
      if (newTheme === 'light') {
        const flash = document.createElement('div');
        flash.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:white;z-index:100000;pointer-events:none;opacity:0.8;';
        document.body.appendChild(flash);
        flash.animate([{ opacity: 0.8 }, { opacity: 0 }], { duration: 400, easing: 'ease-out' }).onfinish = () => flash.remove();
      }

      const clipPath = [
        `circle(0px at ${x}px ${y}px)`,
        `circle(${endRadius}px at ${x}px ${y}px)`,
      ];
      document.documentElement.animate(
        {
          clipPath: isLight ? [...clipPath].reverse() : clipPath,
        },
        {
          duration: 700,
          easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
          pseudoElement: isLight ? '::view-transition-old(root)' : '::view-transition-new(root)',
        }
      );
    });
  }

  function init() {
    applyTheme(getSavedTheme());

    document.addEventListener('click', function(e) {
      if (e.target.closest('.theme-toggle')) {
        toggleTheme(e);
      }
    });
  }

  // Apply saved theme immediately if body exists to prevent dark→light flash on page navigation
  if (document.body) {
    applyTheme(getSavedTheme());
    requestAnimationFrame(() => {
      document.documentElement.classList.remove('light-mode-init');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
