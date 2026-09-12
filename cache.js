// cache.js — chrome.storage.local caching of analysis results, keyed by
// `${site}:${jobId}`. Re-analysing every click wastes money and time.
// Entries expire after 30 days. Runs in the service worker only.

(function () {
  'use strict';

  var JFA = (self.JFA = self.JFA || {});

  var PREFIX = 'jfa_cache::';
  var TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
  var VERSION = 1;

  function keyFor(site, jobId) {
    return PREFIX + site + ':' + jobId;
  }

  function fresh(entry) {
    return (
      entry &&
      entry.v === VERSION &&
      typeof entry.ts === 'number' &&
      Date.now() - entry.ts <= TTL_MS
    );
  }

  // Cheap non-crypto string hash -> short base36 string. Used to tie a
  // cached analysis to the profile/model it was produced with, so a
  // profile edit silently invalidates every stale result.
  function hashString(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  function fingerprint(obj) {
    try {
      return hashString(JSON.stringify(obj));
    } catch (e) {
      return '0';
    }
  }

  // -> Promise<entry|null>. Deletes the entry if it is expired or was
  // produced under a different fingerprint.
  function get(site, jobId, fp) {
    var k = keyFor(site, jobId);
    return chrome.storage.local.get(k).then(function (obj) {
      var entry = obj[k];
      if (!entry) return null;
      if (!fresh(entry) || (fp != null && entry.fp !== fp)) {
        chrome.storage.local.remove(k);
        return null;
      }
      return entry;
    });
  }

  function set(site, jobId, data) {
    var payload = {};
    payload[keyFor(site, jobId)] = {
      v: VERSION,
      ts: Date.now(),
      fp: data.fp || null,
      analysis: data.analysis,
      raw: data.raw || null,
    };
    return chrome.storage.local.set(payload);
  }

  function remove(site, jobId) {
    return chrome.storage.local.remove(keyFor(site, jobId));
  }

  // Sweep expired / stale-version entries. Cheap; call on startup.
  function prune() {
    return chrome.storage.local.get(null).then(function (all) {
      var stale = Object.keys(all).filter(function (k) {
        return k.indexOf(PREFIX) === 0 && !fresh(all[k]);
      });
      if (stale.length) {
        console.log('[JFA] pruning ' + stale.length + ' stale cache entries');
        return chrome.storage.local.remove(stale);
      }
    });
  }

  JFA.cache = {
    keyFor: keyFor,
    fingerprint: fingerprint,
    get: get,
    set: set,
    remove: remove,
    prune: prune,
    TTL_MS: TTL_MS,
  };
})();
