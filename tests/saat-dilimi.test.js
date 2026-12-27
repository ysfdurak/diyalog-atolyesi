// Kurumun saat dilimi (DIYALOG_SAAT_DILIMI, 27 Aralık 2026): günlük sınır kurumun gece yarısında yenilenir.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { istanbulGunu } from '../server/app.js';
import { loadConfig } from '../server/config.js';
import { saatDilimiKur } from '../server/saat-dilimi.js';

test('gün kurumun saatindedir; tanınmayan ad hatadır', () => {
  const an = Date.parse('2027-01-01T04:30:00Z');
  assert.equal(istanbulGunu(an), '2027-01-01');
  try {
    assert.match(loadConfig({ DIYALOG_SAAT_DILIMI: 'Londra' }).errors.join(), /DIYALOG_SAAT_DILIMI tanınmadı: Londra/);
    loadConfig({ DIYALOG_SAAT_DILIMI: 'America/New_York' });
    assert.equal(istanbulGunu(an), '2026-12-31');
  } finally { saatDilimiKur(''); }
});
