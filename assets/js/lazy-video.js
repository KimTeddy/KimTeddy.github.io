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

  function attachSources(video, shouldLoad) {
    if (video.dataset.lazyLoaded) return;
    video.dataset.lazyLoaded = '1';
    var sources = video.querySelectorAll('source[data-src]');
    for (var i = 0; i < sources.length; i++) {
      sources[i].src = sources[i].dataset.src;
      sources[i].removeAttribute('data-src');
    }
    if (shouldLoad !== false) video.load();
  }

  function play(video) {
    var p = video.play();
    if (p && typeof p.catch === 'function') p.catch(function () { /* 자동재생 차단 시 poster 유지 */ });
  }

  // 수동 재생 모드: preload="none" 설정 후 video.load()로 리소스 선택 알고리즘을 실행해
  // 네트워크 전송 없이(NETWORK_IDLE) 네이티브 재생 버튼이 정상 동작하도록 한다
  function setupManual(video) {
    if (video.dataset.lazyInit) return;
    video.dataset.lazyInit = '1';
    video.autoplay = false;
    video.removeAttribute('autoplay');
    video.preload = 'none';
    video.controls = true;
    attachSources(video, true);
  }

  var observer = null;
  if (!manualOnly && 'IntersectionObserver' in window) {
    observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var video = entry.target;
        if (entry.isIntersecting) {
          video.dataset.lazyInView = '1';
          if (!document.hidden) {
            attachSources(video, true);
            play(video);
          }
        } else {
          video.dataset.lazyInView = '';
          if (video.dataset.lazyLoaded && !video.paused) {
            video.pause();
          }
        }
      });
    }, { rootMargin: '200px 0px', threshold: 0 });

    document.addEventListener('visibilitychange', function () {
      var videos = document.querySelectorAll(SELECTOR);
      for (var i = 0; i < videos.length; i++) {
        var v = videos[i];
        if (document.hidden) {
          if (v.dataset.lazyLoaded && !v.paused) v.pause();
        } else if (v.dataset.lazyInView === '1') {
          attachSources(v, true);
          play(v);
        }
      }
    });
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
