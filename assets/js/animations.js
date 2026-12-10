/* animations.js — IntersectionObserver-based scroll animations */
(function() {
  var observer;
  var observed = typeof WeakSet !== 'undefined' ? new WeakSet() : null;
  var pending = [];
  var rafId = null;

  function createObserver() {
    observer = new IntersectionObserver(function(entries) {
      entries.forEach(function(entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.05, rootMargin: '0px 0px -20px 0px' });
  }

  function observeEl(el) {
    if (!el || !observer) return;
    if (el.classList && el.classList.contains('is-visible')) return;
    if (observed) {
      if (observed.has(el)) return;
      observed.add(el);
    }
    observer.observe(el);
  }

  function observeAll() {
    var elements = document.querySelectorAll('[data-animate]:not(.is-visible)');
    elements.forEach(observeEl);
  }

  function flushPending() {
    rafId = null;
    var batch = pending;
    pending = [];
    for (var i = 0; i < batch.length; i++) {
      observeEl(batch[i]);
    }
  }

  function scheduleObserve(el) {
    if (!el || (el.classList && el.classList.contains('is-visible'))) return;
    if (observed && observed.has(el)) return;
    pending.push(el);
    if (!rafId) {
      rafId = (window.requestAnimationFrame || function(fn) { return setTimeout(fn, 16); })(flushPending);
    }
  }

  function collectFromNode(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.matches && node.matches('[data-animate]:not(.is-visible)')) {
      scheduleObserve(node);
    }
    if (node.querySelectorAll) {
      var nested = node.querySelectorAll('[data-animate]:not(.is-visible)');
      for (var i = 0; i < nested.length; i++) {
        scheduleObserve(nested[i]);
      }
    }
  }

  function init() {
    createObserver();
    observeAll();

    // Expose globally so YAML loaders can trigger re-observation
    window.reinitAnimations = function() {
      observeAll();
    };

    // Watch for dynamically added [data-animate] nodes OR existing elements
    // that receive data-animate via JS (e.g. artistic.js initTextReveals), batched per frame
    var mutObs = new MutationObserver(function(mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var m = mutations[i];
        if (m.type === 'attributes') {
          scheduleObserve(m.target);
        } else {
          var added = m.addedNodes;
          for (var j = 0; j < added.length; j++) {
            collectFromNode(added[j]);
          }
        }
      }
    });
    mutObs.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-animate']
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
