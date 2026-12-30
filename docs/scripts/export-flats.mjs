#!/usr/bin/env node
// Writes src/data/flats.json, the data behind /flats/.
// Usage: node scripts/export-flats.mjs <tracker.json>
//
// This repo is public, so only the fields named below are copied. Anything else
// in the input is dropped; add a field here only if it is fine for anyone to read.
import fs from 'node:fs';

const input = process.argv[2];
if (!input) {
  console.error('Usage: node scripts/export-flats.mjs <tracker.json>');
  process.exit(2);
}
const src = JSON.parse(fs.readFileSync(input, 'utf8'));
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const date = (v) => (DATE.test(v ?? '') ? v : null);

const flats = src.flats
  .filter((f) => f.status !== 'rejected' && /^https:\/\//.test(f.url ?? ''))
  .map((f) => ({
    name: f.name,
    area: f.area,
    url: f.url,
    listed: f.status !== 'gone',
    rent: num(f.rent),
    councilTax: num(f.councilTax),
    utilities: num(f.utilities),
    beds: num(f.beds),
    sqft: num(f.sqft),
    bathtub: f.bathtub === 1,
    outdoor: f.terrace === 1 ? 'Terrace' : f.balcony === 1 ? 'Balcony' : null,
    commute: f.publicCommute ?? null,
    available: date(f.availableDate),
    lastChecked: date(f.lastChecked),
  }))
  .sort((a, b) => a.name.localeCompare(b.name, 'en'));

const changes = (src.changes ?? [])
  .filter((c) => date(c.date) && c.publicItems?.length)
  .map((c) => ({ date: c.date, items: c.publicItems }));

const out = new URL('../src/data/flats.json', import.meta.url);
fs.writeFileSync(out, JSON.stringify({ updated: date(src.updated), changes, flats }, null, 2) + '\n');
console.log(`✓ ${flats.length} flats, ${changes.length} change entries`);
