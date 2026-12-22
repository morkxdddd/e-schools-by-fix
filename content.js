/* ============================================================================
   Электронный журнал+ — быстрый журнал для учителя
   Расширение Chrome (MV3). Работает поверх staff.e-schools.by в Shadow DOM.
   Данные школы не отправляет на сторонние серверы. Пароль от сайта не хранит;
   локальный пароль для управления ролями хранится только как PBKDF2-хэш.
   ========================================================================== */
(() => {
  "use strict";

  if (window.__ES_PLUS_MOUNTED__) return;
  window.__ES_PLUS_MOUNTED__ = true;

  /* ------------------------------------------------------------------ */
  /* Константы                                                          */
  /* ------------------------------------------------------------------ */

  const API = "/api/v1";
  const MOBILE_SHELL = typeof window.ESPlusAndroid !== "undefined";
  const STORE = "es-plus.v1";
  const SETTINGS_KEY = "esplus.settings";
  const AUDIT_KEY = "esplus.audit";
  const ROLES_KEY = "esplus.localRoles.v1";
  const SUBGROUPS_KEY = "esplus.localSubgroups.v1";
  const SCHOOL30_SUBGROUPS_URL =
    "https://raw.githubusercontent.com/morkxdddd/e-schools-by-fix/main/data/subgroups-school-30.json";
  const UPDATE_KEY = "esplus.update.v1";
  const UPDATE_REPO = "morkxdddd/e-schools-by-fix";
  const UPDATE_INTERVAL = 24 * 60 * 60 * 1000;
  const UPDATE_TIMEOUT = 8000;
  const DRAFT_PREFIX = "esplus.draft.v1.";
  const AUTOLOGIN_KEY = "esplus.autologin.v1";
  const AUTOLOGIN_ATTEMPT_KEY = "esplus.autologin.attempt.v1";
  const DRAFT_SCHEMA = 1;
  const DRAFT_TTL = 14 * 24 * 60 * 60 * 1000;
  const DRAFT_DEBOUNCE = 1000;
  const APP_VERSION = (() => {
    try {
      if (typeof chrome !== "undefined" && chrome.runtime?.getManifest) {
        return chrome.runtime.getManifest().version || "0.0.0";
      }
    } catch {}
    return "1.18.27";
  })();
  const ROLE_HASH_ITERATIONS = 600000;
  const LEGACY_ROLE_HASH_ITERATIONS = 120000;
  const DEFAULT_ROLE_PASSWORD = {
    salt: "ad07be619d0d17fb0216b2f515f437c5",
    hash: "cd9f1637835ca3658cd233acda99a7173041741607554a2ff21abed8edd26a58",
    iterations: ROLE_HASH_ITERATIONS,
  };

  const QUARTERS = [
    { id: "FIRST_QUARTER", label: "1 четверть" },
    { id: "SECOND_QUARTER", label: "2 четверть" },
    { id: "THIRD_QUARTER", label: "3 четверть" },
    { id: "FOURTH_QUARTER", label: "4 четверть" },
  ];

  const PERIODS = [
    ...QUARTERS,
    { id: "YEAR", label: "Годовая" },
  ];

  const LESSON_TYPES = {
    INDEPENDENT_WORK: "Самостоятельная работа",
    PRACTICAL_WORK: "Практическая работа",
    LABORATORY_WORK: "Лабораторная работа",
    TEST: "Контрольная работа",
    EXCURSION: "Экскурсия",
  };

  const MARK_TYPES = {
    CLASSWORK: "Работа на уроке",
    HOMEWORK: "Домашнее задание",
    PRACTICAL_WORK: "Практическая работа",
    LABORATORY_WORK: "Лабораторная работа",
    CREATIVE_WORK: "Творческая работа",
    SUMMARY: "Изложение",
    DICTATION: "Диктант",
    TEST: "Контрольная работа",
    INDEPENDENT_WORK: "Самостоятельная работа",
    ESSAY: "Сочинение",
    KNOWLEDGE_CONTROL: "Контроль знаний",
    BY_HEART: "Наизусть",
    TRANSLATION: "Перевод",
  };

  // Сайт использует один kind для пары символов: PASS для «зач./незач.»,
  // MASTERED для «осв./не осв.». Что именно стоит — определяется полем mark.
  const SYMBOL_KINDS = {
    "н": "ABSENT",
    "зач.": "PASS",
    "незач.": "PASS",
    "освоб.": "EXEMPT",
    "осв.": "MASTERED",
    "не осв.": "MASTERED",
    "н/а": "NOT_TAKEN",
  };

  const NUMERIC = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];
  const SYMBOLS = ["н", "зач.", "незач.", "освоб.", "осв.", "не осв."];
  const FINAL_COL = "__final__";

  const WEEKDAYS = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
  const MONTHS = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
  const MONTHS_FULL = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];

  const UI_SCALE_PRESETS = {
    phone: { label: "Телефон", scale: 1 },
    tablet: { label: "Планшет", scale: 1.05 },
    laptop: { label: "Ноутбук", scale: 1 },
    desktop: { label: "Компьютер", scale: 1.1 },
    large: { label: "Большой экран", scale: 1.2 },
  };

  const DEFAULTS = {
    confirmSave: true,
    showTopic: true,
    theme: "auto",
    lastAssignment: null,
    uiScale: 1,
    uiScalePreset: "auto",
  };

  /* ------------------------------------------------------------------ */
  /* Утилиты                                                            */
  /* ------------------------------------------------------------------ */

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = (v) =>
    String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  function fmtDate(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()}`;
  }

  function fmtDay(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  function fmtMonth(ts) {
    const d = new Date(ts);
    return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }

  function weekday(ts) {
    return WEEKDAYS[new Date(ts).getDay()];
  }

  function todayLabel() {
    const d = new Date();
    return `${d.getDate()} ${MONTHS_FULL[d.getMonth()]}, ${weekday(d.getTime())}`;
  }

  function fullName(s) {
    return [s.surname, s.name, s.patronymic].filter(Boolean).join(" ");
  }

  function shortName(s) {
    return [s.surname, s.name].filter(Boolean).join(" ");
  }

  function nameInitials(s) {
    return `${s.surname || ""} ${(s.name || "").slice(0, 1)}.${(s.patronymic || "").slice(0, 1)}.`.trim();
  }

  function lessonNumberLabel(n) {
    if (!n) return "—";
    return `${n}-й`;
  }

  function kindForMark(mark) {
    if (!mark) return null;
    if (SYMBOL_KINDS[mark]) return SYMBOL_KINDS[mark];
    if (mark.includes("/")) return "DOUBLE";
    return "SINGLE";
  }

  function toneForMark(mark) {
    if (!mark) return "empty";
    if (mark === "н" || mark === "н/а") return "abs";
    if (mark === "незач." || mark === "не осв.") return "neg";
    if (SYMBOL_KINDS[mark]) return "symbol";
    const n = parseFloat(mark);
    if (Number.isNaN(n)) return "symbol";
    if (n >= 9) return "great";
    if (n >= 7) return "good";
    if (n >= 5) return "mid";
    return "low";
  }

  function avgOf(marks) {
    let sum = 0;
    let count = 0;
    for (const m of marks) {
      if (!m || !m.mark) continue;
      const parts = String(m.mark).split("/");
      if (m.kind === "DOUBLE" || parts.length === 2) {
        const values = parts.map(Number);
        if (values.length === 2 && values.every(Number.isFinite) && parts.every((part) => part.trim() !== "")) {
          sum += values[0] + values[1];
          count += 2;
        }
      } else if (NUMERIC.includes(m.mark)) {
        sum += Number(m.mark);
        count += 1;
      }
    }
    return count ? (sum / count).toFixed(2) : "";
  }

  function normalizeSettings(value) {
    const raw = value && typeof value === "object" ? value : {};
    const merged = { ...DEFAULTS, ...raw };
    if (!raw.uiScalePreset) {
      merged.uiScalePreset = clampUiScale(raw.uiScale) === 1 ? "auto" : "custom";
    }
    return merged;
  }

  function readSettings() {
    try {
      return normalizeSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"));
    } catch {
      return { ...DEFAULTS };
    }
  }

  function writeSettings(patch) {
    state.settings = { ...state.settings, ...patch };
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
    } catch {}
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        Promise.resolve(chrome.storage.local.set({ [SETTINGS_KEY]: state.settings })).catch(() => {});
      }
    } catch {}
  }

  async function hydrateSettings() {
    try {
      if (typeof chrome === "undefined" || !chrome.storage?.local) return;
      const data = await chrome.storage.local.get(SETTINGS_KEY);
      const stored = data?.[SETTINGS_KEY];
      if (stored && typeof stored === "object") {
        state.settings = normalizeSettings({ ...state.settings, ...stored });
      } else {
        await chrome.storage.local.set({ [SETTINGS_KEY]: state.settings });
      }
      applyTheme();
      setUiScaleVars(shadow?.querySelector(".app"));
      updateUiScaleLabel();
    } catch {}
  }

  function clampUiScale(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 1;
    return Math.min(2, Math.max(0.8, Math.round(n * 100) / 100));
  }

  function uiScalePresetId() {
    const id = String(state.settings.uiScalePreset || "auto");
    if (id === "auto" || id === "custom" || UI_SCALE_PRESETS[id]) return id;
    return "auto";
  }

  function detectUiPreset() {
    const width = Number(window.screen?.width) || Number(window.innerWidth) || 0;
    if (MOBILE_SHELL || width <= 640) return "phone";
    if (width <= 1100) return "tablet";
    if (width <= 1920) return "laptop";
    if (width <= 2560) return "desktop";
    return "large";
  }

  function uiPresetScale(id) {
    const key = id === "auto" ? detectUiPreset() : id;
    return clampUiScale(UI_SCALE_PRESETS[key]?.scale ?? 1);
  }

  function uiScale() {
    const id = uiScalePresetId();
    return id === "custom" ? clampUiScale(state.settings.uiScale) : uiPresetScale(id);
  }

  function setUiScaleVars(app, z = uiScale()) {
    if (!app) return;
    // Dialogs live outside .app, so the zoom variables go on the shell too.
    const targets = [app, shadow?.getElementById("shell")].filter(Boolean);
    for (const el of targets) {
      el.style.setProperty("--ui-zoom", String(z));
      // Journal cells no longer multiply their own sizes: the whole app is scaled.
      el.style.setProperty("--journal-scale", "1");
    }
  }

  function uiScaleLabelText() {
    const id = uiScalePresetId();
    const z = uiScale();
    const percent = `${Math.round(z * 100)}%`;
    if (id === "auto") {
      const detected = UI_SCALE_PRESETS[detectUiPreset()]?.label || "Авто";
      return `Авто · ${detected} · ${percent}`;
    }
    if (id === "custom") return `Свой масштаб · ${percent}`;
    return `${UI_SCALE_PRESETS[id]?.label || "Масштаб"} · ${percent}`;
  }

  function updateUiScaleLabel() {
    const label = shadow?.getElementById("ui-scale-label");
    if (label) label.textContent = uiScaleLabelText();
    const current = shadow?.getElementById("ui-scale-current");
    if (current && shadow?.activeElement !== current) current.value = String(Math.round(uiScale() * 100));
    const preset = shadow?.querySelector('[data-act="ui-scale-preset"]');
    if (preset) preset.value = uiScalePresetId();
  }

  function applyUiScale(value, persist = true, preset = null) {
    const z = clampUiScale(value);
    state.settings.uiScale = z;
    if (preset) state.settings.uiScalePreset = preset;
    setUiScaleVars(shadow?.querySelector(".app"), z);
    updateUiScaleLabel();
    if (persist) writeSettings({ uiScale: z, ...(preset ? { uiScalePreset: preset } : {}) });
  }

  function stepUiScale(dir) {
    const current = Math.round(uiScale() * 100);
    // Snap to the next/previous 10% step so 133% becomes 140% on "+" and
    // 130% on "−", instead of adding 10 to the current custom value.
    const next = dir > 0
      ? Math.ceil((current + 1) / 10) * 10
      : Math.floor((current - 1) / 10) * 10;
    applyUiScale(clampUiScale(next / 100), true, "custom");
  }

  function applyUiScalePreset(id, persist = true) {
    const key = id === "custom" ? "custom" : id === "auto" || UI_SCALE_PRESETS[id] ? id : "auto";
    const z = key === "custom" ? clampUiScale(state.settings.uiScale) : uiPresetScale(key);
    applyUiScale(z, persist, key);
  }

  function syncAutoUiScale(persist = true) {
    if (uiScalePresetId() !== "auto") return;
    const z = uiPresetScale("auto");
    if (Math.abs(z - clampUiScale(state.settings.uiScale)) < 0.001) return;
    applyUiScale(z, persist, "auto");
  }

  let uiScaleResizeTimer = null;

  function tokenExpiresAt(value) {
    try {
      const payload = JSON.parse(atob(String(value).split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      return payload?.exp ? payload.exp * 1000 : 0;
    } catch {
      return 0;
    }
  }

  function readSession() {
    try {
      const raw = localStorage.getItem("e-school-auth-staff");
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data || !data.authToken) return null;
      const expiresAt = tokenExpiresAt(data.authToken);
      if (expiresAt && expiresAt <= Date.now()) return null;
      return data;
    } catch {
      return null;
    }
  }

  function token() {
    const s = readSession();
    return s ? s.authToken : null;
  }

  async function mapLimit(items, limit, fn) {
    const out = new Array(items.length);
    let i = 0;
    async function worker() {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx], idx);
      }
    }
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* API                                                               */
  /* ------------------------------------------------------------------ */

  class AuthError extends Error {
    constructor() {
      super("Сессия не найдена или истекла");
      this.name = "AuthError";
    }
  }

  async function api(path, opts = {}) {
    const t = token();
    if (!t) throw new AuthError();
    const method = opts.method || "GET";
    const headers = { Authorization: t, Accept: "application/json" };
    let body;
    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.body);
    }
    const timeoutMs = opts.timeoutMs || 15000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(API + path, { method, headers, body, cache: "no-store", signal: controller.signal });
    } catch (error) {
      if (error?.name === "AbortError") {
        const timeoutError = new Error(`Сервер не ответил за ${Math.round(timeoutMs / 1000)} секунд`);
        timeoutError.code = "TIMEOUT";
        throw timeoutError;
      }
      if (method === "GET" && !opts._retried) {
        return api(path, { ...opts, _retried: true });
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 401 || res.status === 403) {
      if (res.status === 401) {
        // Do not let a stale draft be saved automatically after re-login.
        state.authError = true;
        state.authTokenFailed = t;
        cancelDraftTimer();
        state.changes.clear();
        state.lessonChanges.clear();
        state.finalChanges.clear();
        clearHistory();
        state.sel.clear();
        state.anchor = null;
        state.focus = null;
        throw new AuthError();
      }
    }
    const text = await res.text();
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const j = JSON.parse(text);
        msg = j.value || j.message || (Array.isArray(j.errors) && j.errors[0]?.message) || msg;
      } catch {}
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }

  async function audit(entry) {
    state.audit.unshift({ ...entry, at: Date.now() });
    state.audit = state.audit.slice(0, 300);
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        await chrome.storage.local.set({ [AUDIT_KEY]: state.audit });
      }
    } catch {}
  }

  async function loadAudit() {
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        const r = await chrome.storage.local.get(AUDIT_KEY);
        if (Array.isArray(r?.[AUDIT_KEY])) state.audit = r[AUDIT_KEY];
      }
    } catch {}
  }

  /* ------------------------------------------------------------------ */
  /* Автовход (логин и пароль на странице входа РИОС)                    */
  /* ------------------------------------------------------------------ */

  function autologinRecord() {
    return state.autologin && typeof state.autologin === "object" ? state.autologin : null;
  }

  async function clearAutologinAttempt() {
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        await chrome.storage.local.remove(AUTOLOGIN_ATTEMPT_KEY);
      }
    } catch {}
  }

  async function loadAutologin() {
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        const data = await chrome.storage.local.get(AUTOLOGIN_KEY);
        const rec = data?.[AUTOLOGIN_KEY];
        state.autologin = rec && typeof rec === "object" ? rec : null;
        // If the session is already active, the previous OAuth attempt succeeded.
        if (token()) await clearAutologinAttempt();
      }
    } catch {}
    state.autologinLoaded = true;
  }

  async function saveAutologinRecord(record) {
    const next = record && typeof record === "object"
      ? record
      : { enabled: false, updatedAt: Date.now() };
    state.autologin = next;
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        await chrome.storage.local.set({ [AUTOLOGIN_KEY]: next });
      }
    } catch {}
  }

  async function saveAutologinFromSettings() {
    const login = (shadow.getElementById("autologin-login")?.value || "").trim();
    const passwordInput = shadow.getElementById("autologin-password")?.value || "";
    const existing = autologinRecord();
    const hasExisting = !!(existing?.enabled !== false && existing?.login && existing?.password);
    if (!login) {
      toast("Введите логин", "err");
      shadow.getElementById("autologin-login")?.focus();
      return;
    }
    if (!passwordInput && !(hasExisting && existing.login === login)) {
      toast("Введите пароль", "err");
      shadow.getElementById("autologin-password")?.focus();
      return;
    }
    const now = Date.now();
    const next = {
      enabled: true,
      login,
      password: passwordInput || existing.password,
      savedAt: hasExisting && existing.login === login && existing.password === (passwordInput || existing.password)
        ? existing.savedAt || now
        : now,
      updatedAt: now,
      failedAt: 0,
    };
    await saveAutologinRecord(next);
    await clearAutologinAttempt();
    renderMain();
    toast("Логин и пароль сохранены для автовхода", "ok");
  }

  async function toggleAutologin() {
    const rec = autologinRecord();
    const enabled = rec ? rec.enabled !== false : true;
    const now = Date.now();
    if (enabled) {
      await saveAutologinRecord({ enabled: false, updatedAt: now });
      await clearAutologinAttempt();
      toast("Автовход выключен, сохранённые данные удалены");
    } else {
      await saveAutologinRecord({ ...(rec || {}), enabled: true, updatedAt: now, failedAt: 0 });
      await clearAutologinAttempt();
      toast("Автовход включён");
    }
    renderMain();
  }

  async function forgetAutologin() {
    await saveAutologinRecord({ enabled: false, updatedAt: Date.now() });
    await clearAutologinAttempt();
    renderMain();
    toast("Сохранённый вход удалён");
  }

  function onSiteLogoutClick(e) {
    const target = e.target instanceof Element ? e.target.closest('[data-testid="logout"], [data-act="site-logout"]') : null;
    if (!target) return;
    // An explicit logout must not be immediately undone by autologin on the next visit.
    // Start the storage write in the capture phase, before the site navigates away.
    const next = { enabled: false, updatedAt: Date.now() };
    state.autologin = next;
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        const pending = chrome.storage.local.set({ [AUTOLOGIN_KEY]: next, [AUTOLOGIN_ATTEMPT_KEY]: null });
        if (pending && typeof pending.catch === "function") pending.catch(() => {});
      }
    } catch {}
  }

  /* ------------------------------------------------------------------ */
  /* Локальные роли                                                     */
  /* ------------------------------------------------------------------ */

  const emptyRoleStore = () => ({ password: null, grants: {} });

  async function loadRoleStore() {
    if (state.roleStore) return state.roleStore;
    let data = emptyRoleStore();
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        const r = await chrome.storage.local.get(ROLES_KEY);
        if (r?.[ROLES_KEY] && typeof r[ROLES_KEY] === "object") data = { ...data, ...r[ROLES_KEY] };
      }
    } catch {}
    state.roleStore = data;
    return data;
  }

  async function saveRoleStore(data) {
    state.roleStore = data;
    if (typeof chrome === "undefined" || !chrome.storage?.local) throw new Error("Хранилище расширения недоступно");
    await chrome.storage.local.set({ [ROLES_KEY]: data });
  }

  function bytesToHex(bytes) {
    return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function hashRolePassword(password, saltHex, iterations = ROLE_HASH_ITERATIONS) {
    const enc = new TextEncoder();
    const salt = Uint8Array.from((saltHex.match(/../g) || []).map((h) => parseInt(h, 16)));
    const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: Number(iterations) || ROLE_HASH_ITERATIONS, hash: "SHA-256" }, key, 256);
    return bytesToHex(new Uint8Array(bits));
  }

  function serverRoleDefaults() {
    const roles = new Set(Array.isArray(state.serverRoles) ? state.serverRoles : []);
    return {
      teacher: roles.has("TEACHER"),
      classTeacher: false,
      classId: null,
      headTeacher: roles.has("HEAD_TEACHERS"),
    };
  }

  function effectiveLocalRoles() {
    const saved = state.roleStore?.grants?.[state.me?.profile_id];
    if (!saved || typeof saved !== "object") return serverRoleDefaults();
    return {
      teacher: !!saved.teacher,
      classTeacher: !!saved.classTeacher,
      classId: saved.classId || null,
      headTeacher: !!saved.headTeacher,
    };
  }

  function defaultClassTeacherClassId() {
    const own = state.allClasses.find((c) => c.teacherId === state.me?.profile_id);
    return own?.id || state.allClasses[0]?.id || null;
  }

  async function saveLocalRoles(patch) {
    if (!state.rolesUnlocked) throw new Error("Сначала введите пароль");
    const me = state.me;
    if (!me?.profile_id) return;
    const store = await loadRoleStore();
    const next = { ...effectiveLocalRoles(), ...patch };
    if (next.classTeacher && !next.classId) next.classId = defaultClassTeacherClassId();
    store.grants = { ...(store.grants || {}), [me.profile_id]: next };
    await saveRoleStore(store);
    state.roles = next;
    state.rolesError = null;
    await loadMeta(true);
  }

  async function resetLocalRoles() {
    if (!state.rolesUnlocked) throw new Error("Сначала введите пароль");
    const me = state.me;
    if (!me?.profile_id) return;
    const store = await loadRoleStore();
    const grants = { ...(store.grants || {}) };
    delete grants[me.profile_id];
    store.grants = grants;
    await saveRoleStore(store);
    state.rolesError = null;
    await loadMeta(true);
  }

  async function setRolePassword(password, repeat) {
    if (!state.rolesUnlocked) throw new Error("Сначала введите пароль");
    if (String(password || "").length < 4) throw new Error("Пароль должен быть не короче 4 символов");
    if (password !== repeat) throw new Error("Пароли не совпадают");
    const salt = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await hashRolePassword(password, salt);
    const store = await loadRoleStore();
    store.password = { salt, hash, iterations: ROLE_HASH_ITERATIONS };
    await saveRoleStore(store);
    state.rolesUnlocked = true;
  }

  async function unlockRoles(password) {
    const store = await loadRoleStore();
    const local = store.password?.salt && store.password?.hash;
    const verifier = local ? store.password : DEFAULT_ROLE_PASSWORD;
    const iterations = verifier.iterations || (local ? LEGACY_ROLE_HASH_ITERATIONS : ROLE_HASH_ITERATIONS);
    const hash = await hashRolePassword(String(password || ""), verifier.salt, iterations);
    if (hash !== verifier.hash) throw new Error(local ? "Неверный пароль" : "Неверный общий пароль");
    state.rolesUnlocked = true;
  }

  async function resetRolePassword() {
    const store = await loadRoleStore();
    store.password = null;
    store.grants = {};
    await saveRoleStore(store);
    state.rolesUnlocked = false;
    state.rolesError = null;
    state.adminSubjects = [];
    state.adminSubjectKey = "";
    state.adminGroups = [];
    state.adminStudents = [];
    state.adminDirty = false;
    state.adminLocal = false;
    state.adminError = null;
    await loadMeta(true);
  }

  function runRoleTask(task) {
    state.rolesError = null;
    Promise.resolve()
      .then(task)
      .then(() => {
        state.rolesError = null;
        renderMain();
      })
      .catch((e) => {
        state.rolesError = e?.message || "Не удалось изменить роли";
        renderMain();
      });
  }

  /* ------------------------------------------------------------------ */
  /* Состояние                                                          */
  /* ------------------------------------------------------------------ */

  const state = {
    booted: false,
    open: false,
    mobile: MOBILE_SHELL,
    journalOnly: false,
    fullscreen: false,
    navOpen: false,
    loading: true,
    error: null,
    authError: false,
    authTokenFailed: null,
    view: "dashboard",
    settingsTab: "main",
    autologin: null,
    autologinLoaded: false,
    update: null,
    updateChecking: false,
    updateError: null,
    settings: readSettings(),
    me: null,
    school: null,
    year: null,
    quarters: QUARTERS,
    quarter: null,
    assignments: [],
    allAssignments: [],
    allClasses: [],
    schoolTeachers: [],
    serverRoles: [],
    roleStore: null,
    roles: { teacher: false, classTeacher: false, classId: null, headTeacher: false },
    rolesUnlocked: false,
    rolesError: null,
    adminClassId: null,
    adminSubjects: [],
    adminSubjectKey: "",
    adminGroups: [],
    adminStudents: [],
    adminTeachers: [],
    adminLoading: false,
    adminSaving: false,
    adminError: null,
    adminDirty: false,
    remoteSubgroupsLoading: false,
    adminLocal: false,
    adminMode: "none",
    adminReqId: 0,
    activeGroups: [],
    studentGroupMap: new Map(),
    editableStudentIds: new Set(),
    journalGroupRestricted: false,
    journalGroupNote: "",
    headTeacher: false,
    classTeacher: false,
    classTeacherClassId: null,
    subjectClassId: null,
    studentsPage: 0,
    studentsSize: 10,
    studentsTotal: 0,
    studentsPages: 0,
    studentsRows: [],
    studentsSearch: "",
    studentsParallel: "",
    studentsClass: "",
    studentsStatus: "",
    studentsSort: "original",
    studentsAll: [],
    studentsAllLoaded: false,
    studentsAllPromise: null,
    studentsReqId: 0,
    studentsSearchTimer: null,
    studentsLoading: false,
    studentsError: null,
    teachersPage: 0,
    teachersSize: 10,
    teachersTotal: 0,
    teachersPages: 0,
    teachersRows: [],
    teachersSearch: "",
    teachersSubject: "",
    teachersClass: "",
    teachersRole: "",
    teachersSort: "original",
    teachersAll: [],
    teachersBuilt: false,
    teachersLoading: false,
    teachersError: null,
    teachersReqId: 0,
    teachersSearchTimer: null,
    employeeCard: null,
    studentCard: null,
    perf: null,
    cards: {},
    active: null,
    students: [],
    lessons: [],
    planLessons: [],
    focus: null,
    keyTarget: null,
    fracPending: null,
    finalMarks: {},
    finalPeriod: "FIRST_QUARTER",
    search: "",
    changes: new Map(),
    lessonChanges: new Map(),
    finalChanges: new Map(),
    draftInfo: null,
    drafts: new Map(),
    draftTimer: null,
    draftSaving: false,
    draftPending: false,
    draftClearPending: false,
    draftClearKey: "",
    undoStack: [],
    redoStack: [],
    closing: false,
    saving: false,
    saveChecking: false,
    saveProgress: null,
    popover: null,
    popoverOpenedAt: 0,
    hover: null,
    hoverKey: null,
    hotCol: null,
    modal: null,
    drawer: null,
    copyLessonId: null,
    copySources: [],
    copyToken: 0,
    toast: null,
    audit: [],
    loginPoll: null,
    sel: new Set(),
    anchor: null,
    lastError: null,
  };

  /* ------------------------------------------------------------------ */
  /* Иконки                                                             */
  /* ------------------------------------------------------------------ */

  const ICONS = {
    spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    book: '<path d="M4 4.5A2.5 2.5 0 016.5 2H20v18H6.5A2.5 2.5 0 004 22V4.5z"/><path d="M4 17.5A2.5 2.5 0 016.5 15H20"/>',
    calendar: '<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M8 2v4M16 2v4M3 9h18"/>',
    award: '<circle cx="12" cy="9" r="5"/><path d="M8.5 13.5L7 22l5-2.5L17 22l-1.5-8.5"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1A1.7 1.7 0 004.6 9a1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.9.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.9V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.2-3.2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/>',
    moon: '<path d="M21 12.8A8.5 8.5 0 1111.2 3a6.8 6.8 0 009.8 9.8z"/>',
    chevron: '<path d="M6 9l6 6 6-6"/>',
    refresh: '<path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 4v7h-7"/>',
    save: '<path d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
    alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21v-1a6 6 0 016-6h2a6 6 0 016 6v1"/><path d="M17 4.5a4 4 0 010 7M22 21v-1a6 6 0 00-4-5.7"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    arrowLeft: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    logout: '<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/>',
    file: '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/>',
    wand: '<path d="M15 4V2M15 10V8M8 9H6M20 9h-2M17.5 6.5L19 5M13 6.5L11.5 5"/><path d="M3 21l9-9 2 2-9 9H3v-2z"/>',
    filter: '<path d="M3 4h18l-7 8v7l-4 2v-9L3 4z"/>',
    expand: '<path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5"/>',
    collapse: '<path d="M3 8h5V3M21 8h-5V3M3 16h5v5M21 16h-5v5"/>',
  };

  function ic(name, size = 18) {
    const p = ICONS[name] || "";
    return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  }

  function capSvg(size = 34) {
    return `<svg class="cap-ic" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="29" fill="#fff"/>
      <path d="M32 12 6 25l26 12 26-12-26-13z" fill="#4c7fd9"/>
      <path d="M18 29v9c0 7 6 11 14 11s14-4 14-11v-9l-14 7-14-7z" fill="#4c7fd9"/>
      <path d="M49 27v13" stroke="#f2c94c" stroke-width="3" stroke-linecap="round"/>
      <circle cx="49" cy="42" r="2.6" fill="#f2c94c"/>
    </svg>`;
  }

  /* ------------------------------------------------------------------ */
  /* CSS                                                               */
  /* ------------------------------------------------------------------ */

  const CSS = `
:host { display: block; }
*, *::before, *::after { box-sizing: border-box; }
button, input, select, textarea { font: inherit; }
button { cursor: pointer; }

.esplus-host { position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; }
#shell { font: 13.5px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif; }
.fab {
  position: fixed; right: 22px; bottom: 22px; pointer-events: auto; z-index: 2147483001;
  width: 54px; height: 54px; border-radius: 17px; border: 0;
  background: #4c7fd9;
  color: #fff; display: grid; place-items: center;
  box-shadow: 0 10px 28px rgba(76, 127, 217, .38), 0 2px 6px rgba(20, 18, 60, .18);
  transition: transform .16s ease, box-shadow .16s ease;
}
.fab:hover { transform: translateY(-2px) scale(1.03); box-shadow: 0 14px 34px rgba(63, 114, 201, .46); }
.fab span { font-weight: 800; font-size: 16px; letter-spacing: -.5px; }
.fab .fab-dot { position: absolute; top: 10px; right: 10px; width: 9px; height: 9px; border-radius: 50%; background: #34d399; border: 2px solid #3f72c9; display: none; }
.fab.live .fab-dot { display: block; }
.fab.mobile {
  left: 50%; right: auto; bottom: max(18px, env(safe-area-inset-bottom));
  width: 62px; height: 62px; border-radius: 20px;
  transform: translateX(-50%);
}
.fab.mobile:hover { transform: translateX(-50%) translateY(-2px) scale(1.03); }

.overlay {
  position: fixed; inset: 0; pointer-events: auto; display: flex; z-index: 1;
  background: rgba(12, 14, 24, .42); backdrop-filter: blur(3px);
  padding: 22px; animation: fadeIn .16s ease;
}
@keyframes fadeIn { from { opacity: 0 } to { opacity: 1 } }
@keyframes slideUp { from { opacity: 0; transform: translateY(10px) } to { opacity: 1; transform: none } }
@keyframes shimmer { 0% { background-position: -400px 0 } 100% { background-position: 400px 0 } }

.app {
  --radius: 14px;
  --top-h: 62px;
  --ui-zoom: 1;
  flex: none;
  margin: auto;
  width: min(calc(1480px / var(--ui-zoom)), 100%);
  height: min(calc(940px / var(--ui-zoom)), 100%);
  border-radius: 20px; overflow: hidden; display: grid;
  grid-template-columns: 238px minmax(0, 1fr);
  grid-template-rows: var(--top-h) minmax(0, 1fr);
  background: var(--bg); color: var(--text);
  box-shadow: 0 30px 80px rgba(8, 10, 24, .38), 0 2px 0 rgba(255,255,255,.06) inset;
  border: 1px solid var(--line);
  zoom: var(--ui-zoom);
  animation: appFade .18s ease;
  font: 13.5px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
}
@keyframes appFade { from { opacity: 0 } to { opacity: 1 } }
.overlay.fullscreen { padding: 0; }
.app.fullscreen {
  width: 100%;
  height: 100%;
  max-height: none; border-radius: 0; border: 0;
  grid-template-columns: minmax(0, 1fr);
}
.app.fullscreen .main { grid-column: 1; }
.app.fullscreen .sidebar {
  display: flex; position: fixed; top: var(--top-h); bottom: 0; left: 0; width: 268px;
  grid-row: auto; grid-column: auto; z-index: 46; transform: translateX(-104%);
  transition: transform .18s cubic-bezier(.2,.8,.3,1);
  box-shadow: 14px 0 40px rgba(8, 10, 24, .18);
}
.app.fullscreen.nav-open .sidebar { transform: none; }
.nav-backdrop {
  display: none; position: fixed; left: 0; right: 0; top: var(--top-h); bottom: 0;
  z-index: 45; background: rgba(10, 12, 22, .28);
}
.app.fullscreen.nav-open .nav-backdrop { display: block; }

/* Light theme */
[data-theme="light"] {
  --bg: #f5f7fa; --surface: #ffffff; --surface2: #f8fafc; --text: #152033; --muted: #67758a;
  --line: #e4eaf1; --line2: #eef2f7; --hover: #f1f5f9; --primary: #3f72c9; --primary2: #2f62b3;
  --primary-soft: #eaf1fc; --primary-text: #2b5aa8; --success: #0f9d6b; --success-soft: #e6f7ef;
  --warning: #c4790a; --warning-soft: #fff4e0; --danger: #d64545; --danger-soft: #fdecec;
  --shadow: 0 1px 2px rgba(16, 24, 40, .04), 0 8px 24px rgba(16, 24, 40, .06);
  --shadow-lg: 0 24px 60px rgba(16, 24, 40, .18);
  --mark-great-bg: #e4f7ee; --mark-great-fg: #0b7a52;
  --mark-good-bg: #e8efff; --mark-good-fg: #2957c9;
  --mark-mid-bg: #fff3e2; --mark-mid-fg: #a86408;
  --mark-low-bg: #fdeaea; --mark-low-fg: #b63b3b;
  --mark-symbol-bg: #edf1f7; --mark-symbol-fg: #4b5c73;
  --mark-abs-bg: #eef0f5; --mark-abs-fg: #656b7e;
}
/* Dark theme */
[data-theme="dark"] {
  --bg: #0e141d; --surface: #151d29; --surface2: #1a2431; --text: #e8eef6; --muted: #94a3b8;
  --line: #263343; --line2: #202c3a; --hover: #1c2837; --primary: #3f72c9; --primary2: #2f62b3;
  --primary-soft: #1a2b44; --primary-text: #a9c8ff; --success: #34d399; --success-soft: #123227;
  --warning: #fbbf24; --warning-soft: #33270f; --danger: #f87171; --danger-soft: #361a1d;
  --shadow: 0 1px 2px rgba(0,0,0,.3), 0 8px 24px rgba(0,0,0,.28);
  --shadow-lg: 0 24px 60px rgba(0,0,0,.55);
  --mark-great-bg: #12352a; --mark-great-fg: #4ade9b;
  --mark-good-bg: #17284f; --mark-good-fg: #8fb4ff;
  --mark-mid-bg: #3a2a0f; --mark-mid-fg: #f7c46c;
  --mark-low-bg: #3b1a1e; --mark-low-fg: #fca5a5;
  --mark-symbol-bg: #252d3b; --mark-symbol-fg: #b8c4d6;
  --mark-abs-bg: #232838; --mark-abs-fg: #a7aebf;
}

/* Topbar */
.topbar {
  grid-column: 1 / -1; display: flex; align-items: center; gap: 14px;
  padding: 0 18px; background: var(--surface); border-bottom: 1px solid var(--line);
  position: relative; z-index: 5;
}
.brand { display: flex; align-items: center; gap: 10px; min-width: 210px; }
.brand .logo {
  width: 34px; height: 34px; border-radius: 11px; display: grid; place-items: center;
  background: #4c7fd9; color: #fff;
  font-weight: 800; font-size: 13px; letter-spacing: -.4px;
  box-shadow: 0 5px 14px rgba(76, 127, 217, .3);
}
.brand .logo svg, .auth .logo svg, .fab .cap-ic { display: block; width: 100%; height: 100%; }
.menu-ic { display: grid; place-items: center; color: var(--muted); flex: none; }
.fab .cap-ic { width: 40px; height: 40px; }
.brand b { font-size: 14px; letter-spacing: -.2px; }
.brand small { display: block; color: var(--muted); font-size: 11px; margin-top: -1px; }
.topbar .spacer { flex: 1; }
.brand-btn {
  border: 0; background: transparent; color: inherit; font: inherit; text-align: left;
  padding: 5px 8px; margin-left: -8px; border-radius: 12px; cursor: pointer;
  transition: background .15s ease;
}
.brand-btn:hover { background: var(--hover); }
.app.nav-open .brand-btn { background: var(--primary-soft); }
.brand-text { display: block; min-width: 0; }
.icon-btn {
  width: 34px; height: 34px; display: grid; place-items: center; border-radius: 10px;
  border: 1px solid transparent; background: transparent; color: var(--muted);
}
.icon-btn:hover { background: var(--hover); color: var(--text); }
.user { display: flex; align-items: center; gap: 9px; padding-left: 12px; border-left: 1px solid var(--line); }
.avatar {
  width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center;
  background: var(--primary-soft); color: var(--primary-text); font-weight: 700; font-size: 11.5px;
}
.user .meta b { display: block; font-size: 12.5px; line-height: 1.2; }
.user .meta span { color: var(--muted); font-size: 10.5px; }

/* Sidebar */
.sidebar {
  background: var(--surface); border-right: 1px solid var(--line);
  padding: 14px 12px; display: flex; flex-direction: column; gap: 4px; overflow-y: auto;
  grid-row: 2; grid-column: 1;
}
.nav-label { font-size: 10.5px; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); padding: 12px 10px 6px; font-weight: 700; }
.nav-item {
  display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 10px;
  border: 0; border-radius: 10px; background: transparent; color: var(--muted);
  font-size: 13px; font-weight: 550; text-align: left; position: relative;
}
.nav-item:hover { background: var(--hover); color: var(--text); }
.nav-item.active { background: var(--primary-soft); color: var(--primary-text); font-weight: 650; }
.nav-item.active::before {
  content: ""; position: absolute; left: -12px; top: 8px; bottom: 8px; width: 3px;
  border-radius: 0 3px 3px 0; background: var(--primary);
}
.nav-item .badge { margin-left: auto; font-size: 10.5px; background: var(--surface2); border: 1px solid var(--line); padding: 1px 6px; border-radius: 999px; }
.class-mini {
  display: flex; align-items: center; gap: 9px; padding: 7px 9px; border-radius: 10px;
  border: 0; background: transparent; color: var(--text); width: 100%; text-align: left; font-size: 12.5px;
}
.class-mini:hover { background: var(--hover); }
.class-mini.active { background: var(--primary-soft); }
.class-badge {
  min-width: 34px; height: 28px; padding: 0 5px; border-radius: 8px; display: grid; place-items: center;
  background: var(--surface2); border: 1px solid var(--line); font-weight: 750; font-size: 11.5px; color: var(--primary-text);
}
.class-mini small { display: block; color: var(--muted); font-size: 10.5px; }
.mini-draft { width: 7px; height: 7px; margin-left: auto; border-radius: 50%; background: var(--primary); flex: none; box-shadow: 0 0 0 3px var(--primary-soft); }
.sidebar .foot { margin-top: auto; padding: 10px; color: var(--muted); font-size: 10.5px; line-height: 1.5; }
.sidebar .foot b { color: var(--text); }

/* Main */
.main { grid-row: 2; grid-column: 2; overflow: auto; background: var(--bg); padding: 22px 24px 28px; position: relative; }
.page-head { display: flex; align-items: flex-start; gap: 14px; margin-bottom: 18px; flex-wrap: wrap; }
.page-head h2 { margin: 0; font-size: 21px; letter-spacing: -.4px; font-weight: 750; }
.page-head p { margin: 3px 0 0; color: var(--muted); font-size: 12.5px; }
.page-head .grow { flex: 1; }
.head-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }

/* Обновления */
.update-banner {
  display: flex; align-items: center; gap: 10px; margin-bottom: 16px;
  padding: 9px 12px; border-radius: var(--radius);
  border: 1px solid color-mix(in srgb, var(--primary) 28%, var(--line));
  background: var(--primary-soft);
}
.update-banner .grow { flex: 1; min-width: 0; font-size: 12.5px; }
.update-banner .grow span { color: var(--muted); }
.update-banner .update-ic {
  width: 30px; height: 30px; border-radius: 9px; flex: none;
  display: grid; place-items: center; background: var(--surface); color: var(--primary-text);
}
.update-btn { position: relative; color: var(--primary); }
.update-btn::after {
  content: ""; position: absolute; top: 5px; right: 5px; width: 7px; height: 7px;
  border-radius: 50%; background: var(--primary); box-shadow: 0 0 0 2px var(--surface);
}
@media (max-width: 640px) {
  .update-banner { flex-wrap: wrap; }
  .update-banner .grow { flex-basis: calc(100% - 44px); }
}

/* Buttons */
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 7px;
  height: 34px; padding: 0 13px; border-radius: 10px; border: 1px solid var(--line);
  background: var(--surface); color: var(--text); font-weight: 600; font-size: 12.5px;
  transition: background .12s ease, border-color .12s ease, transform .06s ease;
}
.btn:hover { background: var(--hover); }
.btn:active { transform: translateY(1px); }
.btn.primary { background: linear-gradient(135deg, var(--primary), var(--primary2)); border-color: transparent; color: #fff; box-shadow: 0 6px 16px rgba(63, 114, 201, .24); }
.btn.primary:hover { filter: brightness(1.04); }
.btn.ghost { background: transparent; }
.btn.danger { color: var(--danger); border-color: color-mix(in srgb, var(--danger) 30%, var(--line)); background: var(--danger-soft); }
.btn.sm { height: 29px; padding: 0 10px; font-size: 11.5px; border-radius: 8px; }
.btn:disabled { opacity: .5; cursor: not-allowed; }
.btn .ic { flex: none; }

.inp {
  height: 34px; padding: 0 10px; border-radius: 10px; border: 1px solid var(--line);
  background: var(--surface); color: var(--text); outline: none; font-size: 12.5px;
}
.inp:focus { border-color: var(--primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 18%, transparent); }
textarea.inp { height: auto; padding: 9px 10px; resize: vertical; line-height: 1.45; }
.select { height: 34px; padding: 0 28px 0 10px; border-radius: 10px; border: 1px solid var(--line); background: var(--surface); color: var(--text); font-size: 12.5px; appearance: none;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236c7185' stroke-width='2'><path d='M6 9l6 6 6-6'/></svg>");
  background-repeat: no-repeat; background-position: right 9px center; }

/* Cards */
.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 12px; }
.card {
  background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius);
  padding: 15px; box-shadow: var(--shadow); text-align: left; position: relative; overflow: hidden;
  transition: transform .14s ease, box-shadow .14s ease, border-color .14s ease;
}
.card:hover { transform: translateY(-2px); box-shadow: 0 12px 30px rgba(20,24,50,.10); border-color: color-mix(in srgb, var(--primary) 28%, var(--line)); }
.card .top { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; margin-bottom: 10px; }
.card .top > .cls { flex: 0 1 auto; min-width: 0; overflow-wrap: anywhere; font-size: 19px; font-weight: 800; letter-spacing: -.6px; color: var(--primary-text); }
.card .top > .subj { flex: 1 1 90px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px; color: var(--muted); }
.card-meta { display: inline-flex; align-items: center; flex: none; flex-wrap: nowrap; gap: 6px; margin-left: auto; }
.card-meta .pill, .card-meta .draft-tag { flex: none; white-space: nowrap; }
.card .topic { font-size: 13px; font-weight: 600; line-height: 1.35; min-height: 35px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.card .bottom { display: flex; align-items: center; justify-content: space-between; margin-top: 12px; color: var(--muted); font-size: 11.5px; }
.card .go { color: var(--primary); font-weight: 650; font-size: 12px; margin-left: auto; }
.card .accent { position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: linear-gradient(var(--primary), var(--primary2)); }

.stat-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(148px, 1fr)); gap: 12px; margin-bottom: 18px; }
.stat { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 13px 15px; }
.stat b { display: block; font-size: 23px; letter-spacing: -.7px; line-height: 1.15; }
.stat span { color: var(--muted); font-size: 11.5px; }
.hero {
  background: linear-gradient(120deg, color-mix(in srgb, var(--primary) 12%, var(--surface)), var(--surface) 65%);
  border: 1px solid var(--line); border-radius: 18px; padding: 20px 22px; margin-bottom: 18px;
  display: flex; align-items: center; gap: 18px; overflow: hidden; position: relative;
}
.hero h1 { margin: 0; font-size: 24px; letter-spacing: -.7px; }
.hero p { margin: 5px 0 0; color: var(--muted); font-size: 13px; }
.hero .art { margin-left: auto; font-size: 42px; opacity: .9; }

/* Grid */
.grid-toolbar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 12px; }
.grid-toolbar .grow { flex: 1; }
.legend { display: flex; gap: 10px; color: var(--muted); font-size: 11px; align-items: center; flex-wrap: wrap; }
.legend i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; margin-right: 4px; vertical-align: -1px; }
.grid-wrap {
  background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius);
  overflow: auto; max-height: calc(100vh - 344px); box-shadow: var(--shadow);
}
.jgrid { border-collapse: separate; border-spacing: 0; width: max-content; min-width: 100%; }
.jgrid th, .jgrid td { border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); padding: 0; }
.jgrid th:last-child, .jgrid td:last-child { border-right: 0; }
.jgrid thead th {
  position: sticky; top: 0; z-index: 3; background: var(--surface2);
  font-size: 10.5px; color: var(--muted); font-weight: 650; text-align: center;
  height: 44px; padding: 4px 5px; white-space: nowrap; border-bottom: 1px solid var(--line);
}
.jgrid thead th.lesson { min-width: 50px; }
.jgrid thead th.lesson.weekend { color: var(--danger); }
.jgrid thead th .d { font-size: 12px; color: var(--text); font-weight: 700; }
.jgrid thead th .w { font-size: 9.5px; font-weight: 550; }
.jgrid th.col-student, .jgrid td.col-student {
  position: sticky; left: 0; z-index: 4; background: var(--surface);
  min-width: 205px; max-width: 205px; text-align: left; padding: 0 12px;
}
.jgrid thead th.col-student { z-index: 6; background: var(--surface2); }
.jgrid th.final-col, .jgrid td.final-col {
  min-width: 60px; width: 60px;
}
.jgrid thead th.final-col { color: var(--primary-text); }
.jgrid tbody tr:hover td { background: var(--hover); }
.jgrid tbody tr:hover td.col-student { background: var(--hover); }
.jgrid td.col-hot { background: var(--hover); }
.jgrid th.lesson.col-hot, .jgrid th.final-col.col-hot { background: var(--hover); color: var(--text); }
.jgrid tbody tr.inactive td { opacity: .5; }
.jgrid tbody tr.inactive .cell { pointer-events: none; }
.jgrid tbody tr.jgroup-row td {
  height: 30px; padding: 5px 12px;
  background: var(--surface2); border-bottom: 1px solid var(--line); border-right: 0;
  text-align: left; font-size: 11.5px; font-weight: 700; color: var(--text);
}
.jgrid tbody tr.jgroup-row td .muted { margin-left: 8px; font-size: 10.5px; font-weight: 500; }
.jgrid td { text-align: center; height: 44px; }
.stud-cell { display: flex; align-items: center; gap: 8px; }
.stud-cell .nm { font-size: 12.5px; font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.stud-cell .idx { color: var(--muted); font-size: 10px; width: 15px; text-align: right; flex: none; }
.stat-cell { font-size: 11.5px; color: var(--muted); min-width: 44px; }
.stat-cell.avg { font-weight: 700; color: var(--text); }
.cell {
  width: 100%; height: 44px; border: 0; background: transparent; display: grid; place-items: center; padding: 0;
  position: relative;
}
.cell:hover { background: color-mix(in srgb, var(--primary) 7%, transparent); }
.cell.sel { background: color-mix(in srgb, var(--primary) 14%, transparent); box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--primary) 45%, transparent); }
.cell.readonly { cursor: default; }
.cell.readonly:hover { background: transparent; }
.cell.readonly .chip { opacity: .82; }
.jgrid.keyboard tbody tr:hover td { background: transparent; }
.jgrid.keyboard tbody tr:hover td.col-student { background: var(--surface); }
.jgrid.keyboard .cell:hover { background: transparent; }
.jgrid.keyboard .cell:hover .plus { opacity: 0; }
.jgrid.keyboard td.col-hot { background: color-mix(in srgb, var(--primary) 7%, var(--hover)); }
.jgrid.keyboard th.lesson.col-hot, .jgrid.keyboard th.final-col.col-hot { background: color-mix(in srgb, var(--primary) 8%, var(--hover)); color: var(--text); }
.jgrid.keyboard tbody tr.row-cursor td { background: var(--hover); }
.jgrid.keyboard tbody tr.row-cursor td.col-student { background: var(--hover); }
.jgrid.keyboard tbody tr:hover td.col-hot,
.jgrid.keyboard tbody tr.row-cursor td.col-hot {
  background: color-mix(in srgb, var(--primary) 7%, var(--hover));
}
.jgrid:not(.keyboard) .cell:hover {
  background: color-mix(in srgb, var(--primary) 12%, transparent);
  box-shadow: inset 0 0 0 2px var(--primary); z-index: 1;
}
.cell.reticle, .cell.reticle:hover,
.jgrid.keyboard .cell.reticle, .jgrid.keyboard .cell.reticle:hover {
  background: color-mix(in srgb, var(--primary) 12%, transparent);
  box-shadow: inset 0 0 0 2px var(--primary); z-index: 1;
}
.chip {
  min-width: 28px; height: 28px; padding: 0 6px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center;
  font-weight: 750; font-size: 12.5px; letter-spacing: -.2px; border: 1px solid transparent;
}
.chip.great { background: var(--mark-great-bg); color: var(--mark-great-fg); }
.chip.good { background: var(--mark-good-bg); color: var(--mark-good-fg); }
.chip.mid { background: var(--mark-mid-bg); color: var(--mark-mid-fg); }
.chip.low { background: var(--mark-low-bg); color: var(--mark-low-fg); }
.chip.neg { background: var(--danger-soft); color: var(--danger); font-size: 10.5px; }
.chip.symbol { background: var(--mark-symbol-bg); color: var(--mark-symbol-fg); font-size: 10.5px; }
.chip.abs { background: var(--mark-abs-bg); color: var(--mark-abs-fg); }
.cell .plus { color: var(--muted); opacity: 0; transition: opacity .1s; font-size: 16px; font-weight: 500; }
.cell:hover .plus { opacity: .65; }
.cell.staged .chip { box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--primary); }
.cell.staged::after {
  content: ""; position: absolute; top: 5px; right: 5px; width: 6px; height: 6px; border-radius: 50%;
  background: var(--primary);
}
.savebar {
  position: sticky; bottom: 0; margin-top: 12px; display: flex; align-items: center; gap: 10px;
  background: var(--surface); border: 1px solid var(--line); border-radius: 12px; padding: 9px 12px;
  box-shadow: var(--shadow-lg); z-index: 5;
}
.savebar .cnt { font-weight: 700; font-size: 12.5px; }
.draft-pill {
  display: inline-flex; align-items: center; height: 22px; padding: 0 8px;
  border-radius: 999px; border: 1px solid color-mix(in srgb, var(--primary) 24%, transparent);
  background: var(--primary-soft); color: var(--primary-text);
  font-size: 11px; font-weight: 700; white-space: nowrap;
}
.draft-tag {
  display: inline-flex; align-items: center; height: 20px; padding: 0 7px;
  border-radius: 999px; border: 1px solid color-mix(in srgb, var(--primary) 22%, transparent);
  background: var(--primary-soft); color: var(--primary-text);
  font-size: 10.5px; font-weight: 700; white-space: nowrap;
}
.card .draft-tag { flex: none; }
.save-diff {
  margin-top: 10px; max-height: 340px; overflow: auto;
  border: 1px solid var(--line); border-radius: 10px; background: var(--surface);
}
.save-diff-title {
  padding: 8px 10px; border-bottom: 1px solid var(--line);
  background: var(--surface2); font-size: 11.5px; font-weight: 800;
}
.save-diff .tbl { font-size: 11.5px; min-width: 520px; }
.save-diff .tbl th, .save-diff .tbl td {
  padding: 7px 8px; vertical-align: top; border-bottom: 1px solid var(--line2);
}
.save-diff .tbl th { position: static; background: var(--surface2); }
.save-diff .old { color: var(--muted); }
.save-diff .new { color: var(--primary-text); font-weight: 700; }
.save-diff .what { font-weight: 650; }
.save-diff .sub-line { display: block; margin-top: 2px; color: var(--muted); font-size: 10.5px; }
.savebar .grow { flex: 1; }
.savebar .hint { color: var(--muted); font-size: 11.5px; }
.journal-bottom {
  position: sticky; bottom: 0; z-index: 5; margin-top: 12px;
  display: flex; flex-direction: column; gap: 8px; pointer-events: none;
}
.journal-bottom > * { pointer-events: auto; }
.journal-bottom .savebar { position: static; margin-top: 0; }
.jstatus {
  display: flex; align-items: center; gap: 8px; min-height: 38px; padding: 8px 12px;
  border: 1px solid var(--line); border-radius: 12px; background: var(--surface);
  color: var(--text); font-size: 12px; line-height: 1.35; box-shadow: var(--shadow);
  min-width: 0; flex-wrap: wrap;
}
.jstatus-label {
  display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: 999px;
  background: var(--primary-soft); color: var(--primary-text);
  font-size: 10px; font-weight: 750; text-transform: uppercase; letter-spacing: .04em;
  white-space: nowrap;
}
.jstatus-date { font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
.jstatus-person { font-weight: 650; overflow-wrap: anywhere; }
.jstatus-sep { color: var(--muted); }
.jstatus-hint { color: var(--muted); }

/* Popover */
.pop {
  position: fixed; z-index: 40; width: 318px; max-width: calc(100vw - 24px);
  max-height: calc(100vh - 24px); overflow: auto;
  background: var(--surface); color: var(--text);
  border: 1px solid var(--line); border-radius: 15px; box-shadow: var(--shadow-lg); padding: 13px;
  animation: slideUp .12s ease; pointer-events: auto;
}
.pop h4 { margin: 0; font-size: 13px; letter-spacing: -.2px; }
.pop .sub { color: var(--muted); font-size: 11px; margin: 2px 0 10px; }
.pop .mark-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 6px; }
.pop .mark-grid.sym { grid-template-columns: repeat(3, 1fr); margin-top: 6px; }
.mk {
  height: 38px; border-radius: 9px; border: 1px solid var(--line); background: var(--surface2);
  font-weight: 700; font-size: 13px; color: var(--text); display: grid; place-items: center;
}
.mk:hover { border-color: var(--primary); background: var(--primary-soft); color: var(--primary-text); }
.mk.sym { font-size: 11px; font-weight: 650; }
.mk.danger { color: var(--danger); }
.pop .row { display: flex; gap: 8px; align-items: center; margin-top: 10px; }
.pop .row label { font-size: 11px; color: var(--muted); width: 44px; flex: none; }
.pop .row .inp, .pop .row .select { flex: 1; height: 31px; font-size: 11.5px; }
.pop .mark-mode { display: flex; gap: 4px; padding: 3px; margin-bottom: 8px; border-radius: 9px; background: var(--surface2); }
.pop .mark-mode button { flex: 1; height: 27px; padding: 0; border: 0; border-radius: 7px; background: transparent; color: var(--muted); font: inherit; font-size: 11px; font-weight: 650; }
.pop .mark-mode button.active { background: var(--surface); color: var(--primary-text); box-shadow: var(--shadow); }
.pop .frac-pick { display: flex; flex: 1; align-items: center; gap: 5px; min-width: 0; }
.pop .frac-pick .select { flex: none; width: 62px; height: 31px; font-size: 11.5px; }
.pop .frac-pick .btn { flex: none; height: 31px; padding: 0 9px; }
.pop .frac-slash { color: var(--muted); font-weight: 700; }
.pop .foot { display: flex; gap: 8px; margin-top: 11px; }
.pop .foot .btn { flex: 1; height: 32px; }

/* Modal / drawer */
.modal-back { position: fixed; inset: 0; z-index: 45; background: rgba(10, 12, 22, .5); backdrop-filter: blur(3px); display: grid; place-items: center; padding: 20px; pointer-events: auto; }
.modal {
  position: fixed; inset: 0; margin: auto; z-index: 46; height: fit-content; pointer-events: auto;
  width: min(calc(600px / var(--ui-zoom, 1)), calc(94vw / var(--ui-zoom, 1)));
  max-height: calc(88vh / var(--ui-zoom, 1));
  overflow: auto; background: var(--surface); color: var(--text);
  border: 1px solid var(--line); border-radius: 17px; box-shadow: var(--shadow-lg); padding: 20px;
  zoom: var(--ui-zoom, 1);
  animation: modalIn .16s ease;
}
@keyframes modalIn {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: none; }
}
.modal h3 { margin: 0 0 4px; font-size: 17px; letter-spacing: -.3px; }
.modal p.sub { margin: 0 0 14px; color: var(--muted); font-size: 12px; }
.modal.modal-wide {
  width: min(calc(880px / var(--ui-zoom, 1)), calc(94vw / var(--ui-zoom, 1)));
}
.bulk-plan-grid { display: grid; grid-template-columns: minmax(0, 1fr) 250px; gap: 14px; align-items: start; margin-top: 2px; }
.bulk-plan-editor .field { margin-top: 0; }
.bulk-plan-editor .sub { margin: 8px 0 0; }
.bulk-dates-title { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: var(--muted); margin: 0 0 6px; font-weight: 700; }
.bulk-line-hint { min-height: 30px; padding: 7px 9px; border-radius: 8px; background: var(--primary-soft); color: var(--primary-text); font-size: 11.5px; line-height: 1.35; margin-bottom: 7px; }
.bulk-dates { border: 1px solid var(--line); border-radius: 9px; background: var(--surface2); overflow: auto; max-height: 270px; }
.bulk-date-row { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; align-items: center; gap: 7px; padding: 5px 8px; border-bottom: 1px solid var(--line2); font-size: 11.5px; line-height: 1.3; }
.bulk-date-row:last-child { border-bottom: 0; }
.bulk-date-row .n { color: var(--muted); text-align: right; font-variant-numeric: tabular-nums; }
.bulk-date-row .d { white-space: nowrap; }
.bulk-date-row .w { color: var(--muted); font-size: 10.5px; margin-left: 3px; }
.bulk-date-row .num { color: var(--muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
.bulk-date-row.active { background: var(--primary-soft); }
.bulk-date-row.active .n, .bulk-date-row.active .d, .bulk-date-row.active .num, .bulk-date-row.active .w { color: var(--primary-text); }
.bulk-date-row.active .d { font-weight: 700; }
.bulk-dates-empty { padding: 12px 10px; color: var(--muted); font-size: 11.5px; line-height: 1.4; }
.drawer-copy-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.drawer-copy-row .muted { font-size: 11px; }
.copy-fields { display: flex; gap: 8px 16px; flex-wrap: wrap; margin: 12px 0; }
.copy-check { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; color: var(--text); cursor: pointer; }
.copy-check input { width: 15px; height: 15px; accent-color: var(--primary); }
.copy-preview { border: 1px solid var(--line); border-radius: 11px; background: var(--surface2); padding: 11px 12px; }
.copy-preview-head { font-size: 11px; color: var(--muted); margin-bottom: 8px; }
.copy-preview-row { display: grid; grid-template-columns: 118px minmax(0, 1fr); gap: 10px; padding: 5px 0; border-top: 1px solid var(--line2); font-size: 12px; line-height: 1.4; }
.copy-preview-row:first-of-type { border-top: 0; padding-top: 0; }
.copy-preview-row b { color: var(--muted); font-weight: 600; }
.copy-preview-row span { overflow-wrap: anywhere; }
.copy-preview-empty { color: var(--muted); font-size: 12px; padding: 6px 0; }
.copy-loading { display: flex; align-items: center; gap: 9px; padding: 10px 0 2px; color: var(--muted); font-size: 13px; }
.modal.modal-card {
  width: calc(100vw / var(--ui-zoom, 1) - 40px);
  max-height: calc(100vh / var(--ui-zoom, 1) - 40px);
  padding: 30px 34px;
}
.modal.modal-card h3 { font-size: 22px; margin-bottom: 6px; }
.modal.modal-card p.sub { font-size: 14px; margin-bottom: 20px; }
.modal-card .modal-tabs { margin-bottom: 20px; }
.modal-card .modal-tabs .btn { height: 36px; padding: 0 16px; font-size: 13.5px; }
.modal-card .card-grid { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 12px 24px; font-size: 14.5px; line-height: 1.55; }
.modal-card .card-grid > .muted { color: var(--muted); }
.modal-card .empty { padding: 28px 10px; }
.emp-card { padding: 22px 24px; }
.emp-card .card-grid { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 12px 24px; font-size: 14px; line-height: 1.55; }
.emp-card .card-grid > .muted { color: var(--muted); }
.emp-card .empty { padding: 28px 10px; }
.modal .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
.modal .field { margin-top: 12px; }
.modal .field label { display: block; font-size: 11.5px; color: var(--muted); margin-bottom: 5px; }
.modal .field .inp, .modal .field textarea { width: 100%; }
.modal-tabs { display: flex; gap: 6px; margin: 4px 0 14px; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
.perf-matrix-wrap { overflow: auto; margin-top: 6px; border: 1px solid var(--line); border-radius: 10px; max-height: 56vh; }
.perf-matrix-full { max-height: calc(100vh - 250px); min-height: 240px; }
.perf-matrix-full .perf-subject { min-width: 220px; max-width: 320px; }
.perf-matrix-full .perf-cell { min-width: 48px; }
.perf-matrix { border-collapse: separate; border-spacing: 0; width: 100%; font-size: 12px; }
.perf-matrix th, .perf-matrix td { padding: 6px 8px; border-bottom: 1px solid var(--line); text-align: center; white-space: nowrap; }
.perf-matrix thead th { position: sticky; top: 0; z-index: 2; background: var(--surface2); font-weight: 650; color: var(--muted); }
.perf-matrix .perf-subject { position: sticky; left: 0; z-index: 1; min-width: 170px; max-width: 230px; text-align: left; white-space: normal; background: var(--surface); vertical-align: top; }
.perf-matrix thead .perf-subject { z-index: 3; background: var(--surface2); }
.perf-matrix tbody .perf-subject b { display: block; font-size: 12.5px; font-weight: 700; }
.perf-matrix tbody .perf-subject .muted { display: block; font-size: 10.5px; line-height: 1.3; }
.perf-matrix tbody .perf-subject .perf-avg { display: inline-flex; align-items: center; gap: 4px; margin-top: 4px; padding: 2px 6px; border-radius: 6px; background: var(--surface2); color: var(--muted); font-size: 10.5px; font-weight: 500; line-height: 1.35; }
.perf-matrix tbody .perf-subject .perf-avg .v { display: inline; color: var(--text); font-size: 11px; font-weight: 700; }
.perf-matrix tbody tr:last-child th, .perf-matrix tbody tr:last-child td { border-bottom: 0; }
.perf-cell { min-width: 44px; }
.perf-cell-marks { display: flex; align-items: center; justify-content: center; gap: 2px; }
.perf-matrix .chip { min-width: 22px; height: 22px; padding: 0 4px; border-radius: 7px; font-size: 11px; }

.drawer-back { position: fixed; inset: 0; z-index: 42; background: rgba(10, 12, 22, .32); pointer-events: auto; }
.drawer {
  position: fixed; top: 0; right: 0; bottom: auto; z-index: 43;
  width: min(calc(440px / var(--ui-zoom, 1)), calc(92vw / var(--ui-zoom, 1)));
  height: 100%;
  background: var(--surface); color: var(--text); border-left: 1px solid var(--line);
  box-shadow: -20px 0 50px rgba(10, 12, 22, .18); display: flex; flex-direction: column;
  zoom: var(--ui-zoom, 1);
  animation: drawerIn .18s ease; pointer-events: auto;
}
@keyframes drawerIn {
  from { transform: translateX(24px); opacity: .6 }
  to { transform: none; opacity: 1 }
}
.drawer header { display: flex; align-items: center; gap: 10px; padding: 16px 18px; border-bottom: 1px solid var(--line); }
.drawer header h3 { margin: 0; font-size: 15px; letter-spacing: -.2px; }
.drawer header .sub { color: var(--muted); font-size: 11px; }
.drawer .body { padding: 16px 18px; overflow: auto; display: flex; flex-direction: column; gap: 13px; }
.drawer .foot { margin-top: auto; padding: 14px 18px; border-top: 1px solid var(--line); display: flex; gap: 8px; }
.drawer .field label { display: block; font-size: 11px; color: var(--muted); margin-bottom: 5px; }
.drawer .field .inp, .drawer .field textarea, .drawer .field .select { width: 100%; }
.drawer textarea { min-height: 74px; }
.split { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }

/* Table (plan / finals) */
.tbl-wrap { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); overflow: auto; box-shadow: var(--shadow); }
.tbl { width: 100%; border-collapse: separate; border-spacing: 0; }
.tbl th { position: sticky; top: 0; background: var(--surface2); z-index: 2; text-align: left; font-size: 10.5px; color: var(--muted); font-weight: 700; padding: 10px 12px; border-bottom: 1px solid var(--line); white-space: nowrap; }
.tbl td { padding: 9px 12px; border-bottom: 1px solid var(--line2); vertical-align: top; font-size: 12.5px; }
.tbl tbody tr:hover td { background: var(--hover); }
.tbl .num { color: var(--muted); font-size: 11px; width: 34px; }
.tbl .date { white-space: nowrap; font-weight: 600; }
.tbl .topic { max-width: 420px; }
.tbl .topic .t { font-weight: 550; }
.tbl .topic .hw { color: var(--muted); font-size: 11.5px; margin-top: 2px; }
.tbl .edit-row { cursor: pointer; }
.tbl .edit-row:hover .t { color: var(--primary-text); }
.month-row td { background: var(--surface2); font-weight: 750; font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .06em; padding: 7px 12px !important; }
.empty { padding: 40px 20px; text-align: center; color: var(--muted); }
.empty .big { font-size: 30px; margin-bottom: 6px; opacity: .7; }

/* Login */
.auth { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 420px; text-align: center; gap: 8px; }
.auth .logo { width: 62px; height: 62px; border-radius: 20px; display: grid; place-items: center; font-weight: 800; font-size: 20px; color: #fff; background: #4c7fd9; box-shadow: 0 14px 34px rgba(76,127,217,.3); margin-bottom: 8px; }
.auth h2 { margin: 0; font-size: 22px; letter-spacing: -.5px; }
.auth p { margin: 0; color: var(--muted); max-width: 420px; font-size: 12.5px; }
.auth .actions { display: flex; gap: 8px; margin-top: 10px; }
.auth .steps { display: grid; gap: 6px; text-align: left; margin-top: 14px; color: var(--muted); font-size: 12px; }
.auth .steps b { color: var(--text); }

/* Toast */
.toasts { position: fixed; right: 22px; bottom: 86px; z-index: 60; display: flex; flex-direction: column; gap: 8px; pointer-events: none; }
.toast {
  pointer-events: auto; min-width: 240px; max-width: 380px; background: var(--text); color: var(--surface);
  padding: 11px 14px; border-radius: 11px; font-size: 12.5px; box-shadow: var(--shadow-lg);
  display: flex; gap: 9px; align-items: flex-start; animation: slideUp .16s ease;
}
.toast.err { background: var(--danger); color: #fff; }
.toast.ok { background: #0f9d6b; color: #fff; }
.toast .ic { flex: none; margin-top: 1px; }

/* Skeleton */
.skel { background: linear-gradient(90deg, var(--line2) 0%, var(--hover) 40%, var(--line2) 80%); background-size: 800px 100%; animation: shimmer 1.3s infinite linear; border-radius: 8px; }

/* Misc */
.muted { color: var(--muted); }
.grow { flex: 1; }
.hr { height: 1px; background: var(--line); margin: 16px 0; }
.kbd { font: 10.5px ui-monospace, SFMono-Regular, Menlo, monospace; background: var(--surface2); border: 1px solid var(--line); border-bottom-width: 2px; border-radius: 5px; padding: 1px 5px; color: var(--muted); }
.settings-tabs { display: flex; gap: 4px; margin: -4px 0 16px; border-bottom: 1px solid var(--line); }
.settings-tab {
  border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--muted);
  padding: 9px 12px; font-size: 13px; font-weight: 600; border-radius: 8px 8px 0 0;
}
.settings-tab:hover { background: var(--hover); color: var(--text); }
.settings-tab.active { color: var(--primary-text); border-bottom-color: var(--primary); background: var(--primary-soft); }
.settings-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; align-items: start; }
.panel { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 16px; box-shadow: var(--shadow); }
.panel h3 { margin: 0 0 3px; font-size: 13.5px; }
.panel p.sub { margin: 0 0 12px; color: var(--muted); font-size: 11.5px; }
.switch { display: flex; align-items: center; gap: 10px; padding: 9px 0; border-bottom: 1px solid var(--line2); }
.switch:last-child { border-bottom: 0; }
.switch .txt { flex: 1; }
.switch .txt b { display: block; font-size: 12.5px; }
.switch .txt span { color: var(--muted); font-size: 11px; }
.toggle { width: 38px; height: 22px; border-radius: 999px; border: 0; background: var(--line); position: relative; transition: background .15s; flex: none; }
.toggle::after { content: ""; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.2); transition: transform .15s; }
.toggle.on { background: var(--primary); }
.toggle.on::after { transform: translateX(16px); }
.pill { display: inline-flex; align-items: center; flex: none; gap: 4px; padding: 2px 7px; border-radius: 999px; background: var(--surface2); border: 1px solid var(--line); font-size: 10.5px; color: var(--muted); white-space: nowrap; }
.scale-value {
  display: inline-flex; align-items: center; justify-content: center; gap: 0;
  min-width: 74px; height: 29px; padding: 0 8px; border-radius: 8px;
  border: 1px solid var(--line); background: var(--surface);
  font-size: 13px; font-weight: 700; font-variant-numeric: tabular-nums;
  cursor: text; line-height: 1; box-shadow: inset 0 1px 2px rgba(16, 24, 40, .04);
  transition: border-color .15s ease, box-shadow .15s ease;
}
.scale-value:focus-within {
  border-color: var(--primary);
  box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--primary) 16%, transparent);
}
.scale-value input {
  width: 3.2ch; height: 100%; padding: 0; border: 0; outline: 0; background: transparent;
  color: var(--text); font: inherit; font-variant-numeric: tabular-nums;
  text-align: right; line-height: normal;
}
@supports (field-sizing: content) {
  .scale-value input { width: auto; min-width: 2ch; field-sizing: content; }
}
.scale-value span {
  display: flex; align-items: center; height: 100%;
  color: var(--muted); font-size: 13px; font-weight: 600; line-height: 1; opacity: .62;
}
.pill.ok { color: var(--success); background: var(--success-soft); border-color: transparent; }
.pill.warn { color: var(--warning); background: var(--warning-soft); border-color: transparent; }
.pill.status-server { color: var(--success); background: var(--success-soft); border-color: transparent; }
.pill.status-local { color: var(--primary-text); background: var(--primary-soft); border-color: transparent; }
.pill.status-class { color: var(--warning); background: var(--warning-soft); border-color: transparent; }
.audit { font: 10.5px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; max-height: 300px; overflow: auto; background: var(--surface2); border: 1px solid var(--line); border-radius: 10px; padding: 9px; }
.audit .e { padding: 3px 0; border-bottom: 1px dashed var(--line2); }
.audit .e b { color: var(--primary-text); }
.progress { height: 4px; background: var(--line); border-radius: 99px; overflow: hidden; margin-top: 8px; }
.progress i { display: block; height: 100%; background: linear-gradient(90deg, var(--primary), var(--primary2)); transition: width .2s; }

@media (max-width: 900px) {
  .app { grid-template-columns: minmax(0, 1fr); grid-template-rows: 62px auto minmax(0, 1fr); }
  .sidebar {
    grid-row: 2; grid-column: 1; display: flex; flex-direction: row; align-items: center;
    overflow-x: auto; border-right: 0; border-bottom: 1px solid var(--line); padding: 7px 10px; gap: 4px;
  }
  .sidebar .nav-label, .sidebar .foot, .sidebar #class-list { display: none; }
  .nav-item { width: auto; white-space: nowrap; padding: 7px 10px; }
  .nav-item.active::before { display: none; }
  .main { grid-row: 3; grid-column: 1; padding: 16px; }
  .brand { min-width: 0; }
  .brand small { display: none; }
  .user .meta { display: none; }
  .settings-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 640px) {
  .overlay { padding: 0; }
  .app { border-radius: 0; height: 100%; }
  .topbar { padding: 0 10px; gap: 8px; }
  .brand b { font-size: 12.5px; }
  .brand .logo { width: 30px; height: 30px; font-size: 11px; }
}

/* Android WebView: edge-to-edge app shell, drawer navigation, compact controls. */
.app.mobile {
  --top-h: 56px;
  --journal-scale: 1;
  width: 100%;
  height: 100%;
  max-height: none; margin: 0;
  border: 0; border-radius: 0;
  animation: none;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: var(--top-h) minmax(0, 1fr);
}
.overlay.mobile { padding: 0; background: var(--bg); backdrop-filter: none; }
.app.mobile .topbar { padding: 0 8px; gap: 6px; }
.app.mobile .brand { min-width: 0; gap: 7px; }
.app.mobile .brand .logo { width: 30px; height: 30px; }
.app.mobile .brand-text { min-width: 0; overflow: hidden; }
.app.mobile .brand b {
  display: block; max-width: 148px; overflow: hidden; text-overflow: ellipsis;
  white-space: nowrap; font-size: 13px;
}
.app.mobile .brand small { display: none; }
.app.mobile .topbar .pill, .app.mobile .user { display: none; }
.app.mobile .topbar [data-act="theme"] { display: none; }
.app.mobile .icon-btn { width: 36px; height: 36px; }
.app.mobile .btn { height: 38px; padding: 0 14px; font-size: 13px; }
.app.mobile .btn.sm { height: 32px; padding: 0 11px; font-size: 12px; }
.app.mobile .scale-value { height: 32px; min-width: 80px; }
.app.mobile .inp, .app.mobile .select { height: 38px; font-size: 13px; }
.app.mobile .nav-item { font-size: 14px; padding: 11px 10px; }
.app.mobile .sidebar {
  grid-row: auto; grid-column: auto; position: fixed;
  top: var(--top-h); bottom: 0; left: 0; width: min(286px, 86%);
  z-index: 46; transform: translateX(-104%);
  flex-direction: column; align-items: stretch; overflow-y: auto; overflow-x: hidden;
  border-right: 1px solid var(--line); border-bottom: 0; padding: 14px 12px; gap: 4px;
  transition: transform .18s cubic-bezier(.2,.8,.3,1);
  box-shadow: 14px 0 40px rgba(8, 10, 24, .22);
}
.app.mobile.nav-open .sidebar { transform: none; }
.app.mobile .sidebar .nav-label,
.app.mobile .sidebar .foot,
.app.mobile .sidebar #class-list { display: block; }
.app.mobile .nav-item { width: 100%; white-space: normal; padding: 11px 10px; }
.app.mobile .nav-item.active::before { display: block; }
.app.mobile .nav-backdrop { top: var(--top-h); }
.app.mobile.nav-open .nav-backdrop { display: block; }
.app.mobile .main { grid-row: 2; grid-column: 1; padding: 12px 12px 20px; }
.app.mobile .page-head { gap: 8px; margin-bottom: 12px; }
.app.mobile .page-head h2 { font-size: 17px; }
.app.mobile .page-head p { font-size: 12.5px; }
.app.mobile .jgrid thead th .d { font-size: 13px; }
.app.mobile .jgrid thead th .w { font-size: 10.5px; }
.app.mobile .stud-cell .nm { font-size: 13px; }
.app.mobile .stat-cell { font-size: 12px; }
.app.mobile .head-actions {
  width: 100%; gap: 5px; overflow-x: auto; flex-wrap: nowrap;
  padding-bottom: 2px; scrollbar-width: none;
}
.app.mobile .head-actions::-webkit-scrollbar { display: none; }
.app.mobile .head-actions .btn, .app.mobile .head-actions .select { flex: none; }
.app.mobile .head-actions .btn { padding: 0 10px; }
.app.mobile .grid-toolbar { gap: 6px; margin-bottom: 8px; }
.app.mobile .grid-toolbar .inp { width: 100% !important; }
.app.mobile .legend { display: none; }
.app.mobile .grid-wrap { max-height: calc(100vh - 294px); border-radius: 12px; }
.app.mobile .journal-bottom { gap: 6px; margin-top: 8px; }
.app.mobile .jstatus { min-height: 34px; padding: 7px 9px; font-size: 11.5px; border-radius: 10px; gap: 6px; }
.app.mobile .jgrid th.col-student, .app.mobile .jgrid td.col-student {
  min-width: calc(150px * var(--journal-scale, 1));
  max-width: calc(150px * var(--journal-scale, 1));
  padding: 0 8px;
}
.app.mobile .jgrid th.final-col, .app.mobile .jgrid td.final-col {
  min-width: calc(54px * var(--journal-scale, 1));
  width: calc(54px * var(--journal-scale, 1));
}
.app.mobile .jgrid thead th { height: calc(44px * var(--journal-scale, 1)); }
.app.mobile .jgrid thead th.lesson { min-width: calc(44px * var(--journal-scale, 1)); }
.app.mobile .jgrid td, .app.mobile .cell { height: calc(40px * var(--journal-scale, 1)); }
.app.mobile .cell .plus { display: none; }
.app.mobile .chip {
  min-width: calc(26px * var(--journal-scale, 1));
  height: calc(26px * var(--journal-scale, 1));
  font-size: calc(11.5px * var(--journal-scale, 1));
}
.app.mobile .jgrid thead th .d { font-size: calc(13px * var(--journal-scale, 1)); }
.app.mobile .jgrid thead th .w { font-size: calc(10.5px * var(--journal-scale, 1)); }
.app.mobile .stud-cell .nm { font-size: calc(13px * var(--journal-scale, 1)); }
.app.mobile .jgrid .stat-cell { font-size: calc(12px * var(--journal-scale, 1)); }
.app.mobile .cards { grid-template-columns: repeat(auto-fill, minmax(155px, 1fr)); gap: 8px; }
.app.mobile .stat-row { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.app.mobile .settings-grid { grid-template-columns: minmax(0, 1fr); }
.app.mobile .settings-tabs { overflow-x: auto; flex-wrap: nowrap; scrollbar-width: none; }
.app.mobile .settings-tabs::-webkit-scrollbar { display: none; }
.app.mobile .settings-tab { flex: none; }
.app.mobile .switch { flex-wrap: wrap; gap: 6px 10px; }
.app.mobile .switch .txt { flex: 1 1 150px; }
.app.mobile .hero { padding: 14px; }
.app.mobile .hero h1 { font-size: 19px; }
.app.mobile .tbl th, .app.mobile .tbl td { padding: 8px 9px; }
.app.mobile .emp-card { padding: 14px; }
.app.mobile .emp-card .card-grid { grid-template-columns: 124px minmax(0, 1fr); gap: 8px 12px; font-size: 13px; }
@media (max-width: 700px) {
  .bulk-plan-grid { grid-template-columns: 1fr; gap: 10px; }
  .bulk-dates { max-height: 150px; }
  .copy-preview-row { grid-template-columns: 96px minmax(0, 1fr); gap: 7px; font-size: 11.5px; }
  .app-mobile .modal { width: calc(100vw / var(--ui-zoom, 1)); max-height: calc(100vh / var(--ui-zoom, 1)); border-radius: 0; padding: 16px; }
  .app-mobile .drawer { width: calc(100vw / var(--ui-zoom, 1)); }
  .app-mobile .modal .actions { flex-wrap: wrap; }
  .app-mobile .modal-card .card-grid { grid-template-columns: 124px minmax(0, 1fr); gap: 8px 12px; font-size: 13px; }
  .emp-card { padding: 14px; }
  .emp-card .card-grid { grid-template-columns: 124px minmax(0, 1fr); gap: 8px 12px; font-size: 13px; }
}
.app-mobile .toasts { right: 10px; left: 10px; bottom: 76px; }
.app-mobile .toast { min-width: 0; max-width: none; }
.app.mobile .card { padding: 12px; }
.app.mobile .card .cls { font-size: 17px; }
.app.mobile .card .subj { font-size: 12.5px; min-width: 0; }
.app.mobile .card .top { gap: 4px 8px; }
.app.mobile .card .top .pill { font-size: 10px; padding: 1px 6px; }
.app.mobile .card-meta { gap: 4px; }
.app.mobile .card .topic { min-height: 0; }

@media (min-width: 700px) {
  .app.mobile .main { padding: 16px 20px 22px; }
  .app.mobile .page-head h2 { font-size: 21px; }
  .app.mobile .head-actions { width: auto; overflow: visible; flex-wrap: wrap; }
  .app.mobile .cards { grid-template-columns: repeat(auto-fill, minmax(235px, 1fr)); }
  .app.mobile .stat-row { grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); }
  .app.mobile .settings-grid { grid-template-columns: 1fr 1fr; }
  .app.mobile .jgrid th.col-student, .app.mobile .jgrid td.col-student {
    min-width: calc(190px * var(--journal-scale, 1));
    max-width: calc(190px * var(--journal-scale, 1));
  }
  .app.mobile .jgrid thead th.lesson { min-width: calc(50px * var(--journal-scale, 1)); }
  .app.mobile .jgrid td, .app.mobile .cell { height: calc(44px * var(--journal-scale, 1)); }
  .app.mobile .chip {
    min-width: calc(28px * var(--journal-scale, 1));
    height: calc(28px * var(--journal-scale, 1));
    font-size: calc(12.5px * var(--journal-scale, 1));
  }
  .app.mobile .grid-wrap { max-height: calc(100vh - 274px); }
}

/* Journal view fills the available height instead of relying on hardcoded
   100vh offsets; the table stretches and scrolls inside the remaining space. */
.main.journal-mode {
  display: flex; flex-direction: column; overflow: hidden; min-height: 0;
}
.main.journal-mode > .page-head,
.main.journal-mode > .grid-toolbar,
.main.journal-mode > .pill { flex: none; }
.main.journal-mode .grid-wrap {
  flex: 1 1 auto; min-height: 0; max-height: none; height: auto;
}
.main.journal-mode .jgrid { height: 100%; }
.main.journal-mode .journal-bottom {
  flex: none; position: static; margin-top: 10px;
}
.app .main.journal-mode .grid-wrap { max-height: none; }

/* Journal-only: hide the app chrome and leave the mark grid on screen. */
.app.journal-only {
  width: 100%;
  height: 100%;
  max-height: none; border: 0; border-radius: 0;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
}

.overlay.journal-only { padding: 0; }
.app.journal-only .topbar,
.app.journal-only .sidebar,
.app.journal-only .nav-backdrop,
.app.journal-only .page-head,
.app.journal-only .grid-toolbar,
.app.journal-only .main > .pill { display: none; }
.app.journal-only .main {
  grid-row: 1; grid-column: 1; padding: 0; overflow: hidden;
  display: flex; flex-direction: column;
}
.app.journal-only .grid-wrap {
  flex: 1 1 auto; min-height: 0; max-height: none !important; height: auto;
  border: 0; border-radius: 0;
}
.app.journal-only .journal-bottom {
  flex: none; position: static; margin: 0; padding: 6px 8px 8px;
  background: var(--bg); z-index: 55;
}
.app.journal-only .journal-bottom .savebar { position: static !important; margin: 0; }
.journal-exit {
  display: none; position: fixed; right: 12px; top: 12px; z-index: 35;
  align-items: center; gap: 6px; height: 34px; padding: 0 12px;
  border: 1px solid var(--line); border-radius: 999px;
  background: var(--surface); color: var(--text);
  box-shadow: var(--shadow-lg); font-size: 12px; font-weight: 650;
}
.app.journal-only .journal-exit { display: inline-flex; }

/* Android WebView drops sticky table cells while scrolling. Keep the student
   names in a fixed left pane and dates in a fixed top pane beside one 2D
   scroller for the marks table. A single scroller gives native diagonal
   panning; scroll-driven animations move the names and date header in sync
   with the compositor, with a JS transform fallback for older WebViews. */
.app.mobile .grid-wrap.jgrid-split {
  --student-col-w: calc(150px * var(--journal-scale, 1));
  --journal-row-h: calc(40px * var(--journal-scale, 1));
  --journal-scroll-x: 0px;
  --journal-scroll-y: 0px;
  timeline-scope: --journal-scroll-x, --journal-scroll-y;
  display: flex; flex-direction: column; overflow: hidden; padding: 0;
  background: var(--surface);
}
.main.journal-mode .grid-wrap.jgrid-split .jgrid,
.app.journal-only .grid-wrap.jgrid-split .jgrid { height: auto; }
.jgrid-split-head {
  flex: none; display: flex; align-items: stretch; min-width: 0;
  overflow: hidden; background: var(--surface2); position: relative; z-index: 3;
}
.jgrid-split-head .jgrid { border-spacing: 0; }
.jgrid-split-head .jgrid-head-left {
  flex: 0 0 var(--student-col-w); width: var(--student-col-w);
  table-layout: fixed; min-width: 0;
}
.jgrid-split-head .jgrid-head-right { flex: 1 1 auto; min-width: 0; overflow: hidden; }
.jgrid-head-right .jgrid { width: max-content; min-width: 100%; will-change: transform; }
.app.mobile .jgrid-split-head thead th {
  position: static; top: auto; height: calc(44px * var(--journal-scale, 1));
  border-bottom: 1px solid var(--line);
}
.jgrid-split-body {
  flex: 1 1 auto; min-height: 0; display: flex; align-items: stretch;
  width: 100%; min-width: 0; overflow: hidden;
}
.jgrid-names-clip {
  flex: 0 0 var(--student-col-w); width: var(--student-col-w);
  overflow: hidden; background: var(--surface); position: relative; z-index: 2;
}
.jgrid-names-clip .jgrid-left {
  width: 100%; table-layout: fixed; min-width: 0; height: auto;
  will-change: transform;
}
.jgrid-scroll {
  flex: 1 1 auto; min-width: 0; min-height: 0; overflow: auto;
  overscroll-behavior: contain; scrollbar-width: none;
  -webkit-overflow-scrolling: touch; touch-action: pan-x pan-y;
  scroll-timeline: --journal-scroll-x inline, --journal-scroll-y block;
}
.jgrid-scroll::-webkit-scrollbar { width: 0; height: 0; display: none; }
.jgrid-scroll .jgrid-right { width: max-content; min-width: 100%; height: auto; }
@supports (animation-timeline: scroll()) and (timeline-scope: --journal-scroll-x) {
  .app.mobile .jgrid-split #jgrid-head-table {
    animation: journal-head-x linear both;
    animation-timeline: --journal-scroll-x;
  }
  .app.mobile .jgrid-split #jgrid-left {
    animation: journal-names-y linear both;
    animation-timeline: --journal-scroll-y;
  }
}
@keyframes journal-head-x {
  from { transform: translate3d(0, 0, 0); }
  to { transform: translate3d(calc(-1 * var(--journal-scroll-x, 0px)), 0, 0); }
}
@keyframes journal-names-y {
  from { transform: translate3d(0, 0, 0); }
  to { transform: translate3d(0, calc(-1 * var(--journal-scroll-y, 0px)), 0); }
}
.app.mobile .jgrid-split .jgrid th.col-student,
.app.mobile .jgrid-split .jgrid td.col-student {
  position: static; left: auto; z-index: auto; transform: none;
  min-width: 0; max-width: none; width: 100%; padding: 0 8px;
  background: var(--surface); border-right: 1px solid var(--line); overflow: hidden;
}
.app.mobile .jgrid-split-head th.col-student { background: var(--surface2); }
.app.mobile .jgrid-split .stud-cell { min-width: 0; overflow: hidden; }
.app.mobile .jgrid-split .stud-cell .nm { flex: 1 1 auto; min-width: 0; }
.app.mobile .jgrid-split .jgrid-left tbody tr:not(.jgroup-row) td,
.app.mobile .jgrid-split .jgrid-right tbody tr:not(.jgroup-row) td {
  height: var(--journal-row-h); border-bottom: 0;
}
.app.mobile .jgrid-split .jgrid-left tbody tr:not(.jgroup-row) td { box-shadow: inset 0 -1px 0 var(--line); }
.app.mobile .jgrid-split .jgrid-right .cell { border-bottom: 1px solid var(--line); }
#jgrid-head-table, #jgrid-right { table-layout: fixed; }
.app.mobile #jgrid-head-table th:nth-child(1), .app.mobile #jgrid-head-table th:nth-child(2), .app.mobile #jgrid-head-table th:nth-child(3),
.app.mobile #jgrid-right tbody tr:not(.jgroup-row) td:nth-child(1),
.app.mobile #jgrid-right tbody tr:not(.jgroup-row) td:nth-child(2),
.app.mobile #jgrid-right tbody tr:not(.jgroup-row) td:nth-child(3) {
  width: 44px; min-width: 44px; max-width: 44px;
}
.app.mobile #jgrid-head-table th.lesson,
.app.mobile #jgrid-right tbody tr:not(.jgroup-row) td.mark-col {
  width: calc(44px * var(--journal-scale, 1));
  min-width: calc(44px * var(--journal-scale, 1));
  max-width: calc(44px * var(--journal-scale, 1));
}
.app.mobile #jgrid-head-table th.final-col,
.app.mobile #jgrid-right tbody tr:not(.jgroup-row) td.final-col {
  width: calc(54px * var(--journal-scale, 1));
  min-width: calc(54px * var(--journal-scale, 1));
  max-width: calc(54px * var(--journal-scale, 1));
}
@media (min-width: 700px) {
  .app.mobile #jgrid-head-table th.lesson,
  .app.mobile #jgrid-right tbody tr:not(.jgroup-row) td.mark-col {
    width: calc(50px * var(--journal-scale, 1));
    min-width: calc(50px * var(--journal-scale, 1));
    max-width: calc(50px * var(--journal-scale, 1));
  }
}
.app.mobile .jgrid-split .jgrid tbody tr.jgroup-row td { height: 30px; }
.app.mobile .jgrid-split .jgrid-left tbody tr.jgroup-row td {
  overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
  border-right: 1px solid var(--line);
}
.app.mobile .jgrid-split .jgrid-right tbody tr.jgroup-row td { border-right: 0; }
@media (min-width: 700px) {
  .app.mobile .grid-wrap.jgrid-split {
    --student-col-w: calc(190px * var(--journal-scale, 1));
    --journal-row-h: calc(44px * var(--journal-scale, 1));
  }
}

@media (orientation: landscape) and (max-height: 560px) {
  .app.mobile { --top-h: 46px; }
  .app.mobile .main { padding: 6px 10px 12px; }
  .app.mobile .page-head { margin-bottom: 8px; }
  .app.mobile .page-head h2 { font-size: 17px; }
  .app.mobile .grid-toolbar { margin-bottom: 6px; }
  .app.mobile .grid-wrap { max-height: calc(100vh - 214px); }
  .app.mobile .cards { grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
}
`;

  /* ------------------------------------------------------------------ */
  /* Каркас                                                             */
  /* ------------------------------------------------------------------ */

  let shadow = null;
  let host = null;
  let mainEl = null;
  let popLayer = null;
  let modalLayer = null;
  let toastLayer = null;

  function themeValue() {
    if (state.settings.theme === "auto") {
      return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }
    return state.settings.theme;
  }

  function mount() {
    host = document.createElement("div");
    host.className = "esplus-host";
    host.style.cssText = "position:fixed;inset:0;z-index:2147483000;pointer-events:none;";
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `
      <style>${CSS}</style>
      <button class="fab" id="fab" title="Электронный журнал+ (Alt+E)" aria-label="Открыть Электронный журнал+">
        ${capSvg(38)}<i class="fab-dot"></i>
      </button>
      <div id="shell"></div>
    `;
    document.documentElement.appendChild(host);

    shadow.getElementById("fab").addEventListener("click", () => toggle(true));
    mainEl = shadow;
    renderShell();

    document.addEventListener("keydown", onGlobalKey, true);
    window.matchMedia?.("(prefers-color-scheme: dark)")?.addEventListener?.("change", () => {
      if (state.settings.theme === "auto") {
        const app = shadow?.querySelector(".app");
        if (app) app.dataset.theme = themeValue();
      }
    });

    window.addEventListener("beforeunload", (e) => {
      if (!hasUnsaved()) return;
      void saveDraftNow();
      e.preventDefault();
      e.returnValue = "";
    });
    window.addEventListener("pagehide", () => {
      if (hasUnsaved()) void flushDraftNow();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && hasUnsaved()) void flushDraftNow();
    });

    boot();
  }

  function renderShell() {
    const shell = shadow.getElementById("shell");
    const fab = shadow.getElementById("fab");
    shell.dataset.theme = themeValue();
    shell.classList.toggle("app-mobile", state.mobile);
    if (fab) {
      fab.style.display = state.open ? "none" : "grid";
      fab.classList.toggle("mobile", state.mobile);
    }
    if (!state.open) {
      shell.innerHTML = "";
      document.body.style.overflow = state.prevOverflow || "";
      return;
    }
    state.prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    shell.innerHTML = `
      <div class="overlay${state.fullscreen ? " fullscreen" : ""}${state.mobile ? " mobile" : ""}${state.journalOnly ? " journal-only" : ""}" id="overlay">
        <div class="app${state.fullscreen ? " fullscreen" : ""}${state.mobile ? " mobile" : ""}${state.journalOnly ? " journal-only" : ""}" data-theme="${themeValue()}" role="dialog" aria-modal="true" aria-label="Электронный журнал+">
          <header class="topbar" id="topbar"></header>
          <aside class="sidebar" id="sidebar"></aside>
          <div class="nav-backdrop" data-act="nav-close"></div>
          <main class="main" id="main"></main>
          <button type="button" class="journal-exit" data-act="journal-only" title="Выйти из режима «Расширить журнал»">${ic("collapse", 16)} Выйти</button>
        </div>
      </div>
    `;
    setUiScaleVars(shadow.querySelector(".app"));
    popLayer = null;
    modalLayer = null;
    toastLayer = null;
    shadow.querySelector("#overlay").addEventListener("mousedown", (e) => {
      if (e.target.id === "overlay") requestClose();
    });
    renderTopbar();
    renderSidebar();
    renderMain();
    renderLayers();
  }

  function renderLayers() {
    if (!state.open) return;
    const shell = shadow.getElementById("shell");
    ["#pop-root", "#modal-root", "#toast-root"].forEach((s) => shell.querySelector(s)?.remove());

    const pop = document.createElement("div");
    pop.id = "pop-root";
    const mod = document.createElement("div");
    mod.id = "modal-root";
    const toasts = document.createElement("div");
    toasts.id = "toast-root";
    toasts.className = "toasts";
    shell.append(pop, mod, toasts);
    popLayer = pop;
    modalLayer = mod;
    toastLayer = toasts;

    renderPopover();
    renderModal();
    renderToasts();
  }

  function toggle(next) {
    const nextOpen = next === undefined ? !state.open : !!next;
    if (state.open === nextOpen) return;
    state.open = nextOpen;
    if (!state.open) {
      state.popover = null;
      state.modal = null;
      state.drawer = null;
      state.hover = null;
      state.hoverKey = null;
      state.hotCol = null;
      state.fracPending = null;
      state.navOpen = false;
      state.journalOnly = false;
      if (state.loginPoll) {
        clearInterval(state.loginPoll);
        state.loginPoll = null;
      }
    }
    renderShell();
    if (state.open) boot();
  }

  async function requestClose() {
    if (!state.open || state.closing) return;
    if (!hasUnsaved()) {
      await flushDraftNow();
      toggle(false);
      return;
    }
    state.closing = true;
    const ok = await confirmDialog({
      title: "Закрыть журнал?",
      sub: "Есть несохранённые изменения. Они сохранены в черновик — при следующем открытии журнала их можно восстановить.",
      okLabel: "Закрыть",
      danger: false,
    });
    state.closing = false;
    if (!ok) return;
    await flushDraftNow();
    toggle(false);
  }

  function eventTarget(e) {
    return e?.composedPath?.()[0] || shadow?.activeElement || document.activeElement;
  }

  function isTypingTarget(e) {
    const t = eventTarget(e);
    if (!t || !t.tagName) return false;
    const tag = t.tagName.toLowerCase();
    return tag === "input" || tag === "textarea" || tag === "select" || !!t.isContentEditable;
  }

  function onGlobalKey(e) {
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === "e" || e.key === "E" || e.key === "у" || e.key === "У" || e.code === "KeyE")) {
      e.preventDefault();
      if (state.open) requestClose();
      else toggle(true);
      return;
    }
    if (!state.open) return;
    if (e.key === "Escape") {
      state.fracPending = null;
      if (state.popover) {
        state.popover = null;
        renderPopover();
        e.stopPropagation();
      } else if (state.modal) {
        closeModal();
        e.stopPropagation();
      } else if (state.drawer) {
        closeDrawer();
        e.stopPropagation();
      } else if (state.employeeCard) {
        state.employeeCard = null;
        renderMain();
        e.stopPropagation();
      } else if (state.studentCard) {
        state.studentCard = null;
        renderMain();
        e.stopPropagation();
      } else if (state.journalOnly) {
        applyJournalOnly(false);
        e.stopPropagation();
      } else if (state.sel.size) {
        state.sel.clear();
        state.anchor = null;
        state.focus = null;
        renderMain();
        e.stopPropagation();
      } else if (state.navOpen) {
        setNav(false);
        e.stopPropagation();
      } else if (state.view !== "dashboard") {
        // Esc is a back action: return to the main page instead of hiding the panel.
        setView("dashboard");
        e.stopPropagation();
      }
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    if (
      mod &&
      !e.altKey &&
      !isTypingTarget(e) &&
      !state.modal &&
      !state.drawer &&
      (e.code === "KeyZ" || e.key === "z" || e.key === "Z" || e.key === "я" || e.key === "Я")
    ) {
      if (e.shiftKey) {
        if (state.redoStack.length) {
          e.preventDefault();
          redoDraftAction();
        }
      } else if (state.undoStack.length) {
        e.preventDefault();
        undoDraftAction();
      }
      return;
    }
    if (mod && (e.key === "s" || e.key === "ы")) {
      if (state.view === "journal" && (state.changes.size || state.finalChanges.size)) {
        e.preventDefault();
        saveJournalChanges();
      } else if (state.view === "plan" && state.lessonChanges.size) {
        e.preventDefault();
        saveLessonChanges();
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Topbar / sidebar                                                   */
  /* ------------------------------------------------------------------ */

  function setNav(open) {
    state.navOpen = !!open;
    shadow.querySelector(".app")?.classList.toggle("nav-open", state.navOpen);
    shadow.querySelector(".brand-btn")?.setAttribute("aria-expanded", String(state.navOpen));
  }

  function applyJournalOnly(active) {
    state.journalOnly = !!active;
    const app = shadow?.querySelector(".app");
    const overlay = shadow?.querySelector(".overlay");
    app?.classList.toggle("journal-only", state.journalOnly);
    overlay?.classList.toggle("journal-only", state.journalOnly);
    const toggleBtn = shadow?.querySelector('.page-head [data-act="journal-only"]');
    if (toggleBtn) {
      toggleBtn.innerHTML = `${ic(state.journalOnly ? "collapse" : "expand", 15)} ${state.journalOnly ? "Свернуть" : "Расширить журнал"}`;
    }
    if (!state.journalOnly) return;
    setNav(false);
    state.popover = null;
    state.drawer = null;
    state.hover = null;
    state.hoverKey = null;
    state.hotCol = null;
    renderLayers();
  }

  let pinchState = null;

  function touchDistance(touches) {
    const a = touches[0];
    const b = touches[1];
    if (!a || !b) return 0;
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }

  function onPinchStart(e) {
    if (!state.mobile || !state.open || state.view !== "journal" || e.touches.length !== 2) return;
    const distance = touchDistance(e.touches);
    if (distance < 20) return;
    if (e.cancelable) e.preventDefault();
    const scale = uiScale();
    if (uiScalePresetId() !== "custom") state.settings.uiScalePreset = "custom";
    pinchState = { distance, scale, pending: scale, raf: 0 };
  }

  function onPinchMove(e) {
    if (!pinchState || e.touches.length !== 2) return;
    const distance = touchDistance(e.touches);
    if (!distance) return;
    if (e.cancelable) e.preventDefault();
    pinchState.pending = pinchState.scale * (distance / pinchState.distance);
    if (pinchState.raf) return;
    pinchState.raf = requestAnimationFrame(() => {
      if (!pinchState) return;
      pinchState.raf = 0;
      applyUiScale(pinchState.pending, false);
    });
  }

  function onPinchEnd(e) {
    if (!pinchState || e.touches.length >= 2) return;
    if (pinchState.raf) cancelAnimationFrame(pinchState.raf);
    const finalScale = pinchState.pending;
    pinchState = null;
    applyUiScale(finalScale, true, "custom");
  }

  function setHotColumn(ci) {
    // Keyboard cursor owns the row and column highlight while arrow navigation is active.
    if (state.keyTarget) return;
    if (state.hotCol === ci) return;
    state.hotCol = ci;
    shadow.querySelectorAll(".jgrid .col-hot").forEach((el) => el.classList.remove("col-hot"));
    if (ci === null || ci === undefined || Number.isNaN(ci)) return;
    if (ci === FINAL_COL) {
      shadow.querySelector(".jgrid th.final-col")?.classList.add("col-hot");
      shadow.querySelectorAll(".jgrid td.final-col").forEach((td) => td.classList.add("col-hot"));
      return;
    }
    shadow.querySelector(`.jgrid th.lesson[data-c="${ci}"]`)?.classList.add("col-hot");
    shadow.querySelectorAll(`.jgrid .cell[data-c="${ci}"]`).forEach((cell) => cell.closest("td")?.classList.add("col-hot"));
  }

  function renderTopbar() {
    if (!state.open) return;
    const me = state.me;
    const initials = me
      ? `${(me.first_name || me.full_name || "?").slice(0, 1)}${(me.second_name || "").slice(0, 1)}`
      : "?";
    const auth = !!token();
    const drawerBrand = state.fullscreen || state.mobile;
    const brandTitle = state.mobile ? "ЭЖ+" : "Электронный журнал+";
    shadow.getElementById("topbar").innerHTML = `
      ${drawerBrand
        ? `<button type="button" class="brand brand-btn" data-act="nav" title="Разделы журнала" aria-expanded="${state.navOpen}">${state.mobile ? `<span class="menu-ic">${ic("menu", 18)}</span>` : ""}<span class="logo">${capSvg(34)}</span><span class="brand-text"><b>${brandTitle}</b><small>${esc(state.school?.label || "быстрый журнал учителя")}</small></span></button>`
        : `<div class="brand"><div class="logo">${capSvg(34)}</div><div><b>${brandTitle}</b><small>${esc(state.school?.label || "быстрый журнал учителя")}</small></div></div>`}
      <div class="spacer"></div>
      ${auth ? `<span class="pill ok">${ic("check", 12)} вход выполнен</span>` : `<span class="pill warn">${ic("alert", 12)} нет сессии</span>`}
      <span class="pill ok" title="Изменения сохраняются в электронном журнале">${ic("zap", 12)} сохранение на сервер</span>
      ${state.mobile ? "" : `<button class="icon-btn" data-act="fullscreen" title="${state.fullscreen ? "Выйти из полноэкранного режима" : "Журнал на весь экран"}">${ic(state.fullscreen ? "collapse" : "expand", 17)}</button>`}
      <button class="icon-btn" data-act="theme" title="Сменить тему">${ic(state.settings.theme === "dark" ? "sun" : "moon", 17)}</button>
      ${updateAvailable() ? `<button class="icon-btn update-btn" data-act="update" title="Доступна версия ${esc(state.update.latest)} — открыть настройки">${ic("download", 17)}</button>` : ""}
      <button class="icon-btn" data-act="settings" title="Настройки">${ic("settings", 17)}</button>
      ${me ? `<div class="user"><div class="avatar">${esc(initials)}</div><div class="meta"><b>${esc(me.full_name)}</b><span>${esc(me.position || "учитель")}</span></div></div>` : ""}
      <button class="icon-btn" data-act="close" title="Закрыть (Esc)">${ic("close", 18)}</button>
    `;
  }

  function renderSidebar() {
    if (!state.open) return;
    const a = state.active;
    const list = state.assignments;
    const draftCount = list.filter((x) => assignmentHasDraft(x)).length;
    shadow.getElementById("sidebar").innerHTML = `
      <div class="nav-label">Журнал</div>
      <button class="nav-item ${state.view === "dashboard" ? "active" : ""}" data-act="view" data-view="dashboard">${ic("grid", 16)} Обзор</button>
      <button class="nav-item ${state.view === "journal" ? "active" : ""}" data-act="view" data-view="journal">${ic("book", 16)} Журнал${draftCount ? `<span class="badge" title="Черновики: ${draftCount}">${draftCount}</span>` : ""}</button>
      <button class="nav-item ${state.view === "plan" ? "active" : ""}" data-act="view" data-view="plan">${ic("calendar", 16)} План уроков</button>
      ${state.headTeacher ? `<button class="nav-item ${state.view === "classes" || state.view === "subjects" ? "active" : ""}" data-act="view" data-view="classes">${ic("users", 16)} Все классы</button>` : ""}
      ${state.classTeacher && state.classTeacherClassId ? `<button class="nav-item ${state.view === "my-class" ? "active" : ""}" data-act="my-class">${ic("book", 16)} Мой класс</button>` : ""}
      ${state.headTeacher ? `<button class="nav-item ${state.view === "students" || state.view === "student-perf" ? "active" : ""}" data-act="view" data-view="students">${ic("users", 16)} Ученики</button>` : ""}
      ${state.headTeacher ? `<button class="nav-item ${state.view === "teachers" ? "active" : ""}" data-act="view" data-view="teachers">${ic("users", 16)} Работники</button>` : ""}
      <div class="nav-label">Мои классы</div>
      <div id="class-list">
        ${list.length
          ? list.map((x) => `
            <button class="class-mini ${a && a.key === x.key ? "active" : ""}" data-act="open-assignment" data-key="${esc(x.key)}">
              <span class="class-badge">${esc(x.classLabel)}</span>
              <span><b>${esc(x.subjectName)}</b><small>${esc(x.groupName ? "группа " + x.groupName : x.hours ? x.hours + " ч/нед" : "")}</small></span>
              ${assignmentHasDraft(x) ? `<i class="mini-draft" title="Есть черновик"></i>` : ""}
            </button>`).join("")
          : `<div class="foot" style="padding:8px 10px">${state.loading ? "Загружаем…" : "Классы не найдены"}</div>`}
      </div>
      <div class="foot">
        <b>Alt + E</b> — открыть/закрыть<br>
        <b>Ctrl + S</b> — сохранить изменения<br>
        <b>Ctrl + Z</b> — отменить действие<br>
        Изменения сохраняются в электронный журнал.
      </div>
    `;
  }

  /* ------------------------------------------------------------------ */
  /* Маршрутизация                                                      */
  /* ------------------------------------------------------------------ */

  function renderMain() {
    if (!state.open) return;
    const main = shadow.getElementById("main");
    if (!main) return;
    main.classList.remove("journal-mode");
    if (!state.authError && !token()) state.authError = true;
    if (state.authError) {
      main.innerHTML = renderAuthView();
      startLoginPoll();
      return;
    }
    stopLoginPoll();
    if (state.loading && !state.assignments.length) {
      main.innerHTML = renderSkeleton();
      return;
    }
    if (state.error && !state.assignments.length) {
      main.innerHTML = renderErrorView(state.error);
      return;
    }
    let content;
    switch (state.view) {
      case "journal":
        content = renderJournalView();
        break;
      case "plan":
        content = renderPlanView();
        break;
      case "finals":
        // Итоговые отметки теперь показываются колонкой в обычном журнале.
        state.view = "journal";
        content = renderJournalView();
        break;
      case "classes":
        content = renderClassesView();
        break;
      case "subjects":
        content = renderSubjectsView();
        break;
      case "my-class":
        content = renderSubjectsView("my-class");
        break;
      case "students":
        content = renderStudentsView();
        break;
      case "teachers":
        content = renderTeachersView();
        break;
      case "student-perf":
        content = renderStudentPerformanceView();
        break;
      case "settings":
        content = renderSettingsView();
        break;
      default:
        content = renderDashboardView();
    }
    main.classList.toggle(
      "journal-mode",
      state.view === "journal" && !!state.active && !state.loading && !!(state.lessons && state.lessons.length)
    );
    const scroll = captureScroll(main);
    main.innerHTML = renderUpdateBanner() + content;
    restoreScroll(scroll);
  }

  function captureScroll(main) {
    const grid = shadow.getElementById("grid-wrap");
    const scrollGrid = shadow.getElementById("grid-scroll");
    const tbl = shadow.querySelector(".tbl-wrap");
    return {
      mainTop: main.scrollTop || 0,
      mainLeft: main.scrollLeft || 0,
      gridTop: scrollGrid ? scrollGrid.scrollTop || 0 : grid?.scrollTop || 0,
      gridLeft: scrollGrid ? scrollGrid.scrollLeft || 0 : grid?.scrollLeft || 0,
      tblTop: tbl?.scrollTop || 0,
      tblLeft: tbl?.scrollLeft || 0,
    };
  }

  function restoreScroll(scroll) {
    const main = shadow.getElementById("main");
    if (main) {
      main.scrollTop = scroll.mainTop;
      main.scrollLeft = scroll.mainLeft;
    }
    const grid = shadow.getElementById("grid-wrap");
    const scrollGrid = shadow.getElementById("grid-scroll");
    if (scrollGrid) {
      scrollGrid.scrollTop = scroll.gridTop;
      scrollGrid.scrollLeft = scroll.gridLeft;
    } else if (grid) {
      grid.scrollTop = scroll.gridTop;
      grid.scrollLeft = scroll.gridLeft;
    }
    syncJournalSplitHeader();
    const tbl = shadow.querySelector(".tbl-wrap");
    if (tbl) {
      tbl.scrollTop = scroll.tblTop;
      tbl.scrollLeft = scroll.tblLeft;
    }
  }

  function resetScroll() {
    restoreScroll({ mainTop: 0, mainLeft: 0, gridTop: 0, gridLeft: 0, tblTop: 0, tblLeft: 0 });
  }

  function journalScrollTimelineSupported() {
    const css = globalThis.CSS;
    return !!(
      css &&
      typeof css.supports === "function" &&
      css.supports("animation-timeline", "scroll()") &&
      css.supports("timeline-scope", "--journal-scroll-x")
    );
  }

  function syncJournalSplitHeader() {
    const scroller = shadow?.getElementById("grid-scroll");
    const head = shadow?.getElementById("jgrid-head-table");
    const names = shadow?.getElementById("jgrid-left");
    const wrap = shadow?.getElementById("grid-wrap");
    if (!scroller || !head || !names || !wrap) return;
    const left = Math.max(0, scroller.scrollLeft || 0);
    const top = Math.max(0, scroller.scrollTop || 0);
    const maxX = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    const maxY = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const style = wrap.style;
    const x = `${maxX}px`;
    const y = `${maxY}px`;
    if (style.getPropertyValue("--journal-scroll-x") !== x) style.setProperty("--journal-scroll-x", x);
    if (style.getPropertyValue("--journal-scroll-y") !== y) style.setProperty("--journal-scroll-y", y);
    if (journalScrollTimelineSupported()) {
      if (head.style.transform) head.style.transform = "";
      if (names.style.transform) names.style.transform = "";
    } else {
      const hx = `translate3d(${-left}px, 0, 0)`;
      const ny = `translate3d(0, ${-top}px, 0)`;
      if (head.style.transform !== hx) head.style.transform = hx;
      if (names.style.transform !== ny) names.style.transform = ny;
    }
  }

  function setView(view) {
    if (view !== "journal" && state.journalOnly) applyJournalOnly(false);
    state.view = view;
    if (view !== "student-perf") state.perf = null;
    state.popover = null;
    state.modal = null;
    state.drawer = null;
    state.employeeCard = null;
    state.studentCard = null;
    state.hover = null;
    state.hoverKey = null;
    state.hotCol = null;
    state.fracPending = null;
    renderSidebar();
    renderMain();
    renderLayers();
    shadow.getElementById("main")?.scrollTo?.({ top: 0 });
    if (view === "students" && state.headTeacher && !state.studentsRows.length && !state.studentsLoading && !state.studentsAllLoaded) {
      loadStudentsPage(0);
    }
    if (view === "teachers" && state.headTeacher && !state.teachersBuilt && !state.teachersLoading) {
      ensureTeachers();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Данные                                                             */
  /* ------------------------------------------------------------------ */

  async function boot() {
    if (!state.open || state.booted || state.loading && state.me) return;
    if (!token()) {
      state.authError = true;
      state.loading = false;
      state.booted = true;
      renderTopbar();
      renderSidebar();
      renderMain();
      return;
    }
    state.authError = false;
    await hydrateSettings();
    await loadMeta();
  }

  async function loadMeta(force = false) {
    if (state.loading && state.me && !force) return;
    state.loading = true;
    state.error = null;
    renderSidebar();
    renderMain();
    try {
      const [me, year, tas] = await Promise.all([
        api("/admin/auth/me"),
        api("/education/planning/school_year"),
        api("/education/planning/time_activities"),
      ]);
      state.me = me;
      state.authTokenFailed = null;
      state.serverRoles = Array.isArray(me.roles) ? me.roles : [];
      await loadRoleStore();
      state.roles = effectiveLocalRoles();
      state.headTeacher = !!state.roles.headTeacher;
      state.classTeacher = !!state.roles.classTeacher;
      state.classTeacherClassId = state.classTeacher ? state.roles.classId : null;
      state.year = year;
      state.school = {
        id: me.school_id,
        label: me.school_name,
      };
      const qs = (tas || []).filter((t) => t.type === "QUARTER");
      state.quarters = qs.length
        ? qs
            .sort((a, b) => a.start_date - b.start_date)
            .map((q, i) => ({ id: q.title, label: QUARTERS[i]?.label || `${i + 1} четверть`, start: q.start_date, end: q.end_date, uuid: q.uuid }))
        : QUARTERS;
      const now = Date.now();
      const currentQuarter =
        state.quarters.find((q) => now >= q.start && now <= q.end)?.id ||
        [...state.quarters].reverse().find((q) => now >= q.start)?.id ||
        state.quarters[0]?.id ||
        "FIRST_QUARTER";
      // Keep the quarter the teacher selected across refresh/reload.
      state.quarter = state.quarter && state.quarters.some((q) => q.id === state.quarter)
        ? state.quarter
        : currentQuarter;

      const q = encodeURIComponent(
        JSON.stringify({
          expr: { units: [{ field: "dt_disbanded", operator: "ISNULL", operands: [] }], operator: "AND" },
          sorting: { level: "ASC", label: "ASC" },
        })
      );
      const classes = await api(`/education/planning/schools/${me.school_id}/classes?q=${q}`);
      const classArr = Array.isArray(classes) ? classes : classes?.items || classes?.value || [];
      const subs = await mapLimit(classArr, 6, async (c) => {
        try {
          const data = await api(`/education/planning/classes/${c.uuid}/educational_subjects`);
          return Array.isArray(data) ? data : data?.items || data?.value || [];
        } catch {
          return [];
        }
      });

      let localSubgroupsAll = {};
      try {
        const stored = await chrome.storage.local.get(SUBGROUPS_KEY);
        localSubgroupsAll = stored?.[SUBGROUPS_KEY] && typeof stored[SUBGROUPS_KEY] === "object" ? stored[SUBGROUPS_KEY] : {};
      } catch {}
      const meName = String(me.full_name || "").trim().toLowerCase();
      const list = [];
      const all = [];
      const classItems = new Map();
      const schoolTeachers = new Map();
      classArr.forEach((c, idx) => {
        if (c.teacher?.id) schoolTeachers.set(c.teacher.id, { id: c.teacher.id, name: fullName(c.teacher) });
        else if (c.teacher_id) schoolTeachers.set(c.teacher_id, { id: c.teacher_id, name: c.teacher_name || "Учитель" });
        const classLabel = `${c.level} ${c.label}`;
        const cls = {
          id: c.uuid,
          label: classLabel,
          level: c.level,
          amount: c.amount_of_students || 0,
          teacherId: c.teacher_id || null,
          subjects: [],
        };
        classItems.set(c.uuid, cls);
        for (const s of subs[idx]) {
          const templates = Array.isArray(s.templates) ? s.templates : [];
          for (const t of templates.length ? templates : [null]) {
            if (t?.teacher?.id) schoolTeachers.set(t.teacher.id, { id: t.teacher.id, name: fullName(t.teacher) });
            const item = {
              key: `${c.uuid}:${s.uuid}:${t?.uuid || "0"}`,
              classId: c.uuid,
              classLabel,
              classLevel: c.level,
              className: c.label,
              subjectId: s.uuid,
              subjectUuid: s.school_subject?.uuid || s.uuid,
              subjectType: s.type || "SUBJECT",
              partitionType: s.partition_type || "CLASS",
              subjectName: s.school_subject?.summary || s.summary || "Предмет",
              templateId: t?.uuid || null,
              groupId: t?.study_group?.uuid || c.uuid,
              groupName: t?.study_group?.name || t?.study_group?.summary || "",
              hours: t?.study_hours || null,
              teacherId: t?.teacher?.id || null,
              teacherName: t?.teacher ? fullName(t.teacher) : "",
            };
            const classTeacherClass = state.classTeacherClassId && c.uuid === state.classTeacherClassId;
            if (state.headTeacher || classTeacherClass) {
              all.push(item);
              cls.subjects.push(item);
            }
            if (state.roles.teacher && t && t.teacher?.id === me.profile_id) list.push(item);
          }
          const subjectUuid = s.school_subject?.uuid || s.uuid;
          const subjectType = s.type || "SUBJECT";
          const localEntry = localSubgroupsAll[`${c.uuid}:${subjectUuid}:${subjectType}`];
          const ownLocal = Array.isArray(localEntry?.groups)
            ? localEntry.groups.find((g) =>
                (g?.teacherId && g.teacherId === me.profile_id) ||
                (!g?.teacherId && meName && localGroupTeacherName(g).toLowerCase() === meName)
              )
            : null;
          if (
            state.roles.teacher &&
            ownLocal &&
            !list.some((x) => x.classId === c.uuid && x.subjectUuid === subjectUuid && x.subjectType === subjectType)
          ) {
            const base = templates[0] || null;
            list.push({
              key: `${c.uuid}:${subjectUuid}:local:${me.profile_id}`,
              classId: c.uuid,
              classLabel,
              classLevel: c.level,
              className: c.label,
              subjectId: s.uuid,
              subjectUuid,
              subjectType,
              partitionType: s.partition_type || "CLASS",
              subjectName: s.school_subject?.summary || s.summary || "Предмет",
              templateId: base?.uuid || null,
              groupId: base?.study_group?.uuid || c.uuid,
              groupName: "локально",
              hours: base?.study_hours || null,
              teacherId: me.profile_id,
              teacherName: me.full_name || fullName(me) || "Текущий учитель",
            });
          }
        }
      });
      if (me.profile_id) {
        schoolTeachers.set(me.profile_id, {
          id: me.profile_id,
          name: me.full_name || fullName(me) || "Текущий учитель",
        });
      }
      state.schoolTeachers = [...schoolTeachers.values()].sort((a, b) => a.name.localeCompare(b.name, "ru"));
      list.sort((a, b) => b.classLevel - a.classLevel || a.classLabel.localeCompare(b.classLabel, "ru") || a.subjectName.localeCompare(b.subjectName, "ru"));
      all.sort((a, b) => b.classLevel - a.classLevel || a.classLabel.localeCompare(b.classLabel, "ru") || a.subjectName.localeCompare(b.subjectName, "ru") || (a.groupName || "").localeCompare(b.groupName || "", "ru"));
      state.assignments = list;
      state.allAssignments = all;
      state.allClasses = [...classItems.values()].sort((a, b) => a.level - b.level || a.label.localeCompare(b.label, "ru"));
      for (const cls of state.allClasses) {
        cls.subjects.sort((a, b) => a.subjectName.localeCompare(b.subjectName, "ru") || (a.groupName || "").localeCompare(b.groupName || "", "ru"));
      }
      if (state.classTeacherClassId && !state.allClasses.some((c) => c.id === state.classTeacherClassId)) {
        state.classTeacherClassId = null;
      }
      state.loading = false;
      state.booted = true;
      state.authError = false;
      const available = [...state.assignments, ...state.allAssignments];
      if (state.active && !available.some((x) => x.key === state.active.key)) state.active = null;
      const remembered = list.find((x) => x.key === state.settings.lastAssignment) || state.allAssignments.find((x) => x.key === state.settings.lastAssignment);
      state.active = state.active || remembered || list[0] || null;
      if (state.active && state.view === "dashboard") {
        loadCardSummaries();
      }
      renderTopbar();
      renderSidebar();
      renderMain();
    } catch (e) {
      state.loading = false;
      state.booted = true;
      if (e instanceof AuthError) {
        state.authError = true;
        state.error = null;
      } else {
        state.error = e.message || "Не удалось загрузить данные";
      }
      renderTopbar();
      renderSidebar();
      renderMain();
    }
  }

  async function loadCardSummaries() {
    if (!state.assignments.length) return;
    await mapLimit(state.assignments, 3, async (a) => {
      try {
        const data = await api(
          `/education/journal/schools/${state.school.id}/classes/${a.classId}/subjects/${a.subjectId}/lessons?quarter=${state.quarter}&group_id=${a.groupId}`
        );
        const lessons = Array.isArray(data) ? data : [];
        const now = Date.now();
        const next = lessons.find((l) => l.start_ts >= now) || lessons[lessons.length - 1];
        state.cards[a.key] = {
          next,
          total: lessons.length,
          emptyTopics: lessons.filter((l) => !l.topic).length,
        };
      } catch {
        state.cards[a.key] = { error: true };
      }
    });
    if (state.open && state.view === "dashboard") renderMain();
  }

  function localGroupTeacherName(g) {
    const name = String(g?.teacherName || g?.name || "").trim();
    if (!name || /^\d+[-\s]?я\s+подгруппа$/i.test(name)) return "";
    return name;
  }

  function canViewAllSubgroups(assignment) {
    if (state.headTeacher) return true;
    if (state.classTeacher && state.classTeacherClassId === assignment?.classId) return true;
    const cls = (state.allClasses || []).find((c) => c.id === assignment?.classId);
    return !!(cls?.teacherId && cls.teacherId === state.me?.profile_id);
  }

  function canEditStudent(student) {
    if (!student) return false;
    if (!state.studentGroupMap.size) return true;
    if (canViewAllSubgroups(state.active)) return true;
    return state.editableStudentIds.has(student.id);
  }

  async function applyJournalGrouping(assignment, allStudents) {
    state.activeGroups = [];
    state.studentGroupMap = new Map();
    state.editableStudentIds = new Set(allStudents.map((s) => s.id));
    state.journalGroupRestricted = false;
    state.journalGroupNote = "";
    if (!assignment?.subjectUuid || !assignment?.subjectType) return allStudents;

    const key = `${assignment.classId}:${assignment.subjectUuid}:${assignment.subjectType}`;
    const entry = await readLocalSubgroups(key);
    const rawGroups = Array.isArray(entry?.groups) ? entry.groups : [];
    if (!rawGroups.length) return allStudents;

    const byId = new Map(allStudents.map((s) => [s.id, s]));
    const groups = rawGroups.map((g) => ({
      teacherId: String(g?.teacherId || ""),
      teacherName: localGroupTeacherName(g),
      studentIds: [...new Set(Array.isArray(g?.studentIds) ? g.studentIds : [])].filter((id) => byId.has(id)),
    })).filter((g) => g.teacherId || g.teacherName || g.studentIds.length);
    if (!groups.length) return allStudents;

    const showAll = canViewAllSubgroups(assignment);
    const meId = state.me?.profile_id || "";
    const meName = String(state.me?.full_name || "").trim().toLowerCase();
    const ownGroups = groups.filter((g) => (meId && g.teacherId === meId) || (!g.teacherId && meName && g.teacherName.toLowerCase() === meName));

    // Everyone sees all groups and all marks. Only the teacher's own groups
    // (or head teacher / class teacher) are editable.
    const editable = new Set();
    if (showAll) {
      allStudents.forEach((s) => editable.add(s.id));
    } else {
      ownGroups.forEach((g) => g.studentIds.forEach((id) => { if (byId.has(id)) editable.add(id); }));
      state.journalGroupRestricted = true;
    }

    const seen = new Set();
    const ordered = [];
    const active = [];
    for (const g of groups) {
      const list = [];
      for (const id of g.studentIds) {
        if (seen.has(id)) continue;
        const student = byId.get(id);
        if (!student) continue;
        seen.add(id);
        list.push(student);
        ordered.push(student);
        state.studentGroupMap.set(id, g);
      }
      if (list.length) active.push({ ...g, students: list });
    }

    const rest = allStudents.filter((s) => !seen.has(s.id));
    if (rest.length) {
      const g = { teacherId: "", teacherName: "Без подгруппы", studentIds: rest.map((s) => s.id) };
      rest.forEach((s) => state.studentGroupMap.set(s.id, g));
      active.push({ ...g, students: rest });
      ordered.push(...rest);
    }

    state.activeGroups = active;
    state.editableStudentIds = editable;
    if (state.journalGroupRestricted) {
      if (!ownGroups.length) {
        state.journalGroupNote = "Показаны все подгруппы. Вы не назначены ни в одну из них — отметки доступны только для просмотра.";
      } else {
        const names = ownGroups.map((g) => g.teacherName || "Учитель не указан").join(", ");
        state.journalGroupNote = `Показаны все подгруппы. Изменять отметки можно только в вашей: ${names}.`;
      }
    }
    return ordered;
  }

  async function loadAssignment(assignment) {
    if (!assignment) return;
    if (state.active && hasUnsaved()) await flushDraftNow();
    state.active = assignment;
    writeSettings({ lastAssignment: assignment.key });
    state.loading = true;
    state.error = null;
    state.changes.clear();
    state.lessonChanges.clear();
    state.finalChanges.clear();
    clearHistory();
    state.draftInfo = null;
    state.sel.clear();
    state.focus = null;
    state.keyTarget = null;
    state.hover = null;
    state.hoverKey = null;
    state.hotCol = null;
    state.fracPending = null;
    resetScroll();
    renderSidebar();
    renderMain();
    try {
      const base = `/education/journal/schools/${state.school.id}/classes/${assignment.classId}`;
      const [students, whole, finals, plan] = await Promise.all([
        api(`/education/planning/schools/${state.school.id}/classes/${assignment.classId}/students`),
        api(`${base}/subjects/${assignment.subjectId}/lessons/whole?quarter=${state.quarter}&group_id=${assignment.groupId}`),
        api(`${base}/subjects/${assignment.subjectId}/final_marks`),
        api(`${base}/subjects/${assignment.subjectId}/lessons?quarter=${state.quarter}&group_id=${assignment.groupId}`),
      ]);
      const sortedStudents = (Array.isArray(students) ? students : []).slice().sort((a, b) => {
        const by = (a.surname || "").localeCompare(b.surname || "", "ru");
        return by || (a.name || "").localeCompare(b.name || "", "ru");
      });
      state.students = await applyJournalGrouping(assignment, sortedStudents);
      state.lessons = (Array.isArray(whole?.lessons) ? whole.lessons : Array.isArray(whole) ? whole : [])
        .slice()
        .sort((a, b) => a.start_ts - b.start_ts || (a.number || 0) - (b.number || 0));
      normalizeLessonMarks(state.lessons);
      state.planLessons = (Array.isArray(plan) ? plan : []).slice().sort((a, b) => a.start_ts - b.start_ts);
      state.finalMarks = finals && typeof finals === "object" ? finals : {};
      await restoreDraft(assignment);
      state.loading = false;
      renderSidebar();
      renderMain();
    } catch (e) {
      state.loading = false;
      if (e instanceof AuthError) state.authError = true;
      else state.error = e.message;
      renderMain();
    }
  }

  async function reloadJournal() {
    if (!state.active) return;
    const a = state.active;
    const base = `/education/journal/schools/${state.school.id}/classes/${a.classId}`;
    try {
      const [students, whole, finals, plan] = await Promise.all([
        api(`/education/planning/schools/${state.school.id}/classes/${a.classId}/students`),
        api(`${base}/subjects/${a.subjectId}/lessons/whole?quarter=${state.quarter}&group_id=${a.groupId}`),
        api(`${base}/subjects/${a.subjectId}/final_marks`),
        api(`${base}/subjects/${a.subjectId}/lessons?quarter=${state.quarter}&group_id=${a.groupId}`),
      ]);
      const sortedStudents = (Array.isArray(students) ? students : []).slice().sort((x, y) => {
        const by = (x.surname || "").localeCompare(y.surname || "", "ru");
        return by || (x.name || "").localeCompare(y.name || "", "ru");
      });
      state.students = await applyJournalGrouping(a, sortedStudents);
      state.lessons = (Array.isArray(whole?.lessons) ? whole.lessons : []).slice().sort((x, y) => x.start_ts - y.start_ts || (x.number || 0) - (y.number || 0));
      normalizeLessonMarks(state.lessons);
      state.planLessons = (Array.isArray(plan) ? plan : []).slice().sort((x, y) => x.start_ts - y.start_ts);
      state.finalMarks = finals && typeof finals === "object" ? finals : {};
    } catch (e) {
      if (e instanceof AuthError) state.authError = true;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Экраны: вход, загрузка, ошибка                                     */
  /* ------------------------------------------------------------------ */

  function renderAuthView() {
    return `
      <div class="auth">
        <div class="logo">${capSvg(62)}</div>
        <h2>Войдите в электронную школу</h2>
        <p>Расширение использует вашу текущую сессию на staff.e-schools.by. Пароль никуда не передаётся и не сохраняется.</p>
        <div class="steps">
          <div><b>1.</b> Откройте сайт и войдите под своей учётной записью.</div>
          <div><b>2.</b> Вернитесь в журнал — сессия подхватится автоматически.</div>
          <div><b>3.</b> Нажмите кнопку с шапочкой в правом нижнем углу.</div>
        </div>
        <div class="actions">
          <button class="btn primary" data-act="open-site">${ic("logout", 15)} Открыть staff.e-schools.by</button>
          <button class="btn" data-act="recheck">${ic("refresh", 15)} Я уже вошёл</button>
        </div>
      </div>`;
  }

  function renderSkeleton() {
    return `
      <div class="page-head">
        <div><div class="skel" style="width:220px;height:24px"></div><div class="skel" style="width:300px;height:12px;margin-top:8px"></div></div>
      </div>
      <div class="stat-row">${Array.from({ length: 4 }).map(() => `<div class="stat"><div class="skel" style="width:60px;height:22px"></div><div class="skel" style="width:90px;height:10px;margin-top:8px"></div></div>`).join("")}</div>
      <div class="cards">${Array.from({ length: 6 }).map(() => `<div class="card"><div class="skel" style="width:45%;height:18px"></div><div class="skel" style="width:75%;height:12px;margin-top:10px"></div><div class="skel" style="width:90%;height:12px;margin-top:8px"></div><div class="skel" style="width:100%;height:30px;margin-top:16px"></div></div>`).join("")}</div>`;
  }

  function renderErrorView(message) {
    return `
      <div class="empty" style="margin-top:40px">
        <div class="big">${ic("alert", 42)}</div>
        <h2 style="margin:8px 0 4px;font-size:18px">Не удалось загрузить данные</h2>
        <p class="muted" style="max-width:520px;margin:0 auto 16px">${esc(message)}</p>
        <div style="display:flex;gap:8px;justify-content:center">
          <button class="btn primary" data-act="refresh">${ic("refresh", 15)} Повторить</button>
          <button class="btn" data-act="open-site">Открыть сайт</button>
        </div>
      </div>`;
  }

  function startLoginPoll() {
    if (state.loginPoll) return;
    state.loginPoll = setInterval(() => {
      if (!state.open) return;
      const current = token();
      if (current && current !== state.authTokenFailed) {
        clearInterval(state.loginPoll);
        state.loginPoll = null;
        state.authError = false;
        state.authTokenFailed = null;
        state.booted = false;
        state.loading = true;
        loadMeta(true);
      }
    }, 2200);
  }

  function stopLoginPoll() {
    if (!state.loginPoll) return;
    clearInterval(state.loginPoll);
    state.loginPoll = null;
  }

  /* ------------------------------------------------------------------ */
  /* Обзор                                                              */
  /* ------------------------------------------------------------------ */

  function renderDashboardView() {
    const list = state.assignments;
    const active = state.active;
    const classCount = new Set(list.map((x) => x.classId)).size;
    const subjCount = new Set(list.map((x) => x.subjectId)).size;
    const today = todayLabel();
    return `
      <div class="hero">
        <div>
          <h1>${greeting()}, ${esc((state.me?.first_name || "").trim())}!</h1>
          <p>${esc(today)} · ${esc(state.school?.label || "")} · ${esc(quarterLabel(state.quarter))}</p>
        </div>
        <div class="art">${ic("spark", 46)}</div>
      </div>

      <div class="stat-row">
        <div class="stat"><b>${classCount}</b><span>${plural(classCount, "класс", "класса", "классов")}</span></div>
        <div class="stat"><b>${subjCount}</b><span>${plural(subjCount, "предмет", "предмета", "предметов")}</span></div>
        <div class="stat"><b>${list.reduce((n, x) => n + (state.cards[x.key]?.total || 0), 0)}</b><span>${plural(list.reduce((n, x) => n + (state.cards[x.key]?.total || 0), 0), "урок", "урока", "уроков")} в плане за четверть</span></div>
        <div class="stat"><b>${list.reduce((n, x) => n + (state.cards[x.key]?.emptyTopics || 0), 0)}</b><span>${plural(list.reduce((n, x) => n + (state.cards[x.key]?.emptyTopics || 0), 0), "урок", "урока", "уроков")} без темы</span></div>
      </div>

      <div class="page-head">
        <div class="grow">
          <h2>Мои классы</h2>
          <p>Выберите класс и предмет, чтобы открыть журнал</p>
        </div>
        <div class="head-actions">
          ${state.classTeacher && state.classTeacherClassId ? `<button class="btn" data-act="my-class">${ic("book", 15)} Мой класс</button>` : ""}
          ${state.headTeacher ? `<button class="btn" data-act="view" data-view="classes">${ic("users", 15)} Все классы (${state.allClasses.length})</button>` : ""}
          <button class="btn" data-act="refresh">${ic("refresh", 15)} Обновить</button>
        </div>
      </div>
      ${list.length ? `<div class="cards">${list.map((a) => assignmentCard(a, active)).join("")}</div>` : renderNoAssignments()}
    `;
  }

  function greeting() {
    const h = new Date().getHours();
    if (h < 6) return "Доброй ночи";
    if (h < 12) return "Доброе утро";
    if (h < 18) return "Добрый день";
    return "Добрый вечер";
  }

  function plural(n, one, two, five) {
    const m10 = n % 10;
    const m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return two;
    return five;
  }

  function quarterLabel(id) {
    return state.quarters.find((q) => q.id === id)?.label || "четверть";
  }

  function quarterShortLabel(id) {
    const label = state.quarters.find((q) => q.id === id)?.label || PERIODS.find((p) => p.id === id)?.label || "";
    if (!label) return "итог";
    if (label === "Годовая") return "год";
    return label.replace(/четверть$/i, "четв.").replace(/четверти$/i, "чт.");
  }

  function assignmentCard(a, active) {
    const info = state.cards[a.key] || {};
    const next = info.next;
    const topic = next?.topic ? esc(next.topic) : "Тема не заполнена";
    const showTopic = state.settings.showTopic !== false;
    return `
      <button class="card" data-act="open-assignment" data-key="${esc(a.key)}">
        <span class="accent" style="opacity:${active?.key === a.key ? 1 : .35}"></span>
        <div class="top">
          <span class="cls">${esc(a.classLabel)}</span>
          <span class="subj">${esc(a.subjectName)}</span>
          <span class="card-meta">
            <span class="pill">${esc(a.hours ? a.hours + " ч/нед" : a.groupName || "класс")}</span>
            ${draftBadge(a)}
          </span>
        </div>
        ${showTopic ? `<div class="topic">${topic}</div>` : ""}
        <div class="bottom">
          <span class="go">Открыть журнал →</span>
        </div>
      </button>`;
  }

  function renderNoAssignments() {
    const actions = [
      state.classTeacher && state.classTeacherClassId ? `<button class="btn primary" data-act="my-class">${ic("book", 15)} Открыть мой класс</button>` : "",
      state.headTeacher ? `<button class="btn primary" data-act="view" data-view="students">${ic("users", 15)} Открыть учеников</button>` : "",
    ].filter(Boolean).join("");
    return `<div class="empty"><div class="big">${ic("users", 42)}</div><h3 style="margin:0 0 4px">Пока нет классов</h3><p class="muted" style="margin:0">В этом учебном году вам не назначены предметы.</p>${actions ? `<div style="margin-top:12px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap">${actions}</div>` : ""}</div>`;
  }

  function renderClassesView() {
    const classes = state.allClasses;
    return `
      <div class="page-head">
        <div class="grow">
          <h2>Все классы</h2>
          <p>${classes.length} ${plural(classes.length, "класс", "класса", "классов")} школы · доступ по роли завуча</p>
        </div>
        <div class="head-actions">
          <button class="btn" data-act="view" data-view="dashboard">${ic("grid", 15)} Обзор</button>
          <button class="btn" data-act="refresh">${ic("refresh", 15)} Обновить</button>
        </div>
      </div>
      ${classes.length
        ? `<div class="cards">${classes.map(classCard).join("")}</div>`
        : `<div class="empty"><div class="big">${ic("users", 42)}</div><h3 style="margin:0 0 4px">Классы не найдены</h3><p class="muted" style="margin:0">Проверьте учебный год и права доступа.</p></div>`}
    `;
  }

  function classCard(cls) {
    const subjectCount = new Set(cls.subjects.map((x) => x.subjectId)).size;
    return `
      <button class="card" data-act="open-class" data-class="${esc(cls.id)}">
        <span class="accent" style="opacity:.35"></span>
        <div class="top">
          <span class="cls">${esc(cls.label)}</span>
          <span class="card-meta">
            <span class="pill">${cls.amount || "—"} уч.</span>
          </span>
        </div>
        <div class="topic">${subjectCount} ${plural(subjectCount, "предмет", "предмета", "предметов")}</div>
        <div class="bottom">
          <span>${cls.teacherId ? "классный руководитель назначен" : "классный руководитель не указан"}</span>
          <span class="go">Выбрать предмет →</span>
        </div>
      </button>`;
  }

  function renderSubjectsView(mode = "classes") {
    const mine = mode === "my-class";
    const cls = state.allClasses.find((x) => x.id === (mine ? state.classTeacherClassId : state.subjectClassId));
    if (!cls) {
      return `<div class="empty"><div class="big">${ic("users", 42)}</div><h3 style="margin:0 0 4px">Класс не выбран</h3><p class="muted" style="margin:0">${mine ? "Выберите класс в настройках роли." : "Вернитесь к списку классов."}</p><div style="margin-top:12px"><button class="btn" data-act="view" data-view="${mine ? "dashboard" : "classes"}">${mine ? "Обзор" : "Все классы"}</button></div></div>`;
    }
    const subjects = cls.subjects || [];
    return `
      <div class="page-head">
        <div class="grow">
          <button class="btn sm" data-act="view" data-view="${mine ? "dashboard" : "classes"}" style="margin-bottom:8px">← ${mine ? "Обзор" : "Все классы"}</button>
          <h2>${mine ? "Мой класс" : esc(cls.label)}</h2>
          <p>${mine ? `${esc(cls.label)} · ` : ""}${subjects.length} ${plural(subjects.length, "журнал", "журнала", "журналов")} · ${cls.amount || 0} ${plural(cls.amount || 0, "ученик", "ученика", "учеников")}. ${mine ? "Доступ классного руководителя ко всем предметам класса." : "Режим завуча: проверяйте предмет и группу перед сохранением."}</p>
        </div>
      </div>
      ${subjects.length
        ? `<div class="cards">${subjects.map(subjectCard).join("")}</div>`
        : `<div class="empty"><div class="big">${ic("book", 42)}</div><h3 style="margin:0 0 4px">Нет предметов</h3><p class="muted" style="margin:0">Для этого класса не найдены учебные предметы.</p></div>`}
    `;
  }

  function subjectCard(a) {
    const meta = a.groupName ? `группа ${a.groupName}` : a.hours ? `${a.hours} ч/нед` : "весь класс";
    return `
      <button class="card" data-act="open-assignment" data-key="${esc(a.key)}">
        <span class="accent" style="opacity:.35"></span>
        <div class="top">
          <span class="cls" style="font-size:15px">${esc(a.subjectName)}</span>
          <span class="card-meta">
            <span class="pill">${esc(meta)}</span>
            ${draftBadge(a)}
          </span>
        </div>
        <div class="subj">${esc(a.teacherName || "Учитель не указан")}</div>
        <div class="bottom">
          <span>${esc(a.groupName ? "Группа" : "Весь класс")}</span>
          <span class="go">Открыть журнал →</span>
        </div>
      </button>`;
  }

  /* ------------------------------------------------------------------ */
  /* Ученики                                                            */
  /* ------------------------------------------------------------------ */

  function classLabelFrom(cls) {
    if (!cls) return "—";
    if (cls.level && cls.label) return `${cls.level} «${cls.label}»`;
    return cls.class_number || "—";
  }

  function classLabels(list) {
    const labels = [...new Set((list || []).map(classLabelFrom).filter((x) => x && x !== "—"))];
    if (!labels.length) return "—";
    if (labels.length <= 2) return labels.join(", ");
    return `${labels.slice(0, 2).join(", ")} +${labels.length - 2}`;
  }

  function studentCardName(s) {
    if (!s) return "—";
    if (s.surname || s.name || s.patronymic) return fullName(s);
    return [s.last_name, s.first_name, s.middle_name].filter(Boolean).join(" ") || "—";
  }

  function dateLabel(value) {
    if (!value) return "—";
    return typeof value === "number" ? fmtDate(value) : String(value);
  }

  function statusLabel(status) {
    const map = {
      ACTIVE: "Активен",
      EXCLUDED: "Отчислен",
      MOVED: "Переведён",
      GRADUATED: "Выпускник",
    };
    return map[status] || status || "—";
  }

  function studentsPageItems(page, pages) {
    const set = new Set([0, pages - 1, page - 1, page, page + 1]);
    const nums = [...set].filter((n) => n >= 0 && n < pages).sort((a, b) => a - b);
    const out = [];
    let prev = -2;
    for (const n of nums) {
      if (prev >= 0 && n - prev > 1) out.push("…");
      out.push(n);
      prev = n;
    }
    return out;
  }

  function studentMatchesQuery(s, query) {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const classes = Array.isArray(s.classes) ? s.classes : [];
    const classText = classes
      .map((c) => [c.class_number, c.level, c.label].filter(Boolean).join(" "))
      .join(" ");
    const haystack = [studentCardName(s), classText, statusLabel(s.status)]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  }

  function studentParallelValues(s) {
    const values = new Set();
    const own = String(s?.parallel ?? "").trim();
    if (own) values.add(own);
    for (const c of Array.isArray(s?.classes) ? s.classes : []) {
      const level = String(c?.level ?? "").trim();
      if (level) values.add(level);
    }
    return values;
  }

  function studentsFilterActive() {
    return !!state.studentsSearch.trim() || !!state.studentsParallel || !!state.studentsClass || !!state.studentsStatus;
  }

  function studentsCustomized() {
    return studentsFilterActive() || state.studentsSort !== "original";
  }

  function studentBirthValue(s) {
    const value = s?.birthdate;
    if (!value) return 0;
    if (typeof value === "number") return value;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function studentClassSortValue(s) {
    const classes = Array.isArray(s?.classes) ? s.classes : [];
    const labels = classes
      .map((c) => String(c.class_number || `${c.level || ""}${c.label || ""}`).trim())
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, "ru", { numeric: true }));
    return labels[0] || "яяя";
  }

  function sortStudentsList(list, sort) {
    if (sort === "original") return list;
    const byName = (a, b) => studentCardName(a).localeCompare(studentCardName(b), "ru");
    const byClass = (a, b, dir) => {
      const va = studentClassSortValue(a);
      const vb = studentClassSortValue(b);
      const missingA = va === "яяя";
      const missingB = vb === "яяя";
      if (missingA && missingB) return byName(a, b);
      if (missingA) return 1;
      if (missingB) return -1;
      return (dir === "desc" ? -1 : 1) * va.localeCompare(vb, "ru", { numeric: true }) || byName(a, b);
    };
    const byBirth = (a, b, dir) => {
      const va = studentBirthValue(a);
      const vb = studentBirthValue(b);
      if (!va && !vb) return byName(a, b);
      if (!va) return 1;
      if (!vb) return -1;
      return (dir === "asc" ? va - vb : vb - va) || byName(a, b);
    };
    const statusRank = { ACTIVE: 0, MOVED: 1, EXCLUDED: 2, GRADUATED: 3 };
    return [...list].sort((a, b) => {
      if (sort === "name-asc") return byName(a, b);
      if (sort === "name-desc") return byName(b, a);
      if (sort === "class-asc") return byClass(a, b, "asc");
      if (sort === "class-desc") return byClass(a, b, "desc");
      if (sort === "birth-asc") return byBirth(a, b, "asc");
      if (sort === "birth-desc") return byBirth(a, b, "desc");
      if (sort === "status") {
        return (statusRank[a.status] ?? 99) - (statusRank[b.status] ?? 99) || byName(a, b);
      }
      return byName(a, b);
    });
  }

  function studentsFilteredList() {
    const query = state.studentsSearch.trim();
    const list = state.studentsAll.filter((s) => {
      if (query && !studentMatchesQuery(s, query)) return false;
      if (state.studentsParallel && !studentParallelValues(s).has(state.studentsParallel)) return false;
      if (state.studentsClass) {
        const classes = Array.isArray(s.classes) ? s.classes : [];
        if (!classes.some((c) => (c.uuid || c.id) === state.studentsClass)) return false;
      }
      if (state.studentsStatus && s.status !== state.studentsStatus) return false;
      return true;
    });
    return sortStudentsList(list, state.studentsSort);
  }

  function applyStudentsFilter() {
    const list = studentsFilteredList();
    const all = state.studentsSize === "all";
    const size = all ? Math.max(1, list.length) : Number(state.studentsSize) || 10;
    const pages = list.length ? Math.ceil(list.length / size) : 0;
    const page = Math.min(Math.max(0, state.studentsPage), Math.max(0, pages - 1));
    state.studentsPage = page;
    state.studentsTotal = list.length;
    state.studentsPages = pages;
    state.studentsRows = all ? list : list.slice(page * size, page * size + size);
  }

  function studentsSummary() {
    const total = state.studentsTotal || 0;
    if (state.studentsLoading && !state.studentsRows.length) return "Загружаем…";
    if (studentsFilterActive()) {
      if (!total) return "Ничего не найдено";
      return `Найдено: ${total} из ${state.studentsAll.length}`;
    }
    return total ? `${total} ${plural(total, "обучающийся", "обучающихся", "обучающихся")}` : "Список обучающихся";
  }

  function renderStudentsResults() {
    const total = state.studentsTotal || 0;
    const allOnPage = state.studentsSize === "all";
    const size = allOnPage ? Math.max(1, total) : Number(state.studentsSize) || 10;
    const page = state.studentsPage;
    const pages = allOnPage ? 0 : state.studentsPages;
    const from = total ? page * size + 1 : 0;
    const to = Math.min(total, (page + 1) * size);
    const classOptions = (state.allClasses || [])
      .map((c) => `<option value="${esc(c.id)}" ${c.id === state.studentsClass ? "selected" : ""}>${esc(c.label)}</option>`)
      .join("");
    const parallelSet = new Set();
    for (const c of state.allClasses || []) {
      const level = String(c.level ?? "").trim();
      if (level) parallelSet.add(level);
    }
    for (const s of state.studentsAll) {
      for (const p of studentParallelValues(s)) parallelSet.add(p);
    }
    const parallelOptions = [...parallelSet]
      .sort((a, b) => Number(a) - Number(b) || a.localeCompare(b, "ru", { numeric: true }))
      .map((p) => `<option value="${esc(p)}" ${p === state.studentsParallel ? "selected" : ""}>${esc(p)}-е классы</option>`)
      .join("");
    let body;
    if (state.studentsLoading && !state.studentsRows.length) {
      body = `<div class="empty"><div class="big">${ic("users", 42)}</div><h3 style="margin:0 0 4px">Загружаем учеников…</h3><p class="muted" style="margin:0">Это может занять несколько секунд.</p></div>`;
    } else if (state.studentsError) {
      body = `<div class="empty"><div class="big">${ic("users", 42)}</div><h3 style="margin:0 0 4px">Не удалось загрузить список</h3><p class="muted" style="margin:0">${esc(state.studentsError)}</p><div style="margin-top:12px"><button class="btn" data-act="refresh">${ic("refresh", 15)} Повторить</button></div></div>`;
    } else if (!state.studentsRows.length) {
      body = studentsFilterActive()
        ? `<div class="empty"><div class="big">${ic("users", 42)}</div><h3 style="margin:0 0 4px">Ничего не найдено</h3><p class="muted" style="margin:0">Измените поиск или фильтры.</p><div style="margin-top:12px"><button class="btn sm" data-act="students-reset">${ic("close", 13)} Сбросить фильтры</button></div></div>`
        : `<div class="empty"><div class="big">${ic("users", 42)}</div><h3 style="margin:0 0 4px">Ученики не найдены</h3><p class="muted" style="margin:0">В школе нет активных обучающихся или нет прав на просмотр.</p></div>`;
    } else {
      body = `
        <div class="tbl-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th class="num">№</th>
                <th>ФИО обучающегося</th>
                <th>Класс</th>
                <th>Дата рождения</th>
                <th>Статус</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${state.studentsRows.map((s, i) => `
                <tr>
                  <td class="num">${page * size + i + 1}</td>
                  <td><b>${esc(studentCardName(s))}</b></td>
                  <td>${esc(classLabels(s.classes))}</td>
                  <td>${esc(dateLabel(s.birthdate))}</td>
                  <td><span class="pill">${esc(statusLabel(s.status))}</span></td>
                  <td style="text-align:right;white-space:nowrap"><button class="btn sm" data-act="open-student" data-id="${esc(s.profile_id)}">Карточка</button> <button class="btn sm" data-act="open-student-perf" data-id="${esc(s.profile_id)}">Успеваемость</button></td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>`;
    }
    const pager = pages > 1
      ? `<div class="grid-toolbar" style="justify-content:center;margin-top:12px">
          <button class="btn sm" data-act="students-page" data-page="${page - 1}" ${page <= 0 ? "disabled" : ""}>← Назад</button>
          ${studentsPageItems(page, pages).map((n) => n === "…"
            ? `<span class="muted">…</span>`
            : `<button class="btn sm" data-act="students-page" data-page="${n}" ${n === page ? "disabled" : ""}>${n + 1}</button>`).join("")}
          <button class="btn sm" data-act="students-page" data-page="${page + 1}" ${page >= pages - 1 ? "disabled" : ""}>Вперёд →</button>
        </div>`
      : "";
    return `
      <div class="grid-toolbar" style="margin-bottom:8px">
        <span class="muted">${total ? `Показаны ${from}–${to} из ${total}` : studentsFilterActive() ? "Ничего не найдено" : "Данные ещё не загружены"}</span>
        <span class="grow"></span>
        <span class="pill">${ic("users", 13)} Режим завуча</span>
      </div>
      <div class="grid-toolbar" style="margin-bottom:10px">
        <select class="select" data-act="students-parallel" title="Фильтр по параллели" style="width:150px">
          <option value="">Все параллели</option>
          ${parallelOptions}
        </select>
        <select class="select" data-act="students-class" title="Фильтр по классу" style="width:180px">
          <option value="">Все классы</option>
          ${classOptions}
        </select>
        <select class="select" data-act="students-status" title="Фильтр по статусу" style="width:165px">
          <option value="">Все статусы</option>
          <option value="ACTIVE" ${state.studentsStatus === "ACTIVE" ? "selected" : ""}>Активные</option>
          <option value="MOVED" ${state.studentsStatus === "MOVED" ? "selected" : ""}>Переведённые</option>
          <option value="EXCLUDED" ${state.studentsStatus === "EXCLUDED" ? "selected" : ""}>Отчисленные</option>
          <option value="GRADUATED" ${state.studentsStatus === "GRADUATED" ? "selected" : ""}>Выпускники</option>
        </select>
        <select class="select" data-act="students-sort" title="Сортировка учеников" style="width:190px">
          <option value="original" ${state.studentsSort === "original" ? "selected" : ""}>По порядку</option>
          <option value="name-asc" ${state.studentsSort === "name-asc" ? "selected" : ""}>ФИО А–Я</option>
          <option value="name-desc" ${state.studentsSort === "name-desc" ? "selected" : ""}>ФИО Я–А</option>
          <option value="class-asc" ${state.studentsSort === "class-asc" ? "selected" : ""}>Класс ↑</option>
          <option value="class-desc" ${state.studentsSort === "class-desc" ? "selected" : ""}>Класс ↓</option>
          <option value="birth-asc" ${state.studentsSort === "birth-asc" ? "selected" : ""}>Дата рождения ↑</option>
          <option value="birth-desc" ${state.studentsSort === "birth-desc" ? "selected" : ""}>Дата рождения ↓</option>
          <option value="status" ${state.studentsSort === "status" ? "selected" : ""}>По статусу</option>
        </select>
        ${studentsCustomized() ? `<button class="btn sm" data-act="students-reset" title="Сбросить поиск, фильтры и сортировку">${ic("close", 13)} Сбросить</button>` : ""}
      </div>
      ${body}
      ${pager}
    `;
  }

  function refreshStudentsResults() {
    if (!state.open || state.view !== "students") return;
    const box = shadow.getElementById("students-results");
    if (box) box.innerHTML = renderStudentsResults();
    else renderMain();
    const summary = shadow.getElementById("students-summary");
    if (summary) summary.textContent = studentsSummary();
  }

  function renderStudentsView() {
    if (!state.headTeacher) {
      return `<div class="empty"><div class="big">${ic("users", 42)}</div><h3 style="margin:0 0 4px">Раздел недоступен</h3><p class="muted" style="margin:0">Список учеников школы доступен завучу.</p></div>`;
    }
    if (state.studentCard) return renderStudentCardView();
    const size = state.studentsSize;
    return `
      <div class="page-head">
        <div class="grow">
          <h2>Ученики</h2>
          <p><span id="students-summary">${esc(studentsSummary())}</span>${state.school?.label ? ` · ${esc(state.school.label)}` : ""}</p>
        </div>
        <div class="head-actions">
          <input class="inp" type="search" data-act="students-search" placeholder="Поиск по ФИО или классу…" value="${esc(state.studentsSearch)}" style="width:240px">
          <select class="select" data-act="students-size" title="Учеников на странице">
            ${[10, 20, 50].map((n) => `<option value="${n}" ${n === size ? "selected" : ""}>${n} на странице</option>`).join("")}
            <option value="all" ${size === "all" ? "selected" : ""}>Все</option>
          </select>
          <button class="btn" data-act="refresh" ${state.studentsLoading ? "disabled" : ""}>${ic("refresh", 15)} Обновить</button>
        </div>
      </div>
      <div id="students-results">${renderStudentsResults()}</div>
    `;
  }

  async function ensureAllStudents() {
    if (state.studentsAllLoaded) return state.studentsAll;
    if (state.studentsAllPromise) return state.studentsAllPromise;
    state.studentsAllPromise = (async () => {
      const all = [];
      let page = 0;
      let pages = 1;
      do {
        const data = await api(`/institution/schools/${state.school.id}/students/page?q=${encodeURIComponent("{}")}&page=${page}&size=500`);
        all.push(...(Array.isArray(data?.content) ? data.content : []));
        pages = Number(data?.total_pages) || 1;
        page += 1;
      } while (page < pages);
      let byStudent = {};
      if (all.length && state.year?.uuid) {
        byStudent = await api(`/education/planning/schools/${state.school.id}/classes/by_students`, {
          method: "POST",
          body: { school_period: state.year.uuid, students: all.map((s) => s.profile_id) },
        });
      }
      state.studentsAll = all.map((s) => ({
        ...s,
        classes: Array.isArray(byStudent?.[s.profile_id]) ? byStudent[s.profile_id] : [],
      }));
      state.studentsAllLoaded = true;
      return state.studentsAll;
    })();
    try {
      return await state.studentsAllPromise;
    } finally {
      state.studentsAllPromise = null;
    }
  }

  async function loadStudentsPage(page = state.studentsPage) {
    if (!state.headTeacher) return;
    const size = state.studentsSize;
    const req = ++state.studentsReqId;
    const query = state.studentsSearch.trim();
    const safePage = Math.max(0, Number(page) || 0);
    state.studentsLoading = true;
    state.studentsError = null;
    state.studentsPage = safePage;
    refreshStudentsResults();
    try {
      const needAll = query || studentsFilterActive() || state.studentsSort !== "original" || size === "all";
      if (needAll || state.studentsAllLoaded) {
        await ensureAllStudents();
        if (req !== state.studentsReqId) return;
        applyStudentsFilter();
      } else {
        const pageSize = Number(size) || 10;
        const data = await api(`/institution/schools/${state.school.id}/students/page?q=${encodeURIComponent("{}")}&page=${safePage}&size=${pageSize}`);
        if (req !== state.studentsReqId) return;
        const content = Array.isArray(data?.content) ? data.content : [];
        state.studentsTotal = Number(data?.total_elements) || 0;
        state.studentsPages = Number(data?.total_pages) || Math.ceil(state.studentsTotal / pageSize) || 0;
        let byStudent = {};
        if (content.length && state.year?.uuid) {
          byStudent = await api(`/education/planning/schools/${state.school.id}/classes/by_students`, {
            method: "POST",
            body: { school_period: state.year.uuid, students: content.map((s) => s.profile_id) },
          });
          if (req !== state.studentsReqId) return;
        }
        state.studentsRows = content.map((s) => ({
          ...s,
          classes: Array.isArray(byStudent?.[s.profile_id]) ? byStudent[s.profile_id] : [],
        }));
      }
    } catch (e) {
      if (req !== state.studentsReqId) return;
      state.studentsRows = [];
      if (e instanceof AuthError) {
        state.authError = true;
      } else {
        state.studentsError = e?.message || "Неизвестная ошибка";
      }
    } finally {
      if (req === state.studentsReqId) {
        state.studentsLoading = false;
        refreshStudentsResults();
      }
    }
  }

  function reloadStudents() {
    state.studentsAll = [];
    state.studentsAllLoaded = false;
    state.studentsAllPromise = null;
    state.studentsPage = 0;
    state.studentsRows = [];
    loadStudentsPage(0);
  }

  /* ------------------------------------------------------------------ */
  /* Работники                                                          */
  /* ------------------------------------------------------------------ */

  function teacherNameKey(name) {
    return String(name || "").trim().toLowerCase().replace(/\s+/g, " ");
  }

  function employeeName(e) {
    if (!e) return "";
    if (e.last_name || e.first_name || e.middle_name) {
      return [e.last_name, e.first_name, e.middle_name].filter(Boolean).join(" ");
    }
    const main = e.rios_profile_main?.rios_data;
    if (main?.last_name || main?.first_name || main?.middle_name) {
      return [main.last_name, main.first_name, main.middle_name].filter(Boolean).join(" ");
    }
    return fullName(e);
  }

  function teacherLabelsText(values) {
    const labels = [...new Set(values)].filter(Boolean).sort((a, b) => a.localeCompare(b, "ru", { numeric: true }));
    if (!labels.length) return "—";
    if (labels.length <= 2) return labels.join(", ");
    return `${labels.slice(0, 2).join(", ")} +${labels.length - 2}`;
  }

  function teacherLabelsTitle(values) {
    return [...new Set(values)].filter(Boolean).sort((a, b) => a.localeCompare(b, "ru", { numeric: true })).join(", ");
  }

  function teacherClassIds(rec) {
    return new Set([...rec.classes.keys(), ...rec.classTeacher.keys()]);
  }

  function teacherMatchesQuery(rec, query) {
    if (!query) return true;
    const haystack = [
      rec.name,
      rec.position,
      ...rec.subjects,
      ...rec.classes.values(),
      ...rec.classTeacher.values(),
    ].join(" ").toLowerCase();
    return haystack.includes(query);
  }

  function teachersFilterActive() {
    return !!state.teachersSearch.trim() || !!state.teachersSubject || !!state.teachersClass || !!state.teachersRole;
  }

  function teachersCustomized() {
    return teachersFilterActive() || state.teachersSort !== "original";
  }

  function sortTeachersList(list, sort) {
    if (sort === "original") return list;
    const byName = (a, b) => a.name.localeCompare(b.name, "ru");
    return [...list].sort((a, b) => {
      if (sort === "name-asc") return byName(a, b);
      if (sort === "name-desc") return byName(b, a);
      if (sort === "subjects-desc") return b.subjects.size - a.subjects.size || byName(a, b);
      if (sort === "classes-desc") return teacherClassIds(b).size - teacherClassIds(a).size || byName(a, b);
      if (sort === "load-desc") return b.assignments.length - a.assignments.length || byName(a, b);
      return byName(a, b);
    });
  }

  function teachersFilteredList() {
    const query = state.teachersSearch.trim().toLowerCase();
    const list = (state.teachersAll || []).filter((rec) => {
      if (!teacherMatchesQuery(rec, query)) return false;
      if (state.teachersSubject && !rec.subjects.has(state.teachersSubject)) return false;
      if (state.teachersClass && !teacherClassIds(rec).has(state.teachersClass)) return false;
      if (state.teachersRole === "subject" && !rec.subjects.size) return false;
      if (state.teachersRole === "class" && !rec.classTeacher.size) return false;
      return true;
    });
    return sortTeachersList(list, state.teachersSort);
  }

  function applyTeachersFilter() {
    const list = teachersFilteredList();
    const all = state.teachersSize === "all";
    const size = all ? Math.max(1, list.length) : Number(state.teachersSize) || 10;
    const pages = list.length ? Math.ceil(list.length / size) : 0;
    const page = Math.min(Math.max(0, state.teachersPage), Math.max(0, pages - 1));
    state.teachersPage = page;
    state.teachersTotal = list.length;
    state.teachersPages = pages;
    state.teachersRows = all ? list : list.slice(page * size, page * size + size);
  }

  function teachersSummary() {
    const total = state.teachersTotal || 0;
    if (state.teachersLoading && !state.teachersRows.length) return "Загружаем…";
    if (teachersFilterActive()) {
      if (!total) return "Ничего не найдено";
      return `Найдено: ${total} из ${state.teachersAll.length}`;
    }
    return total ? `${total} ${plural(total, "работник", "работника", "работников")}` : "Список работников";
  }

  async function ensureTeachers(force = false) {
    if (!state.headTeacher) return;
    if (state.teachersLoading) return;
    if (state.teachersBuilt && !force) return;
    const req = ++state.teachersReqId;
    state.teachersLoading = true;
    state.teachersError = null;
    refreshTeachersResults();
    try {
      const map = new Map();
      const record = (id, name) => {
        const cleanName = String(name || "").trim();
        const key = id ? `id:${id}` : cleanName ? `name:${teacherNameKey(cleanName)}` : "";
        if (!key) return null;
        let rec = map.get(key);
        if (!rec) {
          rec = {
            id: id || "",
            name: cleanName,
            position: "",
            employeeUuid: "",
            employment: null,
            termination: null,
            projectState: "",
            subjects: new Set(),
            classes: new Map(),
            classTeacher: new Map(),
            assignments: [],
          };
          map.set(key, rec);
        }
        if (!rec.id && id) rec.id = id;
        if ((!rec.name || rec.name === "Учитель") && cleanName && cleanName !== "Учитель") rec.name = cleanName;
        return rec;
      };

      let employees = [];
      try {
        const data = await api(
          `/institution/schools/${state.school.id}/employees/page?q=${encodeURIComponent("{}")}&page=0&size=500`
        );
        employees = Array.isArray(data?.content) ? data.content : [];
      } catch (e) {
        if (e instanceof AuthError) throw e;
      }
      for (const e of employees) {
        const rec = record(e.profile_id, employeeName(e));
        if (!rec) continue;
        rec.position = e.current_position || rec.position || "";
        rec.employeeUuid = e.uuid || rec.employeeUuid || "";
        rec.employment = e.dt_employment || rec.employment || null;
        rec.termination = e.dt_termination || rec.termination || null;
        rec.projectState = e.project?.state || rec.projectState || "";
      }

      for (const t of state.schoolTeachers || []) record(t.id, t.name);

      const seenAssignments = new Set();
      for (const a of [...(state.allAssignments || []), ...(state.assignments || [])]) {
        if (!a || (!a.teacherId && !a.teacherName)) continue;
        const dedupe = a.key || `${a.classId}:${a.subjectUuid}:${a.groupId}`;
        if (seenAssignments.has(dedupe)) continue;
        seenAssignments.add(dedupe);
        const rec = record(a.teacherId, a.teacherName);
        if (!rec) continue;
        if (a.subjectName) rec.subjects.add(a.subjectName);
        if (a.classId) rec.classes.set(a.classId, a.classLabel || a.className || "Класс");
        rec.assignments.push(a);
      }

      for (const c of state.allClasses || []) {
        if (!c.teacherId) continue;
        const rec = record(c.teacherId, "");
        if (rec) rec.classTeacher.set(c.id, c.label || "Класс");
      }

      const needNames = [...map.values()].filter((r) => r.id && (!r.name || r.name === "Учитель"));
      await mapLimit(needNames, 4, async (rec) => {
        const classId = [...rec.classTeacher.keys()][0];
        if (!classId) return;
        try {
          const detail = await api(`/education/planning/schools/${state.school.id}/classes/${classId}`);
          if (detail?.teacher) rec.name = fullName(detail.teacher) || rec.name;
        } catch (e) {
          if (e instanceof AuthError) throw e;
        }
      });

      if (req !== state.teachersReqId) return;
      const records = [...map.values()].map((r) => ({ ...r, name: r.name || "Учитель" }));
      records.sort((a, b) => a.name.localeCompare(b.name, "ru"));
      state.teachersAll = records;
      state.teachersBuilt = true;
      applyTeachersFilter();
    } catch (e) {
      if (req === state.teachersReqId) state.teachersError = e?.message || "Не удалось загрузить работников";
    } finally {
      if (req === state.teachersReqId) {
        state.teachersLoading = false;
        refreshTeachersResults();
      }
    }
  }

  function reloadTeachers() {
    state.teachersAll = [];
    state.teachersBuilt = false;
    state.teachersPage = 0;
    state.teachersRows = [];
    ensureTeachers(true);
  }

  function renderTeachersResults() {
    const total = state.teachersTotal || 0;
    const allOnPage = state.teachersSize === "all";
    const size = allOnPage ? Math.max(1, total) : Number(state.teachersSize) || 10;
    const page = state.teachersPage;
    const pages = allOnPage ? 0 : state.teachersPages;
    const from = total ? page * size + 1 : 0;
    const to = Math.min(total, (page + 1) * size);
    const subjectOptions = [...new Set((state.teachersAll || []).flatMap((r) => [...r.subjects]))]
      .sort((a, b) => a.localeCompare(b, "ru"))
      .map((s) => `<option value="${esc(s)}" ${s === state.teachersSubject ? "selected" : ""}>${esc(s)}</option>`)
      .join("");
    const classOptions = [...(state.allClasses || [])]
      .sort((a, b) => a.level - b.level || a.label.localeCompare(b.label, "ru"))
      .map((c) => `<option value="${esc(c.id)}" ${c.id === state.teachersClass ? "selected" : ""}>${esc(c.label)}</option>`)
      .join("");
    let body;
    if (state.teachersLoading && !state.teachersRows.length) {
      body = `<div class="empty"><div class="big">${ic("users", 42)}</div><h3 style="margin:0 0 4px">Загружаем работников…</h3><p class="muted" style="margin:0">Это может занять несколько секунд.</p></div>`;
    } else if (state.teachersError) {
      body = `<div class="empty"><div class="big">${ic("users", 42)}</div><h3 style="margin:0 0 4px">Не удалось загрузить список</h3><p class="muted" style="margin:0">${esc(state.teachersError)}</p><div style="margin-top:12px"><button class="btn" data-act="refresh">${ic("refresh", 15)} Повторить</button></div></div>`;
    } else if (!state.teachersRows.length) {
      body = teachersFilterActive()
        ? `<div class="empty"><div class="big">${ic("users", 42)}</div><h3 style="margin:0 0 4px">Ничего не найдено</h3><p class="muted" style="margin:0">Измените поиск или фильтры.</p><div style="margin-top:12px"><button class="btn sm" data-act="teachers-reset">${ic("close", 13)} Сбросить фильтры</button></div></div>`
        : `<div class="empty"><div class="big">${ic("users", 42)}</div><h3 style="margin:0 0 4px">Работники не найдены</h3><p class="muted" style="margin:0">В школе нет данных о работниках.</p></div>`;
    } else {
      body = `
        <div class="tbl-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th class="num">№</th>
                <th>ФИО работника</th>
                <th>Должность</th>
                <th>Предметы</th>
                <th>Классы</th>
                <th>Классное руководство</th>
                <th>Нагрузка</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${state.teachersRows.map((t, i) => `
                <tr>
                  <td class="num">${page * size + i + 1}</td>
                  <td><b>${esc(t.name)}</b></td>
                  <td>${esc(t.position || "—")}</td>
                  <td title="${esc(teacherLabelsTitle(t.subjects))}">${esc(teacherLabelsText(t.subjects))}</td>
                  <td title="${esc(teacherLabelsTitle(t.classes.values()))}">${esc(teacherLabelsText(t.classes.values()))}</td>
                  <td title="${esc(teacherLabelsTitle(t.classTeacher.values()))}">${esc(teacherLabelsText(t.classTeacher.values()))}</td>
                  <td>${t.assignments.length ? `${t.assignments.length} ${plural(t.assignments.length, "журнал", "журнала", "журналов")}` : "—"}</td>
                  <td style="text-align:right;white-space:nowrap">${t.id ? `<button class="btn sm" data-act="employee-card" data-id="${esc(t.id)}">Карточка</button>` : ""}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>`;
    }
    const pager = pages > 1
      ? `<div class="grid-toolbar" style="justify-content:center;margin-top:12px">
          <button class="btn sm" data-act="teachers-page" data-page="${page - 1}" ${page <= 0 ? "disabled" : ""}>← Назад</button>
          ${studentsPageItems(page, pages).map((n) => n === "…"
            ? `<span class="muted">…</span>`
            : `<button class="btn sm" data-act="teachers-page" data-page="${n}" ${n === page ? "disabled" : ""}>${n + 1}</button>`).join("")}
          <button class="btn sm" data-act="teachers-page" data-page="${page + 1}" ${page >= pages - 1 ? "disabled" : ""}>Вперёд →</button>
        </div>`
      : "";
    return `
      <div class="grid-toolbar" style="margin-bottom:8px">
        <span class="muted">${total ? `Показаны ${from}–${to} из ${total}` : teachersFilterActive() ? "Ничего не найдено" : "Данные ещё не загружены"}</span>
        <span class="grow"></span>
        <span class="pill">${ic("users", 13)} Режим завуча</span>
      </div>
      <div class="grid-toolbar" style="margin-bottom:10px">
        <select class="select" data-act="teachers-subject" title="Фильтр по предмету" style="width:190px">
          <option value="">Все предметы</option>
          ${subjectOptions}
        </select>
        <select class="select" data-act="teachers-class" title="Фильтр по классу" style="width:170px">
          <option value="">Все классы</option>
          ${classOptions}
        </select>
        <select class="select" data-act="teachers-role" title="Фильтр по роли" style="width:175px">
          <option value="">Все работники</option>
          <option value="subject" ${state.teachersRole === "subject" ? "selected" : ""}>Педагоги</option>
          <option value="class" ${state.teachersRole === "class" ? "selected" : ""}>Классные руководители</option>
        </select>
        <select class="select" data-act="teachers-sort" title="Сортировка работников" style="width:180px">
          <option value="original" ${state.teachersSort === "original" ? "selected" : ""}>По порядку</option>
          <option value="name-asc" ${state.teachersSort === "name-asc" ? "selected" : ""}>ФИО А–Я</option>
          <option value="name-desc" ${state.teachersSort === "name-desc" ? "selected" : ""}>ФИО Я–А</option>
          <option value="subjects-desc" ${state.teachersSort === "subjects-desc" ? "selected" : ""}>Больше предметов</option>
          <option value="classes-desc" ${state.teachersSort === "classes-desc" ? "selected" : ""}>Больше классов</option>
          <option value="load-desc" ${state.teachersSort === "load-desc" ? "selected" : ""}>Больше нагрузки</option>
        </select>
        ${teachersCustomized() ? `<button class="btn sm" data-act="teachers-reset" title="Сбросить поиск, фильтры и сортировку">${ic("close", 13)} Сбросить</button>` : ""}
      </div>
      ${body}
      ${pager}
    `;
  }

  function refreshTeachersResults() {
    if (!state.open || state.view !== "teachers") return;
    const box = shadow.getElementById("teachers-results");
    if (box) box.innerHTML = renderTeachersResults();
    else renderMain();
    const summary = shadow.getElementById("teachers-summary");
    if (summary) summary.textContent = teachersSummary();
  }

  function renderTeachersView() {
    if (!state.headTeacher) {
      return `<div class="empty"><div class="big">${ic("users", 42)}</div><h3 style="margin:0 0 4px">Раздел недоступен</h3><p class="muted" style="margin:0">Список работников школы доступен завучу.</p></div>`;
    }
    if (state.employeeCard) return renderEmployeeCardView();
    const size = state.teachersSize;
    return `
      <div class="page-head">
        <div class="grow">
          <h2>Работники</h2>
          <p><span id="teachers-summary">${esc(teachersSummary())}</span>${state.school?.label ? ` · ${esc(state.school.label)}` : ""}</p>
        </div>
        <div class="head-actions">
          <input class="inp" type="search" data-act="teachers-search" placeholder="Поиск по ФИО, должности, предмету или классу…" value="${esc(state.teachersSearch)}" style="width:260px">
          <select class="select" data-act="teachers-size" title="Работников на странице">
            ${[10, 20, 50].map((n) => `<option value="${n}" ${n === size ? "selected" : ""}>${n} на странице</option>`).join("")}
            <option value="all" ${size === "all" ? "selected" : ""}>Все</option>
          </select>
          <button class="btn" data-act="refresh" ${state.teachersLoading ? "disabled" : ""}>${ic("refresh", 15)} Обновить</button>
        </div>
      </div>
      <div id="teachers-results">${renderTeachersResults()}</div>
    `;
  }

  function openStudentPerformance(profileId) {
    const row = state.studentsRows.find((s) => s.profile_id === profileId);
    if (!row) return;
    const perf = {
      kind: "student-perf",
      studentId: profileId,
      student: row,
      classes: row.classes || [],
      quarter: state.quarter || state.quarters[0]?.id || "FIRST_QUARTER",
      perfCache: {},
      perfLoading: false,
      perfError: null,
    };
    state.perf = perf;
    setView("student-perf");
    loadStudentPerformance(perf, perf.quarter);
  }

  function refreshStudentPerformance() {
    const perf = state.perf;
    if (!perf) return;
    perf.perfCache = {};
    perf.perfError = null;
    perf.perfLoading = false;
    loadStudentPerformance(perf, perf.quarter);
  }

  function renderStudentPerformanceView() {
    const perf = state.perf;
    if (!perf?.student) {
      return `<div class="empty"><div class="big">${ic("users", 42)}</div><h3 style="margin:0 0 4px">Ученик не выбран</h3><p class="muted" style="margin:0">Вернитесь к списку учеников.</p><div style="margin-top:12px"><button class="btn" data-act="view" data-view="students">К списку учеников</button></div></div>`;
    }
    const classes = classLabels(perf.classes);
    return `
      <div class="page-head">
        <div class="grow">
          <button class="btn sm" data-act="view" data-view="students" style="margin-bottom:8px">← Ученики</button>
          <h2>${esc(studentCardName(perf.student))}</h2>
          <p>${classes !== "—" ? `${esc(classes)} · ` : ""}успеваемость за учебный год</p>
        </div>
        <div class="head-actions">
          <button class="btn" data-act="refresh-perf" ${perf.perfLoading ? "disabled" : ""}>${ic("refresh", 15)} Обновить</button>
        </div>
      </div>
      ${renderStudentPerformance(perf, true)}
    `;
  }

  async function openStudentCard(profileId) {
    const row =
      (state.studentsRows || []).find((s) => s.profile_id === profileId) ||
      (state.studentsAll || []).find((s) => s.profile_id === profileId);
    if (!row) return;
    state.modal = null;
    state.studentCard = {
      studentId: profileId,
      row,
      student: null,
      classes: Array.isArray(row.classes) ? row.classes : [],
      tab: "info",
      quarter: state.quarter || state.quarters[0]?.id || "FIRST_QUARTER",
      perfCache: {},
      perfLoading: false,
      perfError: null,
      loadError: null,
    };
    if (state.view !== "students") {
      state.view = "students";
      renderSidebar();
    }
    renderMain();
    shadow.getElementById("main")?.scrollTo?.({ top: 0 });
    try {
      const s = await api(`/institution/schools/${state.school.id}/students/${profileId}`);
      if (state.studentCard?.studentId !== profileId) return;
      state.studentCard = {
        ...state.studentCard,
        student: s,
        classes: Array.isArray(s?.classes) && s.classes.some((c) => c && (c.uuid || c.id || c.level || c.label))
          ? s.classes
          : state.studentCard.classes,
      };
    } catch (e) {
      if (state.studentCard?.studentId !== profileId) return;
      state.studentCard = {
        ...state.studentCard,
        loadError: e?.message || "Не удалось загрузить карточку",
      };
    }
    renderMain();
  }

  function renderStudentCardView() {
    const c = state.studentCard;
    if (!c) return "";
    const student = c.student || c.row;
    const status = c.student ? statusLabel(c.student.status) : "";
    return `
      <div class="page-head">
        <div class="grow">
          <button class="btn sm" data-act="student-back">${ic("arrowLeft", 14)} К списку учеников</button>
          <h2 style="margin-top:10px">${esc(studentCardName(student))}</h2>
          <p>${esc([classLabels(c.classes), status].filter((x) => x && x !== "—").join(" · ") || "Карточка обучающегося")}</p>
        </div>
      </div>
      <div class="panel emp-card student-card">${renderStudentCardContent(c)}</div>
    `;
  }

  function employeeAddress(p) {
    return [
      p?.address_post_index,
      p?.address_region,
      p?.address_district,
      p?.address_settlement,
      p?.address_street_type_name,
      p?.address_street,
      p?.address_house,
      p?.address_housing,
      p?.address_building_number,
    ].filter(Boolean).join(", ");
  }

  async function openEmployeeCard(profileId) {
    const row =
      (state.teachersRows || []).find((t) => t.id === profileId) ||
      (state.teachersAll || []).find((t) => t.id === profileId);
    if (!row) return;
    state.modal = null;
    state.employeeCard = {
      employeeId: profileId,
      employee: row,
      profile: null,
      work: null,
      classes: null,
      subjects: null,
      loading: true,
      error: null,
    };
    if (state.view !== "teachers") {
      state.view = "teachers";
      renderSidebar();
    }
    renderMain();
    shadow.getElementById("main")?.scrollTo?.({ top: 0 });
    const safe = async (path) => {
      try {
        return await api(path);
      } catch (e) {
        if (e instanceof AuthError) throw e;
        return null;
      }
    };
    try {
      const [profile, work, classes, subjects] = await Promise.all([
        safe(`/institution/schools/${state.school.id}/employees/profileid/${profileId}`),
        safe(`/institution/schools/${state.school.id}/employees/${profileId}/work`),
        safe(`/education/planning/schools/${state.school.id}/classes/by_teacher/${profileId}`),
        safe(`/institution/schools/${state.school.id}/educational_school_subjects/by_teacher/${profileId}`),
      ]);
      if (state.employeeCard?.employeeId !== profileId) return;
      state.employeeCard = {
        ...state.employeeCard,
        profile,
        work,
        classes,
        subjects,
        loading: false,
        error: profile ? null : "Не удалось загрузить личное дело работника",
      };
    } catch (e) {
      if (state.employeeCard?.employeeId !== profileId) return;
      state.employeeCard = {
        ...state.employeeCard,
        loading: false,
        error: e?.message || "Не удалось загрузить карточку работника",
      };
    }
    renderMain();
  }

  function renderEmployeeCardView() {
    const c = state.employeeCard;
    if (!c) return "";
    const name = employeeName(c.profile) || c.employee?.name || "Карточка работника";
    const workMain = c.work?.rios_work_in_education_sector_main?.rios_data || {};
    const position = workMain.current_position_name || c.profile?.current_position || c.employee?.position || "";
    const terminated = c.profile?.dt_termination || c.employee?.termination;
    const status = c.profile || c.employee ? (terminated ? "Уволен" : "Работает") : "";
    return `
      <div class="page-head">
        <div class="grow">
          <button class="btn sm" data-act="employee-back">${ic("arrowLeft", 14)} К списку работников</button>
          <h2 style="margin-top:10px">${esc(name)}</h2>
          <p>${esc([position, status].filter(Boolean).join(" · ") || "Карточка работника")}</p>
        </div>
      </div>
      <div class="panel emp-card">${renderEmployeeCardBody(c)}</div>
    `;
  }

  function renderEmployeeCardBody(m) {
    if (m.loading) {
      return `<div class="empty"><p class="muted" style="margin:0">Загружаем карточку…</p></div>`;
    }
    if (m.error) {
      return `<div class="empty"><p class="muted" style="margin:0">${esc(m.error)}</p></div>`;
    }
    const p = m.profile || {};
    const w = m.work || {};
    const main = p.rios_profile_main?.rios_data || {};
    const contacts = p.rios_profile_contacts?.rios_data || {};
    const workMain = w.rios_work_in_education_sector_main?.rios_data || {};
    const name = employeeName(p) || m.employee?.name || "—";
    const position = workMain.current_position_name || p.current_position || m.employee?.position || "—";
    const classes = (Array.isArray(m.classes) ? m.classes : [])
      .map((c) => classLabelFrom(c) || c.label || "")
      .filter(Boolean);
    const subjects = (Array.isArray(m.subjects) ? m.subjects : [])
      .map((s) => s.summary || s.subject?.as_json?.subject?.summary || s.short_name || "")
      .filter(Boolean);
    const status = p.dt_termination || m.employee?.termination ? "Уволен" : "Работает";
    const load = m.employee?.assignments?.length || 0;
    const rows = [
      ["ФИО", name],
      ["Должность", position],
      ["Статус", status],
      ["Пол", main.gender_name],
      ["Дата приёма", dateLabel(p.dt_employment)],
      ["Дата увольнения", dateLabel(p.dt_termination)],
      ["Телефон", contacts.mobile_phone_number || contacts.home_phone_number],
      ["Электронная почта", contacts.email],
      ["Адрес", employeeAddress(p)],
      ["Классное руководство", classes.join(", ")],
      ["Предметы", subjects.join(", ")],
      ["Нагрузка", load ? `${load} ${plural(load, "журнал", "журнала", "журналов")}` : ""],
    ];
    return `<div class="card-grid">
      ${rows.map(([k, v]) => `<div class="muted">${esc(k)}</div><div>${esc(v || "—")}</div>`).join("")}
    </div>`;
  }

  function renderStudentCardBody(s, classes) {
    const address = [
      s.address_post_index,
      s.address_region,
      s.address_district,
      s.address_settlement,
      s.address_street_type_name,
      s.address_street,
      s.address_house,
      s.address_housing,
      s.address_building_number,
    ].filter(Boolean).join(", ");
    const rows = [
      ["Класс", classLabels(classes)],
      ["Дата рождения", dateLabel(s.birthdate)],
      ["Пол", s.gender],
      ["Статус", statusLabel(s.status)],
      ["Дата зачисления", dateLabel(s.dt_admission)],
      ["Адрес", address],
      ["Телефон", s.phone_number],
      ["Гражданство", s.citizenship],
      ["Группа здоровья", s.health_group],
      ["Форма обучения", s.form_education],
      ["Иностранные языки", Array.isArray(s.foreign_languages) ? s.foreign_languages.join(", ") : s.foreign_languages],
    ];
    return `<div class="card-grid">
      ${rows.map(([k, v]) => `<div class="muted">${esc(k)}</div><div>${esc(v || "—")}</div>`).join("")}
    </div>`;
  }

  function renderStudentCardContent(m) {
    if (m.loadError) {
      return `<div class="empty"><p class="muted" style="margin:0">${esc(m.loadError)}</p></div>`;
    }
    if (!m.student) {
      return `<div class="empty"><p class="muted" style="margin:0">Загружаем карточку…</p></div>`;
    }
    const tab = m.tab === "perf" ? "perf" : "info";
    return `<div class="modal-tabs">
        <button class="btn sm ${tab === "info" ? "primary" : ""}" data-act="student-tab" data-tab="info">Общая информация</button>
        <button class="btn sm ${tab === "perf" ? "primary" : ""}" data-act="student-tab" data-tab="perf">Успеваемость</button>
      </div>
      ${tab === "perf" ? renderStudentPerformance(m) : renderStudentCardBody(m.student, m.classes)}`;
  }

  function renderStudentPerformance(m, full = false) {
    const quarter = state.quarters.find((q) => q.id === m.quarter) || state.quarters[0];
    const cache = m.perfCache?.[m.quarter];
    const select = state.quarters.length
      ? `<select class="select" data-act="student-quarter" style="width:auto;min-width:150px">
          ${state.quarters.map((q) => `<option value="${esc(q.id)}" ${q.id === m.quarter ? "selected" : ""}>${esc(q.label)}</option>`).join("")}
        </select>`
      : `<span class="muted">Четверти не найдены</span>`;
    let content = "";
    if (m.perfError) {
      content = `<div class="empty"><p class="muted" style="margin:0">${esc(m.perfError)}</p><div style="margin-top:10px"><button class="btn sm" data-act="student-quarter" data-quarter="${esc(m.quarter)}">Повторить</button></div></div>`;
    } else if (m.perfLoading || !cache) {
      content = `<div class="empty"><p class="muted" style="margin:0">Загружаем отметки${quarter ? ` за ${esc(quarter.label.toLowerCase())}` : ""}…</p></div>`;
    } else {
      const subjects = cache.subjects || [];
      const marks = subjects.flatMap((s) => s.marks || []);
      const average = avgOf(marks.map((x) => x.mark));
      content = `<div class="muted" style="margin-bottom:8px">${subjects.length} ${plural(subjects.length, "предмет", "предмета", "предметов")} · ${marks.length} ${plural(marks.length, "отметка", "отметки", "отметок")}${average ? ` · средний ${esc(average)}` : ""}</div>
        ${subjects.length ? renderStudentPerfMatrix(subjects, full) : `<div class="empty"><p class="muted" style="margin:0">Для этого ученика не найдены предметы.</p></div>`}`;
    }
    return `<div style="display:flex;align-items:center;gap:8px;margin:4px 0 12px">
        <span class="muted">Четверть</span>${select}
      </div>${content}`;
  }

  function perfDateKey(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return "";
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function renderStudentPerfMatrix(subjects, full = false) {
    const dateMap = new Map();
    for (const s of subjects) {
      for (const x of s.marks || []) {
        const key = perfDateKey(x.date);
        if (key && !dateMap.has(key)) dateMap.set(key, x.date);
      }
    }
    const dates = [...dateMap.entries()]
      .map(([key, date]) => ({ key, date }))
      .sort((a, b) => a.date - b.date);
    const columns = dates.length ? dates : [{ key: "none", date: null }];
    const head = columns.map((d) => `<th title="${d.date ? esc(fmtDate(d.date)) : ""}">${d.date ? fmtDay(d.date) : "Отметки"}</th>`).join("");
    const body = subjects.map((s) => {
      const byDate = new Map();
      for (const x of s.marks || []) {
        const key = perfDateKey(x.date);
        if (!key) continue;
        if (!byDate.has(key)) byDate.set(key, []);
        byDate.get(key).push(x);
      }
      const subjectAverage = s.error ? "" : avgOf((s.marks || []).map((x) => x.mark));
      const cells = s.error
        ? `<td class="perf-cell" colspan="${columns.length}"><span class="muted">Ошибка: ${esc(s.error)}</span></td>`
        : columns.map((d) => {
          const list = dates.length ? byDate.get(d.key) || [] : [];
          if (!list.length) return `<td class="perf-cell muted">—</td>`;
          const title = list
            .map((x) => [fmtDate(x.date), x.lesson?.topic, x.mark?.comment, x.mark?.type].filter(Boolean).join(" · "))
            .join("\n");
          return `<td class="perf-cell" title="${esc(title)}"><div class="perf-cell-marks">${list
            .map((x) => `<span class="chip ${toneForMark(x.mark?.mark)}">${esc(x.mark?.mark || "")}</span>`)
            .join("")}</div></td>`;
        }).join("");
      return `<tr><th class="perf-subject"><b>${esc(s.name)}</b>${s.teacher ? `<span class="muted">${esc(s.teacher)}</span>` : ""}${s.classLabel ? `<span class="muted">${esc(s.classLabel)}</span>` : ""}${!s.error ? `<span class="perf-avg">Средний балл <span class="v">${esc(subjectAverage || "—")}</span></span>` : ""}</th>${cells}</tr>`;
    }).join("");
    return `<div class="perf-matrix-wrap${full ? " perf-matrix-full" : ""}"><table class="perf-matrix">
      <thead><tr><th class="perf-subject">Предмет</th>${head}</tr></thead>
      <tbody>${body}</tbody>
    </table></div>`;
  }

  function perfTargetActive(m) {
    return !!m && (state.modal === m || state.perf === m || state.studentCard === m);
  }

  function renderPerfTarget(m) {
    if (state.modal === m) renderModal();
    else if (state.perf === m || state.studentCard === m) renderMain();
  }

  async function loadStudentPerformance(m, quarter) {
    if (!m || !perfTargetActive(m) || !m.student) return;
    m.quarter = quarter || m.quarter;
    if (m.perfLoading) return;
    if (m.perfCache?.[m.quarter]) {
      m.perfError = null;
      renderPerfTarget(m);
      return;
    }
    const studentId = m.studentId;
    m.perfLoading = true;
    m.perfError = null;
    renderPerfTarget(m);
    try {
      const classes = (m.classes || []).filter((c) => !c.dt_disbanded);
      const scope = classes.length ? classes : (m.classes || []);
      const defs = [];
      for (const cls of scope) {
        const subs = await api(`/education/planning/classes/${cls.uuid}/educational_subjects`);
        for (const sub of Array.isArray(subs) ? subs : []) {
          const templates = Array.isArray(sub.templates) ? sub.templates : [];
          const groups = [...new Set(templates.map((t) => t.study_group?.uuid).filter(Boolean))];
          if (!groups.length) groups.push(cls.uuid);
          const teacher = templates.find((t) => t.teacher)?.teacher;
          defs.push({
            name: sub.school_subject?.as_json?.summary || sub.school_subject?.as_json?.short_name || sub.summary || "Предмет",
            teacher: teacher ? fullName(teacher) : "",
            classLabel: classLabelFrom(cls),
            cls,
            groupIds: groups,
            subjectId: sub.uuid,
          });
        }
      }
      const subjects = await mapLimit(defs, 5, async (def) => {
        const found = new Map();
        try {
          for (const groupId of def.groupIds) {
            const data = await api(`/education/journal/schools/${state.school.id}/classes/${def.cls.uuid}/subjects/${def.subjectId}/lessons/whole?quarter=${encodeURIComponent(m.quarter)}&group_id=${encodeURIComponent(groupId)}`);
            const lessons = Array.isArray(data) ? data : data?.lessons || [];
            for (const lesson of lessons) {
              const raw = Array.isArray(lesson.student_marks)
                ? lesson.student_marks.find((m) => m && (m.student_id === studentId || m.student === studentId))
                : lesson.student_marks?.[studentId];
              if (!raw || !raw.mark) continue;
              if (!found.has(lesson.uuid)) {
                found.set(lesson.uuid, { date: lesson.start_ts, mark: raw, lesson });
              }
            }
          }
        } catch (e) {
          if (e instanceof AuthError) throw e;
          return { ...def, marks: [], error: e?.message || "Ошибка загрузки" };
        }
        return { ...def, marks: [...found.values()].sort((a, b) => (a.date || 0) - (b.date || 0)) };
      });
      if (!perfTargetActive(m)) return;
      subjects.sort((a, b) => a.name.localeCompare(b.name, "ru"));
      m.perfCache[m.quarter] = { subjects };
      m.perfError = null;
    } catch (e) {
      if (!perfTargetActive(m)) return;
      m.perfError = e?.message || "Не удалось загрузить успеваемость";
    } finally {
      if (perfTargetActive(m)) {
        m.perfLoading = false;
        renderPerfTarget(m);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Журнал                                                             */
  /* ------------------------------------------------------------------ */

  function effectiveMark(lesson, student) {
    const ch = state.changes.get(`${lesson.uuid}:${student.id}`);
    if (ch) {
      if (ch.delete) return null;
      return { ...ch, staged: true };
    }
    return lesson.student_marks?.[student.id] || null;
  }

  function normalizeLessonMarks(lessons) {
    for (const l of lessons || []) {
      if (Array.isArray(l.student_marks)) {
        const map = {};
        for (const m of l.student_marks) {
          if (m) map[m.student_id || m.student] = m;
        }
        l.student_marks = map;
      } else if (!l.student_marks) {
        l.student_marks = {};
      }
    }
  }

  function hasUnsaved() {
    return state.changes.size + state.lessonChanges.size + state.finalChanges.size > 0;
  }

  function draftMapCount() {
    return state.changes.size + state.lessonChanges.size + state.finalChanges.size;
  }

  /* ------------------------------------------------------------------ */
  /* Undo / Redo для несохранённых изменений                            */
  /* ------------------------------------------------------------------ */

  function historySnapshot() {
    return {
      changes: new Map(state.changes),
      lessonChanges: new Map(state.lessonChanges),
      finalChanges: new Map(state.finalChanges),
    };
  }

  function historySnapshotSignature(snapshot) {
    const sortEntries = (map) => [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
    const changes = sortEntries(snapshot.changes).map(([key, ch]) => [
      key,
      ch.mark ?? null,
      ch.kind ?? null,
      ch.type ?? null,
      ch.comment ?? "",
      !!ch.delete,
    ]);
    const lessons = sortEntries(snapshot.lessonChanges).map(([key, fields]) => [
      key,
      fields && typeof fields === "object"
        ? Object.keys(fields).sort().map((field) => [field, fields[field] ?? null])
        : fields ?? null,
    ]);
    const finals = sortEntries(snapshot.finalChanges).map(([key, ch]) => [
      key,
      ch.mark ?? null,
      ch.kind ?? null,
      !!ch.delete,
    ]);
    return JSON.stringify({ changes, lessons, finals });
  }

  function clearHistory() {
    state.undoStack.length = 0;
    state.redoStack.length = 0;
  }

  function withHistory(label, fn) {
    const before = historySnapshot();
    const beforeSig = historySnapshotSignature(before);
    fn();
    const afterSig = historySnapshotSignature(historySnapshot());
    if (afterSig === beforeSig) return false;
    state.undoStack.push({ label, snapshot: before });
    if (state.undoStack.length > 50) state.undoStack.shift();
    state.redoStack.length = 0;
    return true;
  }

  function restoreHistorySnapshot(snapshot) {
    state.changes = new Map(snapshot.changes);
    state.lessonChanges = new Map(snapshot.lessonChanges);
    state.finalChanges = new Map(snapshot.finalChanges);
    state.popover = null;
    renderPopover();
    state.sel.clear();
    state.anchor = null;
    state.focus = null;
    state.keyTarget = null;
    state.hover = null;
    state.hoverKey = null;
    state.hotCol = null;
    state.fracPending = null;
    syncDraftAfterClear();
    renderSidebar();
    renderMain();
  }

  function undoDraftAction() {
    if (!state.undoStack.length) return;
    const entry = state.undoStack.pop();
    state.redoStack.push({ label: entry.label, snapshot: historySnapshot() });
    restoreHistorySnapshot(entry.snapshot);
    toast(`Отменено: ${entry.label}`);
  }

  function redoDraftAction() {
    if (!state.redoStack.length) return;
    const entry = state.redoStack.pop();
    state.undoStack.push({ label: entry.label, snapshot: historySnapshot() });
    restoreHistorySnapshot(entry.snapshot);
    toast(`Повторено: ${entry.label}`);
  }

  function markHistoryLabel(mark, student) {
    const name = student ? fullName(student) : "ученик";
    return mark ? `отметка ${mark}, ${name}` : `очистка отметки, ${name}`;
  }

  function finalHistoryLabel(studentId, mark) {
    const student = (state.students || []).find((s) => s.id === studentId);
    const name = student ? fullName(student) : "ученик";
    return mark ? `итоговая ${mark}, ${name}` : `очистка итоговой, ${name}`;
  }

  function draftTimestampLabel(ts) {
    const d = new Date(Number(ts) || Date.now());
    return `${fmtDate(d.getTime())}, ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  function draftCountRecord(record) {
    return (
      (Array.isArray(record?.changes) ? record.changes.length : 0) +
      (Array.isArray(record?.lessons) ? record.lessons.length : 0) +
      (Array.isArray(record?.finals) ? record.finals.length : 0)
    );
  }

  function draftMetaFor(assignment) {
    if (!assignment) return null;
    const key = assignmentDraftKey(assignment);
    if (state.draftInfo?.key === key && draftMapCount() > 0) {
      return { ...state.draftInfo, count: draftMapCount() };
    }
    return state.drafts.get(key) || null;
  }

  function assignmentHasDraft(assignment) {
    return !!draftMetaFor(assignment);
  }

  function draftMetaTitle(meta) {
    if (!meta) return "";
    if (meta.pending) return "Черновик сохраняется автоматически";
    const count = Number(meta.count) || 0;
    const changes = count ? ` · ${count} ${plural(count, "изменение", "изменения", "изменений")}` : "";
    return `Черновик от ${draftTimestampLabel(meta.savedAt)}${changes}`;
  }

  function draftBadge(assignment) {
    const meta = draftMetaFor(assignment);
    if (!meta) return "";
    return `<span class="draft-tag" title="${esc(draftMetaTitle(meta))}">Черновик</span>`;
  }

  function assignmentDraftKey(assignment) {
    const a = assignment || state.active;
    if (!a) return "";
    return `${DRAFT_PREFIX}${[
      state.school?.id || "",
      a.classId || "",
      a.subjectUuid || a.subjectId || "",
      a.subjectType || "",
      state.quarter || "",
      a.groupId || "",
    ].join(":")}`;
  }

  function cancelDraftTimer() {
    if (state.draftTimer) {
      clearTimeout(state.draftTimer);
      state.draftTimer = null;
    }
  }

  async function draftStoreGet(key) {
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        const data = await chrome.storage.local.get(key);
        return data?.[key] || null;
      }
      return JSON.parse(localStorage.getItem(key) || "null");
    } catch {
      return null;
    }
  }

  async function draftStoreSet(key, value) {
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        await chrome.storage.local.set({ [key]: value });
      } else {
        localStorage.setItem(key, JSON.stringify(value));
      }
      return true;
    } catch {
      return false;
    }
  }

  async function draftStoreRemove(key) {
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        await chrome.storage.local.remove(key);
      } else {
        localStorage.removeItem(key);
      }
    } catch {}
  }

  function serializeDraft() {
    const a = state.active;
    if (!a) return null;
    const changes = [...state.changes.entries()].map(([key, ch]) => ({
      key,
      lessonId: ch.lesson?.uuid || "",
      studentId: ch.student?.id || "",
      mark: ch.mark ?? null,
      kind: ch.kind ?? null,
      type: ch.type ?? null,
      comment: ch.comment || "",
      delete: !!ch.delete,
    })).filter((x) => x.lessonId && x.studentId);
    const lessons = [...state.lessonChanges.entries()].map(([lessonId, fields]) => ({ lessonId, fields }));
    const finals = [...state.finalChanges.entries()].map(([key, ch]) => ({
      key,
      studentId: ch.studentId || "",
      period: ch.period || "",
      mark: ch.mark ?? null,
      kind: ch.kind ?? null,
      delete: !!ch.delete,
    })).filter((x) => x.studentId && x.period);
    if (!changes.length && !lessons.length && !finals.length) return null;
    return {
      schema: DRAFT_SCHEMA,
      savedAt: Date.now(),
      classId: a.classId || "",
      subjectUuid: a.subjectUuid || a.subjectId || "",
      subjectType: a.subjectType || "",
      quarter: state.quarter || "",
      groupId: a.groupId || "",
      label: [a.classLabel, a.subjectName].filter(Boolean).join(" · "),
      changes,
      lessons,
      finals,
    };
  }

  function scheduleDraftSave(delay = DRAFT_DEBOUNCE) {
    if (!state.active || state.authError) return;
    if (!draftMapCount()) {
      cancelDraftTimer();
      void clearActiveDraft();
      return;
    }
    state.draftClearPending = false;
    state.draftClearKey = "";
    state.draftInfo = {
      savedAt: Date.now(),
      count: draftMapCount(),
      key: assignmentDraftKey(state.active),
      pending: true,
    };
    cancelDraftTimer();
    state.draftTimer = setTimeout(() => {
      state.draftTimer = null;
      void saveDraftNow();
    }, Math.max(0, delay));
  }

  async function saveDraftNow() {
    if (!state.active || state.authError) return;
    if (state.draftSaving) {
      state.draftPending = true;
      return;
    }
    const key = assignmentDraftKey(state.active);
    const record = serializeDraft();
    state.draftSaving = true;
    try {
      if (!record) {
        await draftStoreRemove(key);
        state.drafts.delete(key);
        state.draftInfo = null;
      } else {
        const ok = await draftStoreSet(key, record);
        if (ok) {
          const count = draftMapCount();
          state.draftInfo = {
            savedAt: record.savedAt,
            count,
            key,
            pending: false,
          };
          state.drafts.set(key, { savedAt: record.savedAt, count });
        }
      }
    } finally {
      state.draftSaving = false;
      if (state.draftClearPending && state.draftClearKey === key) {
        state.draftClearPending = false;
        state.draftClearKey = "";
        await draftStoreRemove(key);
        state.drafts.delete(key);
        state.draftInfo = null;
        return;
      }
      if (state.draftPending) {
        state.draftPending = false;
        scheduleDraftSave(0);
      }
    }
  }

  async function flushDraftNow() {
    cancelDraftTimer();
    await saveDraftNow();
  }

  async function clearActiveDraft() {
    cancelDraftTimer();
    const key = assignmentDraftKey(state.active);
    state.draftInfo = null;
    if (!key) return;
    state.drafts.delete(key);
    // If a draft write is already in flight, remove the key after it finishes:
    // otherwise the finished write would resurrect a discarded draft.
    if (state.draftSaving) {
      state.draftClearPending = true;
      state.draftClearKey = key;
      return;
    }
    await draftStoreRemove(key);
  }

  function syncDraftAfterClear() {
    if (!draftMapCount()) void clearActiveDraft();
    else scheduleDraftSave(0);
  }

  async function restoreDraft(assignment) {
    const key = assignmentDraftKey(assignment);
    if (!key) return;
    const record = await draftStoreGet(key);
    if (!record) return;
    const savedAt = Number(record.savedAt) || 0;
    if (record.schema !== DRAFT_SCHEMA || !savedAt || Date.now() - savedAt > DRAFT_TTL) {
      await draftStoreRemove(key);
      state.drafts.delete(key);
      return;
    }
    const lessons = new Map((state.lessons || []).map((l) => [l.uuid, l]));
    const students = new Map((state.students || []).map((s) => [s.id, s]));
    let count = 0;

    for (const item of Array.isArray(record.changes) ? record.changes : []) {
      const lesson = lessons.get(item.lessonId);
      const student = students.get(item.studentId);
      if (!lesson || !student) continue;
      const existing = lesson.student_marks?.[student.id] || null;
      const mark = item.mark == null ? "" : String(item.mark);
      if (item.delete) {
        if (!existing) continue;
      } else {
        const prevMark = existing?.mark == null ? "" : String(existing.mark);
        const prevType = prevMark && SYMBOL_KINDS[prevMark] ? null : existing?.type || null;
        const prevComment = existing?.comment || "";
        if (prevMark === mark && prevType === (item.type || null) && prevComment === (item.comment || "")) continue;
      }
      state.changes.set(`${lesson.uuid}:${student.id}`, {
        lesson,
        student,
        mark: item.delete ? null : mark || null,
        kind: item.delete ? null : item.kind || (mark ? kindForMark(mark) : null),
        type: item.delete ? null : item.type || null,
        comment: item.delete ? "" : item.comment || "",
        existing,
        delete: !!item.delete,
      });
      count++;
    }

    for (const item of Array.isArray(record.lessons) ? record.lessons : []) {
      const lesson = lessons.get(item.lessonId);
      if (!lesson || !item.fields || typeof item.fields !== "object") continue;
      const fields = {};
      for (const name of ["topic", "homework", "homework_target_id", "number", "type", "comment", "message"]) {
        if (item.fields[name] !== undefined) fields[name] = item.fields[name];
      }
      if (Object.keys(fields).length) {
        state.lessonChanges.set(item.lessonId, fields);
        count++;
      }
    }

    for (const item of Array.isArray(record.finals) ? record.finals : []) {
      const student = students.get(item.studentId);
      const period = String(item.period || "");
      if (!student || !period) continue;
      const existing = finalExisting(item.studentId, period);
      const mark = item.mark == null ? "" : String(item.mark);
      if (item.delete) {
        if (!existing) continue;
      } else {
        const prevMark = existing?.mark == null ? "" : String(existing.mark);
        if (prevMark === mark && (existing?.kind || null) === (item.kind || null)) continue;
      }
      state.finalChanges.set(`${item.studentId}:${period}`, {
        studentId: item.studentId,
        period,
        mark: item.delete ? null : mark || null,
        kind: item.delete ? null : item.kind || (mark ? kindForMark(mark) : null),
        existing,
        delete: !!item.delete,
      });
      count++;
    }

    if (!count) {
      await draftStoreRemove(key);
      state.drafts.delete(key);
      return;
    }
    state.drafts.set(key, { savedAt, count });
    state.draftInfo = { savedAt, count, key, pending: false };
    if (state.open) {
      toast(`Восстановлен черновик от ${draftTimestampLabel(savedAt)}. «Отменить» удалит его.`, "ok");
    }
  }

  async function cleanupDrafts() {
    const cutoff = Date.now() - DRAFT_TTL;
    try {
      const drafts = new Map();
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        const all = await chrome.storage.local.get(null);
        const stale = [];
        for (const [key, record] of Object.entries(all || {})) {
          if (!key.startsWith(DRAFT_PREFIX)) continue;
          if (!record || record.schema !== DRAFT_SCHEMA || !(Number(record.savedAt) >= cutoff)) {
            stale.push(key);
          } else {
            drafts.set(key, { savedAt: Number(record.savedAt) || 0, count: draftCountRecord(record) });
          }
        }
        if (stale.length) await chrome.storage.local.remove(stale);
        state.drafts = drafts;
        if (state.open) {
          renderSidebar();
          if (state.view === "dashboard" || state.view === "journal") renderMain();
        }
        return;
      }
      const stale = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith(DRAFT_PREFIX)) continue;
        let record = null;
        try { record = JSON.parse(localStorage.getItem(key) || "null"); } catch {}
        if (!record || record.schema !== DRAFT_SCHEMA || !(Number(record.savedAt) >= cutoff)) {
          stale.push(key);
        } else {
          drafts.set(key, { savedAt: Number(record.savedAt) || 0, count: draftCountRecord(record) });
        }
      }
      stale.forEach((key) => localStorage.removeItem(key));
      state.drafts = drafts;
      if (state.open) {
        renderSidebar();
        if (state.view === "dashboard" || state.view === "journal") renderMain();
      }
    } catch {}
  }

  function isActiveStudent(s) {
    if (!s) return false;
    if (s.dt_to) return false;
    if (s.special?.type === "NOT_STUDY") return false;
    return true;
  }

  function renderJournalPicker() {
    const list = state.assignments || [];
    const withDrafts = list.filter((a) => assignmentHasDraft(a)).length;
    return `
      <div class="page-head">
        <div class="grow">
          <h2>Журнал</h2>
          <p>Выберите класс и предмет, чтобы открыть журнал${withDrafts ? ` · черновиков: ${withDrafts}` : ""}</p>
        </div>
      </div>
      ${list.length ? `<div class="cards">${list.map((a) => assignmentCard(a, state.active)).join("")}</div>` : renderNoAssignments()}
    `;
  }

  function journalCursorTarget() {
    const target = state.keyTarget || state.hover || state.focus;
    if (!target || !state.students?.length) return null;
    const student = state.students.find((s) => s.id === target.s);
    if (!student) return null;
    const number = visibleStudents().findIndex((s) => s.id === student.id) + 1;
    if (target.l === FINAL_COL) {
      return { final: true, period: target.p || state.quarter, student, number: number || state.students.indexOf(student) + 1 };
    }
    if (!state.lessons?.length) return null;
    const lesson = state.lessons.find((l) => l.uuid === target.l);
    if (!lesson) return null;
    return { lesson, student, number: number || state.students.indexOf(student) + 1 };
  }

  function journalStatusContent(cell) {
    const person = `${cell.number}. ${shortName(cell.student)}`;
    if (cell.final) {
      return `<span class="jstatus-date">Итоговая · ${esc(periodLabel(cell.period))}</span><span class="jstatus-sep">·</span><span class="jstatus-person">${esc(person)}</span>`;
    }
    const lesson = cell.lesson;
    const date = fmtDay(lesson.start_ts);
    return `<span class="jstatus-date">${esc(date)}</span><span class="jstatus-sep">·</span><span class="jstatus-person">${esc(person)}</span>`;
  }

  function renderJournalStatusBar() {
    const cell = journalCursorTarget();
    return `<div class="jstatus" id="journal-status" aria-live="polite">${
      cell
        ? journalStatusContent(cell)
        : `<span class="jstatus-hint">Наведите курсор или выберите клетку — здесь появятся дата урока и ученик</span>`
    }</div>`;
  }

  function syncJournalStatus() {
    const el = shadow?.getElementById("journal-status");
    if (!el) return;
    const cell = journalCursorTarget();
    el.innerHTML = cell
      ? journalStatusContent(cell)
      : `<span class="jstatus-hint">Наведите курсор или выберите клетку — здесь появятся дата урока и ученик</span>`;
  }

  function renderJournalView() {
    const a = state.active;
    if (!a) return renderJournalPicker();
    if (state.loading) return renderSkeleton();
    const lessons = state.lessons;
    const students = state.students.filter((s) => {
      const q = state.search.trim().toLowerCase();
      if (!q) return true;
      return fullName(s).toLowerCase().includes(q);
    });
    const qOpts = state.quarters.map((q) => `<option value="${q.id}" ${q.id === state.quarter ? "selected" : ""}>${esc(q.label)}</option>`).join("");
    const finalPeriod = state.quarter;
    const finalLabel = quarterShortLabel(finalPeriod);
    const keyTarget = state.keyTarget;
    const groupCounts = new Map();
    for (const s of students) {
      const g = state.studentGroupMap.get(s.id);
      if (!g) continue;
      const k = `${g.teacherId}|${g.teacherName}`;
      groupCounts.set(k, (groupCounts.get(k) || 0) + 1);
    }
    let lastGroupKey = "";
    const splitLayout = !!state.mobile;
    const keyboardClass = state.keyTarget ? " keyboard" : "";
    const statsHead = `
              <th title="Пропуски">Проп.</th>
              <th title="Количество отметок">Отм.</th>
              <th title="Средний балл">Средн.</th>`;
    const lessonHeads = lessons.map((l, ci) => `
                <th class="lesson ${isWeekend(l.start_ts) ? "weekend" : ""} ${state.hotCol === ci ? "col-hot" : ""}" data-c="${ci}" title="${esc(fmtDate(l.start_ts))} · ${lessonNumberLabel(l.number)}${l.type ? " · " + esc(LESSON_TYPES[l.type] || l.type) : ""}">
                  <div class="d">${fmtDay(l.start_ts)}</div>
                  <div class="w">${weekday(l.start_ts)} · ${esc(String(l.number || ""))}</div>
                </th>`).join("");
    const finalHead = `<th class="final-col${state.hotCol === FINAL_COL ? " col-hot" : ""}" title="Итоговая отметка за ${esc(quarterLabel(finalPeriod))}">
                <div class="d">Итог</div>
                <div class="w">${esc(finalLabel)}</div>
              </th>`;
    const leftRows = [];
    const rightRows = [];
    const desktopRows = [];
    if (lessons.length) {
      students.forEach((s, ri) => {
        const ms = lessons.map((l) => effectiveMark(l, s)).filter(Boolean);
        const abs = ms.filter((m) => m.mark === "н" || m.mark === "н/а" || m.kind === "ABSENT").length;
        const cnt = ms.filter((m) => m.mark && m.mark !== "н" && m.mark !== "н/а").length;
        const avg = avgOf(ms);
        const g = state.studentGroupMap.get(s.id);
        let newGroup = null;
        if (state.activeGroups.length && g) {
          const gk = `${g.teacherId}|${g.teacherName}`;
          if (gk !== lastGroupKey) {
            lastGroupKey = gk;
            newGroup = { gk, teacher: g.teacherName || "Без учителя", count: groupCounts.get(gk) || 0 };
          }
        }
        const rowCursor = keyTarget && keyTarget.s === s.id;
        const rowName = esc(fullName(s).toLowerCase());
        const rowClass = `${isActiveStudent(s) ? "" : "inactive"}${rowCursor ? " row-cursor" : ""}`.trim();
        if (splitLayout) {
          if (newGroup) {
            leftRows.push(`<tr class="jgroup-row" data-group-key="${esc(newGroup.gk)}"><td><span>${esc(newGroup.teacher)}</span><span class="muted">${newGroup.count} ${plural(newGroup.count, "ученик", "ученика", "учеников")}</span></td></tr>`);
            rightRows.push(`<tr class="jgroup-row" data-group-key="${esc(newGroup.gk)}"><td colspan="${4 + lessons.length}"></td></tr>`);
          }
          leftRows.push(`<tr data-name="${rowName}" class="${rowClass}">
            <td class="col-student"><div class="stud-cell"><span class="idx">${ri + 1}</span><span class="nm" title="${esc(fullName(s))}${s.dt_to ? " · выбыл " + s.dt_to : ""}">${esc(shortName(s))}</span></div></td>
          </tr>`);
          rightRows.push(`<tr data-name="${rowName}" class="${rowClass}">
            <td class="stat-cell">${abs || ""}</td>
            <td class="stat-cell">${cnt || ""}</td>
            <td class="stat-cell avg">${avg || ""}</td>
            ${lessons.map((l, ci) => renderMarkCell(l, s, ri, ci)).join("")}
            ${renderFinalCell(s, finalPeriod)}
          </tr>`);
        } else {
          if (newGroup) {
            desktopRows.push(`<tr class="jgroup-row" data-group-key="${esc(newGroup.gk)}"><td colspan="${5 + lessons.length}"><span>${esc(newGroup.teacher)}</span><span class="muted">${newGroup.count} ${plural(newGroup.count, "ученик", "ученика", "учеников")}</span></td></tr>`);
          }
          desktopRows.push(`<tr data-name="${rowName}" class="${rowClass}">
            <td class="col-student"><div class="stud-cell"><span class="idx">${ri + 1}</span><span class="nm" title="${esc(fullName(s))}${s.dt_to ? " · выбыл " + s.dt_to : ""}">${esc(shortName(s))}</span></div></td>
            <td class="stat-cell">${abs || ""}</td>
            <td class="stat-cell">${cnt || ""}</td>
            <td class="stat-cell avg">${avg || ""}</td>
            ${lessons.map((l, ci) => renderMarkCell(l, s, ri, ci)).join("")}
            ${renderFinalCell(s, finalPeriod)}
          </tr>`);
        }
      });
    }
    const tableMarkup = !lessons.length ? "" : splitLayout ? `
      <div class="grid-wrap jgrid-split" id="grid-wrap">
        <div class="jgrid-split-head">
          <table class="jgrid jgrid-head-left"><thead><tr><th class="col-student">Ученик</th></tr></thead></table>
          <div class="jgrid-head-right">
            <table class="jgrid jgrid-head-table" id="jgrid-head-table"><thead><tr>${statsHead}${lessonHeads}${finalHead}</tr></thead></table>
          </div>
        </div>
        <div class="jgrid-split-body">
          <div class="jgrid-names-clip">
            <table class="jgrid jgrid-left${keyboardClass}" id="jgrid-left"><tbody>${leftRows.join("")}</tbody></table>
          </div>
          <div class="jgrid-scroll" id="grid-scroll">
            <table class="jgrid jgrid-right${keyboardClass}" id="jgrid-right"><tbody>${rightRows.join("")}</tbody></table>
          </div>
        </div>
      </div>` : `
      <div class="grid-wrap" id="grid-wrap">
        <table class="jgrid${keyboardClass}">
          <thead>
            <tr>
              <th class="col-student">Ученик</th>${statsHead}${lessonHeads}${finalHead}
            </tr>
          </thead>
          <tbody>
            ${desktopRows.join("")}
          </tbody>
        </table>
      </div>`;

    return `
      <div class="page-head">
        <div class="grow">
          <h2>${esc(a.classLabel)} · ${esc(a.subjectName)}</h2>
          <p>${esc(quarterLabel(state.quarter))} · ${students.length} ${plural(students.length, "ученик", "ученика", "учеников")} · ${lessons.length} ${plural(lessons.length, "урок", "урока", "уроков")}</p>
        </div>
        <div class="head-actions">
          <select class="select" data-act="quarter">${qOpts}</select>
          <button class="btn" data-act="refresh">${ic("refresh", 15)}</button>
          <button class="btn" data-act="journal-only" title="Оставить только журнал на весь экран — без шапки, меню и панели инструментов">${ic(state.journalOnly ? "collapse" : "expand", 15)} ${state.journalOnly ? "Свернуть" : "Расширить журнал"}</button>
          ${state.mobile ? "" : `<button class="btn" data-act="fullscreen" title="${state.fullscreen ? "Выйти из полноэкранного режима" : "Журнал на весь экран"}">${ic(state.fullscreen ? "collapse" : "expand", 15)} ${state.fullscreen ? "Свернуть" : "На весь экран"}</button>`}
          <button class="btn" data-act="plan-quick">${ic("calendar", 15)} План</button>
        </div>
      </div>

      <div class="grid-toolbar">
        <input class="inp" data-act="search" placeholder="Поиск ученика…" value="${esc(state.search)}" style="width:220px">
        <div class="grow"></div>
        <button class="btn sm" data-act="auto-finals" title="Выставить итоговые за четверть по среднему баллу ученика (округление)">${ic("award", 14)} Выставить четвертные</button>
        <div class="legend">
          <span><i style="background:var(--mark-great-bg)"></i>9–10</span>
          <span><i style="background:var(--mark-good-bg)"></i>7–8</span>
          <span><i style="background:var(--mark-mid-bg)"></i>5–6</span>
          <span><i style="background:var(--mark-low-bg)"></i>1–4</span>
          <span><i style="background:var(--mark-abs-bg)"></i>н</span>
        </div>
      </div>

      ${state.journalGroupNote ? `<div class="pill warn" style="margin:0 0 10px;display:inline-flex">${esc(state.journalGroupNote)}</div>` : ""}

      ${lessons.length ? `${tableMarkup}
      <div class="journal-bottom">
        ${renderBulkBar()}
        ${renderSaveBar("journal")}
        ${renderJournalStatusBar()}
      </div>
      ` : `<div class="empty"><div class="big">${ic("calendar", 42)}</div><h3 style="margin:0 0 4px">В этой четверти нет уроков</h3><p class="muted" style="margin:0">Выберите другую четверть вверху страницы.</p></div>`}
    `;
  }

  function isWeekend(ts) {
    const d = new Date(ts).getDay();
    return d === 0 || d === 6;
  }

  function renderMarkCell(lesson, student, ri, ci) {
    const key = `${lesson.uuid}:${student.id}`;
    const m = effectiveMark(lesson, student);
    const staged = state.changes.has(key);
    const sel = state.sel.has(key);
    const tone = m ? toneForMark(m.mark) : "empty";
    const editable = canEditStudent(student);
    const isReticle = !!(state.keyTarget && state.keyTarget.l === lesson.uuid && state.keyTarget.s === student.id);
    const title = !editable
      ? "Только просмотр — другая подгруппа"
      : m
        ? [m.mark, m.type ? MARK_TYPES[m.type] || m.type : "", m.comment || ""].filter(Boolean).join(" · ")
        : "Поставить отметку";
    return `<td class="mark-col ${state.hotCol === ci ? "col-hot" : ""}">
      <button class="cell ${staged ? "staged" : ""} ${sel ? "sel" : ""} ${isReticle ? "reticle" : ""} ${editable ? "" : "readonly"}" data-act="cell" data-l="${lesson.uuid}" data-s="${student.id}" data-r="${ri}" data-c="${ci}" title="${esc(title)}" ${editable ? "" : 'aria-disabled="true"'}>
        ${m ? `<span class="chip ${tone}">${esc(m.mark)}</span>` : editable ? `<span class="plus">+</span>` : `<span class="muted">·</span>`}
      </button>
    </td>`;
  }

  function renderFinalCell(student, period) {
    const key = `${student.id}:${period}`;
    const m = finalEffective(student.id, period);
    const staged = state.finalChanges.has(key);
    const active = isActiveStudent(student);
    const editable = active && canEditStudent(student);
    const isReticle = !!(state.keyTarget && state.keyTarget.l === FINAL_COL && state.keyTarget.s === student.id);
    const label = quarterLabel(period);
    const title = !active
      ? `Итоговая за ${label}`
      : !editable
        ? "Только просмотр — другая подгруппа"
        : m?.mark
          ? `Итоговая за ${label}: ${m.mark}`
          : `Поставить итоговую за ${label}`;
    return `<td class="final-col${state.hotCol === FINAL_COL ? " col-hot" : ""}">
      <button class="cell final-cell ${staged ? "staged" : ""} ${isReticle ? "reticle" : ""} ${editable ? "" : "readonly"}" data-act="final-cell" data-s="${esc(student.id)}" data-p="${esc(period)}" title="${esc(title)}" ${editable ? "" : 'aria-disabled="true"'}>
        ${m?.mark ? `<span class="chip ${toneForMark(m.mark)}">${esc(m.mark)}</span>` : editable ? `<span class="plus">+</span>` : `<span class="muted">·</span>`}
      </button>
    </td>`;
  }

  function renderBulkBar() {
    // The bottom bulk bar is only useful for a real multi-cell selection and
    // would otherwise cover the journal while the mark editor is open.
    if (state.sel.size < 2 || state.popover) return "";
    return `
      <div class="savebar">
        <span class="cnt">Выбрано: ${state.sel.size}</span>
        <select class="select" id="bulk-mark" style="width:130px">
          <option value="">Отметка…</option>
          ${NUMERIC.map((m) => `<option value="${m}">${m}</option>`).join("")}
          ${SYMBOLS.map((m) => `<option value="${m}">${m}</option>`).join("")}
          <option value="__clear">— очистить —</option>
        </select>
        <button class="btn primary sm" data-act="bulk-apply">Применить</button>
        <button class="btn sm" data-act="bulk-absent">${ic("check", 13)} Н</button>
        <button class="btn sm" data-act="bulk-deselect">Снять выбор</button>
        <span class="grow"></span>
        <span class="hint">Shift — диапазон, Ctrl/Cmd — точечно</span>
      </div>`;
  }

  function renderSaveBar(kind) {
    const map = kind === "journal" ? state.changes : kind === "plan" ? state.lessonChanges : state.finalChanges;
    const finalCount = kind === "journal" ? state.finalChanges.size : 0;
    const count = map.size + finalCount;
    if (!count) return "";
    const hasMarks = kind === "journal" ? map.size > 0 : kind === "plan";
    const hasFinals = kind === "finals" || (kind === "journal" && finalCount > 0);
    const label = kind === "plan"
      ? "в плане"
      : hasMarks && hasFinals
        ? "в отметках и итоговых"
        : hasFinals
          ? "в итоговых"
          : "в отметках";
    const draft =
      state.draftInfo?.key === assignmentDraftKey(state.active)
        ? `<span class="draft-pill" title="${esc(
            state.draftInfo.pending
              ? "Черновик сохраняется автоматически"
              : `Черновик от ${draftTimestampLabel(state.draftInfo.savedAt)}. «Отменить» удалит его.`
          )}">Черновик</span>`
        : "";
    return `
      <div class="savebar">
        <span class="cnt">${count} ${plural(count, "изменение", "изменения", "изменений")} ${label}</span>
        ${draft}
        <span class="grow"></span>
        ${state.saving || state.saveChecking ? `<span class="hint">${state.saveChecking ? "Проверяем…" : "Сохраняем…"}</span><div class="progress" style="width:120px"><i style="width:60%"></i></div>` : ""}
        <button class="btn" data-act="discard-${kind}" ${state.saving || state.saveChecking ? "disabled" : ""}>Отменить</button>
        <button class="btn primary" data-act="save-${kind}" ${state.saving || state.saveChecking ? "disabled" : ""}>${ic("save", 14)} Сохранить на сервер</button>
      </div>`;
  }

  /* ------------------------------------------------------------------ */
  /* Поповер отметки / итоговой                                         */
  /* ------------------------------------------------------------------ */

  function popoverAnchor(rect) {
    return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
  }

  function markPopoverMode(lesson, student) {
    return String(effectiveMark(lesson, student)?.mark || "").includes("/") ? "fraction" : "single";
  }

  function openMarkPopover(lesson, student, anchor) {
    if (!canEditStudent(student)) {
      toast("Это другая подгруппа — доступно только для просмотра");
      return;
    }
    const r = anchor.getBoundingClientRect();
    state.popover = {
      type: "mark",
      lessonId: lesson.uuid,
      studentId: student.id,
      mode: markPopoverMode(lesson, student),
      ...popoverAnchor(r),
    };
    renderPopover();
  }

  function positionRenderedPopover(p, fallbackW, fallbackH) {
    const pop = popLayer?.querySelector(".pop");
    if (!pop) return;
    const w = pop.offsetWidth || fallbackW;
    const h = pop.offsetHeight || fallbackH;
    const pos = popoverPos(p, w, h);
    pop.style.left = `${pos.x}px`;
    pop.style.top = `${pos.y}px`;
  }

  function renderPopover() {
    if (!popLayer) return;
    const p = state.popover;
    if (!p) {
      popLayer.innerHTML = "";
      return;
    }
    if (p.type === "final") {
      popLayer.innerHTML = renderFinalPopover(p);
      positionRenderedPopover(p, 288, 300);
      return;
    }
    const lesson = state.lessons.find((l) => l.uuid === p.lessonId);
    const student = state.students.find((s) => s.id === p.studentId);
    if (!lesson || !student) {
      state.popover = null;
      popLayer.innerHTML = "";
      return;
    }
    const m = effectiveMark(lesson, student);
    const value = m?.mark || "";
    const type = p.typeDraft !== undefined ? p.typeDraft : m?.type || "";
    const comment = p.commentDraft !== undefined ? p.commentDraft : m?.comment || "";
    const mode = p.mode === "fraction" ? "fraction" : "single";
    const frac = String(value).split("/");
    const fracA = NUMERIC.includes(frac[0]) ? frac[0] : "5";
    const fracB = frac.length > 1 && NUMERIC.includes(frac[1]) ? frac[1] : "4";
    const { x, y } = popoverPos(p, Math.min(318, window.innerWidth - 24), Math.min(372, window.innerHeight - 24));
    popLayer.innerHTML = `
      <div class="pop" style="left:${x}px;top:${y}px" role="dialog">
        <h4>${esc(shortName(student))}</h4>
        <div class="sub">${esc(fmtDate(lesson.start_ts))} · ${lessonNumberLabel(lesson.number)} · ${esc(state.active?.classLabel || "")}</div>
        <div class="mark-mode" role="group" aria-label="Вид отметки">
          <button class="${mode === "single" ? "active" : ""}" data-act="pop-mode" data-mode="single">Обычная</button>
          <button class="${mode === "fraction" ? "active" : ""}" data-act="pop-mode" data-mode="fraction">Дробная</button>
        </div>
        ${mode === "fraction" ? `
          <div class="row frac-row">
            <label>Дробная</label>
            <div class="frac-pick">
              <select class="select" id="pop-frac-a" title="Первая отметка">
                ${NUMERIC.map((n) => `<option value="${n}" ${n === fracA ? "selected" : ""}>${n}</option>`).join("")}
              </select>
              <span class="frac-slash">/</span>
              <select class="select" id="pop-frac-b" title="Вторая отметка">
                ${NUMERIC.map((n) => `<option value="${n}" ${n === fracB ? "selected" : ""}>${n}</option>`).join("")}
              </select>
              <button class="btn sm" data-act="pop-mark-frac" title="Поставить дробную отметку">OK</button>
            </div>
          </div>
        ` : `
          <div class="mark-grid">
            ${NUMERIC.map((n) => `<button class="mk" data-act="pop-mark" data-mark="${n}">${n}</button>`).join("")}
          </div>
          <div class="mark-grid sym">
            ${SYMBOLS.map((s) => `<button class="mk sym" data-act="pop-mark" data-mark="${s}">${s}</button>`).join("")}
          </div>
        `}
        <div class="row">
          <label>Тип</label>
          <select class="select" id="pop-type">
            <option value="">без типа</option>
            ${Object.entries(MARK_TYPES).map(([k, v]) => `<option value="${k}" ${k === type ? "selected" : ""}>${esc(v)}</option>`).join("")}
          </select>
        </div>
        <div class="row">
          <label>Комм.</label>
          <input class="inp" id="pop-comment" placeholder="Комментарий к отметке" value="${esc(comment)}">
        </div>
        <div class="foot">
          ${m && !m.delete ? `<button class="btn danger sm" data-act="pop-delete" title="Удалить отметку">${ic("trash", 14)}</button>` : ""}
          <button class="btn sm" data-act="pop-close">Отмена</button>
          <button class="btn primary sm" data-act="pop-save">Готово</button>
        </div>
      </div>`;
    positionRenderedPopover(p, Math.min(318, window.innerWidth - 24), Math.min(372, window.innerHeight - 24));
  }

  function renderFinalPopover(p) {
    const student = state.students.find((s) => s.id === p.studentId);
    const cur = finalEffective(p.studentId, p.period);
    const { x, y } = popoverPos(p, Math.min(288, window.innerWidth - 24), Math.min(300, window.innerHeight - 24));
    return `
      <div class="pop" style="left:${x}px;top:${y}px;width:288px" role="dialog">
        <h4>${esc(shortName(student || {}))}</h4>
        <div class="sub">${esc(periodLabel(p.period))} · итоговая отметка</div>
        <div class="mark-grid">
          ${NUMERIC.map((n) => `<button class="mk" data-act="final-pick" data-mark="${n}">${n}</button>`).join("")}
        </div>
        <div class="mark-grid sym">
          ${["зач.", "незач.", "освоб.", "осв.", "не осв.", "н/а"].map((s) => `<button class="mk sym" data-act="final-pick" data-mark="${s}">${s}</button>`).join("")}
        </div>
        <div class="foot">
          ${cur?.mark ? `<button class="btn danger sm" data-act="final-clear">${ic("trash", 14)}</button>` : ""}
          <button class="btn sm" data-act="pop-close">Закрыть</button>
        </div>
      </div>`;
  }

  function popoverPos(p, w, h) {
    const margin = 12;
    const gap = 8;
    const left = p.left ?? p.x ?? margin;
    const right = p.right ?? left;
    const top = p.top ?? Math.max(margin, (p.y || margin) - 40);
    const bottom = p.bottom ?? (p.y || top + 40);
    const maxX = Math.max(margin, window.innerWidth - w - margin);
    const maxY = Math.max(margin, window.innerHeight - h - margin);
    const clamp = (x, y) => ({
      x: Math.max(margin, Math.min(x, maxX)),
      y: Math.max(margin, Math.min(y, maxY)),
    });
    const anchor = { left, right, top, bottom };
    const intersects = (pos) =>
      !(pos.x + w <= anchor.left || pos.x >= anchor.right || pos.y + h <= anchor.top || pos.y >= anchor.bottom);
    const candidates = [
      clamp(left, bottom + gap),
      clamp(left, top - h - gap),
      clamp(right - w, bottom + gap),
      clamp(right - w, top - h - gap),
      clamp(right + gap, top),
      clamp(left - w - gap, top),
      clamp(right + gap, bottom - h),
      clamp(left - w - gap, bottom - h),
    ];
    for (const pos of candidates) {
      if (!intersects(pos)) return pos;
    }
    let best = candidates[0];
    let bestArea = Infinity;
    for (const pos of candidates) {
      const iw = Math.max(0, Math.min(pos.x + w, anchor.right) - Math.max(pos.x, anchor.left));
      const ih = Math.max(0, Math.min(pos.y + h, anchor.bottom) - Math.max(pos.y, anchor.top));
      const area = iw * ih;
      if (area < bestArea) {
        bestArea = area;
        best = pos;
      }
    }
    return best;
  }

  function closePopover() {
    state.popover = null;
    renderPopover();
  }

  /* ------------------------------------------------------------------ */
  /* План уроков                                                        */
  /* ------------------------------------------------------------------ */

  function planValue(lesson, field) {
    const ch = state.lessonChanges.get(lesson.uuid);
    if (ch && ch[field] !== undefined) return ch[field];
    return lesson[field];
  }

  /* ------------------------------------------------------------------ */
  /* Копирование данных урока                                           */
  /* ------------------------------------------------------------------ */

  function copySourceValue(source, field) {
    if (!source?.lesson) return "";
    if (source.same) return planValue(source.lesson, field) || "";
    return source.lesson[field] || "";
  }

  function copySameLessonSources(target) {
    const active = state.active || {};
    return (state.planLessons || [])
      .filter((l) => l.uuid !== target.uuid && l.start_ts < target.start_ts)
      .filter((l) => ["topic", "homework", "type"].some((field) => copySourceValue({ same: true, lesson: l }, field)))
      .slice(-10)
      .reverse()
      .map((l) => ({
        id: `same:${l.uuid}`,
        same: true,
        lesson: l,
        classLabel: active.classLabel || "Этот класс",
        subjectName: active.subjectName || "",
        groupName: active.groupName || "",
        date: l.start_ts,
        number: l.number,
      }));
  }

  function copyParallelCandidates() {
    const active = state.active;
    if (!active) return [];
    const seen = new Set();
    const all = [...(state.allAssignments || []), ...(state.assignments || [])];
    return all.filter((a) => {
      if (!a || !a.classId || !a.subjectId || a.classId === active.classId) return false;
      if (String(a.classLevel) !== String(active.classLevel)) return false;
      if (active.subjectUuid ? a.subjectUuid !== active.subjectUuid : a.subjectName !== active.subjectName) return false;
      const key = `${a.classId}:${a.subjectId}:${a.groupId || ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 8);
  }

  async function collectCopySources(target, token) {
    const same = copySameLessonSources(target);
    const candidates = copyParallelCandidates();
    const parallel = [];
    await mapLimit(candidates, 3, async (a) => {
      try {
        const data = await api(
          `/education/journal/schools/${state.school.id}/classes/${a.classId}/subjects/${a.subjectId}/lessons?quarter=${state.quarter}&group_id=${a.groupId}`
        );
        const lessons = (Array.isArray(data) ? data : [])
          .filter((l) => l && l.uuid !== target.uuid && ((l.topic || "").trim() || (l.homework || "").trim() || l.type))
          .sort((x, y) => Math.abs(x.start_ts - target.start_ts) - Math.abs(y.start_ts - target.start_ts));
        lessons.slice(0, 2).forEach((l) => {
          parallel.push({
            id: `parallel:${a.classId}:${a.subjectId}:${a.groupId || ""}:${l.uuid}`,
            same: false,
            lesson: l,
            classLabel: a.classLabel || "Параллельный класс",
            subjectName: a.subjectName || "",
            groupName: a.groupName || "",
            date: l.start_ts,
            number: l.number,
          });
        });
      } catch {}
    });
    if (token !== state.copyToken || state.copyLessonId !== target.uuid) return null;
    parallel.sort((a, b) => a.date - b.date || a.classLabel.localeCompare(b.classLabel, "ru"));
    return [...same, ...parallel];
  }

  function copySourceLabel(source) {
    const group = source.groupName && source.groupName !== "класс" ? ` · группа ${source.groupName}` : "";
    return `${source.same ? "Этот класс" : source.classLabel}${group} · ${fmtDate(source.date)} · ${lessonNumberLabel(source.number)}`;
  }

  function copyPreviewHtml(source) {
    if (!source) return `<div class="copy-preview-empty">Выберите источник.</div>`;
    const rows = [
      ["Тема урока", copySourceValue(source, "topic")],
      ["Домашнее задание", copySourceValue(source, "homework")],
      ["Вид урока", LESSON_TYPES[copySourceValue(source, "type")] || copySourceValue(source, "type")],
    ];
    return `
      <div class="copy-preview-head">${esc(copySourceLabel(source))}</div>
      ${rows.map(([label, value]) => `<div class="copy-preview-row"><b>${esc(label)}</b><span>${value ? esc(value) : "<i class=\"muted\">не заполнено</i>"}</span></div>`).join("")}
    `;
  }

  function copySourceOptions(sources) {
    const group = (title, list) => list.length
      ? `<optgroup label="${esc(title)}">${list.map((s) => `<option value="${esc(s.id)}">${esc(copySourceLabel(s))}</option>`).join("")}</optgroup>`
      : "";
    return group("Этот класс — предыдущие уроки", sources.filter((s) => s.same)) +
      group("Параллельные классы", sources.filter((s) => !s.same));
  }

  function renderCopyLessonBody(sources) {
    if (!sources.length) {
      return `<div class="copy-preview-empty">Не нашлось предыдущих или параллельных уроков с заполненной темой, домашним заданием или видом урока.</div>
        <div class="muted" style="font-size:11.5px;margin-top:10px">Можно заполнить урок вручную или использовать массовое заполнение плана.</div>`;
    }
    return `
      <div class="field">
        <label>Источник</label>
        <select class="select" id="copy-source" data-act="copy-source">${copySourceOptions(sources)}</select>
      </div>
      <div class="copy-fields">
        <label class="copy-check"><input type="checkbox" id="copy-topic" data-act="copy-field" checked> Тема урока</label>
        <label class="copy-check"><input type="checkbox" id="copy-homework" data-act="copy-field" checked> Домашнее задание</label>
        <label class="copy-check"><input type="checkbox" id="copy-type" data-act="copy-field"> Вид урока</label>
      </div>
      <div class="copy-preview" id="copy-preview">${copyPreviewHtml(sources[0])}</div>
      <div class="muted" style="font-size:11.5px;margin-top:10px">Отметки, комментарии и сообщения родителям не копируются. Выбранные поля попадут в черновик урока — проверьте их и нажмите «Применить».</div>
    `;
  }

  function refreshCopyPreview() {
    const box = shadow.getElementById("copy-preview");
    if (!box) return;
    const id = shadow.getElementById("copy-source")?.value;
    box.innerHTML = copyPreviewHtml(state.copySources.find((s) => s.id === id));
  }

  async function openCopyLessonModal(lessonId) {
    const target = (state.planLessons || []).find((l) => l.uuid === lessonId);
    if (!target) return;
    const token = ++state.copyToken;
    state.copyLessonId = lessonId;
    state.copySources = [];
    state.modal = {
      title: "Скопировать в урок",
      sub: `${state.active?.classLabel || ""} · ${fmtDate(target.start_ts)} · ${lessonNumberLabel(target.number)}`,
      body: `<div class="copy-loading">${ic("refresh", 15)} Подбираем предыдущие и параллельные уроки…</div>`,
      cancelLabel: "Отмена",
      onCancel: () => {
        state.copyToken++;
        state.copyLessonId = null;
      },
    };
    renderModal();
    const sources = await collectCopySources(target, token);
    if (token !== state.copyToken || state.copyLessonId !== lessonId) return;
    state.copySources = sources;
    state.modal = {
      title: "Скопировать в урок",
      sub: `${state.active?.classLabel || ""} · ${fmtDate(target.start_ts)} · ${lessonNumberLabel(target.number)}`,
      body: renderCopyLessonBody(sources),
      okLabel: "Заполнить",
      onOk: sources.length ? applyCopyLesson : null,
      cancelLabel: "Отмена",
      onCancel: () => {
        state.copyToken++;
        state.copyLessonId = null;
      },
    };
    renderModal();
  }

  function applyCopyLesson() {
    const target = (state.planLessons || []).find((l) => l.uuid === state.copyLessonId);
    const id = shadow.getElementById("copy-source")?.value;
    const source = state.copySources.find((s) => s.id === id);
    if (!target || !source) {
      toast("Выберите урок-источник", "err");
      return false;
    }
    const fields = {};
    const take = (field, checkboxId) => {
      if (!shadow.getElementById(checkboxId)?.checked) return;
      const value = String(copySourceValue(source, field) || "").trim();
      if (value) fields[field] = value;
    };
    take("topic", "copy-topic");
    take("homework", "copy-homework");
    take("type", "copy-type");
    if (!Object.keys(fields).length) {
      toast("В выбранном уроке нет заполненных полей для копирования", "err");
      return false;
    }
    const prev = state.lessonChanges.get(target.uuid) || {};
    withHistory(`копирование · ${fmtDate(target.start_ts)}`, () => {
      state.lessonChanges.set(target.uuid, { ...prev, ...fields });
    });
    scheduleDraftSave();
    const setDrawer = (id, value) => {
      const el = shadow.getElementById(id);
      if (el) el.value = value;
    };
    if (fields.topic !== undefined) setDrawer("dr-topic", fields.topic);
    if (fields.homework !== undefined) setDrawer("dr-homework", fields.homework);
    if (fields.type !== undefined) setDrawer("dr-type", fields.type);
    state.copyLessonId = null;
    state.copyToken++;
    renderMain();
    toast("Поля перенесены в урок. Проверьте и нажмите «Применить».", "ok");
    return true;
  }

  function renderPlanView() {
    const a = state.active;
    if (!a) return renderNoAssignments();
    if (state.loading) return renderSkeleton();
    const lessons = state.planLessons;
    if (!lessons.length) {
      return `<div class="page-head"><div class="grow"><h2>План уроков · ${esc(a.classLabel)}</h2><p>${esc(a.subjectName)}</p></div></div>
        <div class="empty"><div class="big">${ic("calendar", 42)}</div><h3 style="margin:0 0 4px">Нет уроков в этой четверти</h3><p class="muted" style="margin:0">Уроки создаются в электронном журнале на сайте.</p></div>`;
    }
    let lastMonth = "";
    const rows = lessons.map((l) => {
      const month = fmtMonth(l.start_ts);
      const monthRow = month !== lastMonth ? `<tr class="month-row"><td colspan="6">${esc(month)}</td></tr>` : "";
      lastMonth = month;
      const topic = planValue(l, "topic") || "";
      const hw = planValue(l, "homework") || "";
      const type = planValue(l, "type") || "";
      const staged = state.lessonChanges.has(l.uuid);
      return `${monthRow}
        <tr class="edit-row" data-act="plan-open" data-uuid="${l.uuid}" style="${staged ? "box-shadow:inset 3px 0 0 var(--primary)" : ""}">
          <td class="num">${l.number || ""}</td>
          <td class="date">${fmtDay(l.start_ts)}<div class="muted" style="font-size:10px;font-weight:400">${weekday(l.start_ts)}</div></td>
          <td><span class="pill">${esc(lessonNumberLabel(l.number))}</span>${type ? `<div style="margin-top:4px"><span class="pill warn">${esc(LESSON_TYPES[type] || type)}</span></div>` : ""}</td>
          <td class="topic">
            <div class="t" style="${!topic ? "color:var(--muted)" : ""}">${esc(topic || "— тема не заполнена —")}</div>
          </td>
          <td class="topic">
            <div class="hw">${esc(hw || "—")}</div>
            ${l.homework_target_id ? `<div class="muted" style="font-size:10px;margin-top:2px">на дату ${esc(fmtDate((lessons.find((x) => x.uuid === l.homework_target_id) || {}).start_ts))}</div>` : ""}
          </td>
          <td style="white-space:nowrap">${ic("edit", 15)}</td>
        </tr>`;
    }).join("");

    return `
      <div class="page-head">
        <div class="grow">
          <h2>План уроков · ${esc(a.classLabel)}</h2>
          <p>${esc(a.subjectName)} · ${esc(quarterLabel(state.quarter))} · ${lessons.length} ${plural(lessons.length, "урок", "урока", "уроков")}</p>
        </div>
        <div class="head-actions">
          <select class="select" data-act="quarter">${state.quarters.map((q) => `<option value="${q.id}" ${q.id === state.quarter ? "selected" : ""}>${esc(q.label)}</option>`).join("")}</select>
          <button class="btn" data-act="plan-bulk">${ic("wand", 15)} Массово заполнить</button>
          <button class="btn" data-act="refresh">${ic("refresh", 15)}</button>
        </div>
      </div>
      <div class="tbl-wrap" ${state.lessonChanges.size ? 'style="max-height:calc(100vh - 380px)"' : ""}>
        <table class="tbl">
          <thead><tr><th style="width:34px">№</th><th style="width:76px">Дата</th><th style="width:96px">Урок</th><th>Тема урока</th><th style="width:32%">Домашнее задание</th><th style="width:34px"></th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      ${renderSaveBar("plan")}
    `;
  }

  function openPlanDrawer(lessonId) {
    const l = state.planLessons.find((x) => x.uuid === lessonId);
    if (!l) return;
    state.drawer = { type: "lesson", lessonId };
    renderModal();
  }

  function renderLessonDrawer(l) {
    const topic = planValue(l, "topic") || "";
    const hw = planValue(l, "homework") || "";
    const type = planValue(l, "type") || "";
    const comment = planValue(l, "comment") || "";
    const message = planValue(l, "message") || "";
    const target = planValue(l, "homework_target_id") || l.homework_target_id || "";
    const allTargets = state.planLessons.filter((x) => x.start_ts >= l.start_ts && x.uuid !== l.uuid);
    const targets = allTargets.slice(0, 20);
    if (target && !targets.some((x) => x.uuid === target)) {
      const cur = state.planLessons.find((x) => x.uuid === target);
      if (cur) targets.unshift(cur);
    }
    return `
      <div class="drawer-back" data-act="drawer-close"></div>
      <div class="drawer" role="dialog" data-lesson="${l.uuid}">
        <header>
          <div class="grow">
            <h3>${esc(fmtDate(l.start_ts))} · ${lessonNumberLabel(l.number)}</h3>
            <div class="sub">${esc(state.active?.classLabel || "")} · ${esc(state.active?.subjectName || "")}</div>
          </div>
          <button class="icon-btn" data-act="drawer-close">${ic("close", 18)}</button>
        </header>
        <div class="body">
          <div class="split">
            <div class="field"><label>№ урока</label><input class="inp" id="dr-number" type="number" min="1" value="${esc(l.number || "")}"></div>
            <div class="field"><label>Вид урока</label><select class="select" id="dr-type"><option value="">обычный</option>${Object.entries(LESSON_TYPES).map(([k, v]) => `<option value="${k}" ${k === type ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></div>
          </div>
          <div class="drawer-copy-row">
            <button class="btn sm" data-act="lesson-copy-open" data-uuid="${l.uuid}">${ic("copy", 14)} Скопировать из другого урока</button>
            <span class="muted">Тема, домашнее задание и вид урока · отметки не копируются</span>
          </div>
          <div class="field"><label>Тема урока</label><textarea class="inp" id="dr-topic" rows="4" placeholder="Например: Квадратные корни и их свойства">${esc(topic)}</textarea></div>
          <div class="field"><label>Домашнее задание</label><textarea class="inp" id="dr-homework" rows="3" placeholder="§6: №1.401; №1.390">${esc(hw)}</textarea></div>
          <div class="field"><label>Домашнее задание на дату</label><select class="select" id="dr-target"><option value="">не задано</option>${targets.map((x) => `<option value="${x.uuid}" ${x.uuid === target ? "selected" : ""}>${fmtDate(x.start_ts)} · ${esc(lessonNumberLabel(x.number))}</option>`).join("")}</select></div>
          <div class="field"><label>Комментарий к уроку (виден только педагогу)</label><textarea class="inp" id="dr-comment" rows="2">${esc(comment)}</textarea></div>
          <div class="field"><label>Сообщение для родителей</label><textarea class="inp" id="dr-message" rows="2">${esc(message)}</textarea></div>
          <div class="muted" style="font-size:11px">Отметки не затрагиваются: при сохранении они отправляются без изменений.</div>
        </div>
        <div class="foot">
          <button class="btn" data-act="drawer-close">Отмена</button>
          <button class="btn primary grow" data-act="drawer-save">${ic("save", 14)} Применить</button>
        </div>
      </div>`;
  }

  /* ------------------------------------------------------------------ */
  /* Итоговые                                                           */
  /* ------------------------------------------------------------------ */

  function finalExisting(studentId, period) {
    const arr = state.finalMarks?.[studentId] || [];
    return arr.find((m) => m.type === period) || null;
  }

  function finalEffective(studentId, period) {
    const ch = state.finalChanges.get(`${studentId}:${period}`);
    if (ch) return ch.delete ? null : ch;
    return finalExisting(studentId, period);
  }

  function periodLabel(id) {
    return state.quarters.find((q) => q.id === id)?.label || PERIODS.find((p) => p.id === id)?.label || id;
  }

  /* ------------------------------------------------------------------ */
  /* Настройки                                                          */
  /* ------------------------------------------------------------------ */

  function adminSubjectDef() {
    return state.adminSubjects.find((s) => s.key === state.adminSubjectKey) || null;
  }

  function adminStatusInfo(def) {
    const status = def?.status || (def?.serverGroupCount > 0 ? "server" : def?.partitionType === "GROUP" ? "server" : "class");
    return {
      server: { label: "есть на сервере", cls: "status-server" },
      local: { label: "есть локально", cls: "status-local" },
      class: { label: "без подгрупп", cls: "status-class" },
      none: { label: "без подгрупп", cls: "status-class" },
    }[status] || { label: "без подгрупп", cls: "status-class" };
  }

  function adminStatusPill(def) {
    const info = adminStatusInfo(def);
    return `<span class="pill ${info.cls}">${info.label}</span>`;
  }

  function adminSubgroupsKey(def = adminSubjectDef(), classId = state.adminClassId) {
    if (!def || !classId) return "";
    return `${classId}:${def.subjectUuid}:${def.subjectType}`;
  }

  async function readLocalSubgroups(key) {
    if (!key) return null;
    try {
      const data = await chrome.storage.local.get(SUBGROUPS_KEY);
      const entry = data?.[SUBGROUPS_KEY]?.[key];
      return entry && Array.isArray(entry.groups) ? entry : null;
    } catch {
      return null;
    }
  }

  async function writeLocalSubgroups(key, groups, mode = "groups") {
    if (!key) throw new Error("Не выбран класс или предмет");
    const data = await chrome.storage.local.get(SUBGROUPS_KEY);
    const all = data?.[SUBGROUPS_KEY] && typeof data[SUBGROUPS_KEY] === "object" ? data[SUBGROUPS_KEY] : {};
    const entry = {
      savedAt: Date.now(),
      groups: groups.map((g) => ({
        uuid: g.uuid || "",
        name: g.name || "",
        teacherId: g.teacherId || "",
        teacherName: g.teacherName || "",
        studentIds: [...(g.studentIds || [])],
      })),
    };
    if (mode === "class") entry.mode = "class";
    all[key] = entry;
    await chrome.storage.local.set({ [SUBGROUPS_KEY]: all });
  }

  async function clearLocalSubgroups(key) {
    if (!key) return;
    try {
      const data = await chrome.storage.local.get(SUBGROUPS_KEY);
      const all = data?.[SUBGROUPS_KEY] && typeof data[SUBGROUPS_KEY] === "object" ? data[SUBGROUPS_KEY] : {};
      if (!Object.prototype.hasOwnProperty.call(all, key)) return;
      delete all[key];
      await chrome.storage.local.set({ [SUBGROUPS_KEY]: all });
    } catch (e) {
      throw new Error(e?.message || "Не удалось удалить локальную версию");
    }
  }

  function updateAdminGroupCounts() {
    state.adminGroups.forEach((g, i) => {
      shadow.querySelectorAll(`[data-admin-count="${i}"]`).forEach((el) => {
        el.textContent = String(g.studentIds.length);
      });
      shadow.querySelectorAll(`[data-admin-teacher="${i}"]`).forEach((el) => {
        el.textContent = g.teacherName || "Без учителя";
      });
    });
    shadow.querySelectorAll('[data-act="admin-groups-save"], [data-act="admin-groups-reload"]').forEach((btn) => {
      btn.disabled = !state.adminDirty || state.adminSaving;
    });
    shadow.querySelectorAll('[data-act="admin-groups-reset"]').forEach((btn) => {
      btn.disabled = state.adminSaving;
    });
  }

  async function loadAdminSubjects(classId) {
    if (!state.rolesUnlocked) return;
    const id = classId || state.adminClassId || state.classTeacherClassId || state.allClasses[0]?.id;
    if (!id) {
      state.adminError = "Классы не загружены";
      renderMain();
      return;
    }
    const req = ++state.adminReqId;
    state.adminClassId = id;
    state.adminSubjects = [];
    state.adminSubjectKey = "";
    state.adminGroups = [];
    state.adminStudents = [];
    state.adminError = null;
    state.adminLoading = true;
    state.adminDirty = false;
    state.adminLocal = false;
    state.adminMode = "none";
    renderMain();
    try {
      const data = await api(`/education/planning/classes/${id}/educational_subjects`);
      if (req !== state.adminReqId) return;
      const seen = new Set();
      const teacherMap = new Map((state.schoolTeachers || []).map((t) => [t.id, t]));
      const subjects = [];
      let localAll = {};
      try {
        const stored = await chrome.storage.local.get(SUBGROUPS_KEY);
        localAll = stored?.[SUBGROUPS_KEY] && typeof stored[SUBGROUPS_KEY] === "object" ? stored[SUBGROUPS_KEY] : {};
      } catch {}
      for (const sub of Array.isArray(data) ? data : []) {
        const school = sub.school_subject || {};
        const subjectUuid = school.uuid || sub.uuid;
        const subjectType = sub.type || "SUBJECT";
        const key = `${subjectUuid}:${subjectType}`;
        if (!subjectUuid || seen.has(key)) continue;
        seen.add(key);
        const templates = Array.isArray(sub.templates) ? sub.templates : [];
        const groupTeachers = [];
        for (const t of templates) {
          if (!t?.teacher?.id) continue;
          const teacher = { id: t.teacher.id, name: fullName(t.teacher) };
          teacherMap.set(teacher.id, teacher);
          groupTeachers.push({
            groupName: t.study_group?.name || t.study_group?.summary || "",
            teacher,
          });
        }
        const groupSubject = school.as_json?.subject || school.as_json || school;
        // Local entries are keyed by class + subject, not by subject alone.
        const local = localAll[`${id}:${key}`];
        const localStatus = local?.mode === "class"
          ? "class"
          : Array.isArray(local?.groups) && local.groups.length
            ? "local"
            : null;
        subjects.push({
          key,
          subjectUuid,
          subjectType,
          partitionType: sub.partition_type || "CLASS",
          label: groupSubject?.summary || school.summary || sub.summary || "Предмет",
          summary: groupSubject,
          groupTeachers,
          localStatus,
          serverGroupCount: 0,
          status: localStatus || "class",
        });
      }
      if (state.me?.profile_id && !teacherMap.has(state.me.profile_id)) {
        teacherMap.set(state.me.profile_id, {
          id: state.me.profile_id,
          name: state.me.full_name || fullName(state.me) || "Текущий учитель",
        });
      }
      const teachers = [...teacherMap.values()].sort((a, b) => a.name.localeCompare(b.name, "ru"));
      subjects.forEach((s) => { s.teachers = teachers; });
      subjects.sort((a, b) => a.label.localeCompare(b.label, "ru"));
      // Server groups are not reflected by partition_type: a "CLASS" subject can
      // still have group lists. Check every subject once for the status labels.
      await mapLimit(subjects, 6, async (s) => {
        try {
          const groups = await api(`/education/planning/classes/${id}/subjects/${s.subjectUuid}/${s.subjectType}/groups`);
          s.serverGroupCount = Array.isArray(groups) ? groups.length : 0;
        } catch (e) {
          if (e instanceof AuthError) throw e;
          s.serverGroupCount = 0;
        }
      });
      if (req !== state.adminReqId) return;
      subjects.forEach((s) => {
        s.status = s.localStatus || (s.serverGroupCount > 0 ? "server" : "class");
      });
      state.adminTeachers = teachers;
      state.adminSubjects = subjects;
      state.adminSubjectKey = (subjects.find((s) => s.status === "server") || subjects.find((s) => s.partitionType === "GROUP") || subjects[0])?.key || "";
      state.adminLoading = false;
      renderMain();
      if (state.adminSubjectKey) await loadAdminGroups();
    } catch (e) {
      if (req !== state.adminReqId) return;
      state.adminLoading = false;
      if (e instanceof AuthError) state.authError = true;
      else state.adminError = e?.message || "Не удалось загрузить предметы";
      renderMain();
    }
  }

  async function loadAdminGroups() {
    const def = adminSubjectDef();
    if (!state.rolesUnlocked || !def || !state.adminClassId) return;
    const req = ++state.adminReqId;
    state.adminLoading = true;
    state.adminError = null;
    state.adminDirty = false;
    state.adminLocal = false;
    renderMain();
    try {
      const groupsRequest = api(`/education/planning/classes/${state.adminClassId}/subjects/${def.subjectUuid}/${def.subjectType}/groups`);
      const safeGroups = def.partitionType === "GROUP"
        ? groupsRequest
        : groupsRequest.catch((e) => {
          if (e instanceof AuthError) throw e;
          return [];
        });
      const [groups, students] = await Promise.all([
        safeGroups,
        api(`/education/planning/schools/${state.school.id}/classes/${state.adminClassId}/students`),
      ]);
      if (req !== state.adminReqId) return;
      const list = Array.isArray(groups) ? groups : [];
      state.adminStudents = (Array.isArray(students) ? students : [])
        .slice()
        .sort((a, b) => fullName(a).localeCompare(fullName(b), "ru"));
      const byId = new Set(state.adminStudents.map((s) => s.id));
      const summary = JSON.stringify(def.summary || {});
      const teachers = Array.isArray(def.teachers) && def.teachers.length ? def.teachers : (state.adminTeachers || []);
      const serverGroups = list.map((g, i) => {
        const byName = (def.groupTeachers || []).find((x) => x.groupName && x.groupName === g.name)?.teacher;
        const teacher = byName || teachers[i] || null;
        return {
          uuid: g.uuid || "",
          name: g.name || "",
          teacherId: teacher?.id || "",
          teacherName: teacher?.name || "",
          summary: typeof g.summary === "string" ? g.summary : summary,
          studentIds: (Array.isArray(g.students) ? g.students : [])
            .map((s) => s?.student_id || s?.profile_id || s?.id)
            .filter((id) => id && byId.has(id)),
        };
      });
      const local = await readLocalSubgroups(adminSubgroupsKey(def, state.adminClassId));
      if (req !== state.adminReqId) return;
      state.adminMode = serverGroups.length ? "server" : "none";
      if (local?.mode === "class") {
        state.adminGroups = [];
        state.adminLocal = true;
        state.adminMode = "class";
        def.status = "class";
      } else if (local && local.groups.length) {
        state.adminGroups = local.groups.map((g, i) => {
          const teacher = teachers.find((t) => t.id === g.teacherId) ||
            teachers.find((t) => t.name === (g.teacherName || g.name)) ||
            teachers[i] ||
            null;
          return {
            uuid: g.uuid || "",
            name: g.name || "",
            teacherId: g.teacherId || teacher?.id || "",
            teacherName: g.teacherName || teacher?.name || "",
            summary,
            studentIds: [...new Set(Array.isArray(g.studentIds) ? g.studentIds : [])].filter((id) => id && byId.has(id)),
          };
        });
        state.adminLocal = true;
        state.adminMode = "local";
        def.status = "local";
      } else {
        state.adminGroups = serverGroups;
        state.adminLocal = false;
        def.status = serverGroups.length ? "server" : "class";
      }
    } catch (e) {
      if (req !== state.adminReqId) return;
      if (e instanceof AuthError) state.authError = true;
      else state.adminError = e?.message || "Не удалось загрузить подгруппы";
    } finally {
      if (req === state.adminReqId) {
        state.adminLoading = false;
        renderMain();
      }
    }
  }

  async function adminLeaveGuard() {
    if (!state.adminDirty) return true;
    const ok = await confirmDialog({
      title: "Не сохранять подгруппы?",
      sub: "Несохранённые локальные изменения состава подгрупп будут потеряны.",
      okLabel: "Не сохранять",
      danger: true,
    });
    if (ok) state.adminDirty = false;
    return ok;
  }

  function addAdminGroup() {
    if (!state.rolesUnlocked) return;
    const def = adminSubjectDef();
    const summary = state.adminGroups.find((g) => g.summary)?.summary || JSON.stringify(def?.summary || {});
    const used = new Set(state.adminGroups.map((g) => g.teacherId).filter(Boolean));
    const teacher = (state.adminTeachers || []).find((t) => !used.has(t.id)) || state.adminTeachers?.[0] || null;
    state.adminGroups.push({
      uuid: "",
      name: "",
      teacherId: teacher?.id || "",
      teacherName: teacher?.name || "",
      summary,
      studentIds: [],
    });
    state.adminDirty = true;
    renderMain();
  }

  async function removeAdminGroup(index) {
    if (!state.rolesUnlocked || index < 0 || index >= state.adminGroups.length) return;
    if (state.adminGroups.length <= 2) {
      toast("Должно остаться минимум две подгруппы", "err");
      return;
    }
    const g = state.adminGroups[index];
    const ok = await confirmDialog({
      title: "Удалить подгруппу?",
      sub: `${g.teacherName || `Подгруппа ${index + 1}`} будет удалена из локальной версии после сохранения.`,
      okLabel: "Удалить",
      danger: true,
    });
    if (!ok) return;
    state.adminGroups.splice(index, 1);
    state.adminDirty = true;
    renderMain();
  }

  async function saveAdminGroups() {
    if (!state.rolesUnlocked) return;
    const def = adminSubjectDef();
    if (!def || !state.adminClassId) return;
    const key = adminSubgroupsKey(def, state.adminClassId);
    if (!key) return;
    if (!state.adminDirty) {
      toast("Изменений нет");
      return;
    }
    if (state.adminGroups.length < 2) {
      toast("Добавьте минимум две подгруппы", "err");
      return;
    }
    const teacherIds = state.adminGroups.map((g) => g.teacherId);
    if (teacherIds.some((id) => !id)) {
      toast("Укажите учителя для каждой подгруппы", "err");
      return;
    }
    if (new Set(teacherIds).size !== teacherIds.length) {
      toast("Учителя подгрупп не должны совпадать", "err");
      return;
    }
    const byId = new Map(state.adminStudents.map((s) => [s.id, s]));
    const summaryFallback = state.adminGroups.find((g) => g.summary)?.summary || JSON.stringify(def.summary || {});
    const groups = state.adminGroups.map((g) => {
      const teacher = (state.adminTeachers || []).find((t) => t.id === g.teacherId);
      return {
        uuid: g.uuid || "",
        name: "",
        teacherId: g.teacherId,
        teacherName: g.teacherName || teacher?.name || "",
        summary: g.summary || summaryFallback,
        studentIds: g.studentIds.filter((id) => byId.has(id)),
      };
    });
    const ok = await confirmDialog({
      title: "Сохранить подгруппы локально?",
      sub: `${def.label}, ${adminClassName(state.adminClassId)}: ${groups.length} ${plural(groups.length, "подгруппа", "подгруппы", "подгрупп")}. Учителя: ${groups.map((g) => g.teacherName || "—").join(", ")}. Изменения останутся только в этом браузере и не попадут на сайт.`,
      okLabel: "Сохранить локально",
    });
    if (!ok) return;
    state.adminSaving = true;
    state.adminError = null;
    renderMain();
    try {
      await writeLocalSubgroups(key, groups);
      state.adminGroups = groups;
      state.adminLocal = true;
      state.adminMode = "local";
      state.adminDirty = false;
      if (def) def.status = "local";
      toast("Подгруппы сохранены локально", "ok");
    } catch (e) {
      state.adminError = e?.message || "Не удалось сохранить подгруппы локально";
    } finally {
      state.adminSaving = false;
      renderMain();
    }
  }

  async function resetAdminGroups() {
    if (!state.rolesUnlocked) return;
    const def = adminSubjectDef();
    const key = adminSubgroupsKey(def, state.adminClassId);
    if (!key) return;
    const ok = await confirmDialog({
      title: "Вернуть подгруппы с сервера?",
      sub: "Локальная версия будет удалена. Данные на сайте не изменятся.",
      okLabel: "Вернуть серверные",
      danger: true,
    });
    if (!ok) return;
    state.adminSaving = true;
    state.adminError = null;
    renderMain();
    try {
      await clearLocalSubgroups(key);
      state.adminDirty = false;
      state.adminLocal = false;
      if (def) def.status = def.partitionType === "GROUP" ? "server" : "none";
      state.adminMode = def?.status || "none";
      await loadAdminGroups();
    } catch (e) {
      state.adminError = e?.message || "Не удалось вернуть серверные подгруппы";
    } finally {
      state.adminSaving = false;
      renderMain();
    }
  }

  async function makeAdminSubjectClass() {
    if (!state.rolesUnlocked) return;
    const def = adminSubjectDef();
    const key = adminSubgroupsKey(def, state.adminClassId);
    if (!def || !key) return;
    if (state.adminDirty) {
      toast("Сначала сохраните или отмените изменения", "err");
      return;
    }
    const ok = await confirmDialog({
      title: "Сделать предмет обычным?",
      sub: `${def.label}, ${adminClassName(state.adminClassId)}: журнал будет показывать весь класс без деления на подгруппы. Это только локальная настройка, сайт не изменится.`,
      okLabel: "Сделать обычным",
    });
    if (!ok) return;
    state.adminSaving = true;
    state.adminError = null;
    renderMain();
    try {
      await writeLocalSubgroups(key, [], "class");
      state.adminGroups = [];
      state.adminLocal = true;
      state.adminMode = "class";
      state.adminDirty = false;
      def.status = "class";
      toast("Предмет будет показываться без подгрупп", "ok");
    } catch (e) {
      state.adminError = e?.message || "Не удалось сохранить настройку";
    } finally {
      state.adminSaving = false;
      renderMain();
    }
  }

  function adminClassName(id) {
    return state.allClasses.find((c) => c.id === id)?.label || "—";
  }

  function openAdminSubjectPicker() {
    if (!state.rolesUnlocked || !state.adminSubjects.length) return;
    const current = state.adminSubjectKey;
    state.modal = {
      title: "Предмет",
      sub: `${adminClassName(state.adminClassId)} · выберите предмет для настройки подгрупп`,
      body: `<div style="display:flex;flex-direction:column;gap:6px;max-height:60vh;overflow:auto">
        ${state.adminSubjects.map((s) => `<button class="btn" data-act="admin-subject-pick" data-key="${esc(s.key)}"
          style="justify-content:space-between;text-align:left;height:auto;min-height:38px;padding:8px 10px;gap:10px;${s.key === current ? "border-color:var(--primary);background:var(--primary-soft)" : ""}">
          <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(s.label)}</span>
          ${adminStatusPill(s)}
        </button>`).join("")}
      </div>`,
      cancelLabel: "Закрыть",
    };
    renderModal();
  }

  function renderAdminSubgroups() {
    const classes = state.allClasses || [];
    const classId = state.adminClassId || state.classTeacherClassId || classes[0]?.id || "";
    const def = adminSubjectDef();
    const loading = state.adminLoading;
    const subjects = state.adminSubjects || [];
    const groups = state.adminGroups || [];
    const students = state.adminStudents || [];
    let body = "";
    if (loading) {
      body = `<div class="empty" style="padding:18px"><p class="muted" style="margin:0">Загружаем подгруппы…</p></div>`;
    } else if (state.adminError) {
      body = `<div class="pill warn" style="margin-top:10px">${esc(state.adminError)}</div>
        <div style="margin-top:8px"><button class="btn sm" data-act="admin-load">Повторить</button></div>`;
    } else if (state.adminSubjects.length && !def) {
      body = `<div class="empty" style="padding:18px"><p class="muted" style="margin:0">Выберите предмет.</p></div>`;
    } else if (state.adminClassId && !state.adminSubjects.length) {
      body = `<div class="empty" style="padding:18px"><p class="muted" style="margin:0">В этом классе нет предметов.</p></div>`;
    } else if (def && state.adminMode === "class") {
      body = `<div class="empty" style="padding:18px">
        <h4 style="margin:0 0 4px;font-size:14px">Обычный предмет без подгрупп</h4>
        <p class="muted" style="margin:0 0 10px">Для этого предмета локально отключено деление на подгруппы. Журнал покажет весь класс.</p>
        <button class="btn" data-act="admin-groups-reset">${ic("refresh", 14)} Вернуть подгруппы</button>
      </div>`;
    } else if (def) {
      const teacherOptions = [...(state.adminTeachers || [])];
      for (const g of groups) {
        if (g.teacherId && !teacherOptions.some((t) => t.id === g.teacherId)) {
          teacherOptions.push({ id: g.teacherId, name: g.teacherName || "Учитель" });
        }
      }
      teacherOptions.sort((a, b) => a.name.localeCompare(b.name, "ru"));
      const groupSelects = groups.map((g, i) => `
        <div style="display:flex;align-items:center;gap:4px">
          <select class="select" data-act="admin-group-teacher" data-g="${i}" style="width:190px">
            <option value="">— выберите учителя —</option>
            ${teacherOptions.map((t) => `<option value="${esc(t.id)}" ${t.id === g.teacherId ? "selected" : ""}>${esc(t.name)}</option>`).join("")}
          </select>
          <button class="btn sm" data-act="admin-group-remove" data-g="${i}" title="Удалить подгруппу">${ic("trash", 13)}</button>
        </div>`).join("");
      const table = students.length && groups.length
        ? `<div class="tbl-wrap" style="max-height:420px;margin-top:10px">
            <table class="tbl">
              <thead><tr>
                <th>Ученик</th>
                ${groups.map((g, i) => `<th style="text-align:center"><span data-admin-teacher="${i}">${esc(g.teacherName || "Без учителя")}</span><br><span class="muted" data-admin-count="${i}">${g.studentIds.length}</span></th>`).join("")}
                <th style="text-align:center">Без группы</th>
              </tr></thead>
              <tbody>
                ${students.map((s) => {
                  const gi = groups.findIndex((g) => g.studentIds.includes(s.id));
                  return `<tr>
                    <td><b>${esc(fullName(s))}</b></td>
                    ${groups.map((g, i) => `<td style="text-align:center"><input type="radio" name="admin-st-${esc(s.id)}" data-act="admin-student-group" data-id="${esc(s.id)}" data-g="${i}" ${gi === i ? "checked" : ""}></td>`).join("")}
                    <td style="text-align:center"><input type="radio" name="admin-st-${esc(s.id)}" data-act="admin-student-group" data-id="${esc(s.id)}" data-g="-1" ${gi < 0 ? "checked" : ""}></td>
                  </tr>`;
                }).join("")}
              </tbody>
            </table>
          </div>`
        : `<div class="empty" style="padding:18px"><p class="muted" style="margin:0">${groups.length ? "В классе нет учеников." : "Подгрупп нет — предмет по умолчанию показывается без подгрупп. Можно создать локальные."}</p></div>`;
      body = `
        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:12px">
          ${groupSelects}
          <button class="btn sm" data-act="admin-group-add">+ Подгруппа</button>
        </div>
        ${table}
        ${groups.length < 2 ? `<div class="muted" style="margin-top:8px;font-size:11.5px">Для сохранения нужно минимум две подгруппы.</div>` : ""}
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
          <button class="btn primary" data-act="admin-groups-save" ${!state.adminDirty || state.adminSaving || groups.length < 2 ? "disabled" : ""}>${state.adminSaving ? "Сохраняем…" : "Сохранить локально"}</button>
          ${state.adminMode === "server" || state.adminMode === "local" ? `<button class="btn danger" data-act="admin-groups-class" ${state.adminDirty || state.adminSaving ? "disabled" : ""}>${ic("users", 14)} Сделать обычным предметом</button>` : ""}
          ${state.adminLocal ? `<button class="btn" data-act="admin-groups-reset" ${state.adminSaving ? "disabled" : ""}>Вернуть серверные</button>` : ""}
          <button class="btn" data-act="admin-groups-reload" ${!state.adminDirty || state.adminSaving ? "disabled" : ""}>Отменить изменения</button>
        </div>`;
    }
    return `<div style="border-top:1px solid var(--line);margin-top:16px;padding-top:12px">
      <h4 style="margin:0 0 4px;font-size:14px">Подгруппы</h4>
      <p class="sub" style="margin-top:0">Визуальное разделение учеников класса по подгруппам. Вместо названий укажите учителя каждой подгруппы. Можно создать подгруппы для любого предмета, даже если на сервере их нет. Учителя и состав сохраняются только в этом браузере и не отправляются на сайт.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <select class="select" data-act="admin-class" style="width:150px" ${loading ? "disabled" : ""}>
          ${classes.map((c) => `<option value="${esc(c.id)}" ${c.id === classId ? "selected" : ""}>${esc(c.label)}</option>`).join("") || `<option value="">Нет классов</option>`}
        </select>
        <button class="btn" data-act="admin-load" ${loading || !classes.length ? "disabled" : ""}>${ic("refresh", 14)} Показать</button>
        ${subjects.length ? `<button class="btn" data-act="admin-subject-open" style="max-width:320px;justify-content:space-between;gap:8px" ${loading ? "disabled" : ""}>
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(def?.label || "Выберите предмет")}</span>
          ${def ? adminStatusPill(def) : ""}
          ${ic("chevron", 13)}
        </button>` : ""}
      </div>
      ${body}
    </div>`;
  }

  function isSchool30() {
    const label = String(state.school?.label || "").replace(/[«»"]/g, " ").replace(/\s+/g, " ").trim();
    if (!label) return false;
    return /(?:^|\s)(?:сш|школа(?:-интернат)?|гимназия|лицей)\s*(?:№|#)?\s*30(?!\d)/i.test(label);
  }

  function renderSubgroupFilePanel() {
    return `
      <div style="border-top:1px solid var(--line);margin-top:16px;padding-top:12px">
        <h4 style="margin:0 0 4px;font-size:14px">Файл настроек</h4>
        <p class="sub" style="margin-top:0">В файл попадают только локальные подгруппы: классы, предметы и идентификаторы учеников. Роли и пароль не выгружаются.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn" data-act="subgroups-export">${ic("download", 14)} Выгрузить подгруппы</button>
          <button class="btn" data-act="subgroups-import-pick">${ic("download", 14)} Загрузить подгруппы</button>
          ${isSchool30() ? `<button class="btn" data-act="subgroups-import-school30" ${state.remoteSubgroupsLoading ? "disabled" : ""}>${ic("download", 14)} ${state.remoteSubgroupsLoading ? "Загружаем…" : "Загрузить для СШ30"}</button>` : ""}
          <input type="file" id="subgroups-import-file" data-act="subgroups-import" accept=".json,application/json" style="display:none">
        </div>
      </div>`;
  }

  function normalizeImportedSubgroup(entry) {
    const groups = (Array.isArray(entry?.groups) ? entry.groups : [])
      .filter((g) => g && typeof g === "object")
      .slice(0, 100)
      .map((g) => ({
        uuid: String(g.uuid || ""),
        name: String(g.name || ""),
        teacherId: String(g.teacherId || ""),
        teacherName: String(g.teacherName || ""),
        summary: typeof g.summary === "string" ? g.summary : "",
        studentIds: Array.isArray(g.studentIds) ? [...new Set(g.studentIds.map(String))] : [],
      }));
    const result = { savedAt: Number(entry?.savedAt) || Date.now(), groups };
    if (entry?.mode === "class") result.mode = "class";
    return result;
  }

  async function exportSubgroupsFile() {
    if (!state.rolesUnlocked) return;
    try {
      if (typeof chrome === "undefined" || !chrome.storage?.local) throw new Error("Хранилище расширения недоступно");
      const data = await chrome.storage.local.get(SUBGROUPS_KEY);
      const subgroups = data?.[SUBGROUPS_KEY] && typeof data[SUBGROUPS_KEY] === "object" ? data[SUBGROUPS_KEY] : {};
      const count = Object.keys(subgroups).length;
      if (!count) {
        toast("Локальных подгрупп пока нет", "err");
        return;
      }
      const payload = {
        format: "es-plus.subgroups",
        version: 1,
        exportedAt: new Date().toISOString(),
        subgroups,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `es-plus-subgroups-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast(`Выгружено записей: ${count}`, "ok");
    } catch (e) {
      toast(e?.message || "Не удалось выгрузить подгруппы", "err");
    }
  }

  function readFileText(file) {
    if (typeof file.text === "function") return file.text();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error || new Error("Не удалось прочитать файл"));
      reader.readAsText(file);
    });
  }

  function parseImportedSubgroups(payload) {
    const source = payload?.subgroups ?? payload;
    if (!source || typeof source !== "object" || Array.isArray(source)) {
      throw new Error("В файле нет локальных подгрупп");
    }
    const imported = {};
    for (const [key, entry] of Object.entries(source)) {
      if (typeof key !== "string" || !/^[^:]{1,80}:[^:]{1,80}:[^:]{1,40}$/.test(key)) continue;
      if (!entry || typeof entry !== "object") continue;
      const normalized = normalizeImportedSubgroup(entry);
      if (normalized.groups.length || normalized.mode === "class") imported[key] = normalized;
    }
    if (!Object.keys(imported).length) {
      throw new Error("В файле нет корректных подгрупп");
    }
    return imported;
  }

  async function applyImportedSubgroups(payload, sourceLabel) {
    if (!state.rolesUnlocked) return;
    if (state.adminDirty) {
      toast("Сначала сохраните или отмените изменения подгрупп", "err");
      return;
    }
    let imported;
    try {
      imported = parseImportedSubgroups(payload);
    } catch (e) {
      toast(e?.message || "В файле нет локальных подгрупп", "err");
      return;
    }
    const count = Object.keys(imported).length;
    const ok = await confirmDialog({
      title: "Загрузить подгруппы?",
      sub: `${sourceLabel ? sourceLabel + " " : ""}Записей: ${count}. Совпадающие классы и предметы будут заменены, остальные локальные подгруппы останутся. Роли и пароль не изменятся.`,
      okLabel: "Загрузить",
    });
    if (!ok) return;
    try {
      if (typeof chrome === "undefined" || !chrome.storage?.local) throw new Error("Хранилище расширения недоступно");
      const data = await chrome.storage.local.get(SUBGROUPS_KEY);
      const all = data?.[SUBGROUPS_KEY] && typeof data[SUBGROUPS_KEY] === "object" ? data[SUBGROUPS_KEY] : {};
      Object.assign(all, imported);
      await chrome.storage.local.set({ [SUBGROUPS_KEY]: all });
      for (const subject of state.adminSubjects || []) {
        const entry = imported[adminSubgroupsKey(subject, state.adminClassId)];
        if (!entry) continue;
        subject.status = entry.mode === "class" ? "class" : entry.groups.length ? "local" : subject.status;
      }
      toast(`Загружено записей: ${count}`, "ok");
      if (state.adminClassId) await loadAdminGroups();
      else renderMain();
    } catch (e) {
      toast(e?.message || "Не удалось загрузить подгруппы", "err");
    }
  }

  async function importSubgroupsFile(file) {
    if (!file || !state.rolesUnlocked) return;
    if (state.adminDirty) {
      toast("Сначала сохраните или отмените изменения подгрупп", "err");
      return;
    }
    let payload;
    try {
      payload = JSON.parse(await readFileText(file));
    } catch {
      toast("Файл не является корректным JSON", "err");
      return;
    }
    await applyImportedSubgroups(payload, `Файл «${file.name}».`);
  }

  async function importSchool30Subgroups() {
    if (!state.rolesUnlocked || state.remoteSubgroupsLoading) return;
    if (state.adminDirty) {
      toast("Сначала сохраните или отмените изменения подгрупп", "err");
      return;
    }
    state.remoteSubgroupsLoading = true;
    renderMain();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const url = `${SCHOOL30_SUBGROUPS_URL}?v=${Date.now()}`;
      const res = await fetch(url, {
        cache: "no-store",
        credentials: "omit",
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      if (!res.ok) {
        if (res.status === 404) {
          throw new Error("Файл для СШ30 ещё не добавлен на GitHub: data/subgroups-school-30.json");
        }
        throw new Error(`GitHub вернул ошибку ${res.status}`);
      }
      const text = await res.text();
      if (text.length > 2_000_000) throw new Error("Файл с GitHub слишком большой");
      let payload;
      try {
        payload = JSON.parse(text);
      } catch {
        throw new Error("JSON с GitHub повреждён");
      }
      await applyImportedSubgroups(payload, "Источник: GitHub, настройки для СШ30.");
    } catch (e) {
      toast(e?.name === "AbortError" ? "GitHub не ответил вовремя" : e?.message || "Не удалось загрузить настройки с GitHub", "err");
    } finally {
      clearTimeout(timer);
      state.remoteSubgroupsLoading = false;
      renderMain();
    }
  }

  function renderRoleSettingsPanel() {
    const hasLocalPassword = !!state.roleStore?.password?.hash;
    const roles = state.roles || serverRoleDefaults();
    const unlocked = state.rolesUnlocked;
    const error = state.rolesError ? `<div class="pill warn" style="margin-top:8px">${esc(state.rolesError)}</div>` : "";
    const passwordSetup = `
      <details style="margin-top:12px">
        <summary class="muted" style="cursor:pointer;font-size:12px">${hasLocalPassword ? "Сменить локальный пароль" : "Задать свой пароль"}</summary>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px">
          <input class="inp" id="role-pass-new" type="password" autocomplete="new-password" placeholder="Новый пароль" style="width:190px">
          <input class="inp" id="role-pass-repeat" type="password" autocomplete="new-password" placeholder="Повторите пароль" style="width:190px">
          <button class="btn" data-act="role-password-set">${hasLocalPassword ? "Сменить пароль" : "Сохранить пароль"}</button>
        </div>
      </details>`;
    let body;
    if (!unlocked) {
      body = `
        <p class="sub" style="margin-top:4px">${hasLocalPassword
          ? "Введите локальный пароль, чтобы управлять ролями и подгруппами."
          : "Введите общий пароль расширения, чтобы управлять ролями и подгруппами."}</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <input class="inp" id="role-pass-unlock" type="password" autocomplete="current-password" placeholder="Пароль" style="width:220px">
          <button class="btn primary" data-act="role-unlock">Разблокировать</button>
        </div>
        ${hasLocalPassword ? `<div style="margin-top:10px"><button class="btn danger" data-act="role-password-reset">Забыли пароль? Сбросить локальные роли</button></div>` : ""}`;
    } else {
      const selectedClass = state.allClasses.find((c) => c.id === roles.classId);
      body = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin:6px 0 8px;flex-wrap:wrap">
          <span class="pill ok">Админ-панель разблокирована</span>
          <button class="btn sm" data-act="role-lock">${ic("logout", 14)} Заблокировать</button>
        </div>
        <h4 style="margin:12px 0 4px;font-size:14px">Роли</h4>
        <p class="sub" style="margin-top:4px">Роли действуют только в расширении и не меняют права на сайте. Сервер по-прежнему проверяет доступ к каждому действию.</p>
        <div class="switch">
          <div class="txt"><b>Учитель-предметник</b><span>Свои предметы и классы из журнала</span></div>
          <button class="toggle ${roles.teacher ? "on" : ""}" data-act="role-toggle" data-role="teacher" aria-label="Учитель-предметник"></button>
        </div>
        <div class="switch">
          <div class="txt"><b>Классный руководитель</b><span>Все предметы выбранного класса в пункте «Мой класс»</span></div>
          <button class="toggle ${roles.classTeacher ? "on" : ""}" data-act="role-toggle" data-role="classTeacher" aria-label="Классный руководитель"></button>
        </div>
        ${roles.classTeacher ? `<div class="switch">
          <div class="txt"><b>Класс</b><span>${selectedClass ? esc(selectedClass.label) : "Класс не выбран"}</span></div>
          <select class="select" data-act="role-class" style="width:160px">
            ${state.allClasses.map((c) => `<option value="${esc(c.id)}" ${c.id === roles.classId ? "selected" : ""}>${esc(c.label)}</option>`).join("") || `<option value="">Нет классов</option>`}
          </select>
        </div>` : ""}
        <div class="switch">
          <div class="txt"><b>Завуч</b><span>Все классы школы и раздел «Ученики»</span></div>
          <button class="toggle ${roles.headTeacher ? "on" : ""}" data-act="role-toggle" data-role="headTeacher" aria-label="Завуч"></button>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
          <button class="btn" data-act="role-reset">${ic("refresh", 14)} Сбросить к ролям сайта</button>
        </div>
        ${renderAdminSubgroups()}
        ${renderSubgroupFilePanel()}
        <div class="muted" style="margin-top:10px;font-size:11.5px">${hasLocalPassword ? "Сейчас используется локальный пароль этого браузера." : "Сейчас используется общий пароль расширения. Можно задать локальный."}</div>
        ${passwordSetup}`;
    }
    return `
      <div class="panel" style="grid-column:1/-1">
        <h3>Админ-панель</h3>
        <p class="sub">Функции, защищённые паролем: роли, подгруппы и файл настроек</p>
        ${body}
        ${error}
      </div>`;
  }

  /* ------------------------------------------------------------------ */
  /* Проверка обновлений                                                */
  /* ------------------------------------------------------------------ */

  function versionParts(value) {
    return String(value || "")
      .replace(/^v/i, "")
      .split(/[.\-+]/)
      .map((part) => parseInt(part, 10))
      .map((part) => (Number.isFinite(part) ? part : 0));
  }

  function isNewerVersion(latest, current) {
    const a = versionParts(latest);
    const b = versionParts(current);
    const len = Math.max(a.length, b.length);
    for (let i = 0; i < len; i++) {
      const x = a[i] || 0;
      const y = b[i] || 0;
      if (x !== y) return x > y;
    }
    return false;
  }

  function updateAvailable() {
    return !!(state.update?.latest && isNewerVersion(state.update.latest, APP_VERSION));
  }

  function safeReleaseUrl(value) {
    try {
      const url = new URL(String(value || ""));
      return url.protocol === "https:" ? url.href : "";
    } catch {
      return "";
    }
  }

  function settingsInputActive() {
    const active = shadow?.activeElement;
    return !!(active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));
  }

  async function readUpdateCache() {
    if (typeof chrome === "undefined" || !chrome.storage?.local) return null;
    try {
      const data = await chrome.storage.local.get(UPDATE_KEY);
      const cache = data?.[UPDATE_KEY];
      return cache && typeof cache === "object" ? cache : null;
    } catch {
      return null;
    }
  }

  async function writeUpdateCache(cache) {
    if (typeof chrome === "undefined" || !chrome.storage?.local) return;
    try {
      await chrome.storage.local.set({ [UPDATE_KEY]: cache });
    } catch {}
  }

  function renderUpdateBanner() {
    const u = state.update;
    if (!u || !isNewerVersion(u.latest, APP_VERSION)) return "";
    if (u.dismissedVersion && u.dismissedVersion === u.latest) return "";
    // Не сдвигаем таблицу журнала и план: там остаётся только значок в шапке.
    if (state.view === "settings" || state.view === "journal" || state.view === "plan") return "";
    const href = safeReleaseUrl(u.zipUrl) || safeReleaseUrl(u.url) || `https://github.com/${UPDATE_REPO}/releases/latest`;
    return `<div class="update-banner" role="status">
      <span class="update-ic">${ic("download", 16)}</span>
      <div class="grow"><b>Доступна версия ${esc(u.latest)}</b><span> · у вас ${esc(APP_VERSION)}</span></div>
      <a class="btn sm primary" href="${esc(href)}" target="_blank" rel="noopener">${ic("download", 14)} Скачать</a>
      <button class="icon-btn" data-act="dismiss-update" title="Скрыть баннер до следующей версии">${ic("close", 15)}</button>
    </div>`;
  }

  async function dismissUpdate() {
    if (!state.update) return;
    state.update = { ...state.update, dismissedVersion: state.update.latest };
    await writeUpdateCache(state.update);
    renderMain();
  }

  async function checkForUpdates(force = false) {
    if (MOBILE_SHELL || state.updateChecking) return;
    const cached = await readUpdateCache();
    if (cached) state.update = cached;
    const fresh = cached?.checkedAt && Date.now() - cached.checkedAt < UPDATE_INTERVAL;
    if (!force && fresh) {
      state.updateError = null;
      if (state.open) {
        renderTopbar();
        const typing = state.view === "settings" && settingsInputActive();
        if (state.view !== "journal" && state.view !== "plan" && !typing) renderMain();
      }
      return;
    }

    state.updateChecking = true;
    state.updateError = null;
    if (state.open && state.view === "settings" && force) renderMain();

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), UPDATE_TIMEOUT);
      let res;
      try {
        res = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, {
          headers: { Accept: "application/vnd.github+json" },
          signal: controller.signal,
          cache: "no-store",
          referrerPolicy: "no-referrer",
        });
      } finally {
        clearTimeout(timer);
      }
      if (!res.ok) throw new Error(`GitHub ответил ${res.status}`);
      const data = await res.json();
      const latest = String(data.tag_name || "").replace(/^v/i, "").trim();
      if (!latest) throw new Error("не удалось определить версию");
      const zipName = `ESPlus-${latest}.zip`;
      const asset = Array.isArray(data.assets) ? data.assets.find((a) => String(a.name || "") === zipName) : null;
      const next = {
        checkedAt: Date.now(),
        latest,
        url: data.html_url || `https://github.com/${UPDATE_REPO}/releases/latest`,
        zipUrl: asset?.browser_download_url || "",
        name: String(data.name || "").trim(),
        dismissedVersion: cached?.latest === latest ? cached.dismissedVersion || "" : "",
      };
      state.update = next;
      await writeUpdateCache(next);
      if (state.open && isNewerVersion(latest, APP_VERSION)) {
        toast(`Доступна версия ${latest}. Скачать можно в настройках.`, "ok");
      }
    } catch (e) {
      state.updateError = e?.name === "AbortError" ? "превышено время ожидания" : e?.message || "ошибка сети";
    } finally {
      state.updateChecking = false;
      if (state.open) {
        renderTopbar();
        const typing = state.view === "settings" && settingsInputActive();
        if (state.view !== "journal" && state.view !== "plan" && !typing) renderMain();
      }
    }
  }

  async function initUpdateCheck() {
    if (MOBILE_SHELL) return;
    const cached = await readUpdateCache();
    if (cached) state.update = cached;
    setTimeout(() => checkForUpdates(false), 1800);
  }

  function renderAutologinPanel() {
    if (MOBILE_SHELL) return "";
    const rec = autologinRecord();
    const enabled = rec ? rec.enabled !== false : true;
    const hasCreds = !!(rec && rec.enabled !== false && rec.login && rec.password);
    const failed = !!(rec && rec.enabled !== false && rec.failedAt);
    const savedAt = hasCreds && rec.updatedAt
      ? new Date(rec.updatedAt).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
      : "";
    const detail = hasCreds
      ? `Сохранён логин: ${rec.login}${savedAt ? " · " + savedAt : ""}`
      : enabled
        ? "Логин и пароль ещё не сохранены"
        : "Автовход выключен, сохранённые данные удалены";
    return `<div class="panel" style="grid-column:1/-1" id="autologin-panel">
      <h3>Автовход</h3>
      <p class="sub">Логин и пароль сохраняются локально в chrome.storage.local этого браузера и не синхронизируются. Расширение подставляет их на официальной странице входа oauth.rios.unibel.by и само нажимает «Вход».</p>
      <div class="switch">
        <div class="txt"><b>Автовход на staff.e-schools.by</b><span>${esc(detail)}</span></div>
        <button class="toggle ${enabled ? "on" : ""}" data-act="autologin-toggle" aria-label="Автовход"></button>
      </div>
      ${failed ? `<div class="pill warn" style="margin-top:8px">Последний автоматический вход не удался. Введите логин и пароль заново на странице входа — данные обновятся после входа.</div>` : ""}
      <details style="margin-top:10px">
        <summary class="muted" style="cursor:pointer;font-size:12px">${hasCreds ? "Изменить сохранённые логин и пароль" : "Ввести логин и пароль вручную"}</summary>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px">
          <input class="inp" id="autologin-login" type="text" autocomplete="username" placeholder="Логин" value="${esc(hasCreds ? rec.login : "")}" style="width:190px">
          <input class="inp" id="autologin-password" type="password" autocomplete="off" placeholder="${hasCreds ? "Новый пароль (необязательно)" : "Пароль"}" style="width:220px">
          <button class="btn primary" data-act="autologin-save">Сохранить</button>
        </div>
        <p class="sub" style="margin:6px 0 0">При первом обычном входе данные также можно запомнить галочкой на странице входа. Пароль хранится в профиле браузера без шифрования и передаётся только официальной форме входа.</p>
      </details>
      <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
        ${hasCreds ? `<button class="btn danger" data-act="autologin-forget">${ic("trash", 14)} Забыть сохранённый вход</button>` : ""}
        <button class="btn" data-act="open-site">${ic("logout", 14)} Открыть сайт</button>
      </div>
    </div>`;
  }

  function renderSettingsView() {
    const me = state.me;
    const exp = tokenExpiry();
    const tab = state.settingsTab === "admin" ? "admin" : "main";
    const upd = state.update;
    const updNewer = updateAvailable();
    const updChecked = upd?.checkedAt
      ? new Date(upd.checkedAt).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
      : "";
    const updStatus = state.updateChecking
      ? "Проверяем GitHub…"
      : state.updateError
        ? `Не удалось проверить: ${state.updateError}`
        : updNewer
          ? "Скачайте ZIP и обновите расширение вручную."
          : updChecked
            ? `Обновлений нет · проверено ${updChecked}`
            : "Проверка ещё не выполнялась";
    const updDownload = safeReleaseUrl(upd?.zipUrl) || safeReleaseUrl(upd?.url) || `https://github.com/${UPDATE_REPO}/releases/latest`;
    const updTone = state.updateChecking ? "" : updNewer || state.updateError ? "warn" : updChecked ? "ok" : "";
    const updPill = state.updateChecking
      ? "проверяем"
      : updNewer
        ? "есть обновление"
        : state.updateError
          ? "ошибка"
          : updChecked
            ? "актуально"
            : "не проверено";
    return `
      <div class="page-head">
        <div class="grow"><h2>Настройки</h2><p>Внешний вид, безопасность и журнал действий</p></div>
      </div>
      <div class="settings-tabs">
        <button class="settings-tab ${tab === "main" ? "active" : ""}" data-act="settings-tab" data-tab="main">Основные</button>
        <button class="settings-tab ${tab === "admin" ? "active" : ""}" data-act="settings-tab" data-tab="admin">Админ-панель</button>
      </div>
      ${tab === "admin" ? `<div class="settings-grid">${renderRoleSettingsPanel()}</div>` : `<div class="settings-grid">
        <div class="panel">
          <h3>Учётная запись</h3>
          <p class="sub">Данные берутся из текущей сессии сайта</p>
          <div class="switch"><div class="txt"><b>${esc(me?.full_name || "—")}</b><span>${esc(me?.position || "")} · ${esc(state.school?.label || "")}</span></div></div>
          <div class="switch"><div class="txt"><b>Сессия</b><span>${exp ? "действует до " + exp : "не найдена"}</span></div><span class="pill ${token() ? "ok" : "warn"}">${token() ? "активна" : "нет"}</span></div>
          <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
            <button class="btn" data-act="open-site">${ic("logout", 14)} Открыть сайт</button>
            <button class="btn" data-act="refresh">${ic("refresh", 14)} Обновить данные</button>
          </div>
        </div>

        ${renderAutologinPanel()}

        <div class="panel">
          <h3>Сохранение</h3>
          <p class="sub">Изменения отправляются в электронный журнал сразу после подтверждения.</p>
          <div class="switch">
            <div class="txt"><b>Подтверждать сохранение</b><span>Спрашивать перед отправкой пачки изменений</span></div>
            <button class="toggle ${state.settings.confirmSave ? "on" : ""}" data-act="set-setting" data-key="confirmSave" aria-label="Подтверждение"></button>
          </div>
        </div>

        <div class="panel">
          <h3>Внешний вид</h3>
          <p class="sub">Тема, масштаб и отображение</p>
          <div class="switch">
            <div class="txt"><b>Показывать тему урока</b><span>Тема ближайшего урока на карточке класса</span></div>
            <button class="toggle ${state.settings.showTopic !== false ? "on" : ""}" data-act="set-setting" data-key="showTopic" aria-label="Показывать тему урока"></button>
          </div>
          <div class="switch">
            <div class="txt"><b>Тема</b><span>Светлая, тёмная или как в системе</span></div>
            <select class="select" data-act="theme-select" style="width:120px">
              <option value="auto" ${state.settings.theme === "auto" ? "selected" : ""}>Авто</option>
              <option value="light" ${state.settings.theme === "light" ? "selected" : ""}>Светлая</option>
              <option value="dark" ${state.settings.theme === "dark" ? "selected" : ""}>Тёмная</option>
            </select>
          </div>
          <div class="switch">
            <div class="txt"><b>Масштаб интерфейса</b><span id="ui-scale-label">${esc(uiScaleLabelText())}</span></div>
            <select class="select" data-act="ui-scale-preset" style="width:205px">
              <option value="auto" ${uiScalePresetId() === "auto" ? "selected" : ""}>Авто по устройству</option>
              ${Object.entries(UI_SCALE_PRESETS).map(([id, p]) => `<option value="${id}" ${uiScalePresetId() === id ? "selected" : ""}>${esc(p.label)} · ${Math.round(p.scale * 100)}%</option>`).join("")}
              <option value="custom" ${uiScalePresetId() === "custom" ? "selected" : ""}>Свой масштаб</option>
            </select>
          </div>
          <div class="switch">
            <div class="txt"><b>Точная настройка</b><span>80–200%${state.mobile ? " · пинч в журнале тоже меняет масштаб" : ""}</span></div>
            <div style="display:flex;gap:6px;align-items:center">
              <button class="btn sm" data-act="zoom-out" aria-label="Уменьшить масштаб">−</button>
              <label class="scale-value" title="Введите масштаб от 80 до 200%">
                <input id="ui-scale-current" data-act="ui-scale-current" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" value="${Math.round(uiScale() * 100)}" aria-label="Текущий масштаб в процентах">
                <span>%</span>
              </label>
              <button class="btn sm" data-act="zoom-in" aria-label="Увеличить масштаб">+</button>
              <button class="btn sm" data-act="zoom-reset">Сбросить</button>
            </div>
          </div>
        </div>

        ${MOBILE_SHELL ? "" : `<div class="panel" id="updates-panel">
          <h3>Обновления</h3>
          <p class="sub">Установлена версия ${esc(APP_VERSION)}. Проверка выполняется не чаще раза в сутки.</p>
          <div class="switch">
            <div class="txt"><b>${updNewer ? `Доступна версия ${esc(upd.latest)}` : "Версия расширения"}</b><span>${esc(updStatus)}</span></div>
            <span class="pill ${updTone}">${updPill}</span>
          </div>
          <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
            <button class="btn" data-act="check-updates" ${state.updateChecking ? "disabled" : ""}>${ic("refresh", 14)} ${state.updateChecking ? "Проверяем…" : "Проверить обновления"}</button>
            ${updNewer && upd ? `<a class="btn primary" href="${esc(updDownload)}" target="_blank" rel="noopener">${ic("download", 14)} Скачать ${esc(upd.latest)}</a>` : ""}
            <a class="btn" href="https://github.com/${UPDATE_REPO}/releases" target="_blank" rel="noopener">${ic("file", 14)} Все релизы</a>
          </div>
        </div>`}

        <div class="panel" style="grid-column:1/-1">
          <h3>Журнал действий</h3>
          <p class="sub">Каждое сохранение фиксируется локально.</p>
          <div class="audit" id="audit-box">
            ${state.audit.length
              ? state.audit.map((e) => `<div class="e"><b>${new Date(e.at).toLocaleString("ru-RU")}</b> · ${esc(e.method || "GET")} ${esc(e.path || "")} ${e.status ? "· " + e.status : ""}${e.error ? " · " + esc(e.error) : ""}</div>`).join("")
              : `<div class="muted">Пока пусто</div>`}
          </div>
          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
            <button class="btn" data-act="export-audit">${ic("download", 14)} Экспорт JSON</button>
            <button class="btn danger" data-act="clear-audit">${ic("trash", 14)} Очистить</button>
          </div>
        </div>

        <div class="panel" style="grid-column:1/-1">
          <h3>Горячие клавиши</h3>
          <p class="sub">Работают, когда журнал открыт, в том числе при открытом меню отметки</p>
          <div style="display:flex;gap:18px;flex-wrap:wrap;font-size:12px">
            <span><span class="kbd">Alt</span> + <span class="kbd">E</span> — открыть/закрыть</span>
            <span><span class="kbd">1</span>…<span class="kbd">10</span> — поставить отметку в активную ячейку</span>
            <span><span class="kbd">3</span> <span class="kbd">/</span> <span class="kbd">4</span> — дробная отметка 3/4</span>
            <span><span class="kbd">Н</span> — пропуск</span>
            <span><span class="kbd">Enter</span> — редактор ячейки</span>
            <span><span class="kbd">Ctrl</span> + <span class="kbd">S</span> — сохранить</span>
            <span><span class="kbd">Ctrl</span> + <span class="kbd">Z</span> — отменить действие</span>
            <span><span class="kbd">Ctrl</span> + <span class="kbd">Shift</span> + <span class="kbd">Z</span> — повторить</span>
            <span><span class="kbd">Esc</span> — закрыть</span>
          </div>
        </div>
      </div>`}
    `;
  }

  function tokenExpiry() {
    const t = token();
    if (!t) return "";
    try {
      const payload = JSON.parse(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      return new Date(payload.exp * 1000).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    } catch {
      return "";
    }
  }

  /* ------------------------------------------------------------------ */
  /* Модальные окна и тосты                                             */
  /* ------------------------------------------------------------------ */

  function captureDrawerForm() {
    const drawer = modalLayer?.querySelector(".drawer");
    if (!drawer) return null;
    const value = (id) => drawer.querySelector(`#${id}`)?.value;
    return {
      lessonId: drawer.dataset.lesson || "",
      number: value("dr-number"),
      type: value("dr-type"),
      topic: value("dr-topic"),
      homework: value("dr-homework"),
      target: value("dr-target"),
      comment: value("dr-comment"),
      message: value("dr-message"),
    };
  }

  function restoreDrawerForm(form) {
    if (!form || !state.drawer || form.lessonId !== state.drawer.lessonId) return;
    const set = (id, value) => {
      const el = shadow.getElementById(id);
      if (el && value !== undefined) el.value = value;
    };
    set("dr-number", form.number);
    set("dr-type", form.type);
    set("dr-topic", form.topic);
    set("dr-homework", form.homework);
    set("dr-target", form.target);
    set("dr-comment", form.comment);
    set("dr-message", form.message);
  }

  function renderModal() {
    if (!modalLayer) return;
    const drawerForm = captureDrawerForm();
    let html = "";
    if (state.modal) {
      const m = state.modal;
      html += `<div class="modal-back" data-act="modal-close"></div>
        <div class="modal${m.wide ? " modal-wide" : ""}" role="dialog" aria-modal="true">
          <h3>${esc(m.title || "")}</h3>
          ${m.sub ? `<p class="sub">${esc(m.sub)}</p>` : ""}
          ${m.body || ""}
          <div class="actions">
            <button class="btn" data-act="modal-close">${esc(m.cancelLabel || "Отмена")}</button>
            ${m.onOk ? `<button class="btn ${m.danger ? "danger" : "primary"}" data-act="modal-ok">${esc(m.okLabel || "Сохранить")}</button>` : ""}
          </div>
        </div>`;
    }
    if (state.drawer) {
      const l = state.planLessons.find((x) => x.uuid === state.drawer.lessonId);
      if (l) html += renderLessonDrawer(l);
    }
    modalLayer.innerHTML = html;
    restoreDrawerForm(drawerForm);
  }

  function closeModal() {
    const cancel = state.modal?.onCancel;
    state.modal = null;
    renderModal();
    if (cancel) cancel();
  }

  function closeDrawer() {
    state.drawer = null;
    renderModal();
  }

  function confirmDialog({ title, sub, okLabel, cancelLabel, danger, body, wide }) {
    return new Promise((resolve) => {
      state.modal = {
        title,
        sub,
        okLabel,
        cancelLabel,
        danger,
        body,
        wide,
        onOk: () => {
          state.modal = null;
          renderModal();
          resolve(true);
        },
        onCancel: () => resolve(false),
      };
      renderModal();
    });
  }

  function toast(message, type = "") {
    if (!toastLayer) return;
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.innerHTML = `${type === "err" ? ic("alert", 16) : type === "ok" ? ic("check", 16) : ic("spark", 16)}<div>${esc(message)}</div>`;
    toastLayer.appendChild(el);
    setTimeout(() => el.remove(), 4600);
  }

  function renderToasts() {
    /* тосты создаются напрямую */
  }

  /* ------------------------------------------------------------------ */
  /* События                                                            */
  /* ------------------------------------------------------------------ */

  function gridPointerCell(e) {
    return e.target.closest?.('.cell[data-act="cell"], .cell[data-act="final-cell"]') || e.target.closest?.("td")?.querySelector?.('.cell[data-act="cell"], .cell[data-act="final-cell"]');
  }

  function gridPointerTarget(cell) {
    if (!cell) return null;
    if (cell.dataset.act === "final-cell") {
      return { l: FINAL_COL, s: cell.dataset.s, p: cell.dataset.p || state.quarter };
    }
    return { l: cell.dataset.l, s: cell.dataset.s, c: Number(cell.dataset.c) };
  }

  function gridTargetKey(target) {
    if (!target) return null;
    return target.l === FINAL_COL ? `${FINAL_COL}:${target.s}:${target.p}` : `${target.l}:${target.s}`;
  }

  function gridTargetHotCol(target) {
    if (!target) return null;
    return target.l === FINAL_COL ? FINAL_COL : target.c;
  }

  function scrollGridCellIntoView(el) {
    if (!el) return;
    const wrap = shadow?.getElementById("grid-wrap");
    if (!wrap) return;
    const cellRect = el.getBoundingClientRect();
    const app = shadow.querySelector(".app");
    const zoom = parseFloat(app ? getComputedStyle(app).zoom : "1") || 1;
    const splitScroll = shadow.getElementById("grid-scroll");
    if (splitScroll) {
      const scrollRect = splitScroll.getBoundingClientRect();
      const visibleTop = scrollRect.top + splitScroll.clientTop * zoom;
      const visibleBottom = scrollRect.top + (splitScroll.clientTop + splitScroll.clientHeight) * zoom;
      const visibleLeft = scrollRect.left + splitScroll.clientLeft * zoom;
      const visibleRight = scrollRect.left + (splitScroll.clientLeft + splitScroll.clientWidth) * zoom;
      let dx = 0;
      let dy = 0;
      if (cellRect.top < visibleTop) dy = cellRect.top - visibleTop;
      else if (cellRect.bottom > visibleBottom) dy = cellRect.bottom - visibleBottom;
      if (cellRect.left < visibleLeft) dx = cellRect.left - visibleLeft;
      else if (cellRect.right > visibleRight) dx = cellRect.right - visibleRight;
      if (dy) splitScroll.scrollTop += dy / zoom;
      if (dx) splitScroll.scrollLeft += dx / zoom;
      if (dx || dy) syncJournalSplitHeader();
      return;
    }
    const wrapRect = wrap.getBoundingClientRect();
    const head = shadow.querySelector(".jgrid thead th");
    const stickyLeft = shadow.querySelector(".jgrid th.col-student");
    const visibleTop = Math.max(wrapRect.top + wrap.clientTop * zoom, head ? head.getBoundingClientRect().bottom : wrapRect.top);
    const visibleLeft = Math.max(wrapRect.left + wrap.clientLeft * zoom, stickyLeft ? stickyLeft.getBoundingClientRect().right : wrapRect.left);
    const visibleRight = wrapRect.left + (wrap.clientLeft + wrap.clientWidth) * zoom;
    const visibleBottom = wrapRect.top + (wrap.clientTop + wrap.clientHeight) * zoom;
    let dx = 0;
    let dy = 0;
    if (cellRect.top < visibleTop) dy = cellRect.top - visibleTop;
    else if (cellRect.bottom > visibleBottom) dy = cellRect.bottom - visibleBottom;
    if (cellRect.left < visibleLeft) dx = cellRect.left - visibleLeft;
    else if (cellRect.right > visibleRight) dx = cellRect.right - visibleRight;
    if (dy) wrap.scrollTop += dy / zoom;
    if (dx) wrap.scrollLeft += dx / zoom;
  }

  function hookEvents() {
    shadow.addEventListener("click", onShellClick);
    shadow.addEventListener("change", onShellChange);
    shadow.addEventListener("input", onShellInput);
    shadow.addEventListener("keydown", onRolePasswordKey);
    window.addEventListener("resize", () => {
      syncJournalSplitHeader();
      clearTimeout(uiScaleResizeTimer);
      uiScaleResizeTimer = setTimeout(() => {
        syncAutoUiScale(true);
        syncJournalSplitHeader();
      }, 180);
    });
    shadow.addEventListener("focusin", (e) => {
      if (e.target?.id === "ui-scale-current") e.target.select();
    });
    shadow.addEventListener("keydown", (e) => {
      if (e.target?.id === "ui-scale-current" && e.key === "Enter") {
        e.preventDefault();
        e.target.blur();
      }
      // In the bulk plan editor Tab separates the topic and homework columns
      // instead of jumping to the next control.
      if (e.key === "Tab" && !e.shiftKey && e.target?.id === "bulk-text") {
        e.preventDefault();
        const el = e.target;
        const start = el.selectionStart ?? el.value.length;
        const end = el.selectionEnd ?? start;
        el.setRangeText("\t", start, end, "end");
      }
    });
    shadow.addEventListener("keyup", (e) => {
      if (e.target?.id === "bulk-text") syncBulkPlanActiveLine(e.target);
    });
    shadow.addEventListener("click", (e) => {
      if (e.target?.id === "bulk-text") syncBulkPlanActiveLine(e.target);
    });
    shadow.addEventListener("touchstart", onPinchStart, { passive: false });
    shadow.addEventListener("touchmove", onPinchMove, { passive: false });
    shadow.addEventListener("touchend", onPinchEnd, { passive: true });
    shadow.addEventListener("touchcancel", onPinchEnd, { passive: true });
    shadow.addEventListener("scroll", (e) => {
      if (e.target?.id === "grid-scroll") syncJournalSplitHeader();
      state.hover = null;
      state.hoverKey = null;
      setHotColumn(null);
      syncJournalStatus();
      if (state.popover && Date.now() - (state.popoverOpenedAt || 0) > 400) closePopover();
    }, true);
    shadow.addEventListener("pointerover", (e) => {
      const cell = gridPointerCell(e);
      const target = gridPointerTarget(cell);
      const key = gridTargetKey(target);
      if (key === state.hoverKey) return;
      state.hoverKey = key;
      state.hover = target;
      setHotColumn(gridTargetHotCol(target));
      syncJournalStatus();
    });
    // Re-rendering the table can fire pointerover under a stationary cursor.
    // Only real pointer movement should return priority to the mouse cell.
    shadow.addEventListener("pointermove", (e) => {
      state.fracPending = null;
      // Real mouse movement takes the reticle back from keyboard navigation.
      let modeChanged = false;
      if (state.keyTarget) {
        state.keyTarget = null;
        state.sel.clear();
        state.anchor = null;
        shadow.querySelectorAll(".jgrid.keyboard").forEach((el) => el.classList.remove("keyboard"));
        shadow.querySelectorAll(".jgrid .cell.reticle").forEach((el) => el.classList.remove("reticle"));
        shadow.querySelectorAll(".jgrid .cell.sel").forEach((el) => el.classList.remove("sel"));
        shadow.querySelectorAll(".jgrid tr.row-cursor").forEach((tr) => tr.classList.remove("row-cursor"));
        modeChanged = true;
      }
      const previousKey = state.hoverKey;
      const cell = gridPointerCell(e);
      const target = gridPointerTarget(cell);
      const key = gridTargetKey(target);
      let changed = false;
      if (key !== previousKey) {
        state.hoverKey = key;
        state.hover = target;
        changed = true;
      }
      const col = gridTargetHotCol(target);
      if (state.hotCol !== col) {
        setHotColumn(col);
        changed = true;
      }
      if (changed || modeChanged) syncJournalStatus();
    });
    shadow.addEventListener("pointerout", (e) => {
      if (e.relatedTarget?.closest?.('.cell[data-act="cell"], .cell[data-act="final-cell"]')) return;
      state.hover = null;
      state.hoverKey = null;
      setHotColumn(null);
      syncJournalStatus();
    });
    document.addEventListener("keydown", onGridKey, true);
    document.addEventListener("click", onSiteLogoutClick, true);
  }

  function onRolePasswordKey(e) {
    if (e.key !== "Enter") return;
    const input = e.target.closest?.("#role-pass-new, #role-pass-repeat, #role-pass-unlock");
    if (!input) return;
    e.preventDefault();
    if (input.id === "role-pass-unlock") {
      runRoleTask(() => unlockRoles(shadow.getElementById("role-pass-unlock")?.value || ""));
    } else {
      runRoleTask(() => setRolePassword(shadow.getElementById("role-pass-new")?.value || "", shadow.getElementById("role-pass-repeat")?.value || ""));
    }
  }

  function onShellClick(e) {
    state.fracPending = null;
    const el = e.target.closest("[data-act]");
    if (!el) {
      if (state.popover && !e.target.closest(".pop")) closePopover();
      return;
    }
    const act = el.dataset.act;
    switch (act) {
      case "close":
        requestClose();
        break;
      case "theme": {
        const next = themeValue() === "dark" ? "light" : "dark";
        writeSettings({ theme: next });
        applyTheme();
        renderTopbar();
        break;
      }
      case "journal-only":
        applyJournalOnly(!state.journalOnly);
        break;
      case "zoom-in":
        stepUiScale(1);
        break;
      case "zoom-out":
        stepUiScale(-1);
        break;
      case "zoom-reset":
        applyUiScale(1, true, "custom");
        break;
      case "fullscreen": {
        state.fullscreen = !state.fullscreen;
        if (!state.fullscreen) setNav(false);
        shadow.querySelector(".overlay")?.classList.toggle("fullscreen", state.fullscreen);
        shadow.querySelector(".app")?.classList.toggle("fullscreen", state.fullscreen);
        renderTopbar();
        renderMain();
        break;
      }
      case "nav":
        setNav(!state.navOpen);
        break;
      case "nav-close":
        setNav(false);
        break;
      case "settings":
        setNav(false);
        setView("settings");
        break;
      case "update":
        state.settingsTab = "main";
        setView("settings");
        setTimeout(() => shadow.getElementById("updates-panel")?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
        break;
      case "check-updates":
        checkForUpdates(true);
        break;
      case "dismiss-update":
        dismissUpdate();
        break;
      case "settings-tab":
        state.settingsTab = el.dataset.tab === "admin" ? "admin" : "main";
        renderMain();
        break;
      case "view":
        setNav(false);
        setView(el.dataset.view);
        break;
      case "open-assignment": {
        setNav(false);
        const a = state.assignments.find((x) => x.key === el.dataset.key) || state.allAssignments.find((x) => x.key === el.dataset.key);
        if (!a) break;
        state.view = "journal";
        state.search = "";
        loadAssignment(a);
        break;
      }
      case "open-class":
        state.subjectClassId = el.dataset.class;
        setView("subjects");
        break;
      case "my-class":
        if (!state.classTeacherClassId) {
          toast("Сначала выберите класс в настройках роли", "err");
          break;
        }
        state.subjectClassId = state.classTeacherClassId;
        setView("my-class");
        break;
      case "role-password-set":
        runRoleTask(() => setRolePassword(shadow.getElementById("role-pass-new")?.value || "", shadow.getElementById("role-pass-repeat")?.value || ""));
        break;
      case "role-password-reset":
        confirmDialog({
          title: "Сбросить локальный пароль?",
          sub: "Будут удалены локальный пароль и все локальные роли этого браузера. Роли снова будут браться с сайта.",
          okLabel: "Сбросить",
          danger: true,
        }).then((ok) => {
          if (ok) runRoleTask(resetRolePassword);
        });
        break;
      case "role-unlock":
        runRoleTask(() => unlockRoles(shadow.getElementById("role-pass-unlock")?.value || ""));
        break;
      case "role-toggle": {
        const role = el.dataset.role;
        if (!state.rolesUnlocked || !["teacher", "classTeacher", "headTeacher"].includes(role)) break;
        const next = { ...effectiveLocalRoles(), [role]: !effectiveLocalRoles()[role] };
        if (role === "classTeacher" && next.classTeacher && !next.classId) next.classId = defaultClassTeacherClassId();
        runRoleTask(() => saveLocalRoles(next));
        break;
      }
      case "role-lock": {
        const lock = () => {
          state.rolesUnlocked = false;
          state.rolesError = null;
          state.adminSubjects = [];
          state.adminSubjectKey = "";
          state.adminGroups = [];
          state.adminStudents = [];
          state.adminDirty = false;
          state.adminLocal = false;
          state.adminError = null;
          renderMain();
        };
        if (state.adminDirty) adminLeaveGuard().then((ok) => { if (ok) lock(); });
        else lock();
        break;
      }
      case "role-reset":
        confirmDialog({
          title: "Сбросить локальные роли?",
          sub: "Расширение снова будет использовать роли, которые выданы на сайте.",
          okLabel: "Сбросить",
          danger: true,
        }).then((ok) => {
          if (ok) runRoleTask(resetLocalRoles);
        });
        break;
      case "admin-load":
        adminLeaveGuard().then((ok) => {
          if (ok) loadAdminSubjects(shadow.querySelector('[data-act="admin-class"]')?.value || "");
        });
        break;
      case "admin-subject-open":
        openAdminSubjectPicker();
        break;
      case "admin-subject-pick": {
        const pick = () => {
          state.adminSubjectKey = el.dataset.key;
          closeModal();
          loadAdminGroups();
        };
        if (state.adminDirty) adminLeaveGuard().then((ok) => { if (ok) pick(); });
        else pick();
        break;
      }
      case "admin-groups-class":
        makeAdminSubjectClass();
        break;
      case "admin-group-add":
        addAdminGroup();
        break;
      case "admin-group-remove":
        removeAdminGroup(Number(el.dataset.g));
        break;
      case "admin-groups-save":
        saveAdminGroups();
        break;
      case "admin-groups-reset":
        resetAdminGroups();
        break;
      case "admin-groups-reload":
        adminLeaveGuard().then((ok) => {
          if (ok) loadAdminGroups();
        });
        break;
      case "subgroups-export":
        exportSubgroupsFile();
        break;
      case "subgroups-import-pick":
        shadow.getElementById("subgroups-import-file")?.click();
        break;
      case "subgroups-import-school30":
        importSchool30Subgroups();
        break;
      case "students-page":
        loadStudentsPage(Number(el.dataset.page));
        break;
      case "teachers-page":
        state.teachersPage = Number(el.dataset.page) || 0;
        applyTeachersFilter();
        refreshTeachersResults();
        break;
      case "teachers-reset":
        state.teachersSearch = "";
        state.teachersSubject = "";
        state.teachersClass = "";
        state.teachersRole = "";
        state.teachersSort = "original";
        state.teachersPage = 0;
        clearTimeout(state.teachersSearchTimer);
        applyTeachersFilter();
        renderMain();
        break;
      case "students-reset":
        state.studentsSearch = "";
        state.studentsParallel = "";
        state.studentsClass = "";
        state.studentsStatus = "";
        state.studentsSort = "original";
        state.studentsPage = 0;
        state.studentsRows = [];
        clearTimeout(state.studentsSearchTimer);
        renderMain();
        loadStudentsPage(0);
        break;
      case "open-student":
        openStudentCard(el.dataset.id);
        break;
      case "student-back":
        state.studentCard = null;
        renderMain();
        break;
      case "employee-card":
        openEmployeeCard(el.dataset.id);
        break;
      case "employee-back":
        state.employeeCard = null;
        renderMain();
        break;
      case "open-student-perf":
        openStudentPerformance(el.dataset.id);
        break;
      case "refresh-perf":
        refreshStudentPerformance();
        break;
      case "student-tab": {
        const m = state.studentCard;
        if (!m?.student) break;
        m.tab = el.dataset.tab === "perf" ? "perf" : "info";
        if (m.tab === "perf") loadStudentPerformance(m, m.quarter);
        else renderMain();
        break;
      }
      case "student-quarter": {
        if (state.view === "student-perf" && state.perf) {
          loadStudentPerformance(state.perf, el.dataset.quarter || el.value || state.perf.quarter);
          break;
        }
        const m = state.studentCard;
        if (!m?.student) break;
        loadStudentPerformance(m, el.dataset.quarter || el.value || m.quarter);
        break;
      }
      case "refresh":
        if (state.view === "students") {
          reloadStudents();
          break;
        }
        if (state.view === "teachers") {
          reloadTeachers();
          break;
        }
        if (hasUnsaved()) {
          toast("Сначала сохраните или отмените изменения", "err");
          break;
        }
        reloadAll();
        break;
      case "recheck":
        state.authError = false;
        state.booted = false;
        state.loading = true;
        loadMeta(true);
        break;
      case "open-site":
        window.location.href = "https://staff.e-schools.by/";
        break;
      case "cell":
        onCellClick(el, e);
        break;
      case "pop-mode": {
        if (state.popover?.type !== "mark") break;
        const mode = el.dataset.mode === "fraction" ? "fraction" : "single";
        if (state.popover.mode === mode) break;
        state.popover.mode = mode;
        state.popover.typeDraft = shadow.getElementById("pop-type")?.value;
        state.popover.commentDraft = shadow.getElementById("pop-comment")?.value;
        renderPopover();
        break;
      }
      case "pop-mark":
        stageFromPopover(el.dataset.mark);
        break;
      case "pop-mark-frac": {
        const a = shadow.getElementById("pop-frac-a")?.value;
        const b = shadow.getElementById("pop-frac-b")?.value;
        if (a && b) stageFromPopover(`${a}/${b}`);
        break;
      }
      case "pop-save":
        savePopover();
        break;
      case "pop-delete":
        deletePopoverMark();
        break;
      case "pop-close":
        closePopover();
        break;
      case "bulk-apply":
        bulkApply();
        break;
      case "bulk-absent":
        bulkApply("н");
        break;
      case "bulk-clear":
        state.sel.clear();
        renderMain();
        break;
      case "bulk-deselect":
        state.sel.clear();
        renderMain();
        break;
      case "save-journal":
        saveJournalChanges();
        break;
      case "discard-journal":
        state.changes.clear();
        state.finalChanges.clear();
        clearHistory();
        syncDraftAfterClear();
        renderMain();
        break;
      case "plan-quick":
        setView("plan");
        break;
      case "plan-open":
        openPlanDrawer(el.dataset.uuid);
        break;
      case "lesson-copy-open":
        openCopyLessonModal(el.dataset.uuid);
        break;
      case "plan-bulk":
        openBulkPlanModal();
        break;
      case "save-plan":
        saveLessonChanges();
        break;
      case "discard-plan":
        state.lessonChanges.clear();
        clearHistory();
        syncDraftAfterClear();
        renderMain();
        break;
      case "drawer-close":
        closeDrawer();
        break;
      case "drawer-save":
        saveDrawer();
        break;
      case "final-cell":
        openFinalPopover(el);
        break;
      case "final-pick":
        pickFinal(el.dataset.mark);
        break;
      case "final-clear":
        clearFinal();
        break;
      case "auto-finals":
        autoQuarterFinals();
        break;
      case "autologin-toggle":
        void toggleAutologin();
        break;
      case "autologin-save":
        void saveAutologinFromSettings();
        break;
      case "autologin-forget":
        confirmDialog({
          title: "Забыть сохранённый вход?",
          sub: "Логин и пароль будут удалены из этого браузера, автовход выключится.",
          okLabel: "Забыть",
          danger: true,
        }).then((ok) => {
          if (ok) void forgetAutologin();
        });
        break;
      case "set-setting": {
        const key = el.dataset.key;
        writeSettings({ [key]: !state.settings[key] });
        renderTopbar();
        renderSidebar();
        renderMain();
        break;
      }
      case "export-audit":
        exportAudit();
        break;
      case "clear-audit":
        clearAudit();
        break;
      case "modal-close":
        closeModal();
        break;
      case "modal-ok": {
        const fn = state.modal?.onOk;
        if (!fn) break;
        if (fn() === false) break;
        if (state.modal) {
          state.modal = null;
          renderModal();
        }
        break;
      }
      case "plan-bulk-apply":
        break;
    }
  }

  async function onShellChange(e) {
    const el = e.target.closest("[data-act]");
    if (!el) return;
    if (el.dataset.act === "subgroups-import") {
      const file = el.files?.[0];
      el.value = "";
      if (file) importSubgroupsFile(file);
      return;
    }
    if (el.dataset.act === "admin-class") {
      const ok = await adminLeaveGuard();
      if (ok) loadAdminSubjects(el.value);
      else renderMain();
      return;
    }
    if (el.dataset.act === "admin-subject") {
      const ok = await adminLeaveGuard();
      if (!ok) {
        renderMain();
        return;
      }
      state.adminSubjectKey = el.value;
      loadAdminGroups();
      return;
    }
    if (el.dataset.act === "admin-group-teacher") {
      if (!state.rolesUnlocked) return;
      const i = Number(el.dataset.g);
      const teacher = (state.adminTeachers || []).find((t) => t.id === el.value);
      if (state.adminGroups[i]) {
        state.adminGroups[i].teacherId = teacher?.id || "";
        state.adminGroups[i].teacherName = teacher?.name || "";
        state.adminDirty = true;
        updateAdminGroupCounts();
      }
      return;
    }
    if (el.dataset.act === "admin-student-group") {
      if (!state.rolesUnlocked) return;
      const id = el.dataset.id;
      const gi = Number(el.dataset.g);
      state.adminGroups.forEach((g) => {
        g.studentIds = g.studentIds.filter((x) => x !== id);
      });
      if (gi >= 0 && state.adminGroups[gi]) state.adminGroups[gi].studentIds.push(id);
      state.adminDirty = true;
      updateAdminGroupCounts();
      return;
    }
    if (el.dataset.act === "quarter") {
      if (hasUnsaved()) {
        el.value = state.quarter;
        toast("Сначала сохраните или отмените изменения", "err");
        return;
      }
      state.quarter = el.value;
      if (state.active) loadAssignment(state.active).then(() => loadCardSummaries());
      else loadMeta(true);
    }
    if (el.dataset.act === "theme-select") {
      writeSettings({ theme: el.value });
      applyTheme();
      renderTopbar();
      renderMain();
    }
    if (el.dataset.act === "ui-scale-preset") {
      applyUiScalePreset(el.value);
    }
    if (el.dataset.act === "bulk-mode") {
      const dates = shadow.getElementById("bulk-dates");
      if (dates) dates.innerHTML = bulkPlanDatesMarkup(el.value);
      const text = shadow.getElementById("bulk-text");
      if (text) syncBulkPlanActiveLine(text);
      return;
    }
    if (el.dataset.act === "copy-source" || el.dataset.act === "copy-field") {
      refreshCopyPreview();
      return;
    }
    if (el.dataset.act === "ui-scale-current") {
      const value = Number(el.value);
      if (!el.value || !Number.isFinite(value)) {
        el.value = String(Math.round(uiScale() * 100));
        return;
      }
      applyUiScale(value / 100, true, "custom");
      el.value = String(Math.round(uiScale() * 100));
    }
    if (el.dataset.act === "student-quarter") {
      if (state.view === "student-perf" && state.perf) {
        loadStudentPerformance(state.perf, el.value);
        return;
      }
      const m = state.studentCard;
      if (m?.student && m.tab === "perf") loadStudentPerformance(m, el.value);
    }
    if (el.dataset.act === "role-class" && state.rolesUnlocked) {
      runRoleTask(() => saveLocalRoles({ classId: el.value, classTeacher: true }));
    }
    if (el.dataset.act === "students-size") {
      state.studentsSize = el.value === "all" ? "all" : Number(el.value) || 10;
      state.studentsPage = 0;
      if (state.studentsAllLoaded) {
        applyStudentsFilter();
        refreshStudentsResults();
      } else {
        state.studentsRows = [];
        loadStudentsPage(0);
      }
    }
    if (el.dataset.act === "students-parallel" || el.dataset.act === "students-class" || el.dataset.act === "students-status" || el.dataset.act === "students-sort") {
      if (el.dataset.act === "students-parallel") state.studentsParallel = el.value;
      if (el.dataset.act === "students-class") state.studentsClass = el.value;
      if (el.dataset.act === "students-status") state.studentsStatus = el.value;
      if (el.dataset.act === "students-sort") state.studentsSort = el.value;
      state.studentsPage = 0;
      if (state.studentsAllLoaded) {
        applyStudentsFilter();
        refreshStudentsResults();
      } else {
        state.studentsRows = [];
        loadStudentsPage(0);
      }
    }
    if (el.dataset.act === "teachers-size") {
      state.teachersSize = el.value === "all" ? "all" : Number(el.value) || 10;
      state.teachersPage = 0;
      applyTeachersFilter();
      refreshTeachersResults();
    }
    if (el.dataset.act === "teachers-subject" || el.dataset.act === "teachers-class" || el.dataset.act === "teachers-role" || el.dataset.act === "teachers-sort") {
      if (el.dataset.act === "teachers-subject") state.teachersSubject = el.value;
      if (el.dataset.act === "teachers-class") state.teachersClass = el.value;
      if (el.dataset.act === "teachers-role") state.teachersRole = el.value;
      if (el.dataset.act === "teachers-sort") state.teachersSort = el.value;
      state.teachersPage = 0;
      applyTeachersFilter();
      refreshTeachersResults();
    }
  }

  function onShellInput(e) {
    const el = e.target.closest("[data-act]");
    if (!el) return;
    if (el.dataset.act === "bulk-text") {
      syncBulkPlanActiveLine(el);
      return;
    }
    if (el.dataset.act === "search") {
      state.search = el.value;
      state.sel.clear();
      state.anchor = null;
      state.focus = null;
      const q = el.value.trim().toLowerCase();
      $$(".jgrid tbody tr", shadow).forEach((tr) => {
        tr.style.display = !q || (tr.dataset.name || "").includes(q) ? "" : "none";
      });
      $$(".jgrid tbody tr.jgroup-row", shadow).forEach((head) => {
        let next = head.nextElementSibling;
        let show = false;
        while (next && !next.classList.contains("jgroup-row")) {
          if (next.dataset.name && next.style.display !== "none") {
            show = true;
            break;
          }
          next = next.nextElementSibling;
        }
        head.style.display = show ? "" : "none";
      });
    }
    if (el.dataset.act === "ui-scale-current") {
      el.value = el.value.replace(/\D/g, "").slice(0, 3);
      return;
    }
    if (el.dataset.act === "students-search") {
      state.studentsSearch = el.value;
      state.studentsPage = 0;
      clearTimeout(state.studentsSearchTimer);
      if (state.studentsAllLoaded) {
        applyStudentsFilter();
        refreshStudentsResults();
      } else {
        state.studentsSearchTimer = setTimeout(() => loadStudentsPage(0), 250);
      }
    }
    if (el.dataset.act === "teachers-search") {
      state.teachersSearch = el.value;
      state.teachersPage = 0;
      clearTimeout(state.teachersSearchTimer);
      state.teachersSearchTimer = setTimeout(() => {
        applyTeachersFilter();
        refreshTeachersResults();
      }, 250);
    }

  }

  function applyTheme() {
    const app = shadow?.querySelector(".app");
    if (app) app.dataset.theme = themeValue();
    const shell = shadow?.getElementById("shell");
    if (shell) shell.dataset.theme = themeValue();
  }

  function onCellClick(el, e) {
    state.fracPending = null;
    const lesson = state.lessons.find((l) => l.uuid === el.dataset.l);
    const student = state.students.find((s) => s.id === el.dataset.s);
    if (!lesson || !student || !isActiveStudent(student)) return;
    if (!canEditStudent(student)) {
      toast("Это другая подгруппа — доступно только для просмотра");
      return;
    }
    state.keyTarget = null;
    state.hotCol = Number(el.dataset.c);
    const key = `${lesson.uuid}:${student.id}`;
    if (e.shiftKey && state.anchor) {
      selectRange(state.anchor, { l: lesson.uuid, s: student.id });
      state.focus = { l: lesson.uuid, s: student.id };
      closePopover();
      renderMain();
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      if (state.sel.has(key)) state.sel.delete(key);
      else state.sel.add(key);
      state.anchor = { l: lesson.uuid, s: student.id, key };
      state.focus = { l: lesson.uuid, s: student.id };
      closePopover();
      renderMain();
      return;
    }
    state.sel = new Set([key]);
    state.anchor = { l: lesson.uuid, s: student.id, key };
    state.focus = { l: lesson.uuid, s: student.id };
    const rect = el.getBoundingClientRect();
    state.popoverOpenedAt = Date.now();
    state.popover = {
      type: "mark",
      lessonId: lesson.uuid,
      studentId: student.id,
      mode: markPopoverMode(lesson, student),
      ...popoverAnchor(rect),
    };
    renderMain();
    renderPopover();
  }

  function visibleStudents() {
    const q = state.search.trim().toLowerCase();
    return state.students.filter((s) => !q || fullName(s).toLowerCase().includes(q));
  }

  function selectRange(a, b) {
    const students = visibleStudents();
    const lessons = state.lessons;
    const ar = students.findIndex((s) => s.id === a.s);
    const ac = lessons.findIndex((l) => l.uuid === a.l);
    const br = students.findIndex((s) => s.id === b.s);
    const bc = lessons.findIndex((l) => l.uuid === b.l);
    if (ar < 0 || ac < 0 || br < 0 || bc < 0) return;
    const r1 = Math.min(ar, br);
    const r2 = Math.max(ar, br);
    const c1 = Math.min(ac, bc);
    const c2 = Math.max(ac, bc);
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        if (students[r] && lessons[c] && canEditStudent(students[r])) state.sel.add(`${lessons[c].uuid}:${students[r].id}`);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* Стейджинг отметок                                                  */
  /* ------------------------------------------------------------------ */

  function stageMark(lesson, student, mark, extra = {}) {
    if (!isActiveStudent(student) || !canEditStudent(student)) return false;
    const key = `${lesson.uuid}:${student.id}`;
    const existing = lesson.student_marks?.[student.id] || null;
    const type = extra.type !== undefined ? extra.type : existing?.type || null;
    const comment = extra.comment !== undefined ? extra.comment : existing?.comment || "";
    const nextMark = mark ? String(mark) : "";
    const nextType = nextMark && SYMBOL_KINDS[nextMark] ? null : type || null;
    const nextComment = comment || "";
    const hasPayload = !!nextMark || !!nextType || !!nextComment;
    const prev = state.changes.get(key);
    if (!hasPayload) {
      let changed = false;
      if (existing) {
        if (!prev?.delete) {
          state.changes.set(key, { lesson, student, mark: null, kind: null, type: null, comment: "", existing, delete: true });
          changed = true;
        }
      } else {
        changed = state.changes.delete(key);
      }
      if (changed) scheduleDraftSave();
      return changed;
    }
    // Opening a cell and confirming it without edits must not create a draft:
    // otherwise the save bar appears for unchanged marks.
    if (existing) {
      const prevMark = existing.mark == null ? "" : String(existing.mark);
      const prevType = prevMark && SYMBOL_KINDS[prevMark] ? null : existing.type || null;
      const prevComment = existing.comment || "";
      if (prevMark === nextMark && prevType === nextType && prevComment === nextComment) {
        const changed = state.changes.delete(key);
        if (changed) scheduleDraftSave();
        return changed;
      }
    }
    const nextKind = nextMark ? kindForMark(nextMark) : null;
    if (
      prev &&
      !prev.delete &&
      (prev.mark ?? null) === (nextMark || null) &&
      (prev.kind ?? null) === nextKind &&
      (prev.type ?? null) === nextType &&
      (prev.comment || "") === nextComment
    ) {
      return false;
    }
    state.changes.set(key, {
      lesson,
      student,
      mark: nextMark || null,
      kind: nextKind,
      type: nextType,
      comment: nextComment,
      existing,
      delete: false,
    });
    scheduleDraftSave();
    return true;
  }

  function stageFromPopover(mark) {
    const p = state.popover;
    if (!p) return;
    const lesson = state.lessons.find((l) => l.uuid === p.lessonId);
    const student = state.students.find((s) => s.id === p.studentId);
    if (!lesson || !student) return;
    const type = shadow.getElementById("pop-type")?.value || null;
    const comment = shadow.getElementById("pop-comment")?.value || "";
    withHistory(markHistoryLabel(mark, student), () => stageMark(lesson, student, mark, { type, comment }));
    state.sel.clear();
    closePopover();
    renderMain();
  }

  function savePopover() {
    const p = state.popover;
    if (!p) return;
    const lesson = state.lessons.find((l) => l.uuid === p.lessonId);
    const student = state.students.find((s) => s.id === p.studentId);
    if (!lesson || !student) return;
    const cur = effectiveMark(lesson, student);
    const type = shadow.getElementById("pop-type")?.value || null;
    const comment = shadow.getElementById("pop-comment")?.value || "";
    withHistory(markHistoryLabel(cur?.mark || "", student), () => stageMark(lesson, student, cur?.mark || "", { type, comment }));
    state.sel.clear();
    closePopover();
    renderMain();
  }

  function deletePopoverMark() {
    const p = state.popover;
    if (!p) return;
    const lesson = state.lessons.find((l) => l.uuid === p.lessonId);
    const student = state.students.find((s) => s.id === p.studentId);
    if (!lesson || !student) return;
    withHistory(markHistoryLabel("", student), () => stageMark(lesson, student, "", { type: null, comment: "" }));
    state.sel.clear();
    closePopover();
    renderMain();
  }

  async function bulkApply(forced) {
    const value = forced !== undefined ? forced : shadow.getElementById("bulk-mark")?.value;
    if (!value) return;
    const students = visibleStudents();
    const targets = [];
    for (const key of state.sel) {
      const [lessonId, studentId] = key.split(":");
      const lesson = state.lessons.find((l) => l.uuid === lessonId);
      const student = students.find((s) => s.id === studentId) || state.students.find((s) => s.id === studentId);
      if (lesson && student && canEditStudent(student)) targets.push({ lesson, student });
    }
    if (value === "__clear") {
      const withMark = targets.filter(({ lesson, student }) => lesson.student_marks?.[student.id]?.mark).length;
      const ok = await confirmDialog({
        title: "Очистить отметки?",
        sub: `Будет очищено ${targets.length} ${plural(targets.length, "ячейка", "ячейки", "ячеек")}${withMark ? `, из них с отметкой: ${withMark}` : ""}. Изменения попадут в черновик и сохранятся на сервере только после нажатия «Сохранить на сервер».`,
        okLabel: "Очистить",
        danger: true,
      });
      if (!ok) return;
    }
    const bulkLabel = value === "__clear"
      ? `массовая очистка (${targets.length})`
      : `массовая отметка ${value} (${targets.length})`;
    withHistory(bulkLabel, () => {
      for (const { lesson, student } of targets) {
        if (value === "__clear") {
          stageMark(lesson, student, "", { type: null, comment: "" });
        } else {
          const ex = lesson.student_marks?.[student.id];
          stageMark(lesson, student, value, { type: ex?.type || null, comment: ex?.comment || "" });
        }
      }
    });
    state.sel.clear();
    renderMain();
  }

  /* ------------------------------------------------------------------ */
  /* Сохранение отметок                                                 */
  /* ------------------------------------------------------------------ */

  const LESSON_DIFF_LABELS = {
    topic: "Тема урока",
    homework: "Домашнее задание",
    comment: "Комментарий",
    message: "Сообщение родителям",
    type: "Вид урока",
    homework_target_id: "ДЗ на дату",
    number: "Номер урока",
  };

  function lessonLabelFromItem(l) {
    return l ? `${fmtDate(l.start_ts)}, ${weekday(l.start_ts)} · ${lessonNumberLabel(l.number)}` : "Урок";
  }

  function lessonDiffLabel(lessonId) {
    return lessonLabelFromItem((state.planLessons || []).find((x) => x.uuid === lessonId));
  }

  function lessonFieldDisplay(field, value) {
    if (value === undefined || value === null || value === "") return "—";
    if (field === "type") return LESSON_TYPES[value] || String(value);
    if (field === "number") return lessonNumberLabel(value);
    if (field === "homework_target_id") {
      const l = (state.planLessons || []).find((x) => x.uuid === value);
      return l ? `${fmtDate(l.start_ts)} · ${lessonNumberLabel(l.number)}` : "другой урок";
    }
    return String(value);
  }

  function lessonFieldRaw(field, value) {
    if (field === "number") return value === undefined || value === "" ? "" : String(Number(value));
    return String(value ?? "");
  }

  function detailMarksMap(detail) {
    const out = {};
    const raw = detail?.student_marks;
    if (Array.isArray(raw)) {
      for (const mark of raw) {
        const id = mark?.student_id || mark?.student;
        if (id) out[id] = mark;
      }
    } else if (raw && typeof raw === "object") {
      for (const [id, mark] of Object.entries(raw)) {
        if (mark && typeof mark === "object") out[id] = mark;
      }
    }
    return out;
  }

  function markSummaryText(mark) {
    if (!mark) return "—";
    const parts = [];
    if (mark.mark) parts.push(String(mark.mark));
    if (mark.type) parts.push(MARK_TYPES[mark.type] || mark.type);
    if (mark.comment) parts.push(`«${mark.comment}»`);
    return parts.length ? parts.join(" · ") : "—";
  }

  function finalSummaryText(mark) {
    return mark?.mark ? String(mark.mark) : "—";
  }

  function markStateSignature(mark) {
    if (!mark) return "";
    return [mark.uuid || "", mark.mark || "", mark.kind || "", mark.type || "", mark.comment || ""].join("|");
  }

  function markStateChanged(a, b) {
    if (!a || !b) return !!a !== !!b;
    if (a.uuid && b.uuid && a.uuid !== b.uuid) return true;
    if (a.dt_update != null && b.dt_update != null && String(a.dt_update) !== String(b.dt_update)) return true;
    return markStateSignature(a) !== markStateSignature(b);
  }

  function finalStateSignature(mark) {
    if (!mark) return "";
    return [mark.uuid || "", mark.mark || "", mark.kind || ""].join("|");
  }

  function finalStateChanged(a, b) {
    if (!a || !b) return !!a !== !!b;
    if (a.uuid && b.uuid && a.uuid !== b.uuid) return true;
    if (a.dt_update != null && b.dt_update != null && String(a.dt_update) !== String(b.dt_update)) return true;
    return finalStateSignature(a) !== finalStateSignature(b);
  }

  function lessonFieldConflicts(detail, lesson, fields) {
    const out = [];
    if (!detail || !lesson) return out;
    for (const [field, desired] of Object.entries(fields || {})) {
      if (!Object.prototype.hasOwnProperty.call(lesson, field)) continue;
      const base = lesson[field];
      const baseRaw = lessonFieldRaw(field, base);
      const desiredRaw = lessonFieldRaw(field, desired);
      if (desiredRaw === baseRaw) continue;
      const serverRaw = lessonFieldRaw(field, detail[field]);
      if (serverRaw !== baseRaw && serverRaw !== desiredRaw) {
        out.push({
          field,
          label: LESSON_DIFF_LABELS[field] || field,
          before: lessonFieldDisplay(field, base),
          server: lessonFieldDisplay(field, detail[field]),
          desired: lessonFieldDisplay(field, desired),
        });
      }
    }
    return out;
  }

  function lessonFieldConflict(detail, lesson, fields) {
    return lessonFieldConflicts(detail, lesson, fields)[0] || null;
  }

  function saveDiffSection(title, headers, rows) {
    if (!rows.length) return "";
    return `<div class="save-diff-title">${esc(title)}</div>
      <table class="tbl">
        <thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
        <tbody>${rows.join("")}</tbody>
      </table>`;
  }

  function saveDiffHtml(kind, entries, extraEntries = []) {
    const sections = [];
    if (kind === "journal") {
      const markRows = (entries || []).map(([, ch]) => `<tr>
        <td class="what">${esc(fullName(ch.student))}<span class="sub-line">${esc(lessonLabelFromItem(ch.lesson))}</span></td>
        <td class="old">${esc(markSummaryText(ch.existing))}</td>
        <td class="new">${esc(ch.delete ? "—" : markSummaryText({ mark: ch.mark, type: ch.type, comment: ch.comment }))}</td>
      </tr>`);
      sections.push(saveDiffSection("Отметки", ["Ученик и урок", "Было", "Станет"], markRows));
    }

    if (kind === "plan") {
      for (const [lessonId, fields] of entries || []) {
        const lesson = state.planLessons.find((l) => l.uuid === lessonId);
        if (!lesson) continue;
        const rows = [];
        for (const [field, desired] of Object.entries(fields || {})) {
          const base = lesson[field];
          if (lessonFieldRaw(field, desired) === lessonFieldRaw(field, base)) continue;
          rows.push(`<tr>
            <td class="what">${esc(LESSON_DIFF_LABELS[field] || field)}<span class="sub-line">${esc(lessonDiffLabel(lessonId))}</span></td>
            <td class="old">${esc(lessonFieldDisplay(field, base))}</td>
            <td class="new">${esc(lessonFieldDisplay(field, desired))}</td>
          </tr>`);
        }
        sections.push(saveDiffSection("План урока", ["Поле и урок", "Было", "Станет"], rows));
      }
    }

    const finalEntries = kind === "finals" ? entries : extraEntries;
    if ((kind === "finals" || kind === "journal") && Array.isArray(finalEntries) && finalEntries.length) {
      const finalRows = finalEntries.map(([, ch]) => {
        const student = state.students.find((s) => s.id === ch.studentId);
        return `<tr>
          <td class="what">${esc(student ? fullName(student) : "Ученик")}<span class="sub-line">${esc(periodLabel(ch.period))}</span></td>
          <td class="old">${esc(finalSummaryText(ch.existing))}</td>
          <td class="new">${esc(ch.delete ? "—" : finalSummaryText(ch))}</td>
        </tr>`;
      });
      sections.push(saveDiffSection("Итоговые", ["Ученик и период", "Было", "Станет"], finalRows));
    }

    const content = sections.filter(Boolean).join("");
    return content ? `<div class="save-diff">${content}</div>` : "";
  }

  async function showSavePreview(kind, entries, extraEntries = []) {
    const body = saveDiffHtml(kind, entries, extraEntries);
    if (!body) return true;
    const extraCount = kind === "journal" && Array.isArray(extraEntries) ? extraEntries.length : 0;
    const count = (entries ? entries.length : 0) + extraCount;
    const label = kind === "plan"
      ? "план"
      : kind === "finals"
        ? "итоговые"
        : (entries?.length && extraCount)
          ? "отметки и итоговые"
          : extraCount
            ? "итоговые"
            : "отметки";
    return confirmDialog({
      title: "Проверить перед сохранением",
      sub: `${count} ${plural(count, "изменение", "изменения", "изменений")} · ${label} · ${state.active?.classLabel || ""} · ${state.active?.subjectName || ""}. Ниже — что именно уйдёт на сервер.`,
      body,
      okLabel: "Сохранить на сервер",
      danger: true,
      wide: true,
    });
  }

  async function fetchFreshLessonDetails(entries) {
    const ids = [...new Set(entries.map(([key, ch]) => ch?.lesson?.uuid || key).filter(Boolean))];
    const fresh = new Map();
    await mapLimit(ids, 3, async (id) => {
      fresh.set(id, await loadLessonDetail(id));
    });
    return fresh;
  }

  async function preflightMarkChanges(entries) {
    const fresh = await fetchFreshLessonDetails(entries);
    const conflicts = [];
    for (const [key, ch] of entries) {
      const freshMark = detailMarksMap(fresh.get(ch.lesson?.uuid))[ch.student.id] || null;
      const existing = ch.existing || null;
      if (!existing && ch.delete) continue;
      if (!existing) {
        if (!freshMark) continue;
        conflicts.push({
          scope: "mark",
          key,
          what: `${fullName(ch.student)} · ${lessonLabelFromItem(ch.lesson)}`,
          before: "—",
          server: markSummaryText(freshMark),
          desired: ch.delete ? "—" : markSummaryText({ mark: ch.mark, type: ch.type, comment: ch.comment }),
        });
        continue;
      }
      if (!freshMark || markStateChanged(freshMark, existing)) {
        conflicts.push({
          scope: "mark",
          key,
          what: `${fullName(ch.student)} · ${lessonLabelFromItem(ch.lesson)}`,
          before: markSummaryText(existing),
          server: markSummaryText(freshMark),
          desired: ch.delete ? "—" : markSummaryText({ mark: ch.mark, type: ch.type, comment: ch.comment }),
        });
      }
    }
    return conflicts;
  }

  async function preflightLessonChanges(entries) {
    const fresh = await fetchFreshLessonDetails(entries);
    const conflicts = [];
    for (const [lessonId, fields] of entries) {
      const lesson = state.planLessons.find((l) => l.uuid === lessonId);
      for (const conflict of lessonFieldConflicts(fresh.get(lessonId), lesson, fields)) {
        conflicts.push({
          scope: "lesson",
          key: lessonId,
          field: conflict.field,
          what: `${lessonDiffLabel(lessonId)} · ${conflict.label}`,
          before: conflict.before,
          server: conflict.server,
          desired: conflict.desired,
        });
      }
    }
    return conflicts;
  }

  async function preflightFinalChanges(entries) {
    const a = state.active;
    const fresh = await api(
      `/education/journal/schools/${state.school.id}/classes/${a.classId}/subjects/${a.subjectId}/final_marks`
    );
    const conflicts = [];
    for (const [key, ch] of entries) {
      const list = Array.isArray(fresh?.[ch.studentId]) ? fresh[ch.studentId] : [];
      const freshMark = list.find((m) => m.type === ch.period) || null;
      const existing = ch.existing || null;
      const changed = existing
        ? !freshMark || finalStateChanged(freshMark, existing)
        : !ch.delete && !!freshMark;
      if (!changed) continue;
      const student = state.students.find((s) => s.id === ch.studentId);
      conflicts.push({
        scope: "final",
        key,
        what: `${student ? fullName(student) : "Ученик"} · ${periodLabel(ch.period)}`,
        before: finalSummaryText(existing),
        server: finalSummaryText(freshMark),
        desired: ch.delete ? "—" : finalSummaryText(ch),
      });
    }
    return conflicts;
  }

  function removeConflictChanges(conflicts) {
    for (const c of conflicts) {
      if (c.scope === "mark") {
        state.changes.delete(c.key);
      } else if (c.scope === "final") {
        state.finalChanges.delete(c.key);
      } else if (c.scope === "lesson") {
        const fields = state.lessonChanges.get(c.key);
        if (!fields) continue;
        delete fields[c.field];
        if (!Object.keys(fields).length) state.lessonChanges.delete(c.key);
      }
    }
  }

  async function resolveSaveConflicts(conflicts) {
    const rows = conflicts.map((c) => `<tr>
      <td class="what">${esc(c.what)}</td>
      <td class="old">${esc(c.before)}</td>
      <td>${esc(c.server)}</td>
      <td class="new">${esc(c.desired)}</td>
    </tr>`);
    const ok = await confirmDialog({
      title: "Данные изменились в другом месте",
      sub: "Пока вы редактировали, на сервере появились новые значения. Чтобы не затереть чужие правки, сохранение остановлено. Конфликтующие строки будут сняты, остальные останутся в черновике.",
      body: `<div class="save-diff"><div class="save-diff-title">Конфликты</div>
        <table class="tbl">
          <thead><tr><th>Что</th><th>Было у вас</th><th>Сейчас на сервере</th><th>Вы хотели</th></tr></thead>
          <tbody>${rows.join("")}</tbody>
        </table></div>`,
      okLabel: "Перечитать журнал",
      cancelLabel: "Закрыть",
      danger: true,
      wide: true,
    });
    if (!ok) return false;
    removeConflictChanges(conflicts);
    clearHistory();
    await flushDraftNow();
    await loadAssignment(state.active);
    return false;
  }

  function isLikelyConflict(err) {
    return (
      err?.status === 409 ||
      err?.status === 412 ||
      err?.status === 428 ||
      /dt_update|верси|конфликт|изменил|устарел|conflict|version/i.test(String(err?.message || ""))
    );
  }

  function marksPayload(lesson) {
    return Object.values(lesson.student_marks || {})
      .filter((m) => m && (m.mark || m.comment || m.type))
      .map((m) => ({
        student: m.student_id || m.student,
        comment: m.comment || "",
        mark: m.mark || null,
        kind: m.mark ? m.kind : null,
        type: m.type || null,
        uuid: m.uuid || "",
      }));
  }

  async function markVersion(ch) {
    let version = ch.existing?.dt_update;
    if (!version && ch.existing?.uuid) {
      const detail = await loadLessonDetail(ch.lesson.uuid);
      version = detailMarksMap(detail)[ch.student.id]?.dt_update;
    }
    if (!version) {
      throw new Error("Не удалось получить актуальную версию отметки. Обновите журнал и повторите.");
    }
    return version;
  }

  async function applyMarkChange(ch) {
    const base = `/education/journal/schools/${state.school.id}/lessons/${ch.lesson.uuid}/marks`;
    if (ch.delete) {
      if (!ch.existing?.uuid) return { method: "DELETE", path: base, status: "skip" };
      const version = await markVersion(ch);
      const path = `${base}/${ch.existing.uuid}/dt_update/${version}`;
      await api(path, { method: "DELETE" });
      return { method: "DELETE", path, status: 200 };
    }
    const body = {
      uuid: ch.existing?.uuid || "",
      student: ch.student.id,
      comment: ch.comment || "",
      kind: ch.kind || null,
      mark: ch.mark || null,
      type: ch.type || null,
    };
    if (ch.existing?.uuid) {
      const version = await markVersion(ch);
      const path = `${base}/${ch.existing.uuid}/dt_update/${version}`;
      await api(path, { method: "PUT", body });
      return { method: "PUT", path, body, status: 200 };
    }
    await api(base, { method: "POST", body });
    return { method: "POST", path: base, body, status: 200 };
  }

  function saveCheckFailed(err) {
    if (err instanceof AuthError) {
      state.authError = true;
      renderTopbar();
      renderSidebar();
      renderMain();
      toast("Сессия истекла. Войдите заново и повторите сохранение.", "err");
      return;
    }
    toast(`Не удалось проверить актуальность данных: ${err?.message || "ошибка сети"}`, "err");
  }

  async function saveJournalChanges() {
    if (state.saving || state.saveChecking || (!state.changes.size && !state.finalChanges.size)) return;
    const entries = [...state.changes.entries()];
    const finalEntries = [...state.finalChanges.entries()];
    state.saveChecking = true;
    renderMain();
    let conflicts = [];
    try {
      const [markConflicts, finalConflicts] = await Promise.all([
        entries.length ? preflightMarkChanges(entries) : [],
        finalEntries.length ? preflightFinalChanges(finalEntries) : [],
      ]);
      conflicts = [...markConflicts, ...finalConflicts];
    } catch (err) {
      state.saveChecking = false;
      renderMain();
      saveCheckFailed(err);
      return;
    }
    state.saveChecking = false;
    renderMain();
    if (conflicts.length) {
      await resolveSaveConflicts(conflicts);
      return;
    }
    if (state.settings.confirmSave) {
      const ok = await showSavePreview("journal", entries, finalEntries);
      if (!ok) return;
    }
    state.saving = true;
    renderSidebar();
    renderMain();
    let done = 0;
    let failed = 0;
    let lastErr = null;
    const failMessage = (err) =>
      isLikelyConflict(err)
        ? new Error("Данные изменились в другом месте. Нажмите «Обновить» и проверьте черновик.")
        : err;
    for (const [key, ch] of entries) {
      try {
        const info = await applyMarkChange(ch);
        await audit({ ...info, ok: true });
        state.changes.delete(key);
        done++;
      } catch (err) {
        failed++;
        lastErr = failMessage(err);
        await audit({ method: "POST", path: `/marks/${ch.lesson.uuid}`, body: { mark: ch.mark }, error: err.message });
        if (err?.name === "AuthError") {
          state.authError = true;
          break;
        }
      }
    }
    if (!state.authError) {
      for (const [key, ch] of finalEntries) {
        try {
          const info = await applyFinalChange(ch);
          await audit({ ...info, ok: true });
          state.finalChanges.delete(key);
          done++;
        } catch (err) {
          failed++;
          lastErr = failMessage(err);
          await audit({
            method: "POST",
            path: `/classes/${state.active.classId}/subjects/${state.active.subjectId}/final_marks/${ch.studentId}`,
            body: { type: ch.period, mark: ch.mark },
            error: err.message,
          });
          if (err?.name === "AuthError") {
            state.authError = true;
            break;
          }
        }
      }
    }
    state.saving = false;
    state.sel.clear();
    state.fracPending = null;
    clearHistory();
    if (!state.authError) syncDraftAfterClear();
    await reloadJournal();
    renderSidebar();
    renderMain();
    if (failed) {
      if (state.authError) {
        renderTopbar();
        renderSidebar();
        renderMain();
      }
      toast(
        state.authError
          ? `Сессия истекла. Сохранено: ${done}, не отправлено: ${failed}. Войдите заново и проверьте черновик.`
          : `Сохранено: ${done}, ошибок: ${failed}. ${lastErr?.message || ""}`,
        "err"
      );
    } else {
      toast(`Сохранено на сервере: ${done}`, "ok");
    }
  }

  /* ------------------------------------------------------------------ */
  /* Сохранение плана                                                   */
  /* ------------------------------------------------------------------ */

  async function loadLessonDetail(uuid) {
    const a = state.active;
    return api(`/education/journal/schools/${state.school.id}/classes/${a.classId}/subjects/${a.subjectId}/lessons/${uuid}`);
  }

  async function saveLessonChanges() {
    if (state.saving || state.saveChecking || !state.lessonChanges.size) return;
    const entries = [...state.lessonChanges.entries()];
    state.saveChecking = true;
    renderMain();
    let conflicts = [];
    try {
      conflicts = await preflightLessonChanges(entries);
    } catch (err) {
      state.saveChecking = false;
      renderMain();
      saveCheckFailed(err);
      return;
    }
    state.saveChecking = false;
    renderMain();
    if (conflicts.length) {
      await resolveSaveConflicts(conflicts);
      return;
    }
    if (state.settings.confirmSave) {
      const ok = await showSavePreview("plan", entries);
      if (!ok) return;
    }
    state.saving = true;
    renderMain();
    let done = 0;
    let failed = 0;
    let lastErr = null;
    for (const [lessonId, fields] of entries) {
      const lesson = state.planLessons.find((l) => l.uuid === lessonId);
      try {
        const detail = await loadLessonDetail(lessonId);
        const lateConflict = lessonFieldConflict(detail, lesson, fields);
        if (lateConflict) {
          const err = new Error(`${lateConflict.label} изменилось в другом месте: сейчас «${lateConflict.server}»`);
          err.status = 409;
          throw err;
        }
        const body = {
          uuid: detail.uuid,
          type: fields.type !== undefined ? fields.type || null : detail.type,
          topic: fields.topic !== undefined ? fields.topic : detail.topic || "",
          comment: fields.comment !== undefined ? fields.comment : detail.comment || "",
          homework: fields.homework !== undefined ? fields.homework : detail.homework || "",
          message: fields.message !== undefined ? fields.message : detail.message || "",
          marks: marksPayload(detail),
          homework_attachments: (detail.homework_attachments || []).map((x) => ({ uuid: x.uuid })),
          homework_links: (detail.homework_links || []).map((x) => ({ link: x.link })),
          homework_target_id: fields.homework_target_id !== undefined ? fields.homework_target_id || null : detail.homework_target_id,
          number: fields.number !== undefined ? Number(fields.number) || detail.number : detail.number,
        };
        await api(`/education/journal/schools/${state.school.id}/classes/${state.active.classId}/lessons/${lessonId}/dt_update/${detail.dt_update}`, { method: "PUT", body });
        await audit({ method: "PUT", path: `/classes/${state.active.classId}/lessons/${lessonId}`, body, ok: true });
        if (lesson) Object.assign(lesson, fields);
        state.lessonChanges.delete(lessonId);
        done++;
      } catch (err) {
        failed++;
        lastErr = isLikelyConflict(err)
          ? new Error("Данные изменились в другом месте. Нажмите «Обновить» и проверьте черновик.")
          : err;
        await audit({ method: "PUT", path: `/classes/${state.active.classId}/lessons/${lessonId}`, error: err.message });
        if (err?.name === "AuthError") {
          state.authError = true;
          break;
        }
      }
    }
    state.saving = false;
    clearHistory();
    if (!state.authError) syncDraftAfterClear();
    await reloadJournal();
    renderMain();
    if (failed) {
      if (state.authError) {
        renderTopbar();
        renderSidebar();
        renderMain();
      }
      toast(
        state.authError
          ? `Сессия истекла. Сохранено: ${done}, не отправлено: ${failed}. Войдите заново и проверьте черновик.`
          : `Сохранено: ${done}, ошибок: ${failed}. ${lastErr?.message || ""}`,
        "err"
      );
    } else {
      toast(`Сохранено на сервере: ${done} ${plural(done, "урок", "урока", "уроков")}`, "ok");
    }
  }

  function saveDrawer() {
    const d = state.drawer;
    if (!d) return;
    const l = state.planLessons.find((x) => x.uuid === d.lessonId);
    if (!l) return;
    const fields = {
      topic: shadow.getElementById("dr-topic")?.value ?? "",
      homework: shadow.getElementById("dr-homework")?.value ?? "",
      homework_target_id: shadow.getElementById("dr-target")?.value || null,
      number: Number(shadow.getElementById("dr-number")?.value) || l.number,
      type: shadow.getElementById("dr-type")?.value || null,
      comment: shadow.getElementById("dr-comment")?.value ?? "",
      message: shadow.getElementById("dr-message")?.value ?? "",
    };
    const prev = state.lessonChanges.get(l.uuid) || {};
    withHistory(`план урока · ${fmtDate(l.start_ts)}`, () => {
      state.lessonChanges.set(l.uuid, { ...prev, ...fields });
    });
    scheduleDraftSave();
    closeDrawer();
    renderMain();
  }

  function bulkPlanTargets(mode) {
    return (state.planLessons || []).filter((l) =>
      mode === "all" ? true : !((state.lessonChanges.get(l.uuid)?.topic ?? l.topic) || "")
    );
  }

  function bulkPlanHintText(targets, line) {
    if (!targets.length) return "Для выбранного режима нет уроков";
    const l = targets[line];
    if (!l) return `Строка ${line + 1}: для неё нет урока — строка не применится`;
    return `Строка ${line + 1} → ${fmtDate(l.start_ts)}, ${weekday(l.start_ts)} · №${l.number ?? "—"}`;
  }

  function bulkPlanDatesMarkup(mode) {
    const targets = bulkPlanTargets(mode);
    if (!targets.length) {
      return `<div class="bulk-dates-empty">${
        mode === "all"
          ? "В этой четверти нет уроков."
          : "Нет уроков без темы — выберите «Все уроки по порядку»."
      }</div>`;
    }
    return targets.map((l, i) => `
      <div class="bulk-date-row" data-line="${i}" data-date="${fmtDate(l.start_ts)}" data-week="${weekday(l.start_ts)}" data-num="${esc(String(l.number ?? "—"))}">
        <span class="n">${i + 1}</span>
        <span class="d">${fmtDate(l.start_ts)} <span class="w">${weekday(l.start_ts)}</span></span>
        <span class="num">№${esc(String(l.number ?? "—"))}</span>
      </div>`).join("");
  }

  function syncBulkPlanActiveLine(textarea) {
    const box = shadow.getElementById("bulk-dates");
    const hint = shadow.getElementById("bulk-line-hint");
    if (!box) return;
    const pos = textarea.selectionStart ?? textarea.value.length;
    const line = textarea.value.slice(0, pos).split("\n").length - 1;
    const rows = Array.from(box.querySelectorAll(".bulk-date-row"));
    rows.forEach((row) => row.classList.toggle("active", Number(row.dataset.line) === line));
    const row = rows.find((r) => Number(r.dataset.line) === line);
    if (hint) {
      hint.textContent = row
        ? `Строка ${line + 1} → ${row.dataset.date}, ${row.dataset.week} · №${row.dataset.num}`
        : rows.length
          ? `Строка ${line + 1}: для неё нет урока — строка не применится`
          : "Для выбранного режима нет уроков";
    }
    if (row) {
      const rr = row.getBoundingClientRect();
      const br = box.getBoundingClientRect();
      if (rr.top < br.top) box.scrollTop -= br.top - rr.top + 4;
      else if (rr.bottom > br.bottom) box.scrollTop += rr.bottom - br.bottom + 4;
    }
  }

  function openBulkPlanModal() {
    const a = state.active;
    const targets = bulkPlanTargets("empty");
    state.modal = {
      title: "Массовое заполнение плана",
      sub: `${a?.classLabel || ""} · ${a?.subjectName || ""}. Каждая строка — один урок.`,
      okLabel: "Применить",
      wide: true,
      body: `
        <div class="field">
          <label>К каким урокам применить</label>
          <select class="select" id="bulk-mode" data-act="bulk-mode" style="width:100%">
            <option value="empty">Только уроки без темы</option>
            <option value="all">Все уроки по порядку</option>
          </select>
        </div>
        <div class="bulk-plan-grid">
          <div class="bulk-plan-editor">
            <div class="field">
              <label>Тема урока <span class="muted">[Tab]</span> Домашнее задание</label>
              <textarea class="inp" id="bulk-text" data-act="bulk-text" rows="14" placeholder="Квадратные корни и их свойства	§6: №1.401; №1.390
Равнобедренная трапеция	§11; №150"></textarea>
            </div>
            <p class="sub" style="margin:8px 0 0">Строки применяются по порядку. Пустые строки пропускаются. Чтобы не менять домашнее задание, оставьте вторую колонку пустой.</p>
          </div>
          <div class="bulk-plan-dates">
            <div class="bulk-dates-title">Строка → дата урока</div>
            <div id="bulk-line-hint" class="bulk-line-hint">${esc(bulkPlanHintText(targets, 0))}</div>
            <div id="bulk-dates" class="bulk-dates">${bulkPlanDatesMarkup("empty")}</div>
          </div>
        </div>
      `,
      onOk: applyBulkPlan,
    };
    renderModal();
  }

  function applyBulkPlan() {
    const mode = shadow.getElementById("bulk-mode")?.value || "empty";
    const text = shadow.getElementById("bulk-text")?.value || "";
    const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+$/, "")).filter((l) => l.trim());
    const targets = bulkPlanTargets(mode);
    if (!lines.length) {
      toast("Вставьте хотя бы одну строку", "err");
      return;
    }
    if (!targets.length) {
      toast("Нет уроков для заполнения", "err");
      return;
    }
    const applied = Math.min(lines.length, targets.length);
    withHistory(`заполнение плана (${applied} ${plural(applied, "урок", "урока", "уроков")})`, () => {
      lines.slice(0, targets.length).forEach((line, i) => {
        const [topic, homework] = line.split("\t");
        const l = targets[i];
        const prev = state.lessonChanges.get(l.uuid) || {};
        state.lessonChanges.set(l.uuid, {
          ...prev,
          topic: (topic || "").trim(),
          ...(homework !== undefined ? { homework: homework.trim() } : {}),
        });
      });
    });
    scheduleDraftSave();
    closeModal();
    renderMain();
    toast(`Заполнено ${Math.min(lines.length, targets.length)} ${plural(Math.min(lines.length, targets.length), "урок", "урока", "уроков")}`);
  }

  /* ------------------------------------------------------------------ */
  /* Итоговые отметки                                                   */
  /* ------------------------------------------------------------------ */

  function openFinalPopover(el) {
    state.fracPending = null;
    const studentId = el.dataset.s;
    const period = el.dataset.p;
    const student = state.students.find((s) => s.id === studentId);
    if (!student || !isActiveStudent(student)) return;
    if (!canEditStudent(student)) {
      toast("Это другая подгруппа — доступно только для просмотра");
      return;
    }
    const r = el.getBoundingClientRect();
    state.keyTarget = null;
    state.sel.clear();
    state.anchor = null;
    state.focus = { l: FINAL_COL, s: studentId, p: period };
    setHotColumn(FINAL_COL);
    state.popoverOpenedAt = Date.now();
    state.popover = { type: "final", studentId, period, ...popoverAnchor(r) };
    renderMain();
    renderPopover();
  }

  function stageFinal(studentId, period, mark) {
    const key = `${studentId}:${period}`;
    const existing = finalExisting(studentId, period);
    const prev = state.finalChanges.get(key);
    const nextMark = mark ? String(mark) : "";
    if (!nextMark) {
      let changed = false;
      if (existing) {
        if (!prev?.delete) {
          state.finalChanges.set(key, { studentId, period, mark: null, kind: null, existing, delete: true });
          changed = true;
        }
      } else {
        changed = state.finalChanges.delete(key);
      }
      if (changed) scheduleDraftSave();
      return changed;
    }
    const existingMark = existing?.mark == null ? "" : String(existing.mark);
    // Choosing the same final mark that is already on the server must not
    // create a draft or bump the changes counter.
    if (existing && existingMark === nextMark) {
      const changed = state.finalChanges.delete(key);
      if (changed) scheduleDraftSave();
      return changed;
    }
    const nextKind = kindForMark(nextMark);
    if (prev && !prev.delete && prev.mark === nextMark && (prev.kind || null) === (nextKind || null)) {
      return false;
    }
    state.finalChanges.set(key, { studentId, period, mark: nextMark, kind: nextKind, existing, delete: false });
    scheduleDraftSave();
    return true;
  }

  function pickFinal(mark) {
    const p = state.popover;
    if (!p || p.type !== "final") return;
    withHistory(finalHistoryLabel(p.studentId, mark), () => stageFinal(p.studentId, p.period, mark));
    closePopover();
    renderMain();
  }

  function clearFinal() {
    const p = state.popover;
    if (!p || p.type !== "final") return;
    withHistory(finalHistoryLabel(p.studentId, ""), () => stageFinal(p.studentId, p.period, ""));
    closePopover();
    renderMain();
  }

  function autoQuarterFinals() {
    const period = state.quarter;
    const lessons = state.lessons || [];
    if (!period || !lessons.length) {
      toast("В этой четверти нет уроков для расчёта", "err");
      return;
    }
    const updates = [];
    let skipped = 0;
    for (const student of state.students || []) {
      if (!isActiveStudent(student) || !canEditStudent(student)) continue;
      const marks = lessons.map((l) => effectiveMark(l, student)).filter(Boolean);
      const average = avgOf(marks);
      if (!average) {
        skipped++;
        continue;
      }
      const rounded = Math.round(Number(average));
      if (!Number.isFinite(rounded)) {
        skipped++;
        continue;
      }
      updates.push({ student, mark: String(Math.max(1, Math.min(10, rounded))) });
    }
    if (!updates.length) {
      toast("Нет числовых отметок для расчёта четвертных", "err");
      return;
    }
    let changed = 0;
    withHistory("четвертные по среднему баллу", () => {
      for (const item of updates) {
        if (stageFinal(item.student.id, period, item.mark)) changed++;
      }
    });
    if (!changed) {
      toast("Четвертные уже соответствуют среднему баллу");
      return;
    }
    renderMain();
    toast(`Выставлено четвертных по среднему: ${changed}${skipped ? ` · без отметок: ${skipped}` : ""}`, "ok");
  }

  function finalRequestBody(ch, existing) {
    const a = state.active;
    const mark = ch.delete ? null : ch.mark || null;
    return {
      uuid: existing?.uuid || "",
      student: ch.studentId,
      kind: mark ? ch.kind || kindForMark(mark) : null,
      mark,
      type: ch.period,
      author: "",
      class_id: a.classId,
      subject_id: a.subjectId,
      school_id: state.school.id,
    };
  }

  async function finalMarkVersion(ch) {
    if (ch.existing?.dt_update != null) return ch.existing.dt_update;
    const a = state.active;
    const fresh = await api(
      `/education/journal/schools/${state.school.id}/classes/${a.classId}/subjects/${a.subjectId}/final_marks`
    );
    const list = Array.isArray(fresh?.[ch.studentId]) ? fresh[ch.studentId] : [];
    const mark = list.find((m) => m.type === ch.period) || null;
    if (mark?.dt_update == null) {
      throw new Error("Не удалось получить актуальную версию итоговой. Обновите журнал и повторите.");
    }
    return mark.dt_update;
  }

  async function applyFinalChange(ch) {
    const a = state.active;
    const base = `/education/journal/schools/${state.school.id}/classes/${a.classId}/subjects/${a.subjectId}/final_marks`;
    const existing = ch.existing || null;
    const body = finalRequestBody(ch, existing);
    if (existing?.uuid) {
      const version = await finalMarkVersion(ch);
      const path = `${base}/${encodeURIComponent(existing.uuid)}/dt_update/${encodeURIComponent(String(version))}`;
      if (ch.delete) {
        await api(path, { method: "DELETE" });
        return { method: "DELETE", path, status: 200 };
      }
      await api(path, { method: "PUT", body });
      return { method: "PUT", path, body, status: 200 };
    }
    if (ch.delete) return { method: "DELETE", path: base, status: "skip" };
    await api(base, { method: "POST", body });
    return { method: "POST", path: base, body, status: 200 };
  }

  /* ------------------------------------------------------------------ */
  /* Настройки / журнал действий                                        */
  /* ------------------------------------------------------------------ */

  function exportAudit() {
    try {
      const blob = new Blob([JSON.stringify(state.audit, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `es-plus-audit-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast("Журнал действий выгружен", "ok");
    } catch (e) {
      toast("Не удалось выгрузить журнал", "err");
    }
  }

  async function clearAudit() {
    state.audit = [];
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) await chrome.storage.local.remove(AUDIT_KEY);
    } catch {}
    renderMain();
    toast("Журнал действий очищен");
  }

  /* ------------------------------------------------------------------ */
  /* Обновление                                                         */
  /* ------------------------------------------------------------------ */

  async function reloadAll() {
    if (!token()) {
      state.authError = true;
      state.loading = false;
      renderTopbar();
      renderSidebar();
      renderMain();
      return;
    }
    state.authError = false;
    state.loading = true;
    state.booted = false;
    state.error = null;
    renderMain();
    await loadMeta(true);
    if (state.active) await loadAssignment(state.active);
  }

  /* ------------------------------------------------------------------ */
  /* Горячие клавиши в журнале                                          */
  /* ------------------------------------------------------------------ */

  function markFromKey(e) {
    const key = e.key || "";
    if (/^[1-9]$/.test(key)) return key;
    if (key === "0") return "10";
    // «Н» (пропуск) не зависит от раскладки: в русской это клавиша «н»,
    // в английской — Y (физическая клавиша «н» на ЙЦУКЕН), а также N.
    if (
      e.code === "KeyY" ||
      e.code === "KeyN" ||
      key === "н" || key === "Н" ||
      key === "y" || key === "Y" ||
      key === "n" || key === "N"
    ) return "н";
    return "";
  }

  function isFractionSlashKey(e) {
    const key = e.key || "";
    return key === "/" || e.code === "Slash" || e.code === "NumpadDivide";
  }

  function onGridKey(e) {
    if (!state.open || state.modal || state.drawer) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isTypingTarget(e)) return;
    const pop = state.popover;
    const mark = markFromKey(e);
    const isDeleteKey = e.key === "Backspace" || e.key === "Delete";
    const isSlashKey = isFractionSlashKey(e);

    /* Итоговые отметки: цифры и «н» работают при открытом меню */
    if (pop?.type === "final") {
      if (isSlashKey) {
        state.fracPending = null;
        e.preventDefault();
        return;
      }
      if (!mark && !isDeleteKey) return;
      e.preventDefault();
      state.fracPending = null;
      const next = isDeleteKey ? "" : mark;
      const changed = withHistory(finalHistoryLabel(pop.studentId, next), () => stageFinal(pop.studentId, pop.period, next));
      closePopover();
      if (changed) renderMain();
      return;
    }

    if (state.view !== "journal") return;
    const students = visibleStudents();
    const lessons = state.lessons;
    const nextMark = isDeleteKey ? "" : mark;

    /* Множественный выбор: отметка ставится во все выбранные ячейки. */
    if ((mark || isDeleteKey) && pop?.type !== "mark" && state.sel.size > 1) {
      if (e.repeat) return;
      e.preventDefault();
      const targets = [];
      for (const key of state.sel) {
        const [lessonId, studentId] = key.split(":");
        const l = lessons.find((x) => x.uuid === lessonId);
        const s = state.students.find((x) => x.id === studentId);
        if (l && s && isActiveStudent(s) && canEditStudent(s)) targets.push({ l, s });
      }
      if (!targets.length) {
        toast("В выбранных ячейках нельзя менять отметки", "err");
        return;
      }
      const label = isDeleteKey
        ? `массовая очистка (${targets.length})`
        : `массовая отметка ${mark} (${targets.length})`;
      withHistory(label, () => {
        for (const { l, s } of targets) {
          stageMark(l, s, nextMark, isDeleteKey ? { type: null, comment: "" } : {});
        }
      });
      renderMain();
      return;
    }

    let r = -1;
    let c = -1;
    let finalTarget = null;
    const resolveTarget = (target) => {
      if (!target) return false;
      const row = students.findIndex((s) => s.id === target.s);
      if (row < 0) return false;
      if (target.l === FINAL_COL) {
        r = row;
        c = -1;
        finalTarget = target;
        return true;
      }
      const col = lessons.findIndex((l) => l.uuid === target.l);
      if (col < 0) return false;
      r = row;
      c = col;
      finalTarget = null;
      return true;
    };
    if (pop?.type === "mark") {
      r = students.findIndex((s) => s.id === pop.studentId);
      c = lessons.findIndex((l) => l.uuid === pop.lessonId);
    } else {
      // Keyboard arrow navigation has priority over a stationary mouse cursor.
      const target = state.keyTarget || state.hover || state.focus;
      if (!resolveTarget(target) && state.focus && state.focus !== target) {
        resolveTarget(state.focus);
      }
    }
    if (r < 0 || (!finalTarget && c < 0)) return;

    if (finalTarget) {
      const student = students[r];
      if (!student || !isActiveStudent(student)) return;
      const editable = canEditStudent(student);
      const period = finalTarget.p || state.quarter;
      state.focus = { l: FINAL_COL, s: student.id, p: period };

      if (isSlashKey) {
        state.fracPending = null;
        e.preventDefault();
        return;
      }

      if (mark || isDeleteKey) {
        if (!editable || e.repeat) return;
        e.preventDefault();
        state.fracPending = null;
        const changed = withHistory(finalHistoryLabel(student.id, nextMark), () => stageFinal(student.id, period, nextMark));
        if (changed) renderMain();
        return;
      }

      if (e.key === "Enter") {
        e.preventDefault();
        state.fracPending = null;
        if (!editable) {
          toast("Это другая подгруппа — доступно только для просмотра");
          return;
        }
        const el = shadow.querySelector(`.final-cell[data-s="${student.id}"]`);
        if (el) openFinalPopover(el);
        return;
      }

      const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      if (!moves[e.key]) return;
      e.preventDefault();
      state.fracPending = null;
      if (pop) closePopover();
      const [dr, dc] = moves[e.key];
      const nr = Math.max(0, Math.min(students.length - 1, r + dr));
      const nextStudent = students[nr];
      if (dc < 0 && lessons.length) {
        const nc = lessons.length - 1;
        const nextFocus = { l: lessons[nc].uuid, s: nextStudent.id };
        state.focus = nextFocus;
        state.keyTarget = nextFocus;
        state.hover = null;
        state.hoverKey = null;
        state.hotCol = nc;
        state.sel = canEditStudent(nextStudent) ? new Set([`${lessons[nc].uuid}:${nextStudent.id}`]) : new Set();
        renderMain();
        scrollGridCellIntoView(shadow.querySelector(`.cell[data-l="${lessons[nc].uuid}"][data-s="${nextStudent.id}"]`));
        return;
      }
      const nextFocus = { l: FINAL_COL, s: nextStudent.id, p: period };
      state.focus = nextFocus;
      state.keyTarget = nextFocus;
      state.hover = null;
      state.hoverKey = null;
      state.hotCol = FINAL_COL;
      state.sel = new Set();
      renderMain();
      scrollGridCellIntoView(shadow.querySelector(`.final-cell[data-s="${nextStudent.id}"]`));
      return;
    }

    const lesson = lessons[c];
    const student = students[r];
    if (!student || !isActiveStudent(student)) return;
    const editable = canEditStudent(student);
    const cellKey = `${lesson.uuid}:${student.id}`;
    state.focus = { l: lesson.uuid, s: student.id };
    const pending = state.fracPending;
    const pendingHere = pending && pending.key === cellKey ? pending : null;

    if (isSlashKey) {
      e.preventDefault();
      if (e.repeat) return;
      if (editable && pendingHere && NUMERIC.includes(pendingHere.numerator) && !pendingHere.waiting) {
        state.fracPending = { ...pendingHere, waiting: true };
      } else if (!pendingHere || !pendingHere.waiting) {
        state.fracPending = null;
      }
      return;
    }

    /* Отметка из меню: применяем с выбранными типом и комментарием */
    if (mark || isDeleteKey) {
      if (!editable || e.repeat) return;
      e.preventDefault();
      const numeric = !!mark && NUMERIC.includes(mark);
      const combine = numeric && !!(pendingHere && pendingHere.waiting && NUMERIC.includes(pendingHere.numerator));
      const appliedMark = combine ? `${pendingHere.numerator}/${mark}` : nextMark;
      const changed = withHistory(markHistoryLabel(appliedMark, student), () => {
        if (pop?.type === "mark") {
          const type = shadow.getElementById("pop-type")?.value || null;
          const comment = shadow.getElementById("pop-comment")?.value || "";
          stageMark(lesson, student, appliedMark, isDeleteKey ? { type: null, comment: "" } : { type, comment });
        } else {
          stageMark(lesson, student, appliedMark, isDeleteKey ? { type: null, comment: "" } : {});
        }
      });
      if (combine || isDeleteKey || !numeric) {
        state.fracPending = null;
      } else {
        state.fracPending = { key: cellKey, numerator: mark, waiting: false };
      }
      if (pop?.type === "mark") {
        state.sel.clear();
        closePopover();
        renderMain();
      } else if (changed) {
        renderMain();
      }
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      state.fracPending = null;
      if (!editable) {
        toast("Это другая подгруппа — доступно только для просмотра");
        return;
      }
      if (pop?.type === "mark") {
        savePopover();
        return;
      }
      const el = shadow.querySelector(`.cell[data-l="${lesson.uuid}"][data-s="${student.id}"]`);
      if (el) onCellClick(el, e);
      return;
    }
    const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (moves[e.key]) {
      e.preventDefault();
      state.fracPending = null;
      if (pop) closePopover();
      const [dr, dc] = moves[e.key];
      const nr = Math.max(0, Math.min(students.length - 1, r + dr));
      const nc = Math.max(0, Math.min(lessons.length, c + dc));
      if (nc === lessons.length) {
        const nextFocus = { l: FINAL_COL, s: students[nr].id, p: state.quarter };
        state.focus = nextFocus;
        state.keyTarget = nextFocus;
        state.hover = null;
        state.hoverKey = null;
        state.hotCol = FINAL_COL;
        state.sel = new Set();
        renderMain();
        scrollGridCellIntoView(shadow.querySelector(`.final-cell[data-s="${students[nr].id}"]`));
        return;
      }
      const nextFocus = { l: lessons[nc].uuid, s: students[nr].id };
      state.focus = nextFocus;
      state.keyTarget = nextFocus;
      state.hover = null;
      state.hoverKey = null;
      state.hotCol = nc;
      state.sel = canEditStudent(students[nr]) ? new Set([`${lessons[nc].uuid}:${students[nr].id}`]) : new Set();
      renderMain();
      const el = shadow.querySelector(`.cell[data-l="${lessons[nc].uuid}"][data-s="${students[nr].id}"]`);
      scrollGridCellIntoView(el);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Инициализация                                                      */
  /* ------------------------------------------------------------------ */

  async function init() {
    await loadAudit();
    await loadAutologin();
    mount();
    hookEvents();
    void cleanupDrafts();
    syncAutoUiScale(false);
    initUpdateCheck();
    const fab = shadow.querySelector("#fab");
    if (fab) fab.classList.toggle("live", !!token());
  }

  init();
})();
