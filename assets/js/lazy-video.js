/* lazy-video.js — GIF 대체용 지연 로드 비디오
 *
 * 마크업:
 *   <video class="..." data-lazy-video muted loop playsinline preload="none"
 *          poster="clip.jpg" width="W" height="H" aria-label="설명">
 *     <source data-src="clip.webm" type="video/webm">
 *     <source data-src="clip.mp4"  type="video/mp4">
 *   </video>
 *
 * 동작:
 *  - 처음에는 poster(JPG 첫 프레임)만 표시하고 영상은 받지 않는다.
 *  - 화면에 가까워지면(rootMargin) source를 붙여 로드 후 자동 재생한다.
 *  - 화면을 벗어나면 일시정지, 다시 보이면 재개한다(CPU/배터리 절약).
 *  - prefers-reduced-motion 또는 데이터 절약 모드면 자동 재생하지 않고
 *    poster + 재생 컨트롤만 제공한다(사용자가 직접 재생).
 *  - 동적으로 추가된 요소는 window.initLazyVideos(root)로 등록한다.
 */
(function () {
  'use strict';

  var SELECTOR = 'video[data-lazy-video]';
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var saveData = !!(navigator.connection && navigator.connection.saveData);
  var manualOnly = reduceMotion || saveData;

  function attachSources(video) {
    if (video.dataset.lazyLoaded) return;
    video.dataset.lazyLoaded = '1';
    var sources = video.querySelectorAll('source[data-src]');
    for (var i = 0; i < sources.length; i++) {
      sources[i].src = sources[i].dataset.src;
      sources[i].removeAttribute('data-src');
    }
    video.load();
  }

  function play(video) {
    var p = video.play();
    if (p && typeof p.catch === 'function') p.catch(function () { /* 자동재생 차단 시 poster 유지 */ });
  }

  // 수동 재생 모드: 컨트롤을 노출하고, 사용자가 재생을 누를 때 처음 로드한다
  function setupManual(video) {
    if (video.dataset.lazyInit) return;
    video.dataset.lazyInit = '1';
    video.controls = true;
    video.addEventListener('play', function () {
      if (!video.dataset.lazyLoaded) { attachSources(video); play(video); }
    }, { once: true });
  }

  var observer = null;
  if (!manualOnly && 'IntersectionObserver' in window) {
    observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var video = entry.target;
        if (entry.isIntersecting) {
          attachSources(video);
          play(video);
        } else if (video.dataset.lazyLoaded && !video.paused) {
          video.pause();
        }
      });
    }, { rootMargin: '200px 0px', threshold: 0 });
  }

  function init(root) {
    var videos = (root || document).querySelectorAll(SELECTOR);
    for (var i = 0; i < videos.length; i++) {
      var v = videos[i];
      if (manualOnly) { setupManual(v); continue; }
      if (v.dataset.lazyInit) continue;
      v.dataset.lazyInit = '1';
      if (observer) observer.observe(v);
      else { attachSources(v); play(v); } // IntersectionObserver 미지원 브라우저
    }
  }

  window.initLazyVideos = init;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { init(); });
  else init();
})();
