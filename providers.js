// providers.js — per-provider request/response adapters.
//
// Each adapter: { id, label, buildRequest(prompt, cfg) -> {url, headers, body},
//                 parseResponse(json) -> string }
// cfg = { apiKey, model, baseUrl, json }.  json === false means "this is a
// throwaway probe, don't force structured output".
//
// background.js picks an adapter by the stored provider id and knows
// nothing else about any provider.
//
// Milestone 3: Anthropic only. Gemini + OpenAI-compatible get added once
// this one works end to end.

(function () {
  'use strict';

  var JFA = (self.JFA = self.JFA || {});

  // ---- Anthropic --------------------------------------------------------------

  var anthropic = {
    id: 'anthropic',
    label: 'Anthropic',

    buildRequest: function (prompt, cfg) {
      cfg = cfg || {};
      var messages = [{ role: 'user', content: prompt }];
      // Prefill the assistant turn with "{" to force straight into JSON.
      if (cfg.json !== false) messages.push({ role: 'assistant', content: '{' });

      return {
        url: 'https://api.anthropic.com/v1/messages',
        headers: {
          'content-type': 'application/json',
          'x-api-key': cfg.apiKey || '',
          'anthropic-version': '2023-06-01',
          // Mandatory for browser-context calls, or the request is rejected
          // with an error that does not obviously say why.
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: {
          model: cfg.model,
          max_tokens: 2000,
          messages: messages,
        },
      };
    },

    parseResponse: function (json) {
      if (!json || !Array.isArray(json.content)) return '';
      return json.content
        .map(function (block) {
          return block && typeof block.text === 'string' ? block.text : '';
        })
        .join('');
    },
  };

  // ---- Google Gemini -------------------------------------------------------

  var gemini = {
    id: 'gemini',
    label: 'Google Gemini',

    buildRequest: function (prompt, cfg) {
      cfg = cfg || {};
      var model = cfg.model || 'gemini-flash-latest';
      var body = { contents: [{ parts: [{ text: prompt }] }] };
      if (cfg.json !== false) {
        body.generationConfig = { responseMimeType: 'application/json' };
      }
      return {
        url:
          'https://generativelanguage.googleapis.com/v1beta/models/' +
          encodeURIComponent(model) +
          ':generateContent',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': cfg.apiKey || '',
        },
        body: body,
      };
    },

    parseResponse: function (json) {
      if (!json || !Array.isArray(json.candidates)) return '';
      var text = '';
      json.candidates.forEach(function (c) {
        var parts = c && c.content && c.content.parts;
        if (Array.isArray(parts)) {
          parts.forEach(function (p) {
            if (p && typeof p.text === 'string') text += p.text;
          });
        }
      });
      return text;
    },
  };

  // ---- OpenAI-compatible --------------------------------------------------
  // One adapter for OpenAI, OpenRouter, Groq, DeepSeek, Together, Mistral,
  // xAI, Ollama, LM Studio — they all mirror OpenAI's shape. Only baseUrl
  // changes.

  var openaiCompatible = {
    id: 'openai-compatible',
    label: 'OpenAI-compatible',

    buildRequest: function (prompt, cfg) {
      cfg = cfg || {};
      var base = (cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
      var body = {
        model: cfg.model,
        max_tokens: 2000,
        messages: [{ role: 'user', content: prompt }],
      };
      if (cfg.json !== false) body.response_format = { type: 'json_object' };
      return {
        url: base + '/chat/completions',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer ' + (cfg.apiKey || ''),
        },
        body: body,
      };
    },

    parseResponse: function (json) {
      var choice = json && Array.isArray(json.choices) && json.choices[0];
      if (choice && choice.message && typeof choice.message.content === 'string') {
        return choice.message.content;
      }
      // Some servers stream-shape even non-stream replies.
      if (choice && choice.text) return choice.text;
      return '';
    },
  };

  JFA.providers = {
    anthropic: anthropic,
    gemini: gemini,
    'openai-compatible': openaiCompatible,
  };

  // ---- shared: recover a JSON object from model output -----------------------
  // Handles: clean JSON, ```json fences, leading prose, and the Anthropic
  // prefill case where the response text starts after the opening "{".
  // Returns { ok: true, value } or { ok: false, error }.

  JFA.parseModelJson = function (text) {
    if (text == null || text === '') return { ok: false, error: 'empty response' };

    var s = String(text).trim();
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();

    var open = s.indexOf('{');
    var close = s.lastIndexOf('}');

    var candidates = [s];
    if (s.charAt(0) !== '{') candidates.push('{' + s);
    if (open !== -1 && close !== -1 && close > open) candidates.push(s.slice(open, close + 1));
    if (s.charAt(0) !== '{' && close !== -1) candidates.push('{' + s.slice(0, close + 1));

    for (var i = 0; i < candidates.length; i++) {
      try {
        return { ok: true, value: JSON.parse(candidates[i]) };
      } catch (e) {
        /* try the next candidate */
      }
    }
    return { ok: false, error: 'could not parse JSON from model output' };
  };
})();
