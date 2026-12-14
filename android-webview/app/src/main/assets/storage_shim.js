(function () {
  "use strict";
  if (window.__ESPLUS_WEBVIEW_SHIM__) return;

  const bridge = window.ESPlusAndroid;
  if (!bridge) return;
  window.__ESPLUS_WEBVIEW_SHIM__ = true;

  const asArg = (value) => JSON.stringify(value === undefined ? null : value);
  const runGet = (keys, callback) => {
    const promise = new Promise((resolve, reject) => {
      try {
        resolve(JSON.parse(bridge.get(asArg(keys)) || "{}"));
      } catch (error) {
        reject(error);
      }
    });
    if (typeof callback === "function") promise.then(callback, () => callback({}));
    return promise;
  };
  const runVoid = (method, value, callback) => {
    const promise = new Promise((resolve, reject) => {
      try {
        bridge[method](value);
        resolve();
      } catch (error) {
        reject(error);
      }
    });
    if (typeof callback === "function") promise.then(() => callback(), () => callback());
    return promise.then(() => undefined);
  };

  const local = {
    get(keys, callback) {
      return runGet(keys, callback);
    },
    set(items, callback) {
      return runVoid("set", JSON.stringify(items || {}), callback);
    },
    remove(keys, callback) {
      return runVoid("remove", asArg(keys), callback);
    },
    clear(callback) {
      return runVoid("clear", "null", callback);
    },
  };

  const chromeObject = (window.chrome = window.chrome || {});
  chromeObject.storage = chromeObject.storage || {};
  chromeObject.storage.local = local;
  chromeObject.runtime = chromeObject.runtime || {};
  if (!chromeObject.runtime.getManifest) {
    chromeObject.runtime.getManifest = () => ({ version: "1.18.17" });
  }
})();
