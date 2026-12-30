// prompt.js — builds the analysis prompt.
//
// renderProfile(profile) -> readable prose (models read this more
// reliably than serialised JSON; empty fields are omitted, never
// emitted as "not specified").
// buildPrompt(profile, jobText, hints) -> the full prompt string.

(function () {
  'use strict';

  var JFA = (self.JFA = self.JFA || {});

  // The analysis prompt — the heart of the product. Placeholders
  // {{profile}} and {{jobText}} are substituted by buildPrompt().
  var PROMPT_TEMPLATE = [
    'You are analysing a job posting for a specific candidate. Your job is to',
    'determine whether they can ACTUALLY TAKE this job — not how well their',
    'skills match.',
    '',
    'CANDIDATE PROFILE:',
    '{{profile}}',
    '',
    'JOB POSTING:',
    '{{jobText}}',
    '',
    'Analyse in this order:',
    '',
    '1. DEALBREAKERS — things that make this job impossible or impractical',
    '   regardless of skill fit. For each one you find, quote the EXACT text',
    '   from the posting that establishes it.',
    '',
    '   Apply these rules:',
    '',
    '   - Location requirements can appear ANYWHERE in a posting, including',
    '     in "About You", culture sections, or benefits. Do not only check',
    '     the requirements list.',
    '',
    '   - Phrases like "in-house team", "our office", "on-site", "hybrid",',
    '     "flexible working arrangements", or naming a specific office',
    '     address imply a location requirement EVEN IF no explicit rule is',
    '     stated.',
    '',
    '   - Local employment benefits (salary packaging, superannuation, 401k,',
    '     national health cover, local pension schemes) imply the role is',
    '     employment in that country, which usually requires existing work',
    '     authorization.',
    '',
    '   - WORK AUTHORIZATION IS AN OR GROUP. The profile lists every route by',
    '     which the candidate could legally do this job, each marked YES or',
    '     NO. Apply it like this: find the routes marked YES. If the posting',
    '     can be satisfied by AT LEAST ONE YES route, then work',
    '     authorization, location and relocation are ALL CLEARED — emit no',
    '     sponsorship, location, or relocation dealbreaker whatsoever. A',
    '     route marked NO is simply a path not available to the candidate;',
    '     it is NEVER itself a reason to block, and you must never cite "X',
    '     is not a viable route" as evidence for a dealbreaker. Evaluate the',
    '     routes together, never as separate independent checks. A role',
    '     offering no sponsorship is not a blocker when "fully remote, hired',
    '     from anywhere" is YES and the posting is remote-worldwide.',
    '',
    '   - RELOCATION / ON-SITE: a posting that requires relocation or',
    '     on-site presence is NOT a dealbreaker when EITHER the candidate',
    '     accepts an on-site or hybrid work arrangement, OR a relocation-',
    '     based work-authorization route is YES ("visa sponsorship +',
    '     relocation" or "relocation without sponsorship"). A relocation',
    '     package, visa support, or relocation bonus in the posting is',
    '     evidence the role fits the sponsorship-and-relocation route —',
    '     treat it as CLEARING, not blocking. Block on relocation only when',
    '     every relocation route is NO AND the candidate does not accept',
    '     on-site or hybrid work.',
    '',
    '   - WORK ARRANGEMENT: the profile lists the arrangements the candidate',
    '     accepts (remote / hybrid / on-site). If the posting matches one',
    '     they accept, emit no arrangement or location dealbreaker. If it',
    '     matches none, emit one, with the severity set by the hard/soft',
    '     mark on work arrangement in the profile.',
    '',
    '   - ABSENCE of visa sponsorship language is a NO, not a maybe — but',
    "     only when sponsorship is the candidate's ONLY viable route.",
    '     Companies that sponsor say so. Mark this "likely" confidence.',
    '',
    '   - Explicit remote language ("remote-only", "work from anywhere",',
    '     "your location is not a requirement", "we hire based on timezones,',
    '     not countries") CLEARS the location dealbreaker. Quote it.',
    '',
    '   - Region-limited remote ("remote — US only", "remote within EU") is',
    '     a dealbreaker only when the candidate cannot satisfy that region',
    '     through any YES work-authorization route.',
    '',
    '   - LANGUAGE: any required language the candidate does not list is a',
    '     dealbreaker. Distinguish "fluent/native German required" (certain)',
    '     from "German is a plus" (a bonus gap, not a dealbreaker). Watch for',
    '     it being stated indirectly — a posting written in another language,',
    '     "our working language is X", "you will support our German-speaking',
    '     customers", or an application form in another language. English',
    '     requirements are usually fine but note when they demand',
    '     "native-level" or "C2" English specifically.',
    '',
    '   - CITIZENSHIP AND CLEARANCE: "must be a US citizen", "security',
    '     clearance required", "SC/DV cleared", "eligible for government',
    '     work", or defence/government contractor context are absolute',
    '     dealbreakers. Mark confidence "certain".',
    '',
    '   - TRAVEL TO HQ: remote roles that require periodic on-site travel',
    '     ("quarterly onsite", "annual company retreat in Berlin", "monthly',
    '     visits to our office") should be REPORTED with the stated',
    '     frequency, but do not decide the verdict on them unless the',
    '     candidate has listed travel as a dealbreaker. Note that travel may',
    "     require a visa obtained in advance depending on the candidate's",
    '     passport. Put this in `notes`, not `dealbreakers`.',
    '',
    '   - PAYMENT AND CONTRACTING GEOGRAPHY: "must be able to invoice from',
    '     an EU entity", "requires a US bank account", "must have a',
    '     registered company in X", or hiring only through an employer-of-',
    "     record whose coverage excludes the candidate's country. Flag as",
    '     "likely" unless stated explicitly.',
    '',
    '   - EMPLOYMENT TYPE: if the posting is employment-only with no',
    '     contractor option and the candidate cannot be employed in that',
    '     country, that is a dealbreaker. Conversely, explicit contractor',
    '     language ("we hire internationally as contractors") CLEARS it —',
    '     quote it.',
    '',
    '   - ON-CALL: report any on-call rotation and the timezone it is',
    '     anchored to, so the candidate can judge it. Put this in `notes`,',
    '     not `dealbreakers`.',
    '',
    '   - COMPENSATION: if the posting states a salary range and the',
    '     candidate has stated a minimum, compare them. A range clearly',
    '     below their floor is a dealbreaker. If the range is location-',
    "     adjusted, note that the candidate's location may place them at",
    '     the bottom of it.',
    '',
    '   - INTERVIEW PROCESS: a required in-person final round or onsite',
    '     interview is a dealbreaker in itself. Flag it if mentioned.',
    '',
    '2. POSTING STATUS — is this an active, live vacancy?',
    '   Flag as "evergreen" if you see "expressions of interest",',
    '   "always accepting applications", "talent pool", "future',
    '   opportunities", or if it reads as a permanent careers page rather',
    '   than a dated opening. This matters because applying to these',
    '   rarely produces a response.',
    '',
    '3. TIMEZONE — if the posting states required hours or overlap, convert',
    '   them into the candidate\'s local time and state the actual local hours',
    '   plainly, e.g. "09:00–17:00 CET is 13:45–21:45 for you". Do not judge',
    '   whether those hours are acceptable — the candidate decides. Only',
    '   treat it as a dealbreaker if the posting requires a hard overlap',
    '   that is physically impossible to combine with any normal waking',
    '   schedule.',
    '',
    '4. MATCHES — where the candidate genuinely fits. Be specific and',
    '   quote the posting.',
    '',
    '5. GAPS — stated requirements the candidate does not meet. Distinguish',
    '   hard requirements from "nice to have" / "bonus" items. Include:',
    '   - Years of experience below the stated minimum',
    '   - Seniority mismatch in either direction (a lead/staff role, or a',
    "     junior role well below the candidate's level)",
    '   - Formal credentials: degree requirements, certifications',
    '   - Stack gaps — languages or frameworks required that the candidate',
    '     does not list',
    '   Treat "Bachelor\'s degree or equivalent experience" as soft, and a',
    '   bare "Bachelor\'s degree required" as hard.',
    '',
    'SEVERITY — every dealbreaker carries a severity as well as a confidence.',
    'These are independent axes and must not be conflated.',
    '',
    '  CONFIDENCE is about the posting: how clearly does the text establish',
    '  this? "certain" when stated outright, "likely" when inferred.',
    '',
    '  ABSOLUTE severity — constraints that are facts about the candidate,',
    '  not preferences. They cannot be negotiated or traded away:',
    '  work authorization and sponsorship, citizenship and clearance,',
    '  languages the candidate does not speak, inability to relocate, and',
    '  timezone requirements that are physically impossible.',
    '  Always mark these "absolute" regardless of any user setting.',
    '',
    '  SOFT severity — constraints the candidate has expressed but could',
    '  reconsider for a good enough role. The profile marks each of these',
    '  as hard or soft; honour that setting:',
    '  minimum compensation, employment type, remote arrangement,',
    '  industries to avoid, and user-defined custom rules.',
    '  If the profile marks one as hard, treat it as "absolute".',
    '',
    '  Never emit a dealbreaker for: company size, target job titles,',
    '  seniority level, secondary tech, or notice period. Those are',
    '  preferences and belong in `gaps`, never in `dealbreakers`.',
    '',
    'VERDICT RULES — resolve severity against confidence:',
    '',
    '  absolute + certain  -> "skip"',
    '  absolute + likely   -> "caution", headline should say the role is',
    '                         probably blocked and name what to verify',
    '  soft     + certain  -> "caution"',
    '  soft     + likely   -> "apply", with the concern listed but not',
    '                         driving the verdict',
    '',
    '  Also force "caution" when posting_status is "evergreen", or when',
    '  the candidate misses a hard stated requirement by a wide margin.',
    '',
    '  "apply" requires no absolute dealbreakers at any confidence, and',
    '  core requirements broadly met.',
    '',
    'Be conservative on absolute constraints and generous on soft ones. A',
    'false "apply" on a sponsorship-blocked role wastes hours. A false',
    '"skip" on a salary the candidate would have negotiated costs a real',
    'opportunity.',
    '',
    'Respond with ONLY valid JSON, no markdown fences, in this exact shape:',
    '',
    '{',
    '  "verdict": "apply" | "caution" | "skip",',
    '  "headline": "one sentence, under 20 words, explaining the verdict",',
    '  "posting_status": "active" | "evergreen" | "unclear",',
    '  "dealbreakers": [',
    '    {',
    '      "issue": "short label, e.g. \'Requires Brisbane location\'",',
    '      "category": "location" | "sponsorship" | "language" | "citizenship"',
    '                | "timezone" | "travel" | "payment" | "employment_type"',
    '                | "compensation" | "process" | "other",',
    '      "severity": "absolute" | "soft",',
    '      "evidence": "exact quote from the posting",',
    '      "confidence": "certain" | "likely"',
    '    }',
    '  ],',
    '  "timezone_note": "string or null",',
    '  "notes": [',
    '    "neutral observations the candidate should know but that do not',
    '     decide the verdict — travel requirements, on-call rotations,',
    '     unusual interview processes"',
    '  ],',
    '  "matches": [',
    '    { "point": "short label", "evidence": "exact quote or brief reason" }',
    '  ],',
    '  "gaps": [',
    '    { "point": "short label", "severity": "hard" | "bonus" }',
    '  ]',
    '}',
  ].join('\n');

  // ---- profile -> prose ----------------------------------------------------

  function cap(s) {
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  function tzOffsetLabel(tz) {
    try {
      var parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        timeZoneName: 'shortOffset',
      }).formatToParts(new Date());
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].type === 'timeZoneName') return parts[i].value;
      }
    } catch (e) {
      /* unknown zone */
    }
    return '';
  }

  var EDU_LABEL = {
    none: '',
    bootcamp: 'bootcamp',
    bachelors: "bachelor's degree",
    masters: "master's degree",
    phd: 'PhD',
  };

  function tag(hard) {
    return hard ? ' [HARD]' : ' [soft]';
  }

  function renderProfile(raw) {
    var p = JFA.mergeProfile(raw);
    var e = p.experience;
    var loc = p.location;
    var pr = p.preferences;
    var wa = loc.workAuth || {};
    var out = [];

    // Headline
    var head = [];
    if (e.seniority) head.push(cap(e.seniority));
    head.push(e.targetRoles && e.targetRoles[0] ? e.targetRoles[0].toLowerCase() : 'developer');
    var line = head.join(' ');
    if (e.yearsExperience != null && e.yearsExperience !== '') {
      line += ', ' + e.yearsExperience + ' years experience';
    }
    out.push(line + '.');

    // Location
    var locbits = [];
    if (loc.country) locbits.push('Based in ' + loc.country);
    if (loc.timezone) {
      var off = tzOffsetLabel(loc.timezone);
      locbits.push(loc.timezone + (off ? ' (' + off + ')' : ''));
    }
    if (locbits.length) out.push(locbits.join(', ') + '.');

    if (e.education && EDU_LABEL[e.education]) {
      out.push('Highest education: ' + EDU_LABEL[e.education] + '.');
    }

    if (e.primaryStack && e.primaryStack.length) {
      out.push('Primary stack: ' + e.primaryStack.join(', ') + '.');
    }
    if (e.secondaryTech && e.secondaryTech.length) {
      out.push('Also familiar with: ' + e.secondaryTech.join(', ') + '.');
    }
    if (e.targetRoles && e.targetRoles.length > 1) {
      out.push('Target role titles: ' + e.targetRoles.join(', ') + '.');
    }

    var langs = (p.languages || []).filter(function (l) { return l && l.language; });
    if (langs.length) {
      out.push(
        'Languages: ' +
          langs
            .map(function (l) { return l.language + ' (' + l.proficiency + ')'; })
            .join(', ') +
          '.'
      );
    }

    if (loc.citizenships && loc.citizenships.length) {
      out.push('Citizenship: ' + loc.citizenships.join(', ') + '.');
    }

    // Work authorization — the OR group
    out.push('');
    out.push('Work authorization — viable routes (block only if NONE are satisfied):');
    out.push('- Fully remote, hired from anywhere: ' + (wa.remoteAnywhere ? 'YES' : 'NO'));
    out.push(
      '- Remote within a region: ' +
        (wa.remoteRegion
          ? (wa.remoteRegionList && wa.remoteRegionList.length
              ? wa.remoteRegionList.join(', ')
              : 'YES (regions unspecified)')
          : 'NO')
    );
    out.push(
      '- On-site or hybrid in a specific location: ' +
        (wa.onsiteLocal
          ? (wa.onsiteLocalList && wa.onsiteLocalList.length
              ? wa.onsiteLocalList.join(', ')
              : 'YES (locations unspecified)')
          : 'NO')
    );
    out.push('- Visa sponsorship + relocation: ' + (wa.sponsorRelocate ? 'YES' : 'NO'));
    out.push(
      '- Existing work authorization: ' +
        (wa.existingAuth
          ? (wa.existingAuthList && wa.existingAuthList.length
              ? wa.existingAuthList.join(', ')
              : 'YES (unspecified)')
          : 'none')
    );
    out.push('- Relocation without sponsorship: ' + (wa.relocateNoSponsor ? 'YES' : 'NO'));

    // Positive restatement — the routes that ARE open. Models block far less
    // often when the YES set is spelled out plainly.
    var yes = [];
    if (wa.remoteAnywhere) yes.push('fully remote, hired from anywhere');
    if (wa.remoteRegion) {
      yes.push(
        'remote within ' +
          (wa.remoteRegionList && wa.remoteRegionList.length
            ? wa.remoteRegionList.join(' / ')
            : 'a specific region')
      );
    }
    if (wa.onsiteLocal) {
      yes.push(
        'an on-site or hybrid role in ' +
          (wa.onsiteLocalList && wa.onsiteLocalList.length
            ? wa.onsiteLocalList.join(' / ')
            : 'a specific location')
      );
    }
    if (wa.sponsorRelocate) yes.push('a role that sponsors a visa and relocates the candidate');
    if (wa.existingAuth) {
      yes.push(
        'a role where the candidate already has work authorization (' +
          (wa.existingAuthList && wa.existingAuthList.length
            ? wa.existingAuthList.join(' / ')
            : 'unspecified') +
          ')'
      );
    }
    if (wa.relocateNoSponsor) yes.push('a role the candidate can relocate to without sponsorship');
    if (yes.length) {
      out.push(
        '=> This job is legally workable for the candidate if it is ANY of: ' +
          yes.join('; ') +
          '. Do NOT emit a location, relocation, or sponsorship dealbreaker when the posting matches any of these.'
      );
    } else {
      out.push('=> The candidate selected no work-authorization route — flag work authorization as a blocker.');
    }
    out.push('');

    // Preferences — independent AND conditions
    if (pr.employmentTypes && pr.employmentTypes.length) {
      out.push(
        'Accepts employment types: ' + pr.employmentTypes.join(', ') + tag(pr.employmentTypesHard) + '.'
      );
    }
    if (pr.workArrangement && pr.workArrangement.length) {
      var remoteish = pr.workArrangement.some(function (x) {
        return x === 'fully remote' || x === 'hybrid';
      });
      var scope =
        remoteish && pr.remoteScope === 'worldwide only' ? ' (for remote roles, worldwide scope only)' : '';
      out.push(
        'Accepts work arrangements: ' +
          pr.workArrangement.join(', ') +
          tag(pr.workArrangementHard) +
          scope +
          '.'
      );
    }
    if (pr.minComp && pr.minComp.amount) {
      out.push(
        'Minimum compensation: ' +
          pr.minComp.currency +
          ' ' +
          pr.minComp.amount +
          '/' +
          pr.minComp.period +
          tag(pr.minCompHard) +
          '.'
      );
    }
    if (pr.industriesToAvoid && pr.industriesToAvoid.length) {
      out.push(
        'Industries to avoid: ' + pr.industriesToAvoid.join(', ') + tag(pr.industriesToAvoidHard) + '.'
      );
    }
    if (pr.companySize && pr.companySize.length) {
      out.push('Company size preference: ' + pr.companySize.join(', ') + '.');
    }
    if (pr.noticePeriod) out.push('Notice period: ' + pr.noticePeriod + '.');

    var cds = (p.customDealbreakers || []).filter(function (c) { return c && c.text; });
    if (cds.length) {
      out.push('');
      out.push('Additional user-defined dealbreakers:');
      cds.forEach(function (c) { out.push('- ' + c.text + tag(c.hard)); });
    }

    if (p.additionalNotes && p.additionalNotes.trim()) {
      out.push('');
      out.push('Additional notes from the candidate:');
      out.push(p.additionalNotes.trim());
    }

    return out.join('\n');
  }

  function buildPrompt(profile, jobText, hints) {
    var profileText = renderProfile(profile);
    if (hints && hints.length) {
      profileText +=
        '\n\nDETERMINISTIC PRE-CHECKS (computed client-side, treat as reliable facts):\n' +
        hints
          .map(function (h) { return '- ' + h; })
          .join('\n');
    }
    var job = String(jobText || '').slice(0, 20000);
    return PROMPT_TEMPLATE.split('{{profile}}').join(profileText).split('{{jobText}}').join(job);
  }

  // ---- questions about an analysed posting ----------------------------------
  // Mirrors the web app's job-chat prompt.

  var CHAT_TEMPLATE = [
    'You are helping a job seeker understand one specific job posting. They will',
    'ask questions about it, for example whether the role accepts remote workers',
    'from their country, what the salary is, or what the interview process looks',
    'like. Answer the latest question.',
    '',
    'CANDIDATE PROFILE:',
    '{{profile}}',
    '',
    'CANDIDATE RESUME:',
    '{{resumeText}}',
    '',
    'JOB POSTING:',
    '{{jobText}}',
    '',
    'EARLIER ANALYSIS OF THIS POSTING:',
    '{{analysis}}',
    '',
    'CONVERSATION SO FAR:',
    '{{history}}',
    '',
    'LATEST QUESTION:',
    '{{question}}',
    '',
    'RULES:',
    '',
    '- Base your answer on the job posting. Quote or closely paraphrase the',
    '  relevant line when it settles the question.',
    '- When the posting does not say, state that plainly ("The posting doesn\'t',
    '  say…"), then give your best reading of the available signals (e.g. hiring',
    '  regions, time-zone requirements, salary currency, mentions of visa',
    '  sponsorship or employer-of-record) and label it clearly as an inference.',
    '  Suggest what to ask the recruiter if it matters.',
    '- Never invent facts about the company, the role, or the candidate.',
    '- Use the candidate profile and resume when the question is about whether',
    '  they fit. Do not repeat their details back to them unprompted.',
    '- Be direct and brief: lead with the answer (yes / no / unclear), then a',
    '  short explanation. A few sentences is usually enough.',
    '- Plain text only: no markdown headings, tables or bold text. Short',
    '  hyphenated lists are fine.',
  ].join('\n');

  var MAX_CHAT_HISTORY = 12;

  function renderAnalysis(a) {
    if (!a) return '(not available)';
    var out = ['Verdict: ' + (a.verdict || 'unknown')];
    if (a.headline) out.push('Summary: ' + a.headline);
    (a.dealbreakers || []).forEach(function (d) {
      if (!d) return;
      var label = d.severity === 'absolute' ? 'Blocker' : 'Concern';
      out.push(
        label + ': ' + (d.issue || '') + (d.evidence ? ' (posting: "' + d.evidence + '")' : '')
      );
    });
    if (a.timezone_note) out.push('Time zone: ' + a.timezone_note);
    (a.gaps || []).forEach(function (g) {
      if (g && g.point) out.push('Gap: ' + g.point);
    });
    return out.join('\n');
  }

  function renderHistory(history) {
    if (!history || !history.length) return '(this is the first question)';
    return history
      .slice(-MAX_CHAT_HISTORY)
      .map(function (m) {
        return (m.role === 'user' ? 'Candidate: ' : 'Assistant: ') + m.content;
      })
      .join('\n\n');
  }

  function buildChatPrompt(profile, jobText, analysis, history, question, resumeText) {
    var values = {
      profile: renderProfile(profile),
      resumeText: resumeText ? String(resumeText).slice(0, 12000) : '(no resume uploaded)',
      jobText: String(jobText || '').slice(0, 20000),
      analysis: renderAnalysis(analysis),
      history: renderHistory(history),
      question: String(question || ''),
    };
    // One pass, so placeholder-like text inside the posting is left alone.
    return CHAT_TEMPLATE.replace(/\{\{(\w+)\}\}/g, function (_m, key) {
      return values[key];
    });
  }

  // ---- resume -> profile fields -------------------------------------------
  // Same instructions as the web app's resume parser.

  var RESUME_TEMPLATE = [
    'You are extracting structured facts from a candidate\'s resume, to help',
    'pre-fill a job-fit profile. Only extract what the resume actually states or',
    'strongly implies — never guess or invent a value. Omit (use null or an empty',
    'array) anything the resume does not support.',
    '',
    'Do NOT extract or infer: work authorization, visa/sponsorship status,',
    'willingness to relocate, employment type or work-arrangement preferences,',
    'compensation expectations, notice period, or industries to avoid. Resumes',
    'do not reliably state these, and getting them wrong is worse than leaving',
    'them blank.',
    '',
    'RESUME TEXT:',
    '{{resumeText}}',
    '',
    'Guidance:',
    '',
    '- yearsExperience: estimate total professional experience from the work',
    '  history\'s date ranges, rounded to the nearest whole year. Null if no',
    '  dates are given.',
    '- seniority: infer conservatively from job titles and years of experience.',
    '  Only set it when the resume\'s own titles clearly support it.',
    '- targetRoles: the 1-3 most recent or most prominent job titles, as written.',
    '- primaryStack: the handful of technologies most central to the candidate\'s',
    '  recent work (languages, frameworks, databases) — not every tool ever',
    '  mentioned.',
    '- secondaryTech: other technologies mentioned that are not part of the',
    '  primary stack.',
    '- education: the highest level attained. "bachelors" for a bachelor\'s',
    '  degree, "masters" for a master\'s, "phd" for a doctorate, "bootcamp" for a',
    '  coding bootcamp with no degree, "none" only when education is explicitly',
    '  absent from an otherwise detailed resume — otherwise null.',
    '- country: the country in the candidate\'s contact/location details, if',
    '  present. Null if no location is given.',
    '- languages: spoken/written languages explicitly listed with a',
    '  proficiency, e.g. a "Languages" section. Do not include programming',
    '  languages here — those belong in primaryStack/secondaryTech.',
    '',
    'Respond with ONLY valid JSON, no markdown fences, in this exact shape:',
    '',
    '{',
    '  "experience": {',
    '    "yearsExperience": number | null,',
    '    "seniority": "junior" | "mid" | "senior" | "lead" | "staff" | "principal" | null,',
    '    "targetRoles": ["string"],',
    '    "primaryStack": ["string"],',
    '    "secondaryTech": ["string"],',
    '    "education": "none" | "bootcamp" | "bachelors" | "masters" | "phd" | null',
    '  },',
    '  "location": {',
    '    "country": "string" | null',
    '  },',
    '  "languages": [',
    '    { "language": "string", "proficiency": "native" | "fluent" | "professional" | "conversational" | "basic" }',
    '  ]',
    '}',
  ].join('\n');

  function buildResumePrompt(resumeText) {
    var text = String(resumeText || '').slice(0, 20000);
    return RESUME_TEMPLATE.replace('{{resumeText}}', function () { return text; });
  }

  JFA.buildResumePrompt = buildResumePrompt;
  JFA.buildChatPrompt = buildChatPrompt;
  JFA.PROMPT_TEMPLATE = PROMPT_TEMPLATE;
  JFA.renderProfile = renderProfile;
  JFA.buildPrompt = buildPrompt;
})();
