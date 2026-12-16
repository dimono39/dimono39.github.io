(function () {
  'use strict';

  var REDUCED_MOTION = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function byId(id) {
    return document.getElementById(id);
  }

  function all(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function fmt(value, digits) {
    return Number(value).toFixed(digits === undefined ? 1 : digits).replace('.', ',');
  }

  function plural(count, one, few, many) {
    var mod10 = Math.abs(count) % 10;
    var mod100 = Math.abs(count) % 100;
    if (mod10 === 1 && mod100 !== 11) {
      return one;
    }
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
      return few;
    }
    return many;
  }

  function announce(text) {
    var status = byId('liveStatus');
    if (!status) {
      return;
    }
    status.textContent = '';
    window.setTimeout(function () {
      status.textContent = text;
    }, 30);
  }

  function easeOutCubic(progress) {
    return 1 - Math.pow(1 - progress, 3);
  }

  function tween(options) {
    var from = Number(options.from);
    var to = Number(options.to);
    var duration = options.duration === undefined ? 300 : options.duration;
    var rafId = 0;

    if (REDUCED_MOTION || duration <= 0 || Math.abs(to - from) < 0.00001) {
      options.onUpdate(to);
      if (options.onDone) {
        options.onDone();
      }
      return { cancel: function () {} };
    }

    var startedAt = performance.now();

    function frame(now) {
      var progress = Math.min(1, (now - startedAt) / duration);
      options.onUpdate(from + (to - from) * easeOutCubic(progress));

      if (progress < 1) {
        rafId = window.requestAnimationFrame(frame);
      } else {
        rafId = 0;
        if (options.onDone) {
          options.onDone();
        }
      }
    }

    rafId = window.requestAnimationFrame(frame);

    return {
      cancel: function () {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };
  }

  window.LabKit = Object.freeze({
    reducedMotion: REDUCED_MOTION,
    byId: byId,
    all: all,
    clamp: clamp,
    fmt: fmt,
    plural: plural,
    announce: announce,
    tween: tween,
    easeOutCubic: easeOutCubic
  });
})();
