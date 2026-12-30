// resume.js — turns an uploaded resume file (PDF or TXT) into plain text.
// Used by the options page only. The file itself is never stored or sent
// anywhere; only the extracted text is kept.

(function () {
  'use strict';

  var JFA = (self.JFA = self.JFA || {});

  var MAX_FILE_BYTES = 5 * 1024 * 1024;

  function readPdf(file) {
    var base = 'vendor/pdfjs/';
    return Promise.all([import(chrome.runtime.getURL(base + 'pdf.mjs')), file.arrayBuffer()])
      .then(function (parts) {
        var pdfjs = parts[0];
        pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL(base + 'pdf.worker.mjs');
        var task = pdfjs.getDocument({ data: new Uint8Array(parts[1]) });

        return task.promise
          .then(function (doc) {
            var pages = [];
            for (var n = 1; n <= doc.numPages; n++) {
              pages.push(
                doc.getPage(n)
                  .then(function (page) { return page.getTextContent(); })
                  .then(function (content) {
                    return content.items
                      .map(function (item) { return (item.str || '') + (item.hasEOL ? '\n' : ''); })
                      .join('');
                  })
              );
            }
            return Promise.all(pages);
          })
          .then(function (pages) { return pages.join('\n'); })
          .finally(function () { return task.destroy(); });
      })
      .catch(function (err) {
        throw new Error('Could not read that PDF: ' + (err && err.message ? err.message : err));
      });
  }

  // Resolves to the resume's text; rejects with a message fit to show.
  function readResume(file) {
    var isPdf = /\.pdf$/i.test(file.name);
    if (!isPdf && !/\.txt$/i.test(file.name)) {
      return Promise.reject(new Error('Upload a PDF or plain text (.txt) file.'));
    }
    if (file.size > MAX_FILE_BYTES) {
      return Promise.reject(new Error('That file is too large (max 5 MB).'));
    }

    return (isPdf ? readPdf(file) : file.text()).then(function (text) {
      var clean = String(text).replace(/[ \t]+/g, ' ').trim();
      if (!clean) {
        throw new Error('No text found in that file. A scanned or image-only PDF cannot be read.');
      }
      return clean;
    });
  }

  JFA.readResume = readResume;
})();
