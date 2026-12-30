// sync.js — optional sync with the Can I Apply web app (the Laravel app's
// /api/sync endpoints). The profile is only ever read from the web app;
// model settings sync both ways.
//
// Off unless the user turns it on in the options page; the extension works
// standalone without it. The API key is never sent or received — only
// provider, model, preset and base URL travel with the settings.
//
// For settings we track { dirty, remoteAt }: `dirty` = edited locally since
// the last sync, `remoteAt` = the web app's updatedAt at the last sync.
// Only one side changed → copy it across. Both changed (or two different
// copies that were never synced) → conflict, and the user picks a side.

(function () {
  'use strict';

  var JFA = (self.JFA = self.JFA || {});

  var CONFIG_KEY = 'syncConfig';
  var TIMEOUT_MS = 4000;

  function getConfig() {
    return chrome.storage.local.get(CONFIG_KEY).then(function (raw) {
      var c = raw[CONFIG_KEY] || {};
      return {
        enabled: !!c.enabled,
        baseUrl: (c.baseUrl || 'http://localhost:8080').replace(/\/+$/, ''),
        token: c.token || '',
      };
    });
  }

  function saveConfig(config) {
    var obj = {};
    obj[CONFIG_KEY] = {
      enabled: !!config.enabled,
      baseUrl: String(config.baseUrl || '').trim(),
      token: String(config.token || '').trim(),
    };
    var next = obj[CONFIG_KEY];
    return getConfig()
      .then(function (previous) {
        // Another server or account: what was mirrored no longer applies.
        var moved = previous.token !== next.token ||
          previous.baseUrl !== (next.baseUrl || 'http://localhost:8080').replace(/\/+$/, '');
        if (moved) return chrome.storage.local.remove([JFA.WEB_PROFILE_KEY, JFA.WEB_RESUME_KEY]);
      })
      .then(function () { return chrome.storage.local.set(obj); });
  }

  function request(config, method, path, body) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, TIMEOUT_MS);
    var headers = { Accept: 'application/json', Authorization: 'Bearer ' + config.token };
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    return fetch(config.baseUrl + '/api/sync/' + path, {
      method: method,
      headers: headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    })
      .then(function (res) {
        if (res.status === 401) throw new Error('The web app rejected the sync token.');
        if (res.status === 404) throw new Error('Sync is switched off on the web app (set SYNC_TOKEN).');
        if (res.status === 422) throw new Error('The web app rejected the ' + path + ' as invalid.');
        if (!res.ok) throw new Error('The web app answered ' + res.status + '.');
        return res.json();
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') throw new Error('The web app did not answer.');
        if (err instanceof TypeError) throw new Error('Could not reach the web app at ' + config.baseUrl + '.');
        throw err;
      })
      .finally(function () { clearTimeout(timer); });
  }

  // Key-order-independent string, so two copies compare equal field by field.
  function stable(v) {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') {
      return '{' + Object.keys(v).sort().map(function (k) {
        return JSON.stringify(k) + ':' + stable(v[k]);
      }).join(',') + '}';
    }
    return JSON.stringify(v === undefined ? null : v);
  }

  // What each resource looks like on the wire and in storage.
  var RESOURCES = {
    settings: {
      storageKey: JFA.STORAGE_KEYS.settings,
      normalise: function (stored) { return JFA.mergeSettings(stored); },
      view: function (s) {
        return { provider: s.provider, model: s.model, preset: s.preset || '', baseUrl: s.baseUrl || '' };
      },
      toRemote: function (s) {
        return { provider: s.provider, model: s.model, preset: s.preset || null, base_url: s.baseUrl || null };
      },
      // Keeps the local API key; the web app never has it.
      fromRemote: function (remote, local) {
        return JFA.mergeSettings(Object.assign({}, local, {
          provider: remote.provider,
          model: remote.model,
          preset: remote.preset || local.preset,
          baseUrl: remote.baseUrl || local.baseUrl,
        }));
      },
      save: function (s) { return JFA.saveSettings(s, { fromSync: true }); },
    },
  };

  function getMeta() {
    return chrome.storage.local.get(JFA.SYNC_META_KEY).then(function (raw) {
      return raw[JFA.SYNC_META_KEY] || {};
    });
  }

  function setMeta(name, value) {
    return getMeta().then(function (meta) {
      meta[name] = value;
      var obj = {};
      obj[JFA.SYNC_META_KEY] = meta;
      return chrome.storage.local.set(obj);
    });
  }

  // Copy the web app's profile into its mirror. Nothing is ever sent back.
  function pullProfile(config) {
    return Promise.all([
      chrome.storage.local.get(JFA.WEB_PROFILE_KEY),
      request(config, 'GET', 'profile'),
    ]).then(function (parts) {
      var current = parts[0][JFA.WEB_PROFILE_KEY];
      var next = JFA.mergeProfile(parts[1].data);
      if (current && stable(JFA.mergeProfile(current)) === stable(next)) return 'same';
      var obj = {};
      obj[JFA.WEB_PROFILE_KEY] = next;
      return chrome.storage.local.set(obj).then(function () { return 'pulled'; });
    });
  }

  // Sync one resource. `prefer` ('web' | 'extension') settles a conflict.
  // Resolves to 'same' | 'pulled' | 'pushed' | 'conflict'.
  function syncOne(config, name, prefer) {
    var res = RESOURCES[name];

    return Promise.all([
      chrome.storage.local.get(res.storageKey),
      getMeta(),
      request(config, 'GET', name),
    ]).then(function (parts) {
      var stored = parts[0][res.storageKey];
      var meta = parts[1][name] || {};
      var remote = parts[2];
      var local = stored ? res.normalise(stored) : null;

      function pull() {
        var next = res.fromRemote(remote.data, local || res.normalise(null));
        return res.save(next)
          .then(function () { return setMeta(name, { dirty: false, remoteAt: remote.updatedAt }); })
          .then(function () { return 'pulled'; });
      }

      function push() {
        return request(config, 'PUT', name, res.toRemote(local)).then(function (saved) {
          return res.save(res.fromRemote(saved.data, local))
            .then(function () { return setMeta(name, { dirty: false, remoteAt: saved.updatedAt }); })
            .then(function () { return 'pushed'; });
        });
      }

      if (!local) return pull();

      if (stable(res.view(local)) === stable(res.view(res.fromRemote(remote.data, local)))) {
        return setMeta(name, { dirty: false, remoteAt: remote.updatedAt }).then(function () { return 'same'; });
      }

      var localChanged = !!meta.dirty;
      var remoteChanged = meta.remoteAt !== remote.updatedAt;

      if (!meta.remoteAt || (localChanged && remoteChanged)) {
        if (prefer === 'web') return pull();
        if (prefer === 'extension') return push();
        return 'conflict';
      }
      if (localChanged) return push();
      return pull();
    });
  }

  // Sync everything. Never rejects: resolves to
  // { status: 'off' | 'ok' | 'conflict' | 'error', results, error }.
  function run(opts) {
    var prefer = opts && opts.prefer;
    return getConfig().then(function (config) {
      if (!config.enabled || !config.token) return { status: 'off' };

      return pullProfile(config)
        .then(function (profile) {
          return syncOne(config, 'settings', prefer).then(function (settings) {
            var results = { profile: profile, settings: settings };
            var conflict = settings === 'conflict';
            return { status: conflict ? 'conflict' : 'ok', results: results };
          });
        })
        .catch(function (err) {
          return { status: 'error', error: err && err.message ? err.message : String(err) };
        });
    });
  }

  // Store a finished analysis in the web app. Resolves to { id, url, created }.
  function saveAnalysis(payload) {
    return getConfig().then(function (config) {
      if (!config.enabled || !config.token) {
        throw new Error('Turn on "Sync with web app" in the extension options first.');
      }
      return request(config, 'POST', 'analyses', payload);
    });
  }

  JFA.sync = { getConfig: getConfig, saveConfig: saveConfig, run: run, saveAnalysis: saveAnalysis };
})();
