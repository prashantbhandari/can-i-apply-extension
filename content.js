// content.js — button injection, adapter dispatch.
//
// Milestone 2: on a Greenhouse posting, inject one button. Clicking it
// extracts the job text via the adapter and logs it to the console.
// No API call, no modal yet.
//
// job-boards.greenhouse.io is React-hydrated. Two rules follow from that:
//   1. Never insert into page content — it corrupts React hydration and
//      the framework tears our node back out. Mount a fixed-position host
//      as a direct child of <body>, outside any framework root.
//   2. Inject only after load has settled, and re-mount via a
//      MutationObserver if the page later replaces <body>.

(function () {
  'use strict';

  var JFA = (self.JFA = self.JFA || {});
  // The script can be injected on demand (right-click menu) into a page that
  // already has it; don't wire everything up twice.
  if (JFA.contentLoaded) return;
  JFA.contentLoaded = true;

  var ROOT_ID = 'jfa-root';
  var BTN_ID = 'jfa-btn';
  var MAX_REMOUNTS = 20;
  var remounts = 0;
  var observer = null;

  function log() {
    var args = ['%c[JFA]', 'color:#2563eb;font-weight:bold'].concat(
      Array.prototype.slice.call(arguments)
    );
    console.log.apply(console, args);
  }

  // Force styles past hostile host-page CSS.
  function style(node, map) {
    Object.keys(map).forEach(function (k) {
      node.style.setProperty(k, map[k], 'important');
    });
  }

  function buildRoot(adapter) {
    var root = document.createElement('div');
    root.id = ROOT_ID;
    style(root, {
      position: 'fixed',
      right: '20px',
      bottom: '20px',
      margin: '0',
      padding: '0',
      'z-index': '2147483647',
    });

    var btn = document.createElement('button');
    btn.id = BTN_ID;
    btn.type = 'button';
    btn.textContent = 'Can I take this job?';
    style(btn, {
      all: 'unset',
      'box-sizing': 'border-box',
      display: 'inline-flex',
      'align-items': 'center',
      'white-space': 'nowrap',
      font: '600 13px/1.2 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif',
      color: '#ffffff',
      background: '#2563eb',
      padding: '10px 14px',
      'border-radius': '8px',
      cursor: 'pointer',
      'box-shadow': '0 2px 10px rgba(0,0,0,.3)',
    });
    var run = handleClick(adapter, btn);
    btn.addEventListener('click', function () { run(false); });

    root.appendChild(btn);
    return root;
  }

  function handleClick(adapter, btn) {
    return analyser(function () {
      return { site: adapter.site, jobId: adapter.getJobId(), jobText: adapter.getJobText() };
    }, btn);
  }

  // Questions and answers per posting, kept only in this page's memory, so
  // closing the modal or re-analysing doesn't lose them.
  var threads = new Map();

  function chatFor(analysis, jobText) {
    var thread = threads.get(jobText);
    if (!thread) {
      thread = { messages: [], pending: '', draft: '', error: '', onChange: null };
      threads.set(jobText, thread);
    }

    function changed() {
      if (thread.onChange) thread.onChange();
    }

    function ask(question) {
      if (thread.pending) return;
      thread.pending = question;
      thread.draft = '';
      thread.error = '';
      changed();

      new Promise(function (resolve) {
        resolve(
          chrome.runtime.sendMessage({
            type: 'askQuestion',
            payload: {
              jobText: jobText,
              analysis: analysis,
              history: thread.messages,
              question: question,
            },
          })
        );
      })
        .then(function (res) {
          if (!res || !res.ok) throw new Error((res && res.error) || 'No reply.');
          thread.messages.push(
            { role: 'user', content: question },
            { role: 'assistant', content: res.answer }
          );
        })
        .catch(function (err) {
          // Put the question back so it can be re-sent.
          thread.draft = question;
          thread.error = /context invalidated|reading 'sendMessage'/i.test(err.message)
            ? 'The extension was updated or reloaded. Refresh this page and try again.'
            : 'Could not get an answer. ' + err.message;
        })
        .then(function () {
          thread.pending = '';
          changed();
        });
    }

    return { thread: thread, ask: ask };
  }

  // Draw the result; offer "Save to web app" only when sync is switched on.
  function showResult(res, input, jobText) {
    var meta = {
      cached: !!res.cached,
      cachedAt: res.cachedAt,
      chat: chatFor(res.analysis, jobText),
    };

    chrome.storage.local
      .get('syncConfig')
      .then(function (raw) {
        var sync = raw.syncConfig || {};
        if (sync.enabled && sync.token) {
          meta.onSave = function () {
            return chrome.runtime
              .sendMessage({
                type: 'saveAnalysis',
                payload: {
                  sourceUrl: location.href.split('#')[0],
                  jobText: jobText,
                  analysis: res.analysis,
                  raw: res.raw,
                },
              })
              .catch(function (err) {
                return { ok: false, error: err && err.message ? err.message : String(err) };
              });
          };
        }
      })
      .catch(function () {})
      .then(function () {
        JFA.modal.renderResult(res.analysis, meta);
      });
  }

  // Returns run(bypassCache). `read` supplies { site, jobId, jobText }; btn
  // (optional) is disabled while the request is in flight.
  function analyser(read, btn) {
    function run(bypassCache) {
      var input = read();
      var jobId = input.jobId;
      var jobText = input.jobText;
      log('analyze:', input.site, jobId, '| chars:', jobText.length, bypassCache ? '| bypass cache' : '');

      // Open the modal in its loading state immediately — the API call
      // takes several seconds and a button that seems inert gets clicked
      // twice.
      JFA.modal.open({ onReanalyse: function () { run(true); } });

      if (jobText.length < 200) {
        JFA.modal.renderError(
          "Couldn't read this posting — the description didn't load, or the selectors missed it."
        );
        return;
      }

      // After the extension is reloaded or updated, a page that was already
      // open keeps this orphaned script, and chrome.runtime throws.
      if (!chrome.runtime || !chrome.runtime.id) {
        JFA.modal.renderError('The extension was updated or reloaded. Refresh this page and try again.');
        return;
      }

      if (btn) btn.disabled = true;
      try {
        chrome.runtime.sendMessage(
          {
            type: 'analyze',
            payload: {
              site: input.site,
              jobId: jobId,
              jobText: jobText,
              bypassCache: !!bypassCache,
            },
          },
          function (res) {
            if (btn) btn.disabled = false;

            if (chrome.runtime.lastError) {
              JFA.modal.renderError('Messaging error: ' + chrome.runtime.lastError.message);
              return;
            }
            if (!res || !res.ok) {
              JFA.modal.renderError((res && res.error) || 'Analysis failed.');
              return;
            }
            if (res.analysis) {
              showResult(res, input, jobText);
            } else {
              JFA.modal.renderError('The model did not return valid JSON.', res.raw);
            }
          }
        );
      } catch (err) {
        if (btn) btn.disabled = false;
        JFA.modal.renderError(
          /context invalidated/i.test(String(err && err.message))
            ? 'The extension was updated or reloaded. Refresh this page and try again.'
            : 'Messaging error: ' + (err && err.message ? err.message : String(err))
        );
      }
    }
    return run;
  }

  // ---------------------------------------------------------------------
  // Right-click analysis — works on any page, with or without an adapter.
  // ---------------------------------------------------------------------

  var MAX_PAGE_CHARS = 25000;

  // The user's highlighted text if it is long enough to be a posting, else
  // the site adapter's text, else the page's main content.
  function readForContextMenu(selectionText) {
    var selection = (selectionText || '').trim();
    if (selection.length >= 200) {
      return { site: location.hostname, jobId: 'unknown', jobText: selection };
    }

    var adapter = JFA.pickAdapter && JFA.pickAdapter(location.href);
    if (adapter && adapter.getJobText().length >= 200) {
      return { site: adapter.site, jobId: adapter.getJobId(), jobText: adapter.getJobText() };
    }

    var generic = JFA.extractGenericJobText && JFA.extractGenericJobText();
    if (generic && generic.length >= 200) {
      return { site: location.hostname, jobId: location.href.split('#')[0], jobText: generic };
    }

    var root = document.querySelector('main, [role="main"], article') || document.body;
    var text = ((root && root.innerText) || '').trim();
    if (text.length < 200 && document.body) text = document.body.innerText.trim();

    return {
      site: location.hostname,
      jobId: location.href.split('#')[0],
      jobText: (document.title + '\n\n' + text).slice(0, MAX_PAGE_CHARS),
    };
  }

  chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
    if (!msg) return false;

    if (msg.type === 'ping') {
      sendResponse({ ok: true });
      return false;
    }

    if (msg.type === 'contextAnalyze') {
      var input = readForContextMenu(msg.selectionText);
      analyser(function () { return input; }, null)(false);
      sendResponse({ ok: true });
    }
    return false;
  });

  function mount(adapter) {
    if (document.getElementById(ROOT_ID)) return;
    (document.body || document.documentElement).appendChild(buildRoot(adapter));
    log(
      'button injected (floating) for ' + adapter.site,
      '— frame:',
      window.top === window ? 'top' : 'iframe'
    );
  }

  // Re-mount if the page swaps out <body> (SPA navigation, full re-render).
  function watch(adapter) {
    if (observer || !document.body) return;
    observer = new MutationObserver(function () {
      if (document.getElementById(ROOT_ID)) return;
      if (remounts++ >= MAX_REMOUNTS) {
        observer.disconnect();
        return;
      }
      mount(adapter);
    });
    observer.observe(document.body, { childList: true });
  }

  function start() {
    var adapter = JFA.pickAdapter && JFA.pickAdapter(location.href);
    if (!adapter) return; // generic fallback is a later milestone

    var tries = 0;
    (function attempt() {
      // React-rendered boards may not have the description in the DOM yet.
      if (adapter.getJobText().length < 200 && tries++ < 12) {
        setTimeout(attempt, 400);
        return;
      }
      mount(adapter);
      watch(adapter);
      watchNav();
    })();
  }

  // LinkedIn (and other SPAs) change the URL via history.pushState without a
  // navigation event. The floating button survives those re-renders, but if
  // a route change does drop it, re-mount. Debounced ~300ms per SPEC.
  function watchNav() {
    if (watchNav.wired) return;
    watchNav.wired = true;

    var t = null;
    var ping = function () {
      clearTimeout(t);
      t = setTimeout(function () {
        if (document.getElementById(ROOT_ID)) return;
        var adapter = JFA.pickAdapter && JFA.pickAdapter(location.href);
        if (adapter) mount(adapter);
      }, 300);
    };

    ['pushState', 'replaceState'].forEach(function (name) {
      var orig = history[name];
      if (typeof orig !== 'function') return;
      history[name] = function () {
        var r = orig.apply(this, arguments);
        ping();
        return r;
      };
    });
    window.addEventListener('popstate', ping);
  }

  // Wait until hydration has settled before touching the DOM.
  function boot() {
    setTimeout(start, 600);
  }

  if (document.readyState === 'complete') {
    boot();
  } else {
    window.addEventListener('load', boot, { once: true });
  }
})();
