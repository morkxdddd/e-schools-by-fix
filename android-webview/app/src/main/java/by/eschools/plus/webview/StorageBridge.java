package by.eschools.plus.webview;

import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

/**
 * Synchronous storage bridge used by the injected chrome.storage.local shim.
 * Values are stored as JSON strings so strings, numbers, booleans, and objects survive.
 */
public final class StorageBridge {
    private static final String PREFS = "esplus_webview_storage";
    private final SharedPreferences prefs;

    StorageBridge(Context context) {
        prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    @JavascriptInterface
    public String get(String keysJson) {
        try {
            Object keys = keysJson == null ? null : new JSONTokener(keysJson).nextValue();
            JSONObject result = new JSONObject();
            if (keys == null || keys == JSONObject.NULL) {
                for (String key : prefs.getAll().keySet()) {
                    result.put(key, storedValue(key));
                }
            } else if (keys instanceof String) {
                putIfPresent(result, (String) keys);
            } else if (keys instanceof JSONArray) {
                JSONArray array = (JSONArray) keys;
                for (int i = 0; i < array.length(); i++) {
                    putIfPresent(result, array.optString(i));
                }
            } else if (keys instanceof JSONObject) {
                JSONObject defaults = (JSONObject) keys;
                java.util.Iterator<String> it = defaults.keys();
                while (it.hasNext()) {
                    String key = it.next();
                    if (prefs.contains(key)) {
                        result.put(key, storedValue(key));
                    } else {
                        result.put(key, defaults.opt(key));
                    }
                }
            }
            return result.toString();
        } catch (Exception ignored) {
            return "{}";
        }
    }

    @JavascriptInterface
    public void set(String valuesJson) {
        try {
            JSONObject values = new JSONObject(valuesJson == null ? "{}" : valuesJson);
            SharedPreferences.Editor editor = prefs.edit();
            java.util.Iterator<String> it = values.keys();
            while (it.hasNext()) {
                String key = it.next();
                editor.putString(key, values.opt(key).toString());
            }
            editor.apply();
        } catch (Exception ignored) {
            // A malformed payload must not crash the WebView bridge.
        }
    }

    @JavascriptInterface
    public void remove(String keysJson) {
        try {
            Object keys = keysJson == null ? null : new JSONTokener(keysJson).nextValue();
            SharedPreferences.Editor editor = prefs.edit();
            if (keys instanceof String) {
                editor.remove((String) keys);
            } else if (keys instanceof JSONArray) {
                JSONArray array = (JSONArray) keys;
                for (int i = 0; i < array.length(); i++) {
                    editor.remove(array.optString(i));
                }
            }
            editor.apply();
        } catch (Exception ignored) {
            // Ignore malformed keys from the page.
        }
    }

    @JavascriptInterface
    public void clear(String ignored) {
        prefs.edit().clear().apply();
    }

    private void putIfPresent(JSONObject target, String key) throws Exception {
        if (key != null && prefs.contains(key)) {
            target.put(key, storedValue(key));
        }
    }

    private Object storedValue(String key) {
        String raw = prefs.getString(key, "null");
        try {
            return new JSONTokener(raw == null ? "null" : raw).nextValue();
        } catch (Exception ignored) {
            return raw;
        }
    }
}
