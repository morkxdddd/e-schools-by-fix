/* ============================================================================
   Электронный журнал+ — автовход на странице входа РИОС
   Логин и пароль хранятся только локально в chrome.storage.local.
   Скрипт запускается только на oauth.rios.unibel.by.
   ========================================================================== */
(() => {
  "use strict";

  const AUTOLOGIN_KEY = "esplus.autologin.v1";
  const ATTEMPT_KEY = "esplus.autologin.attempt.v1";
  const RETRY_WINDOW = 90_000;

  let form = null;
  let username = null;
  let password = null;
  let button = null;
  let remember = null;
  let statusEl = null;
  let saved = null;
  let bypassSubmit = false;
  let autoSubmitting = false;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function hasStorage() {
    return typeof chrome !== "undefined" && !!chrome.storage?.local;
  }

  function storageGet(keys) {
    return new Promise((resolve) => {
      if (!hasStorage()) {
        resolve({});
        return;
      }
      try {
        let settled = false;
        const done = (value) => {
          if (settled) return;
          settled = true;
          resolve(value && typeof value === "object" ? value : {});
        };
        const maybe = chrome.storage.local.get(keys, done);
        if (maybe && typeof maybe.then === "function") maybe.then(done).catch(() => done({}));
      } catch {
        resolve({});
      }
    });
  }

  function storageSet(items) {
    return new Promise((resolve) => {
      if (!hasStorage()) {
        resolve();
        return;
      }
      try {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        const maybe = chrome.storage.local.set(items, done);
        if (maybe && typeof maybe.then === "function") maybe.then(done).catch(done);
      } catch {
        resolve();
      }
    });
  }

  function normalizeSaved(value) {
    if (!value || typeof value !== "object") return null;
    const login = typeof value.login === "string" ? value.login : "";
    const pass = typeof value.password === "string" ? value.password : "";
    return {
      enabled: value.enabled !== false,
      login,
      password: pass,
      savedAt: Number(value.savedAt) || 0,
      updatedAt: Number(value.updatedAt) || 0,
      failedAt: Number(value.failedAt) || 0,
    };
  }

  function findLoginForm() {
    const candidates = document.querySelectorAll('form[action="/Account/Login"], form[action$="/Account/Login"]');
    for (const el of candidates) {
      const u = el.querySelector("#Input_Username, input[name='Input.Username']");
      const p = el.querySelector("#Input_Password, input[name='Input.Password']");
      if (!u || !p) continue;
      const btn =
        el.querySelector("button[name='Input.Button'], button[type='submit'], input[type='submit']") ||
        el.querySelector("button");
      return { form: el, username: u, password: p, button: btn };
    }
    return null;
  }

  function injectControls(f) {
    const passwordGroup = f.password.closest(".form-group") || f.password.parentElement;
    if (!passwordGroup) return;

    const block = document.createElement("div");
    block.id = "esplus-autologin-block";
    block.className = "form-group";

    const label = document.createElement("label");
    label.htmlFor = "esplus-autologin-remember";
    label.style.cssText = "display:flex;align-items:flex-start;gap:8px;font-weight:500;cursor:pointer;margin:0;";

    remember = document.createElement("input");
    remember.type = "checkbox";
    remember.id = "esplus-autologin-remember";
    remember.checked = true;
    remember.style.cssText = "margin-top:3px;accent-color:#2f62b3;flex:none;";

    const text = document.createElement("span");
    text.textContent = "Запомнить логин и пароль на этом компьютере";

    label.append(remember, text);

    statusEl = document.createElement("div");
    statusEl.id = "esplus-autologin-status";
    statusEl.setAttribute("role", "status");
    statusEl.style.cssText = "font-size:12px;line-height:1.35;color:#6c757d;margin-top:5px;";

    block.append(label, statusEl);
    passwordGroup.insertAdjacentElement("afterend", block);
  }

  function setStatus(text, tone = "muted") {
    if (!statusEl) return;
    const colors = {
      muted: "#6c757d",
      info: "#2f62b3",
      ok: "#198754",
      err: "#dc3545",
    };
    statusEl.textContent = text;
    statusEl.style.color = colors[tone] || colors.muted;
  }

  function pageErrorText() {
    const nodes = document.querySelectorAll(".validation-summary-errors, .field-validation-error, .alert-danger");
    const parts = [];
    for (const node of nodes) {
      if (node.classList.contains("validation-summary-valid")) continue;
      const text = (node.textContent || "").trim();
      if (!text) continue;
      const style = window.getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden") continue;
      if (!node.getClientRects().length) continue;
      parts.push(text);
    }
    return parts.join(" ");
  }

  function setInputValue(input, value) {
    try {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      if (setter) setter.call(input, value);
      else input.value = value;
    } catch {
      input.value = value;
    }
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function submitForm(f) {
    try {
      if (typeof f.form.requestSubmit === "function") {
        if (f.button && f.button.tagName === "BUTTON") f.form.requestSubmit(f.button);
        else f.form.requestSubmit();
      } else if (f.button) {
        f.button.click();
      } else {
        f.form.submit();
      }
    } catch {
      try {
        f.form.submit();
      } catch {}
    }
  }

  async function autoLogin(f, record) {
    if (autoSubmitting) return;
    autoSubmitting = true;
    setStatus("Выполняется автоматический вход…", "info");
    setInputValue(f.username, record.login);
    setInputValue(f.password, record.password);

    const now = Date.now();
    await storageSet({
      [ATTEMPT_KEY]: { at: now, login: record.login },
    });
    await sleep(220);

    // Could the user have started editing fields during the short delay?
    if (f.username.value.trim() !== record.login || f.password.value !== record.password) {
      setStatus("Поля изменены — нажмите «Вход» вручную.", "muted");
      autoSubmitting = false;
      return;
    }

    bypassSubmit = true;
    submitForm(f);
    bypassSubmit = false;
  }

  function bindForm(f) {
    f.form.addEventListener("submit", () => {
      if (bypassSubmit) return;
      if (!remember) return;

      const login = f.username.value.trim();
      const pass = f.password.value;
      const now = Date.now();

      // Let the browser handle empty fields; server will show its validation.
      if (remember.checked && (!login || !pass)) return;

      // Never block the native submit while credentials are being stored:
      // slow or broken storage must not make the «Вход» button dead.
      if (remember.checked) {
        const record = {
          enabled: true,
          login,
          password: pass,
          savedAt: saved?.login === login && saved?.password === pass && saved.savedAt ? saved.savedAt : now,
          updatedAt: now,
          failedAt: 0,
        };
        saved = normalizeSaved(record);
        void storageSet({
          [AUTOLOGIN_KEY]: record,
          [ATTEMPT_KEY]: { at: now, login },
        });
      } else {
        void storageSet({
          [AUTOLOGIN_KEY]: { enabled: false, updatedAt: now },
          [ATTEMPT_KEY]: null,
        });
      }
    });
  }

  async function boot() {
    const f = findLoginForm();
    if (!f) return;
    form = f;
    username = f.username;
    password = f.password;
    button = f.button;

    const data = await storageGet([AUTOLOGIN_KEY, ATTEMPT_KEY]);
    saved = normalizeSaved(data[AUTOLOGIN_KEY]);
    const attempt = data[ATTEMPT_KEY];

    injectControls(f);
    bindForm(f);

    const enabled = saved ? saved.enabled !== false : true;
    remember.checked = enabled;

    const errorText = pageErrorText();
    const recentAttempt = !!(
      attempt &&
      attempt.login &&
      Number(attempt.at) &&
      Date.now() - Number(attempt.at) < RETRY_WINDOW
    );

    if (saved && saved.enabled !== false && saved.login && saved.password) {
      if (errorText || recentAttempt) {
        if (!saved.failedAt) {
          saved = { ...saved, failedAt: Date.now() };
          await storageSet({ [AUTOLOGIN_KEY]: saved });
        }
        setStatus("Сохранённый логин или пароль не подошёл. Введите данные заново — они обновятся после входа.", "err");
        return;
      }
      await autoLogin(f, saved);
      return;
    }

    if (saved && saved.enabled === false) {
      setStatus("Автовход выключен в настройках расширения.", "muted");
    } else if (errorText) {
      setStatus("Введите логин и пароль. После входа данные сохранятся для автовхода.", "err");
    } else {
      setStatus("Введите логин и пароль — расширение запомнит их и будет входить автоматически.", "muted");
    }
  }

  function start() {
    if (!/^\/account\/login\/?$/i.test(window.location.pathname)) return;
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => void boot(), { once: true });
    } else {
      void boot();
    }
  }

  start();
})();
