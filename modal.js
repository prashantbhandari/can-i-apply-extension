// modal.js — shadow-DOM modal rendering.
//
// JFA.modal API (called from content.js):
//   open({ onReanalyse })  — mount + show the loading state immediately
//   renderResult(analysis) — draw the verdict
//   renderError(msg, raw)  — draw a failure state
//   close()
//
// Everything lives in a shadow root so host-page CSS cannot interfere.

(function () {
  'use strict';

  var JFA = (self.JFA = self.JFA || {});
  var HOST_ID = 'jfa-modal-host';

  var state = { host: null, root: null, onReanalyse: null, onSave: null, keyHandler: null };

  function h(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function ensureMounted() {
    if (state.host && document.documentElement.contains(state.host)) return;

    var host = document.createElement('div');
    host.id = HOST_ID;
    host.style.setProperty('position', 'fixed', 'important');
    host.style.setProperty('inset', '0', 'important');
    host.style.setProperty('z-index', '2147483647', 'important');

    var root = host.attachShadow({ mode: 'open' });
    root.appendChild(h('style', null, JFA.MODAL_CSS));
    (document.body || document.documentElement).appendChild(host);

    state.host = host;
    state.root = root;

    // Keystrokes typed in the question box must not reach the host page's
    // shortcuts, which see only our host <div> and so don't know it's a field.
    ['keydown', 'keypress', 'keyup'].forEach(function (type) {
      host.addEventListener(type, function (e) { e.stopPropagation(); });
    });

    root.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.classList) return;
      if (
        t.classList.contains('jfa-backdrop') ||
        t.classList.contains('jfa-x') ||
        t.classList.contains('jfa-close-btn')
      ) {
        close();
      } else if (t.classList.contains('jfa-reanalyse')) {
        e.preventDefault();
        if (typeof state.onReanalyse === 'function') state.onReanalyse();
      }
    });
  }

  // "Save to web app" button; turns into a link to the saved analysis.
  function saveControl() {
    var wrap = h('span', 'jfa-save-wrap');
    var btn = h('button', 'jfa-save', 'Save to web app');
    btn.type = 'button';
    var msg = h('span', 'jfa-save-msg');

    btn.addEventListener('click', function () {
      btn.disabled = true;
      btn.textContent = 'Saving…';
      msg.textContent = '';
      state.onSave().then(function (res) {
        if (res && res.ok) {
          wrap.innerHTML = '';
          var link = h('a', 'jfa-save-link', 'Saved — open in web app');
          link.href = res.url;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          wrap.appendChild(link);
        } else {
          btn.disabled = false;
          btn.textContent = 'Save to web app';
          msg.textContent = (res && res.error) || 'Could not save.';
        }
      });
    });

    wrap.appendChild(btn);
    wrap.appendChild(msg);
    return wrap;
  }

  var SUGGESTIONS = [
    'Does it accept remote developers from my country?',
    'What is the salary range?',
    'Do they sponsor visas or use an employer of record?',
    'What time-zone overlap do they expect?',
  ];

  // "Ask about this job". `chat` is { thread, ask(question) } from content.js.
  function chatSection(chat) {
    var thread = chat.thread;
    // A <details> like Matches and Gaps, so it starts collapsed.
    var sec = h('div', 'jfa-more jfa-chat');
    var details = document.createElement('details');
    details.appendChild(h('summary', null, 'Ask about this job'));
    var panel = h('div', 'jfa-chat-panel');

    var log = h('div', 'jfa-chat-log');
    log.setAttribute('aria-live', 'polite');
    var chips = h('div', 'jfa-chat-chips');
    var error = h('div', 'jfa-chat-error');
    error.setAttribute('role', 'alert');

    var form = h('form', 'jfa-chat-form');
    var input = h('textarea', 'jfa-chat-input');
    input.rows = 2;
    input.maxLength = 2000;
    input.placeholder = 'Ask a quick question about this posting';
    input.setAttribute('aria-label', 'Your question about this job');
    var send = h('button', 'jfa-chat-send', 'Ask');
    send.type = 'submit';
    form.appendChild(input);
    form.appendChild(send);

    function submit(question) {
      question = (question || '').trim();
      if (question) chat.ask(question);
    }

    SUGGESTIONS.forEach(function (s) {
      var chip = h('button', 'jfa-chat-chip', s);
      chip.type = 'button';
      chip.addEventListener('click', function () { submit(s); });
      chips.appendChild(chip);
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      submit(input.value);
    });
    input.addEventListener('input', function () { thread.draft = input.value; });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        submit(input.value);
      }
    });

    function bubble(role, text) {
      log.appendChild(h('div', 'jfa-chat-msg jfa-chat-msg--' + role, text));
    }

    function draw() {
      log.innerHTML = '';
      thread.messages.forEach(function (m) { bubble(m.role, m.content); });
      if (thread.pending) {
        bubble('user', thread.pending);
        bubble('assistant', 'Thinking…');
      }
      log.style.display = log.firstChild ? '' : 'none';
      chips.style.display = log.firstChild ? 'none' : '';
      error.textContent = thread.error;
      input.value = thread.draft;
      send.disabled = !!thread.pending;
      log.scrollTop = log.scrollHeight;
    }

    thread.onChange = draw;
    draw();

    // A closed panel has no height, so the log can only be scrolled once open.
    details.addEventListener('toggle', function () {
      log.scrollTop = log.scrollHeight;
    });

    panel.appendChild(log);
    panel.appendChild(chips);
    panel.appendChild(form);
    panel.appendChild(error);
    details.appendChild(panel);
    sec.appendChild(details);
    return sec;
  }

  function shell(bodyNode) {
    var backdrop = h('div', 'jfa-backdrop');
    var card = h('div', 'jfa-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-label', 'Job fit analysis');

    card.appendChild(h('button', 'jfa-x', '×'));
    card.appendChild(bodyNode);

    var footer = h('div', 'jfa-footer');
    var re = h('a', 'jfa-reanalyse', 'Re-analyse');
    re.href = '#';
    footer.appendChild(re);
    if (state.onSave) footer.appendChild(saveControl());
    footer.appendChild(h('button', 'jfa-close-btn', 'Close'));
    card.appendChild(footer);

    backdrop.appendChild(card);
    return backdrop;
  }

  function render(bodyNode) {
    ensureMounted();
    var style = state.root.querySelector('style');
    state.root.innerHTML = '';
    state.root.appendChild(style);
    state.root.appendChild(shell(bodyNode));
  }

  function open(opts) {
    opts = opts || {};
    if ('onReanalyse' in opts) state.onReanalyse = opts.onReanalyse;
    ensureMounted();
    renderLoading();
    if (!state.keyHandler) {
      state.keyHandler = function (e) {
        if (e.key === 'Escape') close();
      };
      document.addEventListener('keydown', state.keyHandler, true);
    }
  }

  function renderLoading() {
    state.onSave = null;
    var body = h('div', 'jfa-loading');
    body.appendChild(h('div', 'jfa-spinner'));
    body.appendChild(h('p', null, 'Analysing this posting…'));
    render(body);
  }

  function confidenceRank(c) {
    return c === 'certain' ? 0 : 1;
  }

  function relTime(ts) {
    var s = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (s < 60) return 'just now';
    var m = Math.round(s / 60);
    if (m < 60) return m + ' min ago';
    var hr = Math.round(m / 60);
    if (hr < 24) return hr + ' hr ago';
    var d = Math.round(hr / 24);
    return d + (d === 1 ? ' day ago' : ' days ago');
  }

  function dealbreakerNode(db) {
    var likely = db.confidence !== 'certain';
    var wrap = h('div', 'jfa-db jfa-db--' + (likely ? 'likely' : 'certain'));

    var head = h('div', 'jfa-db-head');
    head.appendChild(h('span', 'jfa-chip', db.category || 'other'));
    head.appendChild(h('span', 'jfa-db-issue', db.issue || ''));
    if (likely) head.appendChild(h('span', 'jfa-tag', 'inferred'));
    wrap.appendChild(head);

    if (db.evidence) {
      var bq = document.createElement('blockquote');
      bq.textContent = db.evidence;
      wrap.appendChild(bq);
    }
    return wrap;
  }

  function section(title, extraCls) {
    var s = h('div', 'jfa-sec' + (extraCls ? ' ' + extraCls : ''));
    s.appendChild(h('h3', null, title));
    return s;
  }

  function listDetails(title, items, toLi) {
    var wrap = h('div', 'jfa-more');
    var d = document.createElement('details');
    d.appendChild(h('summary', null, title + ' (' + items.length + ')'));
    var ul = document.createElement('ul');
    items.forEach(function (it) {
      ul.appendChild(toLi(it));
    });
    d.appendChild(ul);
    wrap.appendChild(d);
    return wrap;
  }

  function renderResult(a, meta) {
    a = a || {};
    meta = meta || {};
    state.onSave = typeof meta.onSave === 'function' ? meta.onSave : null;
    var body = document.createElement('div');

    var verdict = ['apply', 'caution', 'skip'].indexOf(a.verdict) >= 0 ? a.verdict : 'caution';
    var banner = h('div', 'jfa-banner jfa-banner--' + verdict);
    banner.appendChild(h('div', 'jfa-verdict', verdict));
    if (a.headline) banner.appendChild(h('div', 'jfa-headline', a.headline));
    body.appendChild(banner);

    if (a.posting_status === 'evergreen') {
      body.appendChild(
        h(
          'div',
          'jfa-evergreen',
          'This looks like an open expressions-of-interest page, not an active vacancy.'
        )
      );
    }

    var dbs = Array.isArray(a.dealbreakers) ? a.dealbreakers : [];
    var blockers = dbs
      .filter(function (d) { return d && d.severity === 'absolute'; })
      .sort(function (x, y) { return confidenceRank(x.confidence) - confidenceRank(y.confidence); });
    var concerns = dbs
      .filter(function (d) { return d && d.severity === 'soft'; })
      .sort(function (x, y) { return confidenceRank(x.confidence) - confidenceRank(y.confidence); });

    if (blockers.length) {
      var sb = section('Blockers');
      blockers.forEach(function (d) { sb.appendChild(dealbreakerNode(d)); });
      body.appendChild(sb);
    }
    if (concerns.length) {
      var sc = section('Concerns', 'jfa-sec--concerns');
      concerns.forEach(function (d) { sc.appendChild(dealbreakerNode(d)); });
      body.appendChild(sc);
    }

    if (a.timezone_note) body.appendChild(h('div', 'jfa-tz', a.timezone_note));

    var notes = Array.isArray(a.notes) ? a.notes.filter(Boolean) : [];
    if (notes.length) {
      var ul = h('ul', 'jfa-notes');
      notes.forEach(function (n) { ul.appendChild(h('li', null, n)); });
      body.appendChild(ul);
    }

    var matches = Array.isArray(a.matches) ? a.matches.filter(Boolean) : [];
    if (matches.length) {
      body.appendChild(
        listDetails('Matches', matches, function (m) {
          return h(
            'li',
            null,
            m.point ? m.point + (m.evidence ? ' — ' + m.evidence : '') : m.evidence || ''
          );
        })
      );
    }

    var gaps = Array.isArray(a.gaps) ? a.gaps.filter(Boolean) : [];
    if (gaps.length) {
      body.appendChild(
        listDetails('Gaps', gaps, function (g) {
          var hard = g.severity === 'hard';
          return h('li', hard ? 'jfa-gap-hard' : null, (g.point || '') + (hard ? '' : ' (bonus)'));
        })
      );
    }

    if (meta.cached) {
      body.appendChild(
        h(
          'div',
          'jfa-cachednote',
          'Cached result' +
            (meta.cachedAt ? ' from ' + relTime(meta.cachedAt) : '') +
            ' · use Re-analyse for a fresh run.'
        )
      );
    }

    if (meta.chat) body.appendChild(chatSection(meta.chat));

    render(body);
  }

  function renderError(msg, raw) {
    state.onSave = null;
    var body = h('div', 'jfa-error');
    body.appendChild(h('h3', null, 'Analysis failed'));
    body.appendChild(h('p', null, msg || 'Something went wrong.'));
    if (raw) {
      var pre = document.createElement('pre');
      pre.textContent = raw;
      body.appendChild(pre);
    }
    render(body);
  }

  function close() {
    if (state.keyHandler) {
      document.removeEventListener('keydown', state.keyHandler, true);
      state.keyHandler = null;
    }
    if (state.host && state.host.parentNode) state.host.parentNode.removeChild(state.host);
    state.host = null;
    state.root = null;
  }

  JFA.modal = {
    open: open,
    renderLoading: renderLoading,
    renderResult: renderResult,
    renderError: renderError,
    close: close,
  };
})();
