// adapters.js — per-site text extraction.
//
// Each adapter exports { site, label, match(url), getJobText(),
// getJobId(), getButtonAnchor() }. content.js walks JFA.adapters in
// order and uses the first whose match() returns true.
//
// Milestone 2: Greenhouse only. Generic fallback + the rest of Tier 1
// come in later milestones.

(function () {
  'use strict';

  var JFA = (self.JFA = self.JFA || {});

  // ---- shared helpers -----------------------------------------------------

  function textFrom(node) {
    if (!node) return '';
    var t = node.innerText || node.textContent || '';
    return t
      .replace(/\r/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
  }

  function firstMatch(selectors, root) {
    root = root || document;
    for (var i = 0; i < selectors.length; i++) {
      var found = root.querySelector(selectors[i]);
      if (found) return found;
    }
    return null;
  }

  // Every element matching any selector, de-duplicated, in first-seen order.
  function collectCandidates(selectors, root) {
    root = root || document;
    var seen = [];
    selectors.forEach(function (sel) {
      var list;
      try {
        list = root.querySelectorAll(sel);
      } catch (e) {
        return;
      }
      Array.prototype.forEach.call(list, function (el) {
        if (seen.indexOf(el) === -1) seen.push(el);
      });
    });
    return seen;
  }

  // The candidate carrying the most text.
  function longestText(els) {
    var best = '';
    els.forEach(function (el) {
      var t = textFrom(el);
      if (t.length > best.length) best = t;
    });
    return best;
  }

  // ---- Greenhouse -------------------------------------------------------------
  // Public job-board hosts, including regional variants:
  //   boards.greenhouse.io, job-boards.greenhouse.io,
  //   job-boards.eu.greenhouse.io, boards.eu.greenhouse.io, ...
  // my.greenhouse.io (candidate portal) and app.greenhouse.io (recruiter
  // app) are deliberately excluded — they aren't job postings.

  var greenhouse = {
    site: 'greenhouse',
    label: 'Greenhouse',

    match: function (url) {
      try {
        var h = new URL(url).hostname.toLowerCase();
        return /^(?:job-boards|boards)\.(?:[a-z0-9-]+\.)?greenhouse\.io$/.test(h);
      } catch (e) {
        return false;
      }
    },

    getJobId: function () {
      try {
        var u = new URL(location.href);
        var q = u.searchParams.get('gh_jid');
        if (q && /^\d+$/.test(q)) return q;
        var m = u.pathname.match(/\/jobs\/(\d+)/);
        if (m) return m[1];
        var seg = u.pathname.split('/').filter(Boolean).pop();
        return seg || u.pathname || 'unknown';
      } catch (e) {
        return 'unknown';
      }
    },

    getJobText: function () {
      var title = textFrom(
        firstMatch(['.app-title', '.job__title h1', '.job-post__title', 'h1'])
      );
      var body = firstMatch([
        '#content',
        '.job__description',
        '.job-post__content',
        '[class*="job__description"]',
        '#main',
        'main',
        'article',
      ]);
      var out = (title ? title + '\n\n' : '') + textFrom(body);
      return out.slice(0, 15000);
    },

    getButtonAnchor: function () {
      return firstMatch([
        '#apply_button',
        'a[href*="#app"]',
        '.app-title',
        '.job__header',
        '.job-post__title',
        '#header',
        'h1',
      ]);
    },
  };

  // ---- Workable ------------------------------------------------------------
  // Public apply pages: apply.workable.com/<company>/j/<SHORTCODE>/
  // React-rendered; content sits behind data-ui attributes.

  var workable = {
    site: 'workable',
    label: 'Workable',

    match: function (url) {
      try {
        return new URL(url).hostname.toLowerCase() === 'apply.workable.com';
      } catch (e) {
        return false;
      }
    },

    getJobId: function () {
      try {
        var m = location.pathname.match(/\/j\/([A-Za-z0-9]+)/);
        if (m) return m[1];
        var seg = location.pathname.split('/').filter(Boolean).pop();
        return seg || 'unknown';
      } catch (e) {
        return 'unknown';
      }
    },

    getJobText: function () {
      var title = textFrom(firstMatch(['[data-ui="job-title"]', 'h1']));
      var loc = textFrom(
        firstMatch([
          '[data-ui="job-location"]',
          '[data-ui="overview-location"]',
          '[data-ui="job-workplace"]',
        ])
      );

      var whole = firstMatch([
        '[data-ui="job-details"]',
        '[data-ui="job-posting"]',
        'main',
        'article',
      ]);
      var body;
      if (whole) {
        body = textFrom(whole);
      } else {
        body = ['[data-ui="job-description"]', '[data-ui="job-requirements"]', '[data-ui="job-benefits"]']
          .map(function (s) { return textFrom(document.querySelector(s)); })
          .filter(Boolean)
          .join('\n\n');
      }

      var out = [title, loc ? 'Location: ' + loc : '', body].filter(Boolean).join('\n\n');
      return out.slice(0, 15000);
    },

    getButtonAnchor: function () {
      return firstMatch([
        '[data-ui="overview-apply-button"]',
        '[data-ui="apply-button"]',
        'h1',
      ]);
    },
  };

  // ---- LinkedIn ------------------------------------------------------------
  // linkedin.com/jobs/*  — SPA. The detail pane swaps without navigation,
  // long descriptions are collapsed behind "See more", and selectors
  // change often, so every lookup is an ordered candidate list.

  // Printed to the console when extraction comes up short, so the exact
  // container class can be identified and added to the selector list.
  function linkedinDiagnostics(len, title, bodySelectors) {
    try {
      console.warn('[JFA] LinkedIn extraction short (' + len + ' chars). Diagnostics:');
      console.warn('  url:', location.href);
      console.warn('  title:', JSON.stringify(title).slice(0, 140));
      bodySelectors.forEach(function (s) {
        var el = document.querySelector(s);
        console.warn('  ' + s + '  ->  ' + (el ? textFrom(el).length + ' chars' : 'no match'));
      });
      var big = [];
      Array.prototype.forEach.call(document.querySelectorAll('div,section,article'), function (el) {
        var t = (el.innerText || '').trim();
        if (t.length > 400) big.push([t.length, (el.id ? '#' + el.id + ' ' : '') + '.' + (el.className || el.tagName)]);
      });
      big.sort(function (a, b) { return b[0] - a[0]; });
      console.warn('  biggest text blocks on page:', big.slice(0, 10));
    } catch (e) {
      /* diagnostics only */
    }
  }

  function linkedinSeeMore() {
    var btn = firstMatch([
      'button.jobs-description__footer-button',
      'button[aria-label="Click to see more description"]',
      '.show-more-less-html__button--more',
      'button.show-more-less-html__button',
    ]);
    if (!btn) return;
    var hint = (btn.textContent || '') + ' ' + (btn.getAttribute('aria-label') || '');
    if (/more|see/i.test(hint)) {
      try {
        btn.click();
      } catch (e) {
        /* non-fatal — the full text is usually in the DOM already */
      }
    }
  }

  // Class names on LinkedIn's newer layouts are obfuscated, so anchor on
  // the visible "About the job" heading instead and cut at the next section.
  function linkedinAnchoredText() {
    var heading = null;
    var nodes = document.querySelectorAll('h1,h2,h3,h4,p,span,div');
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.children.length === 0 && /^about the job$/i.test((n.textContent || '').trim())) {
        heading = n;
        break;
      }
    }
    if (!heading) return '';

    var box = heading;
    while (box.parentElement && textFrom(box).length < 600 && box.parentElement !== document.body) {
      box = box.parentElement;
    }
    var full = textFrom(box);
    var at = full.search(/about the job/i);
    if (at === -1) return '';

    var rest = full.slice(at).replace(/^about the job\s*/i, '');
    var end = rest.search(/\n\s*(?:…\s*more|Show more|Unlock hiring insights|About the company|Reactivate Premium|Set alert for similar jobs)/i);
    var body = (end === -1 ? rest : rest.slice(0, end)).trim();

    var head = full.slice(0, at);
    var cut = head.search(/Your profile and resume|Show match details|Get personalized tips|Reactivate Premium/i);
    if (cut !== -1) head = head.slice(0, cut);
    head = head.trim().slice(-400);

    return [head, body].filter(Boolean).join('\n\n');
  }

  var linkedin = {
    site: 'linkedin',
    label: 'LinkedIn',

    match: function (url) {
      try {
        var u = new URL(url);
        return (
          /(?:^|\.)linkedin\.com$/i.test(u.hostname) && /\/jobs\//.test(u.pathname)
        );
      } catch (e) {
        return false;
      }
    },

    getJobId: function () {
      try {
        var u = new URL(location.href);
        var q = u.searchParams.get('currentJobId');
        if (q && /^\d+$/.test(q)) return q;
        var m = u.pathname.match(/\/jobs\/view\/(\d+)/);
        if (m) return m[1];
        var el = document.querySelector('[data-job-id]:not([data-job-id="search"])');
        if (el) {
          var v = el.getAttribute('data-job-id');
          if (v && /^\d+$/.test(v)) return v;
        }
        var occ = document.querySelector('.jobs-search__job-details [data-occludable-job-id]');
        if (occ) return occ.getAttribute('data-occludable-job-id') || 'unknown';
        return 'unknown';
      } catch (e) {
        return 'unknown';
      }
    },

    getJobText: function () {
      linkedinSeeMore();

      var title = textFrom(
        firstMatch([
          '.job-details-jobs-unified-top-card__job-title',
          '.jobs-unified-top-card__job-title',
          '.topcard__title',
          '.top-card-layout__title',
          '[class*="top-card"] h1',
          'h1',
        ])
      );
      var meta = textFrom(
        firstMatch([
          '.job-details-jobs-unified-top-card__primary-description-container',
          '.jobs-unified-top-card__primary-description',
          '.job-details-jobs-unified-top-card__tertiary-description-container',
          '.topcard__flavor-row',
          '.top-card-layout__second-subline',
        ])
      );

      var anchored = linkedinAnchoredText();
      if (anchored.length >= 200) return anchored.slice(0, 15000);

      var bodySelectors = [
        '#job-details',
        '.jobs-description__content',
        '.jobs-description-content__text',
        '.jobs-box__html-content',
        '.jobs-description__container',
        '.jobs-description',
        '[class*="jobs-description"]',
        '[class*="job-details"]',
        '[class*="jobs-box__html"]',
        '.show-more-less-html__markup',
        '.description__text',
        '.core-section-container__content',
      ];
      var body = longestText(collectCandidates(bodySelectors));

      if (body.length < 200) {
        var fallback = longestText(collectCandidates(['main', 'article', 'section']));
        if (fallback.length > body.length) body = fallback;
      }

      var out = [title, meta, body].filter(Boolean).join('\n\n').slice(0, 15000);

      if (out.length < 200) linkedinDiagnostics(out.length, title, bodySelectors);
      return out;
    },

    getButtonAnchor: function () {
      return null; // always float — never insert into LinkedIn's React tree
    },
  };

  // ---- Seek --------------------------------------------------------------
  // seek.com.au / seek.co.nz — React SPA, but job content sits behind
  // stable data-automation attributes. Job pages are /job/<numericId>;
  // the search view also renders a detail pane for the selected job.

  function isSeekHost(host) {
    host = host.toLowerCase();
    return (
      /(?:^|\.)seek\.com\.au$/.test(host) ||
      /(?:^|\.)seek\.co\.nz$/.test(host) ||
      /(?:^|\.)seek\.com$/.test(host) // regional subdomains: nz.seek.com, etc.
    );
  }

  var seek = {
    site: 'seek',
    label: 'Seek',

    match: function (url) {
      try {
        var u = new URL(url);
        if (!isSeekHost(u.hostname)) return false;
        if (/\/job\/\d+/.test(u.pathname)) return true;
        if (u.searchParams.get('jobId') || u.searchParams.get('jobadid')) return true;
        // search page with a job selected in the preview pane
        return !!document.querySelector(
          '[data-automation="jobAdDetails"], [data-automation="job-detail-title"]'
        );
      } catch (e) {
        return false;
      }
    },

    getJobId: function () {
      try {
        var m = location.pathname.match(/\/job\/(\d+)/);
        if (m) return m[1];
        var u = new URL(location.href);
        var q = u.searchParams.get('jobId') || u.searchParams.get('jobadid');
        if (q && /^\d+$/.test(q)) return q;
        var link = document.querySelector('a[href*="/job/"][data-automation]');
        var hm = link && (link.getAttribute('href') || '').match(/\/job\/(\d+)/);
        return (hm && hm[1]) || 'unknown';
      } catch (e) {
        return 'unknown';
      }
    },

    getJobText: function () {
      var title = textFrom(firstMatch(['[data-automation="job-detail-title"]', 'h1']));
      var meta = [
        '[data-automation="job-detail-location"]',
        '[data-automation="job-detail-work-type"]',
        '[data-automation="job-detail-classifications"]',
        '[data-automation="job-detail-salary"]',
      ]
        .map(function (s) { return textFrom(document.querySelector(s)); })
        .filter(Boolean)
        .join(' · ');

      var body = textFrom(
        firstMatch([
          '[data-automation="jobAdDetails"]',
          '[data-automation="jobAdBody"]',
          '[class*="jobAdDetails"]',
          'article',
        ])
      );
      if (body.length < 200) {
        var fallback = longestText(collectCandidates(['main', 'article', 'section']));
        if (fallback.length > body.length) body = fallback;
      }

      return [title, meta, body].filter(Boolean).join('\n\n').slice(0, 15000);
    },

    getButtonAnchor: function () {
      return null; // float — Seek is React-rendered
    },
  };

  // ---- Indeed ----------------------------------------------------------------
  // indeed.<tld> — /viewjob?jk=<id>, or the search page (?vjk=<id>) with the
  // selected job in a side pane. The description sits in #jobDescriptionText.

  var indeed = {
    site: 'indeed',
    label: 'Indeed',

    match: function (url) {
      try {
        var u = new URL(url);
        if (!/(?:^|\.)indeed\.[a-z.]+$/i.test(u.hostname)) return false;
        if (/\/viewjob/.test(u.pathname)) return true;
        if (u.searchParams.get('jk') || u.searchParams.get('vjk')) return true;
        return !!document.querySelector('#jobDescriptionText');
      } catch (e) {
        return false;
      }
    },

    getJobId: function () {
      try {
        var u = new URL(location.href);
        return u.searchParams.get('jk') || u.searchParams.get('vjk') || 'unknown';
      } catch (e) {
        return 'unknown';
      }
    },

    getJobText: function () {
      var body = textFrom(
        firstMatch(['#jobDescriptionText', '[class*="jobsearch-JobComponent-description"]'])
      );
      if (!body) return '';

      var title = textFrom(
        firstMatch([
          '[data-testid="jobsearch-JobInfoHeader-title"]',
          'h1[class*="JobInfoHeader-title"]',
          '.jobsearch-JobInfoHeader-title',
          'h1',
        ])
      ).replace(/\s*-\s*job post\s*$/i, '');
      var company = textFrom(
        firstMatch(['[data-testid="inlineHeader-companyName"]', '[data-company-name="true"]'])
      );
      var loc = textFrom(
        firstMatch([
          '[data-testid="inlineHeader-companyLocation"]',
          '[data-testid="job-location"]',
        ])
      );
      var details = textFrom(
        firstMatch(['#jobDetailsSection', '[data-testid="jobsearch-JobInfoHeader-salary"]'])
      );

      return [title, company, loc, details, body].filter(Boolean).join('\n\n').slice(0, 15000);
    },

    getButtonAnchor: function () {
      return null;
    },
  };

  // ---- Generic job-description finder --------------------------------------
  // Used by the right-click path on sites without an adapter. Returns just
  // the posting (title + description), or '' if nothing credible is found.

  function htmlToText(html) {
    var tmp = document.createElement('div');
    tmp.innerHTML = html;
    // innerText needs layout; textContent keeps block breaks only if we add them.
    Array.prototype.forEach.call(tmp.querySelectorAll('br,p,div,li,h1,h2,h3,h4,h5,h6'), function (el) {
      el.insertAdjacentText('afterend', '\n');
    });
    return textFrom({ textContent: tmp.textContent });
  }

  function findJobPostingJsonLd() {
    var scripts = document.querySelectorAll('script[type="application/ld+json"]');
    for (var i = 0; i < scripts.length; i++) {
      var data;
      try {
        data = JSON.parse(scripts[i].textContent);
      } catch (e) {
        continue;
      }
      var stack = Array.isArray(data) ? data.slice() : [data];
      while (stack.length) {
        var node = stack.shift();
        if (!node || typeof node !== 'object') continue;
        if (node['@graph']) stack = stack.concat(node['@graph']);
        var type = node['@type'];
        var isJob = Array.isArray(type) ? type.indexOf('JobPosting') !== -1 : type === 'JobPosting';
        if (isJob && node.description) return node;
      }
    }
    return null;
  }

  var GENERIC_DESCRIPTION_SELECTORS = [
    '#jobDescriptionText',
    '[itemprop="description"]',
    '[class*="job-description" i]',
    '[class*="jobdescription" i]',
    '[class*="job_description" i]',
    '[id*="job-description" i]',
    '[id*="jobdescription" i]',
    '[id*="job_description" i]',
    '[class*="posting-description" i]',
    '[class*="job-details" i]',
    '[class*="jobdetails" i]',
    '[data-testid*="description" i]',
    '[data-automation*="description" i]',
    '[data-automation*="jobAd" i]',
  ];

  JFA.extractGenericJobText = function () {
    var title = textFrom(document.querySelector('h1')) || document.title;

    var ld = findJobPostingJsonLd();
    if (ld) {
      var desc = htmlToText(String(ld.description));
      if (desc.length >= 200) {
        var org = ld.hiringOrganization && (ld.hiringOrganization.name || ld.hiringOrganization);
        var head = [ld.title || title, typeof org === 'string' ? org : ''].filter(Boolean).join(' — ');
        return (head + '\n\n' + desc).slice(0, 15000);
      }
    }

    var bodyLen = ((document.body && document.body.innerText) || '').length || 1;
    var cands = collectCandidates(GENERIC_DESCRIPTION_SELECTORS)
      .map(function (el) { return textFrom(el); })
      .filter(function (t) { return t.length >= 300 && t.length <= bodyLen * 0.7; });
    if (cands.length) {
      cands.sort(function (a, b) { return b.length - a.length; });
      return (title + '\n\n' + cands[0]).slice(0, 15000);
    }
    return '';
  };

  // ---- registry ------------------------------------------------------------

  JFA.adapters = [greenhouse, workable, linkedin, seek, indeed];

  JFA.pickAdapter = function (url) {
    for (var i = 0; i < JFA.adapters.length; i++) {
      try {
        if (JFA.adapters[i].match(url)) return JFA.adapters[i];
      } catch (e) {
        /* keep trying */
      }
    }
    return null;
  };
})();
