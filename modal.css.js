// modal.css.js — styles as a JS template string, injected into the
// modal's shadow root so host-page CSS cannot reach them.

(function () {
  'use strict';
  var JFA = (self.JFA = self.JFA || {});

  JFA.MODAL_CSS = [
    ':host { all: initial; }',
    '* { box-sizing: border-box; }',

    '.jfa-backdrop {',
    '  position: fixed; inset: 0; z-index: 2147483647;',
    '  background: rgba(15,18,20,.55);',
    '  display: flex; align-items: flex-start; justify-content: center;',
    '  padding: 6vh 16px 16px;',
    '  font: 14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;',
    '  color: #1c2024;',
    '}',
    '.jfa-card {',
    '  background: #fff; width: 520px; max-width: 100%;',
    '  max-height: 86vh; overflow-y: auto;',
    '  border-radius: 14px; box-shadow: 0 20px 60px rgba(0,0,0,.35);',
    '  position: relative;',
    '}',
    '.jfa-x {',
    '  position: absolute; top: 10px; right: 12px;',
    '  border: 0; background: transparent; font-size: 22px; line-height: 1;',
    '  color: #fff; cursor: pointer; opacity: .9; padding: 4px;',
    '}',
    '.jfa-x:hover { opacity: 1; }',

    '.jfa-loading { padding: 48px 24px; text-align: center; color: #6b7280; }',
    '.jfa-spinner {',
    '  width: 28px; height: 28px; margin: 0 auto 14px;',
    '  border: 3px solid #e5e7eb; border-top-color: #2563eb; border-radius: 50%;',
    '  animation: jfa-spin .8s linear infinite;',
    '}',
    '@keyframes jfa-spin { to { transform: rotate(360deg); } }',

    '.jfa-banner { padding: 22px 22px 18px; color: #fff; }',
    '.jfa-banner--apply   { background: #15803d; }',
    '.jfa-banner--caution { background: #b45309; }',
    '.jfa-banner--skip    { background: #b91c1c; }',
    '.jfa-verdict { font-size: 24px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; }',
    '.jfa-headline { margin-top: 6px; font-size: 14px; font-weight: 500; opacity: .95; }',

    '.jfa-evergreen {',
    '  background: #fef3c7; color: #92400e; padding: 10px 22px; font-size: 13px;',
    '  border-bottom: 1px solid #fde68a;',
    '}',

    '.jfa-sec { padding: 16px 22px 4px; }',
    '.jfa-sec h3 { margin: 0 0 10px; font-size: 12px; text-transform: uppercase; letter-spacing: .05em; color: #6b7280; }',

    '.jfa-db { border: 1px solid #e5e7eb; border-radius: 10px; padding: 10px 12px; margin-bottom: 10px; }',
    '.jfa-db--certain { border-left: 4px solid #b91c1c; }',
    '.jfa-db--likely  { border-left: 4px dashed #f59e0b; background: #fffdf7; }',
    '.jfa-db-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }',
    '.jfa-chip {',
    '  font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em;',
    '  background: #eef2f7; color: #374151; padding: 2px 7px; border-radius: 999px;',
    '}',
    '.jfa-db-issue { font-weight: 600; font-size: 13.5px; }',
    '.jfa-tag {',
    '  font-size: 10px; font-weight: 700; text-transform: uppercase;',
    '  color: #b45309; border: 1px solid #f59e0b; border-radius: 999px; padding: 1px 6px;',
    '}',
    '.jfa-db blockquote {',
    '  margin: 8px 0 0; padding: 6px 10px; border-left: 3px solid #d1d5db;',
    '  background: #f9fafb; color: #4b5563; font-size: 12.5px; font-style: italic;',
    '  white-space: pre-wrap;',
    '}',

    '.jfa-sec--concerns .jfa-db { border-left-color: #d1d5db; background: #fff; }',
    '.jfa-sec--concerns .jfa-db--certain { border-left-color: #9ca3af; }',
    '.jfa-sec--concerns .jfa-db--likely { border-left-style: dashed; border-left-color: #d1d5db; }',

    '.jfa-tz {',
    '  margin: 14px 22px 0; padding: 10px 12px; border-radius: 10px;',
    '  background: #eff6ff; color: #1e40af; font-size: 13px;',
    '}',

    '.jfa-notes { margin: 12px 22px 0; padding-left: 20px; color: #4b5563; font-size: 13px; }',
    '.jfa-notes li { margin: 3px 0; }',

    '.jfa-more { margin: 14px 22px 0; }',
    '.jfa-more details { border: 1px solid #e5e7eb; border-radius: 10px; }',
    '.jfa-more summary { cursor: pointer; padding: 8px 12px; font-weight: 600; font-size: 13px; }',
    '.jfa-more ul { margin: 0; padding: 4px 12px 12px 28px; font-size: 13px; color: #374151; }',
    '.jfa-more li { margin: 4px 0; }',
    '.jfa-gap-hard { color: #b91c1c; font-weight: 600; }',

    '.jfa-cachednote { margin: 16px 22px 0; font-size: 12px; color: #9ca3af; }',

    '.jfa-footer {',
    '  display: flex; justify-content: space-between; align-items: center;',
    '  padding: 16px 22px 20px; margin-top: 8px;',
    '}',
    '.jfa-reanalyse { color: #2563eb; font-size: 13px; text-decoration: none; cursor: pointer; }',
    '.jfa-reanalyse:hover { text-decoration: underline; }',
    '.jfa-close-btn {',
    '  border: 1px solid #d1d5db; background: #fff; border-radius: 8px;',
    '  padding: 7px 16px; font: inherit; font-weight: 600; cursor: pointer;',
    '}',

    '.jfa-error { padding: 22px; }',
    '.jfa-error h3 { margin: 0 0 8px; color: #b91c1c; }',
    '.jfa-error pre {',
    '  margin-top: 12px; padding: 10px; background: #f9fafb; border: 1px solid #e5e7eb;',
    '  border-radius: 8px; font-size: 12px; white-space: pre-wrap; max-height: 300px; overflow: auto;',
    '}',
  ].join('\n');
})();
