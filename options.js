// options.js — provider settings + profile form. Save / load into
// chrome.storage.local. Vanilla JS, no build step.

(function () {
  'use strict';

  var JFA = self.JFA;
  var ENUMS = JFA.ENUMS;

  var $ = function (sel) { return document.querySelector(sel); };
  var el = function (tag, props, kids) {
    var n = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      if (k === 'class') n.className = props[k];
      else if (k === 'text') n.textContent = props[k];
      else if (k in n) n[k] = props[k];
      else n.setAttribute(k, props[k]);
    });
    (kids || []).forEach(function (c) { n.appendChild(c); });
    return n;
  };

  // Registries for the dynamic widgets.
  var tagInputs = {};

  // -------------------------------------------------------------------------
  // Small widgets
  // -------------------------------------------------------------------------

  function fillSelect(select, values, labeller) {
    select.innerHTML = '';
    values.forEach(function (v) {
      select.appendChild(el('option', { value: v, text: labeller ? labeller(v) : v }));
    });
  }

  function buildChecks(container, values) {
    container.innerHTML = '';
    values.forEach(function (v) {
      container.appendChild(
        el('label', {}, [el('input', { type: 'checkbox', value: v }), document.createTextNode(' ' + v)])
      );
    });
  }

  function getChecks(container) {
    return Array.prototype.filter
      .call(container.querySelectorAll('input[type="checkbox"]'), function (c) { return c.checked; })
      .map(function (c) { return c.value; });
  }

  function setChecks(container, vals) {
    var set = new Set(vals || []);
    container.querySelectorAll('input[type="checkbox"]').forEach(function (c) {
      c.checked = set.has(c.value);
    });
  }

  // Turn a .taginput wrapper (already holding its <input>) into a chip editor.
  function makeTagInput(wrapId) {
    var wrap = document.getElementById(wrapId);
    var input = document.getElementById(wrap.dataset.input);
    var tags = [];

    var chips = el('span', { class: 'chips' });
    wrap.insertBefore(chips, input);

    function render() {
      chips.innerHTML = '';
      tags.forEach(function (t, i) {
        var x = el('button', { type: 'button', text: '×', 'aria-label': 'Remove ' + t });
        x.addEventListener('click', function () {
          tags.splice(i, 1);
          render();
          fireChange();
        });
        chips.appendChild(el('span', { class: 'chip' }, [document.createTextNode(t), x]));
      });
    }
    function add(raw) {
      String(raw || '')
        .split(',')
        .forEach(function (piece) {
          var v = piece.trim();
          if (v && !tags.some(function (t) { return t.toLowerCase() === v.toLowerCase(); })) tags.push(v);
        });
      render();
    }
    function fireChange() {
      wrap.dispatchEvent(new Event('change', { bubbles: true }));
    }

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        if (input.value.trim()) { add(input.value); input.value = ''; fireChange(); }
      } else if (e.key === 'Backspace' && !input.value && tags.length) {
        tags.pop(); render(); fireChange();
      }
    });
    input.addEventListener('blur', function () {
      if (input.value.trim()) { add(input.value); input.value = ''; fireChange(); }
    });

    var api = {
      get: function () { return tags.slice(); },
      set: function (v) { tags = (v || []).slice(); render(); },
    };
    tagInputs[wrapId] = api;
    return api;
  }

  // -------------------------------------------------------------------------
  // Repeatable rows: languages
  // -------------------------------------------------------------------------

  function addLanguageRow(row) {
    row = row || { language: '', proficiency: 'professional' };
    var name = el('input', { type: 'text', class: 'lang-name', placeholder: 'Language', value: row.language || '' });
    var prof = el('select', { class: 'lang-prof' });
    fillSelect(prof, ENUMS.proficiency);
    prof.value = row.proficiency || 'professional';
    var del = el('button', { type: 'button', class: 'ghost', text: 'Remove' });
    var wrap = el('div', { class: 'repeat-row lang-row' }, [name, prof, del]);
    del.addEventListener('click', function () { wrap.remove(); scheduleRecompute(); });
    $('#languages').appendChild(wrap);
  }

  function collectLanguages() {
    return Array.prototype.map
      .call($('#languages').querySelectorAll('.lang-row'), function (r) {
        return {
          language: r.querySelector('.lang-name').value.trim(),
          proficiency: r.querySelector('.lang-prof').value,
        };
      })
      .filter(function (l) { return l.language; });
  }

  // -------------------------------------------------------------------------
  // Repeatable rows: custom dealbreakers
  // -------------------------------------------------------------------------

  function addCustomRow(row) {
    row = row || { text: '', hard: false };
    var text = el('input', { type: 'text', class: 'cd-text', placeholder: 'e.g. no equity-only compensation', value: row.text || '' });
    var hard = el('input', { type: 'checkbox', class: 'cd-hard' });
    hard.checked = !!row.hard;
    var hardLabel = el('label', { class: 'toggle', style: 'margin:0; flex:0 0 auto;' }, [hard, document.createTextNode(' hard')]);
    var del = el('button', { type: 'button', class: 'ghost', text: 'Remove' });
    var wrap = el('div', { class: 'repeat-row cd-row' }, [text, hardLabel, del]);
    del.addEventListener('click', function () { wrap.remove(); scheduleRecompute(); });
    $('#customDealbreakers').appendChild(wrap);
  }

  function collectCustom() {
    return Array.prototype.map
      .call($('#customDealbreakers').querySelectorAll('.cd-row'), function (r) {
        return { text: r.querySelector('.cd-text').value.trim(), hard: r.querySelector('.cd-hard').checked };
      })
      .filter(function (c) { return c.text; });
  }

  // -------------------------------------------------------------------------
  // Static form scaffolding
  // -------------------------------------------------------------------------

  function buildForm() {
    // Provider
    fillSelect($('#provider'), Object.keys(JFA.PROVIDERS), function (id) { return JFA.PROVIDERS[id].label; });
    var presetSel = $('#preset');
    presetSel.innerHTML = '';
    JFA.OPENAI_PRESETS.forEach(function (p) {
      presetSel.appendChild(el('option', { value: p.id, text: p.label }));
    });

    // Experience
    fillSelect($('#seniority'), ENUMS.seniority);
    fillSelect($('#education'), ENUMS.education, function (v) {
      return { none: 'None', bootcamp: 'Bootcamp', bachelors: "Bachelor's", masters: "Master's", phd: 'PhD' }[v];
    });

    // Tag inputs
    ['targetRoles', 'primaryStack', 'secondaryTech', 'citizenships', 'remoteRegionList', 'onsiteLocalList', 'industriesToAvoid'].forEach(makeTagInput);

    // Work auth: existing-authorization sublist
    buildChecks($('#wa-existingAuth-sub'), ENUMS.existingAuth);

    // Preferences
    buildChecks($('#employmentTypes'), ENUMS.employmentTypes);
    buildChecks($('#workArrangement'), ENUMS.workArrangement);
    buildChecks($('#companySize'), ENUMS.companySize);
    fillSelect($('#remoteScope'), ENUMS.remoteScope);
    fillSelect($('#minCompCurrency'), ['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'INR', 'NPR', 'other']);
    fillSelect($('#minCompPeriod'), ENUMS.compPeriod);
    fillSelect($('#noticePeriod'), ENUMS.noticePeriod);

    wireDynamicBehaviour();
  }

  function wireDynamicBehaviour() {
    $('#provider').addEventListener('change', onProviderChange);
    $('#preset').addEventListener('change', onPresetChange);

    $('#wa-remoteRegion').addEventListener('change', function (e) {
      $('#wa-remoteRegion-sub').hidden = !e.target.checked;
    });
    $('#wa-onsiteLocal').addEventListener('change', function (e) {
      $('#wa-onsiteLocal-sub').hidden = !e.target.checked;
    });
    $('#wa-existingAuth').addEventListener('change', function (e) {
      $('#wa-existingAuth-sub').hidden = !e.target.checked;
    });

    $('#add-language').addEventListener('click', function () { addLanguageRow(); scheduleRecompute(); });
    $('#add-custom').addEventListener('click', function () { addCustomRow(); });

    $('#save').addEventListener('click', onSave);
    $('#test').addEventListener('click', onTest);

    // Recompute completeness on any edit.
    document.querySelector('.wrap').addEventListener('input', scheduleRecompute);
    document.querySelector('.wrap').addEventListener('change', scheduleRecompute);
  }

  // -------------------------------------------------------------------------
  // Provider field behaviour
  // -------------------------------------------------------------------------

  var lastProvider = null;

  function onProviderChange() {
    var id = $('#provider').value;
    var meta = JFA.PROVIDERS[id];
    $('#openai-only').hidden = !meta.needsBaseUrl;

    // Swap the model default only if the field is empty or still holds
    // the previous provider's default (i.e. the user hasn't customised it).
    var prevDefault = lastProvider && JFA.PROVIDERS[lastProvider] ? JFA.PROVIDERS[lastProvider].defaultModel : '';
    var cur = $('#model').value.trim();
    if (!cur || cur === prevDefault) $('#model').value = meta.defaultModel;

    lastProvider = id;
  }

  function onPresetChange() {
    var preset = JFA.OPENAI_PRESETS.find(function (p) { return p.id === $('#preset').value; });
    if (preset && preset.id !== 'custom') $('#baseUrl').value = preset.baseUrl;
  }

  // -------------------------------------------------------------------------
  // Load / populate
  // -------------------------------------------------------------------------

  function populateSettings(s) {
    $('#provider').value = s.provider;
    $('#preset').value = s.preset;
    $('#baseUrl').value = s.baseUrl;
    $('#apiKey').value = s.apiKey;
    $('#model').value = s.model;
    lastProvider = s.provider;
    $('#openai-only').hidden = !JFA.PROVIDERS[s.provider].needsBaseUrl;
  }

  function populateProfile(p) {
    var e = p.experience;
    $('#yearsExperience').value = e.yearsExperience == null ? '' : e.yearsExperience;
    $('#seniority').value = e.seniority;
    $('#education').value = e.education;
    tagInputs.targetRoles.set(e.targetRoles);
    tagInputs.primaryStack.set(e.primaryStack);
    tagInputs.secondaryTech.set(e.secondaryTech);

    var l = p.location;
    $('#country').value = l.country;
    $('#timezone').value = l.timezone;
    tagInputs.citizenships.set(l.citizenships);

    var wa = l.workAuth;
    $('#wa-remoteAnywhere').checked = wa.remoteAnywhere;
    $('#wa-remoteRegion').checked = wa.remoteRegion;
    $('#wa-remoteRegion-sub').hidden = !wa.remoteRegion;
    tagInputs.remoteRegionList.set(wa.remoteRegionList);
    $('#wa-onsiteLocal').checked = wa.onsiteLocal;
    $('#wa-onsiteLocal-sub').hidden = !wa.onsiteLocal;
    tagInputs.onsiteLocalList.set(wa.onsiteLocalList);
    $('#wa-sponsorRelocate').checked = wa.sponsorRelocate;
    $('#wa-existingAuth').checked = wa.existingAuth;
    $('#wa-existingAuth-sub').hidden = !wa.existingAuth;
    setChecks($('#wa-existingAuth-sub'), wa.existingAuthList);
    $('#wa-relocateNoSponsor').checked = wa.relocateNoSponsor;

    $('#languages').innerHTML = '';
    (p.languages.length ? p.languages : [{ language: 'English', proficiency: 'professional' }]).forEach(addLanguageRow);

    var pr = p.preferences;
    setChecks($('#employmentTypes'), pr.employmentTypes);
    $('#employmentTypesHard').checked = pr.employmentTypesHard;
    setChecks($('#workArrangement'), pr.workArrangement);
    $('#workArrangementHard').checked = pr.workArrangementHard;
    $('#remoteScope').value = pr.remoteScope;
    $('#minCompAmount').value = pr.minComp.amount;
    $('#minCompCurrency').value = pr.minComp.currency;
    $('#minCompPeriod').value = pr.minComp.period;
    $('#minCompHard').checked = pr.minCompHard;
    setChecks($('#companySize'), pr.companySize);
    tagInputs.industriesToAvoid.set(pr.industriesToAvoid);
    $('#industriesToAvoidHard').checked = pr.industriesToAvoidHard;
    $('#noticePeriod').value = pr.noticePeriod;

    $('#customDealbreakers').innerHTML = '';
    p.customDealbreakers.forEach(addCustomRow);

    $('#additionalNotes').value = p.additionalNotes;
  }

  // -------------------------------------------------------------------------
  // Collect
  // -------------------------------------------------------------------------

  function num(v) {
    var t = String(v).trim();
    if (t === '') return null;
    var n = Number(t);
    return Number.isFinite(n) ? n : null;
  }

  function collectSettings() {
    return {
      provider: $('#provider').value,
      preset: $('#preset').value,
      baseUrl: $('#baseUrl').value.trim(),
      apiKey: $('#apiKey').value,
      model: $('#model').value.trim(),
    };
  }

  function collectProfile() {
    return {
      experience: {
        yearsExperience: num($('#yearsExperience').value),
        seniority: $('#seniority').value,
        targetRoles: tagInputs.targetRoles.get(),
        primaryStack: tagInputs.primaryStack.get(),
        secondaryTech: tagInputs.secondaryTech.get(),
        education: $('#education').value,
      },
      location: {
        country: $('#country').value.trim(),
        timezone: $('#timezone').value.trim(),
        citizenships: tagInputs.citizenships.get(),
        workAuth: {
          remoteAnywhere: $('#wa-remoteAnywhere').checked,
          remoteRegion: $('#wa-remoteRegion').checked,
          remoteRegionList: tagInputs.remoteRegionList.get(),
          onsiteLocal: $('#wa-onsiteLocal').checked,
          onsiteLocalList: tagInputs.onsiteLocalList.get(),
          sponsorRelocate: $('#wa-sponsorRelocate').checked,
          existingAuth: $('#wa-existingAuth').checked,
          existingAuthList: getChecks($('#wa-existingAuth-sub')),
          relocateNoSponsor: $('#wa-relocateNoSponsor').checked,
        },
      },
      languages: collectLanguages(),
      preferences: {
        employmentTypes: getChecks($('#employmentTypes')),
        employmentTypesHard: $('#employmentTypesHard').checked,
        workArrangement: getChecks($('#workArrangement')),
        workArrangementHard: $('#workArrangementHard').checked,
        remoteScope: $('#remoteScope').value,
        minComp: {
          amount: $('#minCompAmount').value.trim(),
          currency: $('#minCompCurrency').value,
          period: $('#minCompPeriod').value,
        },
        minCompHard: $('#minCompHard').checked,
        companySize: getChecks($('#companySize')),
        industriesToAvoid: tagInputs.industriesToAvoid.get(),
        industriesToAvoidHard: $('#industriesToAvoidHard').checked,
        noticePeriod: $('#noticePeriod').value,
      },
      customDealbreakers: collectCustom(),
      additionalNotes: $('#additionalNotes').value.trim(),
    };
  }

  // -------------------------------------------------------------------------
  // Completeness + validation display
  // -------------------------------------------------------------------------

  var recomputeTimer = null;
  function scheduleRecompute() {
    clearTimeout(recomputeTimer);
    recomputeTimer = setTimeout(recompute, 120);
  }

  function recompute() {
    var profile = collectProfile();
    var pct = JFA.profileCompleteness(profile);
    $('#completeness-bar').style.width = pct + '%';
    $('#completeness-pct').textContent = pct + '%';

    var v = JFA.validateProfile(profile);
    renderList($('#profile-errors'), 'Still needed before analysis works:', v.errors);
    renderList($('#profile-warnings'), 'Worth filling in — these carry the most weight:', v.warnings);
  }

  function renderList(box, heading, items) {
    box.innerHTML = '';
    if (!items.length) { box.classList.remove('show'); return; }
    box.appendChild(el('strong', { text: heading }));
    box.appendChild(el('ul', {}, items.map(function (t) { return el('li', { text: t }); })));
    box.classList.add('show');
  }

  // -------------------------------------------------------------------------
  // Save + test
  // -------------------------------------------------------------------------

  // True while sync is on: the form shows the web app's profile and must
  // never be written into the extension's own.
  var locked = false;

  function applySyncMode() {
    return JFA.sync.getConfig().then(function (config) {
      locked = JFA.isSyncOn(config);
      $('#profile-fields').disabled = locked;
      $('#profile-locked').hidden = !locked;
      $('#resume-card').hidden = locked;
      $('#profile-web-link').href = config.baseUrl + '/profile';
    });
  }

  // Refill the form from whichever profile applies, and lock or unlock it.
  // keepSettings leaves the provider fields alone, so unsaved edits survive.
  function reloadForm(keepSettings) {
    return Promise.all([JFA.loadAll(), applySyncMode()]).then(function (loaded) {
      if (keepSettings !== true) populateSettings(loaded[0].settings);
      populateProfile(loaded[0].profile);
      recompute();
    });
  }

  function saveOwnProfile() {
    return locked ? Promise.resolve() : JFA.saveProfile(collectProfile());
  }

  function onSave() {
    var settings = collectSettings();
    Promise.all([JFA.saveSettings(settings), saveOwnProfile(), JFA.sync.saveConfig(collectSyncConfig())])
      .then(function () { return runSync(); })
      .then(function (synced) {
        return reloadForm().then(function () { return synced; });
      })
      .then(function (synced) {
        var v = JFA.validateProfile(collectProfile());
        var status = $('#status');
        var syncNote = synced && synced.status === 'ok' ? ' Synced with the web app.' : '';
        if (v.ok) {
          status.textContent = 'Saved.' + syncNote;
          status.className = 'ok';
        } else {
          status.textContent = 'Saved — but ' + v.errors.length + ' required field(s) still missing.' + syncNote;
          status.className = 'err';
        }
        setTimeout(function () { status.textContent = ''; status.className = ''; }, 4000);
      })
      .catch(function (err) {
        var status = $('#status');
        status.textContent = 'Save failed: ' + (err && err.message ? err.message : String(err));
        status.className = 'err';
      });
  }

  // -------------------------------------------------------------------------
  // Sync with the web app
  // -------------------------------------------------------------------------

  function collectSyncConfig() {
    return {
      enabled: $('#syncEnabled').checked,
      baseUrl: $('#syncUrl').value,
      token: $('#syncToken').value,
    };
  }

  function populateSyncConfig(c) {
    $('#syncEnabled').checked = c.enabled;
    $('#syncUrl').value = c.baseUrl;
    $('#syncToken').value = c.token;
    $('#sync-fields').hidden = !c.enabled;
  }

  // Run a sync, show the outcome, and refill the form if anything was
  // pulled in from the web app. Resolves to the sync result.
  function runSync(opts) {
    var out = $('#sync-status');
    return JFA.sync.run(opts).then(function (result) {
      $('#sync-conflict').hidden = result.status !== 'conflict';
      if (result.status === 'off') {
        out.textContent = '';
      } else if (result.status === 'error') {
        out.textContent = '✗ ' + result.error;
        out.style.color = 'var(--err)';
      } else if (result.status === 'conflict') {
        out.textContent = '! Out of step with the web app.';
        out.style.color = 'var(--err)';
      } else {
        out.textContent = '✓ In step with the web app.';
        out.style.color = 'var(--ok)';
      }

      return result;
    });
  }

  function onSyncNow() {
    var out = $('#sync-status');
    out.textContent = 'Syncing…';
    out.style.color = '';
    // Keep unsaved edits to the local profile before the web copy replaces them.
    saveOwnProfile()
      .then(function () { return JFA.sync.saveConfig(collectSyncConfig()); })
      .then(function () { return runSync(); })
      .then(function (result) {
        var pulled = result.results && result.results.settings === 'pulled';
        return reloadForm(!pulled);
      });
  }

  function onSyncResolve(prefer) {
    var out = $('#sync-status');
    out.textContent = 'Syncing…';
    out.style.color = '';
    // Settle the conflict from what's stored, so save the form first when
    // this extension's copy is the one that should win.
    var ready = prefer === 'extension'
      ? JFA.saveSettings(collectSettings())
      : Promise.resolve();
    ready.then(function () { return runSync({ prefer: prefer }); }).then(reloadForm);
  }

  // -------------------------------------------------------------------------
  // Resume
  // -------------------------------------------------------------------------

  var resume = null;

  function resumeStatus(message, isError) {
    var out = $('#resume-status');
    out.textContent = message;
    out.style.color = isError ? 'var(--err)' : '';
  }

  function showResume(next) {
    resume = next;
    $('#resume-current').hidden = !resume;
    $('#resume-name').textContent = resume ? resume.filename : '';
  }

  function onResumeFile(e) {
    var file = e.target.files[0];
    if (!file) return;
    resumeStatus('Reading…');
    JFA.readResume(file)
      .then(function (text) { return JFA.saveResume(file.name, text); })
      .then(function (saved) {
        showResume(saved);
        return onResumeAutofill();
      })
      .catch(function (err) { resumeStatus(err.message, true); })
      // Lets the same file be picked again.
      .then(function () { e.target.value = ''; });
  }

  function onResumeRemove() {
    JFA.removeResume().then(function () {
      showResume(null);
      resumeStatus('Resume removed.');
    });
  }

  function onResumeAutofill() {
    var btn = $('#resume-autofill');
    btn.disabled = true;
    resumeStatus('Resume saved. Filling in your profile…');
    return chrome.runtime
      .sendMessage({ type: 'parseResume', text: resume.text, settings: collectSettings() })
      .then(function (res) {
        if (!res || !res.ok) throw new Error((res && res.error) || 'No reply.');
        populateProfile(JFA.overlayResume(collectProfile(), res.fields));
        recompute();
        resumeStatus('Filled in from your resume. Review the fields below, then Save.');
      })
      .catch(function (err) { resumeStatus('Resume saved, but could not autofill. ' + err.message, true); })
      .then(function () { btn.disabled = false; });
  }

  function onTest() {
    var out = $('#test-status');
    out.textContent = 'Testing…';
    var settings = collectSettings();
    chrome.runtime
      .sendMessage({ type: 'testConnection', settings: settings })
      .then(function (res) {
        if (res && res.ok) {
          out.textContent = '✓ Connected.';
          out.style.color = 'var(--ok)';
        } else {
          out.textContent = '✗ ' + ((res && res.error) || 'No response from background worker.');
          out.style.color = 'var(--err)';
        }
      })
      .catch(function (err) {
        out.textContent = '✗ ' + (err && err.message ? err.message : String(err));
        out.style.color = 'var(--err)';
      });
  }

  // -------------------------------------------------------------------------
  // Init
  // -------------------------------------------------------------------------

  function init() {
    buildForm();
    $('#syncEnabled').addEventListener('change', function (e) {
      $('#sync-fields').hidden = !e.target.checked;
      // Takes effect at once, so the resume field and profile lock follow it.
      onSyncNow();
    });
    $('#resume-file').addEventListener('change', onResumeFile);
    $('#resume-autofill').addEventListener('click', onResumeAutofill);
    $('#resume-remove').addEventListener('click', onResumeRemove);
    JFA.loadResume().then(showResume);
    $('#sync-now').addEventListener('click', onSyncNow);
    $('#sync-use-web').addEventListener('click', function () { onSyncResolve('web'); });
    $('#sync-use-extension').addEventListener('click', function () { onSyncResolve('extension'); });

    JFA.sync.getConfig().then(function (config) {
      populateSyncConfig(config);
      return runSync();
    }).then(reloadForm);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
