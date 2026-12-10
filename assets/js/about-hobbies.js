// about-hobbies.js — Interactive auto-playing tabs for Hobbies section
(function() {
  const tabs = document.querySelectorAll('.hobby-tab');
  const panels = document.querySelectorAll('.hobby-panel');
  const progressBar = document.querySelector('.hobby-progress-bar');
  if (tabs.length === 0) return;

  const container = tabs[0].closest('section, .hobbies, .hobby-tabs-container') || tabs[0].parentElement;
  let currentIndex = -1; // init state
  let autoPlayTimer = null;
  const autoPlayDelay = 5000; // 5 seconds

  let isHovered = false;
  let isFocused = false;
  let isInView = true;
  let isPageHidden = Boolean(document.hidden);

  function shouldAutoPlay() {
    return isInView && !isHovered && !isFocused && !isPageHidden;
  }

  function switchTab(index, userAction = false) {
    if (index === currentIndex) return;

    if (currentIndex >= 0) {
      tabs[currentIndex].classList.remove('active');
      if (panels[currentIndex]) panels[currentIndex].classList.remove('active');
    }

    currentIndex = index;

    tabs[currentIndex].classList.add('active');
    if (panels[currentIndex]) panels[currentIndex].classList.add('active');

    resetProgressBar();

    if (userAction) {
      resetAutoPlay();
    }
  }

  function resetProgressBar() {
    if (!progressBar) return;
    progressBar.style.animation = 'none';
    progressBar.offsetHeight; // trigger reflow
    progressBar.style.animation = `hobbyProgress ${autoPlayDelay}ms linear forwards`;
    progressBar.style.animationPlayState = shouldAutoPlay() ? 'running' : 'paused';
  }

  function stopAutoPlay() {
    if (autoPlayTimer !== null) {
      clearInterval(autoPlayTimer);
      autoPlayTimer = null;
    }
    if (progressBar) {
      progressBar.style.animationPlayState = 'paused';
    }
  }

  function startAutoPlay() {
    if (!shouldAutoPlay()) {
      stopAutoPlay();
      return;
    }
    if (autoPlayTimer !== null) return;
    resetProgressBar();
    autoPlayTimer = setInterval(() => {
      if (!shouldAutoPlay()) {
        stopAutoPlay();
        return;
      }
      const nextIndex = (currentIndex + 1) % tabs.length;
      switchTab(nextIndex, false);
    }, autoPlayDelay);
  }

  function resetAutoPlay() {
    stopAutoPlay();
    startAutoPlay();
  }

  function syncAutoPlay() {
    if (shouldAutoPlay()) startAutoPlay();
    else stopAutoPlay();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => switchTab(index, true));
  });

  if (container) {
    container.addEventListener('mouseenter', () => {
      isHovered = true;
      syncAutoPlay();
    });
    container.addEventListener('mouseleave', () => {
      isHovered = false;
      syncAutoPlay();
    });
    container.addEventListener('focusin', () => {
      isFocused = true;
      syncAutoPlay();
    });
    container.addEventListener('focusout', (e) => {
      if (!e || !e.relatedTarget || !container.contains(e.relatedTarget)) {
        isFocused = false;
        syncAutoPlay();
      }
    });

    if (typeof IntersectionObserver !== 'undefined') {
      new IntersectionObserver((entries) => {
        isInView = Boolean(entries[0] && entries[0].isIntersecting);
        syncAutoPlay();
      }, { threshold: 0.05 }).observe(container);
    }
  }

  document.addEventListener('visibilitychange', () => {
    isPageHidden = Boolean(document.hidden);
    syncAutoPlay();
  });

  switchTab(0, false);
  startAutoPlay();
})();
