'use strict';
const fs = require('fs');
const path = require('path');

const SETS_DIR = path.join(__dirname, '..', 'data', 'sets');

/** Parse "1 Corinthians 6:18-20" → { book, chapter, start, end } */
function parseRef(ref) {
  const m = /^(.+?)\s+(\d+):(\d+)(?:-(\d+))?$/.exec(ref.trim());
  if (!m) throw new Error(`Unparseable reference: ${ref}`);
  const start = +m[3];
  return { book: m[1], chapter: +m[2], start, end: m[4] ? +m[4] : start };
}

/** True when two references share at least one verse. */
function overlaps(a, b) {
  return a.book === b.book && a.chapter === b.chapter && a.start <= b.end && b.start <= a.end;
}

function loadSet(file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const verses = [];
  for (const g of raw.groups) {
    for (const v of g.verses) {
      verses.push({ ...v, group: g.id, parsed: parseRef(v.ref) });
    }
  }
  return { ...raw, verses };
}

let cache = null;
function loadAllSets() {
  if (cache) return cache;
  cache = new Map();
  for (const f of fs.readdirSync(SETS_DIR).filter((f) => f.endsWith('.json')).sort()) {
    const set = loadSet(path.join(SETS_DIR, f));
    cache.set(set.id, set);
  }
  return cache;
}

function getSet(id) {
  return loadAllSets().get(id);
}

/** Public summary for the host's set picker. */
function listSets() {
  return [...loadAllSets().values()].map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description || '',
    translation: s.translation,
    copyright: s.copyright || '',
    groups: s.groups.map((g) => ({ id: g.id, name: g.name, label: g.label || '', count: g.verses.length })),
  }));
}

module.exports = { parseRef, overlaps, loadSet, loadAllSets, getSet, listSets };
