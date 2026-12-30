// profile.js — profile + settings schema, defaults, validation, storage.
//
// Loaded as a classic script in options.html and (later) importScripts'd
// into the service worker. No modules, no build step. Everything hangs
// off the shared `self.JFA` namespace.

(function () {
  'use strict';

  var NS = typeof self !== 'undefined' ? self : globalThis;
  var JFA = (NS.JFA = NS.JFA || {});

  // ---------------------------------------------------------------------------
  // Storage keys
  // ---------------------------------------------------------------------------

  var STORAGE_KEYS = { settings: 'settings', profile: 'profile' };
  var SYNC_META_KEY = 'syncMeta';

  // ---------------------------------------------------------------------------
  // Providers (metadata only — request/response adapters come later in
  // providers.js). Kept here so the options page can render its dropdowns.
  // ---------------------------------------------------------------------------

  var PROVIDERS = {
    anthropic: {
      id: 'anthropic',
      label: 'Anthropic',
      needsBaseUrl: false,
      defaultModel: 'claude-sonnet-5',
    },
    gemini: {
      id: 'gemini',
      label: 'Google Gemini',
      needsBaseUrl: false,
      // Model ids change often — verify at ai.google.dev. The pro tier is
      // not on Gemini's free tier (429, limit 0), so this default is a
      // flash alias that works for wiring/testing. For real accuracy on
      // the FONSEKA fixture, use a pro model (needs billing) — flash/lite
      // return clean JSON while missing the buried-clause inference.
      defaultModel: 'gemini-flash-latest',
    },
    'openai-compatible': {
      id: 'openai-compatible',
      label: 'OpenAI-compatible',
      needsBaseUrl: true,
      defaultModel: 'gpt-5',
    },
  };

  // Presets for the OpenAI-compatible base URL field. Selecting one fills
  // the field; the field stays editable so any compatible endpoint works.
  var OPENAI_PRESETS = [
    { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1' },
    { id: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1' },
    { id: 'groq', label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1' },
    { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1' },
    { id: 'together', label: 'Together', baseUrl: 'https://api.together.xyz/v1' },
    { id: 'mistral', label: 'Mistral', baseUrl: 'https://api.mistral.ai/v1' },
    { id: 'ollama', label: 'Ollama (local)', baseUrl: 'http://localhost:11434/v1' },
    { id: 'lmstudio', label: 'LM Studio (local)', baseUrl: 'http://localhost:1234/v1' },
    { id: 'custom', label: 'Custom…', baseUrl: '' },
  ];

  var SETTINGS_DEFAULTS = {
    provider: 'anthropic',
    apiKey: '',
    model: 'claude-sonnet-5',
    preset: 'openai',
    baseUrl: 'https://api.openai.com/v1',
  };

  // ---------------------------------------------------------------------------
  // Enumerations used by the profile form
  // ---------------------------------------------------------------------------

  var ENUMS = {
    seniority: ['junior', 'mid', 'senior', 'lead', 'staff', 'principal'],
    education: ['none', 'bootcamp', 'bachelors', 'masters', 'phd'],
    proficiency: ['native', 'fluent', 'professional', 'conversational', 'basic'],
    employmentTypes: ['full-time employee', 'contractor / B2B', 'part-time', 'freelance'],
    workArrangement: ['fully remote', 'hybrid', 'onsite'],
    remoteScope: ['worldwide only', 'any remote'],
    compPeriod: ['hour', 'month', 'year'],
    companySize: ['startup', 'scaleup', 'agency', 'enterprise'],
    noticePeriod: ['immediate', '2 weeks', '1 month', '2 months+'],
    existingAuth: ['US', 'EU', 'UK', 'Canada', 'Australia', 'other'],
  };

  // ---------------------------------------------------------------------------
  // Defaults
  // ---------------------------------------------------------------------------

  function browserTimezone() {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (e) {
      return '';
    }
  }

  // A fresh profile object. Deliberately leaves country, primary stack and
  // the work-authorization routes blank so first-run users are forced
  // through the three fields that decide almost every verdict.
  function profileDefaults() {
    return {
      experience: {
        yearsExperience: 5,
        seniority: 'senior',
        targetRoles: [],
        primaryStack: [],
        secondaryTech: [],
        education: 'none',
      },
      location: {
        country: '',
        timezone: browserTimezone(),
        citizenships: [],
        workAuth: {
          remoteAnywhere: false,
          remoteRegion: false,
          remoteRegionList: [],
          onsiteLocal: false,
          onsiteLocalList: [],
          sponsorRelocate: false,
          existingAuth: false,
          existingAuthList: [],
          relocateNoSponsor: false,
        },
      },
      languages: [{ language: 'English', proficiency: 'professional' }],
      preferences: {
        employmentTypes: ['full-time employee', 'contractor / B2B'],
        employmentTypesHard: false,
        workArrangement: ['fully remote'],
        workArrangementHard: false,
        remoteScope: 'any remote',
        minComp: { amount: '', currency: 'USD', period: 'month' },
        minCompHard: false,
        companySize: [],
        industriesToAvoid: [],
        industriesToAvoidHard: false,
        noticePeriod: '1 month',
      },
      customDealbreakers: [], // { text: string, hard: boolean }
      additionalNotes: '',
    };
  }

  // ---------------------------------------------------------------------------
  // Merge stored data onto defaults, so an older stored profile keeps
  // working after the schema grows a field.
  // ---------------------------------------------------------------------------

  function isPlainObject(v) {
    return v != null && typeof v === 'object' && !Array.isArray(v);
  }

  function deepMerge(base, over) {
    if (Array.isArray(base)) {
      return Array.isArray(over) ? over.slice() : base.slice();
    }
    if (isPlainObject(base)) {
      var out = {};
      Object.keys(base).forEach(function (k) {
        out[k] =
          over && Object.prototype.hasOwnProperty.call(over, k)
            ? deepMerge(base[k], over[k])
            : base[k];
      });
      return out;
    }
    return over === undefined ? base : over;
  }

  function mergeProfile(stored) {
    return deepMerge(profileDefaults(), isPlainObject(stored) ? stored : {});
  }

  function mergeSettings(stored) {
    var s = Object.assign({}, SETTINGS_DEFAULTS, isPlainObject(stored) ? stored : {});
    if (!PROVIDERS[s.provider]) s.provider = SETTINGS_DEFAULTS.provider;
    return s;
  }

  // ---------------------------------------------------------------------------
  // Validation
  // ---------------------------------------------------------------------------

  function anyWorkAuthRoute(wa) {
    if (!wa) return false;
    return !!(
      wa.remoteAnywhere ||
      wa.remoteRegion ||
      wa.onsiteLocal ||
      wa.sponsorRelocate ||
      wa.existingAuth ||
      wa.relocateNoSponsor
    );
  }

  // Returns { ok, errors: [], warnings: [] }.
  // errors  — a required field is missing.
  // warnings — the high-weight fields (location, work auth) are blank.
  function validateProfile(p) {
    p = mergeProfile(p);
    var errors = [];
    var warnings = [];

    var years = Number(p.experience.yearsExperience);
    if (!(years >= 0)) errors.push('Years of experience is required.');

    if (!p.experience.primaryStack.length) errors.push('Primary stack is required (add at least one).');

    if (!p.location.country) {
      errors.push('Country of residence is required.');
      warnings.push('Location is blank — it decides most verdicts.');
    }
    if (!p.location.timezone) errors.push('Timezone is required.');

    if (!anyWorkAuthRoute(p.location.workAuth)) {
      errors.push('Select at least one way you could legally do the job.');
      warnings.push('Work authorization is blank — it carries the most weight.');
    }

    if (!p.preferences.employmentTypes.length) errors.push('Select at least one employment type.');
    if (!p.preferences.workArrangement.length) errors.push('Select at least one work arrangement.');

    return { ok: errors.length === 0, errors: errors, warnings: warnings };
  }

  // A rough "how filled in is this?" percentage for the completeness meter.
  function profileCompleteness(p) {
    p = mergeProfile(p);
    var pr = p.preferences;
    var checks = [
      Number(p.experience.yearsExperience) >= 0,
      !!p.experience.seniority,
      p.experience.targetRoles.length > 0,
      p.experience.primaryStack.length > 0,
      p.experience.secondaryTech.length > 0,
      !!p.location.country,
      !!p.location.timezone,
      p.location.citizenships.length > 0,
      anyWorkAuthRoute(p.location.workAuth),
      p.languages.some(function (l) { return l.language; }),
      pr.employmentTypes.length > 0,
      pr.workArrangement.length > 0,
      !!(pr.minComp && pr.minComp.amount),
      pr.companySize.length > 0,
      pr.industriesToAvoid.length > 0,
      !!(p.additionalNotes && p.additionalNotes.trim()),
    ];
    var filled = checks.filter(Boolean).length;
    return Math.round((100 * filled) / checks.length);
  }

  // ---------------------------------------------------------------------------
  // Storage helpers (promise-based chrome.storage.local)
  // ---------------------------------------------------------------------------

  // With sync on, the web app owns the profile and resume: sync.js mirrors
  // them into their own keys, leaving the extension's copies untouched.
  var WEB_PROFILE_KEY = 'webProfile';
  var WEB_RESUME_KEY = 'webResume';

  function isSyncOn(config) {
    return !!(config && config.enabled && config.token);
  }

  function loadAll() {
    return chrome.storage.local
      .get([STORAGE_KEYS.settings, STORAGE_KEYS.profile, WEB_PROFILE_KEY, 'syncConfig'])
      .then(function (raw) {
        // Until the web app has been reached once, fall back to the local copy.
        var web = isSyncOn(raw.syncConfig) && raw[WEB_PROFILE_KEY];
        return {
          settings: mergeSettings(raw[STORAGE_KEYS.settings]),
          profile: mergeProfile(web || raw[STORAGE_KEYS.profile]),
        };
      });
  }

  // Records that `name` was edited here since the last sync with the web
  // app (see sync.js). Writes made by the sync itself pass { fromSync: true }.
  function markDirty(name) {
    return chrome.storage.local.get(SYNC_META_KEY).then(function (raw) {
      var meta = raw[SYNC_META_KEY] || {};
      meta[name] = Object.assign({}, meta[name], { dirty: true });
      var obj = {};
      obj[SYNC_META_KEY] = meta;
      return chrome.storage.local.set(obj);
    });
  }

  function saveSettings(settings, opts) {
    var obj = {};
    obj[STORAGE_KEYS.settings] = mergeSettings(settings);
    return chrome.storage.local.set(obj).then(function () {
      return opts && opts.fromSync ? undefined : markDirty('settings');
    });
  }

  function saveProfile(profile) {
    var obj = {};
    obj[STORAGE_KEYS.profile] = mergeProfile(profile);
    return chrome.storage.local.set(obj);
  }

  // ---------------------------------------------------------------------------
  // Exports
  // ---------------------------------------------------------------------------

  // ---- resume -------------------------------------------------------------
  // { filename, text } or null. Text only; the file is not kept.

  var RESUME_KEY = 'resume';
  var MAX_RESUME_CHARS = 20000;

  function loadResume() {
    return chrome.storage.local.get([RESUME_KEY, WEB_RESUME_KEY, 'syncConfig']).then(function (raw) {
      return raw[isSyncOn(raw.syncConfig) ? WEB_RESUME_KEY : RESUME_KEY] || null;
    });
  }

  function saveResume(filename, text) {
    var obj = {};
    obj[RESUME_KEY] = { filename: filename, text: String(text).slice(0, MAX_RESUME_CHARS) };
    return chrome.storage.local.set(obj).then(function () { return obj[RESUME_KEY]; });
  }

  function removeResume() {
    return chrome.storage.local.remove(RESUME_KEY);
  }

  // Lay what a model read from a resume over a profile. Only facts a resume
  // can state are taken (never work authorization or preferences), and only
  // non-empty, valid values replace what is already there.
  function overlayResume(profile, found) {
    var out = mergeProfile(profile);
    found = isPlainObject(found) ? found : {};
    var exp = isPlainObject(found.experience) ? found.experience : {};
    var loc = isPlainObject(found.location) ? found.location : {};

    function text(v) {
      return typeof v === 'string' ? v.trim() : '';
    }

    if (typeof exp.yearsExperience === 'number' && exp.yearsExperience >= 0) {
      out.experience.yearsExperience = Math.round(exp.yearsExperience);
    }
    ['seniority', 'education'].forEach(function (key) {
      if (ENUMS[key].indexOf(exp[key]) >= 0) out.experience[key] = exp[key];
    });
    ['targetRoles', 'primaryStack', 'secondaryTech'].forEach(function (key) {
      var list = Array.isArray(exp[key]) ? exp[key].map(text).filter(Boolean) : [];
      if (list.length) out.experience[key] = list;
    });
    if (text(loc.country)) out.location.country = text(loc.country);

    var langs = (Array.isArray(found.languages) ? found.languages : [])
      .filter(function (l) { return l && text(l.language); })
      .map(function (l) {
        return {
          language: text(l.language),
          proficiency: ENUMS.proficiency.indexOf(l.proficiency) >= 0 ? l.proficiency : 'professional',
        };
      });
    if (langs.length) out.languages = langs;

    return out;
  }

  JFA.isSyncOn = isSyncOn;
  JFA.WEB_PROFILE_KEY = WEB_PROFILE_KEY;
  JFA.WEB_RESUME_KEY = WEB_RESUME_KEY;
  JFA.loadResume = loadResume;
  JFA.saveResume = saveResume;
  JFA.removeResume = removeResume;
  JFA.overlayResume = overlayResume;
  JFA.STORAGE_KEYS = STORAGE_KEYS;
  JFA.SYNC_META_KEY = SYNC_META_KEY;
  JFA.PROVIDERS = PROVIDERS;
  JFA.OPENAI_PRESETS = OPENAI_PRESETS;
  JFA.SETTINGS_DEFAULTS = SETTINGS_DEFAULTS;
  JFA.ENUMS = ENUMS;
  JFA.browserTimezone = browserTimezone;
  JFA.profileDefaults = profileDefaults;
  JFA.mergeProfile = mergeProfile;
  JFA.mergeSettings = mergeSettings;
  JFA.anyWorkAuthRoute = anyWorkAuthRoute;
  JFA.validateProfile = validateProfile;
  JFA.profileCompleteness = profileCompleteness;
  JFA.loadAll = loadAll;
  JFA.saveSettings = saveSettings;
  JFA.saveProfile = saveProfile;
})();
