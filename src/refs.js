/* Bible reference parsing. Shared by the server and the browser (global BBRefs). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BBRefs = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Parse "1 Corinthians 6:18-20" → { book, chapter, start, end } */
  function parseRef(ref) {
    const m = /^(.+?)\s+(\d+):(\d+)(?:-(\d+))?$/.exec(String(ref).trim());
    if (!m) throw new Error(`Unparseable reference: ${ref}`);
    const start = +m[3];
    return { book: m[1], chapter: +m[2], start, end: m[4] ? +m[4] : start };
  }

  /** True when two references share at least one verse. */
  function overlaps(a, b) {
    return a.book === b.book && a.chapter === b.chapter && a.start <= b.end && b.start <= a.end;
  }

  return { parseRef, overlaps };
});
