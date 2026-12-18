/* ЭЖ+ site script — vanilla, no dependencies. Theme, mobile menu, ARIA tabs,
   platform auto-detect (never auto-downloads), download helper, copy, TOC scrollspy. */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  function all(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function on(el, ev, fn) { if (el) el.addEventListener(ev, fn, false); }
  function closest(el, sel) { return el && el.closest ? el.closest(sel) : null; }

  /* ------------------------------------------------------------------ theme */

  var THEME_KEY = 'esplus-theme';
  var themeBtn = doc.querySelector('[data-theme-toggle]');

  function currentTheme() { return root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'; }
  function syncThemeBtn() {
    if (!themeBtn) return;
    var dark = currentTheme() === 'dark';
    themeBtn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    themeBtn.setAttribute('aria-label', dark ? 'Светлая тема' : 'Тёмная тема');
    themeBtn.setAttribute('title', dark ? 'Светлая тема' : 'Тёмная тема');
  }
  function setTheme(t, save) {
    root.setAttribute('data-theme', t);
    if (save) { try { localStorage.setItem(THEME_KEY, t); } catch (e) {} }
    syncThemeBtn();
  }
  syncThemeBtn();
  on(themeBtn, 'click', function () { setTheme(currentTheme() === 'dark' ? 'light' : 'dark', true); });

  if (window.matchMedia) {
    var mqDark = window.matchMedia('(prefers-color-scheme: dark)');
    var onScheme = function (e) {
      var saved = null;
      try { saved = localStorage.getItem(THEME_KEY); } catch (err) {}
      if (saved !== 'light' && saved !== 'dark') {
        root.setAttribute('data-theme', e.matches ? 'dark' : 'light');
        syncThemeBtn();
      }
    };
    if (mqDark.addEventListener) mqDark.addEventListener('change', onScheme);
    else if (mqDark.addListener) mqDark.addListener(onScheme);
  }

  /* ------------------------------------------------------------ mobile menu */

  var menuBtn = doc.querySelector('[data-menu-toggle]');
  var menu = doc.querySelector('[data-mobile-menu]');

  function menuOpen() { return !!(menu && !menu.hidden); }
  function setMenu(open, giveFocus) {
    if (!menu || !menuBtn) return;
    menu.hidden = !open;
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open && giveFocus) menuBtn.focus();
  }
  on(menuBtn, 'click', function (e) {
    e.stopPropagation();
    setMenu(!menuOpen());
  });
  on(menu, 'click', function (e) {
    if (closest(e.target, 'a')) setMenu(false);
  });
  on(doc, 'click', function (e) {
    if (menuOpen() && menuBtn && !menuBtn.contains(e.target) && !menu.contains(e.target)) setMenu(false);
  });
  on(doc, 'keydown', function (e) {
    if ((e.key === 'Escape' || e.key === 'Esc') && menuOpen()) setMenu(false, true);
  });
  if (window.matchMedia) {
    var mqDesk = window.matchMedia('(min-width: 1120px)');
    var onDesk = function (e) { if (e.matches) setMenu(false); };
    if (mqDesk.addEventListener) mqDesk.addEventListener('change', onDesk);
    else if (mqDesk.addListener) mqDesk.addListener(onDesk);
  }

  /* ------------------------------------------------------------------ tabs */

  var tabGroups = [];
  var platformHooks = [];

  function initTabs(group) {
    var tabs = all('[role="tab"]', group);
    if (!tabs.length) return null;

    var api = {
      group: group,
      tabs: tabs,
      name: group.getAttribute('data-tabs-group') || '',
      id: '',
      onChange: null
    };

    function panelOf(tab) { return doc.getElementById(tab.getAttribute('aria-controls')); }

    api.select = function (id, focus) {
      api.id = id;
      var selTab = tabs[0];
      tabs.forEach(function (t) {
        var active = t.getAttribute('data-tab-id') === id;
        t.setAttribute('aria-selected', active ? 'true' : 'false');
        t.tabIndex = active ? 0 : -1;
        var p = panelOf(t);
        if (p) p.hidden = !active;
        if (active) selTab = t;
      });
      if (focus) selTab.focus();
      if (typeof api.onChange === 'function') api.onChange(id);
    };

    api.activate = function (tab, focus) {
      var id = tab.getAttribute('data-tab-id');
      api.select(id, focus);
      tabGroups.forEach(function (g) {
        if (g !== api && api.name && g.name === api.name && g.id !== id) g.select(id, false);
      });
    };

    tabs.forEach(function (tab, i) {
      on(tab, 'click', function () { api.activate(tab, false); });
      on(tab, 'keydown', function (e) {
        var k = e.key;
        var to = null;
        if (k === 'ArrowRight' || k === 'ArrowDown') to = tabs[(i + 1) % tabs.length];
        else if (k === 'ArrowLeft' || k === 'ArrowUp') to = tabs[(i - 1 + tabs.length) % tabs.length];
        else if (k === 'Home') to = tabs[0];
        else if (k === 'End') to = tabs[tabs.length - 1];
        if (!to) return;
        e.preventDefault();
        api.activate(to, true);
      });
    });

    return api;
  }

  all('[data-tabs]').forEach(function (group) {
    var api = initTabs(group);
    if (!api) return;
    tabGroups.push(api);
    group.classList.add('is-ready');
    api.select(api.tabs[0].getAttribute('data-tab-id') || '', false);
  });

  function selectPlatform(id) {
    tabGroups.forEach(function (g) { if (g.name === 'platform') g.select(id, false); });
  }

  /* ------------------------------------------- platform auto-detect + notes */

  var heroModule = doc.querySelector('[data-platform-module]');
  var noteEl = heroModule ? heroModule.querySelector('[data-platform-note]') : null;
  var iosEl = heroModule ? heroModule.querySelector('[data-ios-notice]') : null;
  var noteText = '';
  var detected = 'chrome';

  function applyNote(id) {
    if (!noteEl) return;
    if (id === 'chrome' && noteText) {
      noteEl.textContent = noteText;
      noteEl.hidden = false;
    } else {
      noteEl.hidden = true;
    }
  }

  tabGroups.forEach(function (g) {
    if (g.name === 'platform') {
      g.onChange = function (id) { applyNote(id); };
    }
  });

  var nav = window.navigator || {};
  var ua = nav.userAgent || '';
  var uad = nav.userAgentData || null;
  var isTouchMac = nav.platform === 'MacIntel' && (nav.maxTouchPoints || 0) > 1;
  var isIOS = /iPad|iPhone|iPod/i.test(ua) || isTouchMac;
  var isAndroid = !isIOS && (/Android/i.test(ua) || !!(uad && uad.platform === 'Android'));
  var brands = uad && uad.brands ? uad.brands.map(function (b) { return b.brand; }).join(' ') : '';
  var isChromium = /Chromium|Google Chrome|Microsoft Edge|Opera|YaBrowser/i.test(brands) ||
    /Chrome\/|Chromium\/|Edg\/|OPR\/|YaBrowser\//i.test(ua);
  var isFirefox = !isIOS && !isChromium && /Firefox\/|FxiOS\//i.test(ua);
  var isSafari = !isIOS && !isChromium && !isFirefox && /Safari\//i.test(ua) && !/Android/i.test(ua);

  if (isIOS) {
    if (heroModule) heroModule.classList.add('is-ios');
    if (iosEl) iosEl.hidden = false;
  } else if (isAndroid) {
    detected = 'android';
    selectPlatform('android');
  } else {
    if (isSafari) {
      noteText = 'Chrome-версия работает в Chromium-браузерах: Chrome, Edge и Яндекс Браузере. Сборка для Safari на macOS — экспериментальная: она требует ручной подписи и в основные ссылки не входит.';
    } else if (isFirefox) {
      noteText = 'Работает в Chrome, Edge и Яндекс Браузере. В Firefox расширение не ставится.';
    }
  }
  applyNote(detected);

  /* --------------------------------------------------------------- download */

  var installSec = doc.getElementById('install');
  var hlTimer = null;

  function installPanelFor(platformId) {
    if (!installSec) return null;
    var tab = installSec.querySelector('[role="tab"][data-tab-id="' + platformId + '"]');
    return tab ? doc.getElementById(tab.getAttribute('aria-controls')) : null;
  }

  on(doc, 'click', function (e) {
    var a = closest(e.target, '[data-download]');
    if (!a) return;
    var plat = a.getAttribute('data-download') === 'android' ? 'android' : 'chrome';

    /* Let the browser start the native download — no preventDefault(). */
    selectPlatform(plat);

    var panel = installPanelFor(plat);
    if (panel) {
      all('[data-download-status]').forEach(function (el) { el.textContent = ''; });
      all('.step.is-hl').forEach(function (el) { el.classList.remove('is-hl'); });

      var step1 = panel.querySelector('[data-step="1"]');
      if (step1) step1.classList.add('is-hl');

      var status = panel.querySelector('[data-download-status]');
      if (status) status.textContent = 'Файл скачивается. Дальше — четыре шага ниже. Если файла нет, проверьте папку загрузок.';

      if (hlTimer) clearTimeout(hlTimer);
      hlTimer = setTimeout(function () { if (step1) step1.classList.remove('is-hl'); }, 9000);
    }

    if (installSec) {
      var r = installSec.getBoundingClientRect();
      var vh = window.innerHeight || doc.documentElement.clientHeight;
      var inView = r.top < vh * 0.45 && r.bottom > vh * 0.35;
      if (!inView) {
        installSec.scrollIntoView({ behavior: mqReduce.matches ? 'auto' : 'smooth', block: 'start' });
      }
    }
  });

  /* ------------------------------------------------------------------- copy */

  function legacyCopy(val, done) {
    var ta = doc.createElement('textarea');
    ta.value = val;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    doc.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = doc.execCommand('copy'); } catch (e) { ok = false; }
    doc.body.removeChild(ta);
    done(!!ok);
  }

  function copyText(val, done) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(val).then(function () { done(true); }, function () { legacyCopy(val, done); });
    } else {
      legacyCopy(val, done);
    }
  }

  on(doc, 'click', function (e) {
    var btn = closest(e.target, '[data-copy]');
    if (!btn) return;

    var val = btn.getAttribute('data-copy-value');
    if (!val) {
      var target = btn.getAttribute('data-copy-target') ? doc.querySelector(btn.getAttribute('data-copy-target')) : null;
      val = target ? (target.textContent || '').trim() : '';
    }
    if (!val) return;

    var scope = closest(btn, '.copy-row') || btn.parentNode;
    var status = scope ? scope.querySelector('[data-copy-status]') : null;

    copyText(val, function (ok) {
      if (status) {
        status.classList.remove('is-ok', 'is-err');
        status.classList.add(ok ? 'is-ok' : 'is-err');
        status.textContent = ok ? 'Скопировано.' : 'Не удалось скопировать. Выделите значение и скопируйте вручную.';
        clearTimeout(btn._t);
        btn._t = setTimeout(function () {
          status.textContent = '';
          status.classList.remove('is-ok', 'is-err');
        }, 6000);
      }
      if (!ok && status) {
        /* leave the value selected so it can be copied by hand */
        var t = btn.getAttribute('data-copy-target') ? doc.querySelector(btn.getAttribute('data-copy-target')) : null;
        if (t && window.getSelection && doc.createRange) {
          try {
            var range = doc.createRange();
            range.selectNodeContents(t);
            var sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
          } catch (err) {}
        }
      }
    });
  });

  /* ------------------------------------------------------- TOC scroll-spy */

  var toc = doc.querySelector('[data-toc]');
  if (toc && 'IntersectionObserver' in window) {
    var tocLinks = all('a[href^="#"]', toc);
    var tocSections = [];
    tocLinks.forEach(function (a) {
      var sec = doc.getElementById(a.getAttribute('href').slice(1));
      if (sec) tocSections.push(sec);
    });
    if (tocSections.length > 1) {
      var visible = {};
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { visible[en.target.id] = en.isIntersecting; });
        var activeId = null;
        for (var i = 0; i < tocSections.length; i++) {
          if (visible[tocSections[i].id]) { activeId = tocSections[i].id; break; }
        }
        if (!activeId) return;
        tocLinks.forEach(function (a) {
          if (a.getAttribute('href') === '#' + activeId) a.setAttribute('aria-current', 'location');
          else a.removeAttribute('aria-current');
        });
      }, { rootMargin: '-100px 0px -62% 0px', threshold: 0 });
      tocSections.forEach(function (s) { io.observe(s); });
    }
  }

  /* ------------------------------------------- print: open closed details */

  var openedForPrint = [];
  on(window, 'beforeprint', function () {
    openedForPrint = [];
    all('details').forEach(function (d) {
      if (!d.open) { d.open = true; openedForPrint.push(d); }
    });
  });
  on(window, 'afterprint', function () {
    openedForPrint.forEach(function (d) { d.open = false; });
    openedForPrint = [];
  });
})();
