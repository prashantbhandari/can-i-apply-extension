// background.js — service worker; owns all API calls.
//
// Milestone 3: receive the extracted job text from the content script,
// build the prompt, call ONE provider (Anthropic), log the raw JSON and
// the parsed analysis to the console, and return them. No modal yet.

importScripts('profile.js', 'sync.js', 'providers.js', 'prompt.js', 'cache.js');

var JFA = self.JFA;

var MENU_ID = 'jfa-analyze';
var CONTENT_FILES = ['adapters.js', 'modal.css.js', 'modal.js', 'content.js'];

chrome.runtime.onInstalled.addListener(function () {
  console.log('[JFA] installed / updated');
  JFA.cache.prune();

  // Right-click entry, so any job page works even where no button is injected.
  chrome.contextMenus.removeAll(function () {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: 'Can I take this job?',
      contexts: ['page', 'selection'],
    });
  });
});

// The content script is only declared for a few job sites; anywhere else it
// is injected on demand the first time the menu entry is used.
function ensureContentScript(tabId) {
  return chrome.tabs
    .sendMessage(tabId, { type: 'ping' }, { frameId: 0 })
    .catch(function () {
      return chrome.scripting.executeScript({ target: { tabId: tabId }, files: CONTENT_FILES });
    });
}

chrome.contextMenus.onClicked.addListener(function (info, tab) {
  if (info.menuItemId !== MENU_ID || !tab || tab.id == null) return;

  ensureContentScript(tab.id)
    .then(function () {
      return chrome.tabs.sendMessage(
        tab.id,
        { type: 'contextAnalyze', selectionText: info.selectionText || '' },
        { frameId: 0 }
      );
    })
    .catch(function (err) {
      // chrome:// pages, the Web Store and the like can't be scripted.
      console.warn('[JFA] could not analyse this page:', errStr(err));
    });
});

chrome.runtime.onStartup.addListener(function () {
  JFA.cache.prune();
});

chrome.action.onClicked.addListener(function () {
  chrome.runtime.openOptionsPage();
});

chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
  if (!msg || !msg.type) return false;

  if (msg.type === 'analyze') {
    handleAnalyze(msg.payload)
      .then(sendResponse)
      .catch(function (err) {
        sendResponse({ ok: false, error: errStr(err) });
      });
    return true; // async response
  }

  if (msg.type === 'askQuestion') {
    handleQuestion(msg.payload)
      .then(sendResponse)
      .catch(function (err) {
        sendResponse({ ok: false, error: errStr(err) });
      });
    return true;
  }

  if (msg.type === 'parseResume') {
    handleParseResume(msg.text, msg.settings)
      .then(sendResponse)
      .catch(function (err) {
        sendResponse({ ok: false, error: errStr(err) });
      });
    return true;
  }

  if (msg.type === 'saveAnalysis') {
    JFA.loadAll()
      .then(function (cfg) {
        var p = msg.payload || {};
        return JFA.sync.saveAnalysis({
          source_url: p.sourceUrl || null,
          job_text: p.jobText,
          result: p.analysis,
          raw: p.raw || null,
          provider: cfg.settings.provider,
          model: cfg.settings.model,
        });
      })
      .then(function (saved) {
        sendResponse({ ok: true, url: saved.url, created: saved.created });
      })
      .catch(function (err) {
        sendResponse({ ok: false, error: errStr(err) });
      });
    return true;
  }

  if (msg.type === 'testConnection') {
    handleTest(msg.settings)
      .then(sendResponse)
      .catch(function (err) {
        sendResponse({ ok: false, error: errStr(err) });
      });
    return true;
  }

  return false;
});

function errStr(e) {
  return e && e.message ? e.message : String(e);
}

function getProvider(id) {
  var p = JFA.providers[id];
  if (!p) {
    throw new Error(
      'Provider "' + id + '" is not available yet. Milestone 3 ships Anthropic only.'
    );
  }
  return p;
}

// Perform one model call. Returns { providerJson, content }.
function callModel(promptText, settings, opts) {
  opts = opts || {};
  var provider = getProvider(settings.provider);
  var req = provider.buildRequest(promptText, {
    apiKey: settings.apiKey,
    model: settings.model,
    baseUrl: settings.baseUrl,
    json: opts.json !== false,
  });

  return fetch(req.url, {
    method: 'POST',
    headers: req.headers,
    body: JSON.stringify(req.body),
  })
    .then(function (res) {
      return res.text().then(function (bodyText) {
        return { res: res, bodyText: bodyText };
      });
    })
    .then(function (r) {
      if (!r.res.ok) {
        throw new Error('HTTP ' + r.res.status + ' — ' + r.bodyText.slice(0, 800));
      }
      var json;
      try {
        json = JSON.parse(r.bodyText);
      } catch (e) {
        throw new Error('Provider did not return JSON: ' + r.bodyText.slice(0, 400));
      }
      return { providerJson: json, content: provider.parseResponse(json) };
    });
}

function handleAnalyze(payload) {
  payload = payload || {};
  var site = payload.site || '';
  var jobId = payload.jobId || '';
  var canCache = !!(site && jobId && jobId !== 'unknown');

  // Pick up any web-app edits first (no-op unless sync is on; never throws).
  return JFA.sync.run().then(JFA.loadAll).then(function (cfg) {
    var settings = cfg.settings;
    var profile = cfg.profile;

    if (!settings.apiKey) {
      return { ok: false, error: 'No API key set. Open the extension options and add one.' };
    }

    var jobText = payload.jobText || '';
    if (jobText.trim().length < 200) {
      return {
        ok: false,
        error: 'Job text too short to analyse (' + jobText.length + ' chars).',
      };
    }

    // A cached analysis is only valid for the profile + model it was made
    // with. Edit the profile and every stale result invalidates itself.
    var fp = JFA.cache.fingerprint({
      profile: profile,
      provider: settings.provider,
      model: settings.model,
      prompt: JFA.PROMPT_TEMPLATE,
    });

    var lookup =
      !payload.bypassCache && canCache ? JFA.cache.get(site, jobId, fp) : Promise.resolve(null);

    return lookup.then(function (hit) {
      if (hit) {
        console.log('[JFA] cache hit for ' + site + ':' + jobId);
        return {
          ok: true,
          site: site,
          jobId: jobId,
          cached: true,
          cachedAt: hit.ts,
          raw: hit.raw || null,
          analysis: hit.analysis,
          parseError: null,
        };
      }

      var promptText = JFA.buildPrompt(profile, jobText, []);
      console.log('[JFA] provider:', settings.provider, '| model:', settings.model);
      console.log('[JFA] prompt (' + promptText.length + ' chars):\n' + promptText);

      return callModel(promptText, settings, { json: true }).then(function (r) {
        console.log('[JFA] raw provider JSON:', r.providerJson);
        console.log('[JFA] model content string:\n' + r.content);

        var parsed = JFA.parseModelJson(r.content);
        var write = Promise.resolve();
        if (parsed.ok) {
          console.log('[JFA] parsed analysis:', parsed.value);
          if (canCache) {
            write = JFA.cache
              .set(site, jobId, { analysis: parsed.value, raw: r.content, fp: fp })
              .catch(function (e) {
                console.warn('[JFA] cache write failed:', e);
              });
          }
        } else {
          console.warn('[JFA] JSON parse failed:', parsed.error);
        }

        return write.then(function () {
          return {
            ok: true,
            site: site,
            jobId: jobId,
            cached: false,
            raw: r.content,
            analysis: parsed.ok ? parsed.value : null,
            parseError: parsed.ok ? null : parsed.error,
          };
        });
      });
    });
  });
}

// One question about an analysed posting. Nothing is stored or synced: the
// content script holds the conversation and sends it along each time.
function handleQuestion(payload) {
  payload = payload || {};
  return Promise.all([JFA.loadAll(), JFA.loadResume()]).then(function (loaded) {
    var cfg = loaded[0];
    var resume = loaded[1];
    var settings = cfg.settings;
    if (!settings.apiKey) {
      return { ok: false, error: 'No API key set. Open the extension options and add one.' };
    }

    var promptText = JFA.buildChatPrompt(
      cfg.profile,
      payload.jobText,
      payload.analysis,
      payload.history,
      payload.question,
      resume && resume.text
    );

    return callModel(promptText, settings, { json: false }).then(function (r) {
      var answer = String(r.content || '').trim();
      if (!answer) return { ok: false, error: 'The model returned an empty reply.' };
      return { ok: true, answer: answer };
    });
  });
}

// Read profile fields out of resume text. The options page decides what to
// do with them; nothing is saved here.
function handleParseResume(text, settingsOverride) {
  return JFA.loadAll().then(function (cfg) {
    var settings = Object.assign({}, cfg.settings, settingsOverride || {});
    if (!settings.apiKey) return { ok: false, error: 'No API key set.' };

    return callModel(JFA.buildResumePrompt(text), settings, { json: true }).then(function (r) {
      var parsed = JFA.parseModelJson(r.content);
      if (!parsed.ok) return { ok: false, error: 'The model did not return valid JSON.' };
      return { ok: true, fields: parsed.value };
    });
  });
}

function handleTest(settingsOverride) {
  return JFA.loadAll().then(function (cfg) {
    var settings = Object.assign({}, cfg.settings, settingsOverride || {});
    if (!settings.apiKey) return { ok: false, error: 'No API key set.' };

    return callModel('Reply with the single word: pong', settings, { json: false }).then(
      function (r) {
        return { ok: true, reply: String(r.content || '').trim().slice(0, 120) };
      }
    );
  });
}
