(function () {
  'use strict';

  var STORAGE_KEY = 'physics-labs-theme';
  var root = document.documentElement;

  function readStoredTheme() {
    try {
      var value = window.localStorage.getItem(STORAGE_KEY);
      return value === 'light' || value === 'dark' ? value : null;
    } catch (error) {
      return null;
    }
  }

  function systemTheme() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches
      ? 'light'
      : 'dark';
  }

  function currentTheme() {
    return root.dataset.theme === 'light' ? 'light' : 'dark';
  }

  function updateToggles(theme) {
    var buttons = document.querySelectorAll('[data-theme-toggle]');
    Array.prototype.forEach.call(buttons, function (button) {
      var icon = button.querySelector('[data-theme-icon]');
      var label = button.querySelector('[data-theme-label]');
      var isLight = theme === 'light';

      if (icon) {
        icon.textContent = isLight ? '☀' : '☾';
      }
      if (label) {
        label.textContent = isLight ? 'Светлая' : 'Тёмная';
      }
      button.setAttribute('aria-pressed', String(isLight));
      button.setAttribute(
        'aria-label',
        isLight ? 'Переключить на тёмную тему' : 'Переключить на светлую тему'
      );
    });
  }

  function applyTheme(theme, persist) {
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
    var themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', theme === 'light' ? '#eef4fa' : '#080d14');
    }

    if (persist) {
      try {
        window.localStorage.setItem(STORAGE_KEY, theme);
      } catch (error) {
        // Настройка темы остаётся рабочей до перезагрузки страницы.
      }
    }

    updateToggles(theme);
    window.dispatchEvent(new CustomEvent('physics-theme-change', { detail: { theme: theme } }));
    return theme;
  }

  function toggleTheme() {
    return applyTheme(currentTheme() === 'light' ? 'dark' : 'light', true);
  }

  applyTheme(readStoredTheme() || systemTheme(), false);

  document.addEventListener('click', function (event) {
    var button = event.target.closest ? event.target.closest('[data-theme-toggle]') : null;
    if (button) {
      toggleTheme();
    }
  });

  document.addEventListener('DOMContentLoaded', function () {
    updateToggles(currentTheme());
  });

  if (window.matchMedia) {
    var media = window.matchMedia('(prefers-color-scheme: light)');
    var handleSystemChange = function (event) {
      if (!readStoredTheme()) {
        applyTheme(event.matches ? 'light' : 'dark', false);
      }
    };

    if (media.addEventListener) {
      media.addEventListener('change', handleSystemChange);
    } else if (media.addListener) {
      media.addListener(handleSystemChange);
    }
  }

  window.PhysicsTheme = Object.freeze({
    apply: function (theme) {
      return applyTheme(theme === 'light' ? 'light' : 'dark', true);
    },
    toggle: toggleTheme,
    current: currentTheme
  });
})();
