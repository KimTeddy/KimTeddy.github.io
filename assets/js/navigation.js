/* navigation.js — Common navigation logic for all pages */
(function () {
  function init() {
    highlightCurrentPage();
    initBurgerMenu();
    initScrollProgress();
    initBackToTop();
    loadFooter();
    initWasdScroll();
  }

  function highlightCurrentPage() {
    const path = window.location.pathname;
    const filename = path.substring(path.lastIndexOf('/') + 1) || 'index.html';
    document.querySelectorAll('.nav__link').forEach(function (link) {
      const href = link.getAttribute('href');
      if (href === filename || (filename === 'index.html' && href === './') || (filename === '' && href === './')) {
        link.classList.add('active');
      }
    });
  }

  function initBurgerMenu() {
    const burger = document.querySelector('.nav__burger');
    const mobileMenu = document.querySelector('.nav__mobile-menu');
    if (!burger || !mobileMenu) return;

    function setMenuOpen(isOpen) {
      burger.classList.toggle('open', isOpen);
      mobileMenu.classList.toggle('open', isOpen);
      burger.setAttribute('aria-expanded', String(isOpen));
    }

    if (burger.tagName !== 'BUTTON') {
      burger.setAttribute('role', 'button');
      burger.setAttribute('tabindex', '0');
      burger.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setMenuOpen(!burger.classList.contains('open'));
        }
      });
    }
    if (!burger.getAttribute('aria-label')) {
      burger.setAttribute('aria-label', '메뉴 열기');
    }
    burger.setAttribute('aria-expanded', 'false');

    burger.addEventListener('click', function () {
      setMenuOpen(!burger.classList.contains('open'));
    });

    // Close on link click
    mobileMenu.querySelectorAll('.nav__link').forEach(function (link) {
      link.addEventListener('click', function () {
        setMenuOpen(false);
      });
    });

    // Close on outside click (only when currently open)
    document.addEventListener('click', function (e) {
      if (burger.classList.contains('open') && !burger.contains(e.target) && !mobileMenu.contains(e.target)) {
        setMenuOpen(false);
      }
    });

    // Close on Escape key and restore focus
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && burger.classList.contains('open')) {
        setMenuOpen(false);
        burger.focus();
      }
    });
  }

  function initScrollProgress() {
    const bar = document.querySelector('.nav__progress');
    if (!bar) return;
    window.addEventListener('scroll', function () {
      const scrollH = document.documentElement.scrollHeight - window.innerHeight;
      if (scrollH > 0) {
        bar.style.width = ((window.scrollY / scrollH) * 100) + '%';
      }
    }, { passive: true });
  }

  function initBackToTop() {
    const btn = document.querySelector('.back-to-top');
    if (!btn) return;
    window.addEventListener('scroll', function () {
      if (window.scrollY > 400) {
        btn.classList.add('visible');
      } else {
        btn.classList.remove('visible');
      }
      // Push button above footer when overlapping
      var footer = document.querySelector('.footer');
      if (footer) {
        var footerTop = footer.getBoundingClientRect().top;
        var viewportH = window.innerHeight;
        var btnBottom = 32; // default --space-8
        if (footerTop < viewportH) {
          btn.style.bottom = (viewportH - footerTop + 16) + 'px';
        } else {
          btn.style.bottom = '';
        }
      }
    }, { passive: true });
    btn.addEventListener('click', function () {
      var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    });
  }

  function loadFooter() {
    const placeholder = document.getElementById('footer-placeholder');
    if (!placeholder) return;
    fetch('/footer.html')
      .then(function (r) { return r.text(); })
      .then(function (html) { placeholder.innerHTML = html; })
      .catch(function () { });
  }

  function initWasdScroll() {
    // Skip on touch-only mobile devices
    if (window.matchMedia && !window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
      return;
    }

    const keys = { w: false, s: false, a: false, d: false };
    let rafId = null;
    let lastTime = 0;

    function isEditable(target) {
      if (!target) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    }

    function isHomeWithPet() {
      // Main page uses WASD for the pixel bear
      return Boolean(window.__pixelPet || document.querySelector('.pixel-pet') || document.querySelector('.bento-grid'));
    }

    function isPcbGalleryPage() {
      return Boolean(document.getElementById('pcb-stage'));
    }

    function clearKeys() {
      keys.w = keys.s = keys.a = keys.d = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      lastTime = 0;
    }

    function step(now) {
      const dt = lastTime ? Math.min((now - lastTime) / 16.667, 3) : 1;
      lastTime = now;

      const speed = 13 * dt; // ~780px/s at 60fps
      let dy = 0;
      let dx = 0;

      if (keys.w) dy -= speed;
      if (keys.s) dy += speed;

      // On non-PCB-gallery pages, allow A/D horizontal scroll if page overflows horizontally
      if (!isPcbGalleryPage()) {
        if (keys.a) dx -= speed;
        if (keys.d) dx += speed;
      }

      if (dy !== 0 || dx !== 0) {
        window.scrollBy({ top: dy, left: dx, behavior: 'instant' });
      }

      if (keys.w || keys.s || keys.a || keys.d) {
        rafId = requestAnimationFrame(step);
      } else {
        rafId = null;
        lastTime = 0;
      }
    }

    window.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey || isEditable(e.target) || isHomeWithPet()) return;

      if (e.code === 'KeyW') keys.w = true;
      else if (e.code === 'KeyS') keys.s = true;
      else if (e.code === 'KeyA') keys.a = true;
      else if (e.code === 'KeyD') keys.d = true;
      else return;

      if (!rafId) {
        lastTime = 0;
        rafId = requestAnimationFrame(step);
      }
    });

    window.addEventListener('keyup', function (e) {
      if (e.code === 'KeyW') keys.w = false;
      else if (e.code === 'KeyS') keys.s = false;
      else if (e.code === 'KeyA') keys.a = false;
      else if (e.code === 'KeyD') keys.d = false;
    });

    window.addEventListener('blur', clearKeys);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
