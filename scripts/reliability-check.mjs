import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');

const adminStart = source.indexOf('async function loadAdminDashboard() {');
const adminEnd = source.indexOf('\n  const today = getISTDateString();', adminStart);
assert.ok(adminStart >= 0 && adminEnd > adminStart, 'Admin dashboard function must exist');
const adminHeader = source.slice(adminStart, adminEnd);
assert.doesNotMatch(adminHeader, /autoCleanOld(Selfies|AttendanceLogs)/, 'Dashboard must not automatically delete company records');

const enqueueStart = source.indexOf('async function enqueueOfflinePunch(item) {');
const syncStart = source.indexOf('\nlet offlineQueueSyncInProgress', enqueueStart);
assert.ok(enqueueStart >= 0 && syncStart > enqueueStart, 'Offline queue writer must exist');
const enqueueSource = source.slice(enqueueStart, syncStart);
assert.doesNotMatch(enqueueSource, /queue\.shift\(/, 'Queue overflow must never discard an older offline punch');

const syncEnd = source.indexOf("\nwindow.addEventListener('online'", syncStart);
assert.ok(syncStart >= 0 && syncEnd > syncStart, 'Offline sync function must exist');
const syncSource = source.slice(syncStart, syncEnd);
assert.match(syncSource, /offlineQueueSyncInProgress/, 'Offline sync must prevent overlapping runs');
assert.match(syncSource, /remaining\.push/, 'Unconfirmed punches must remain queued');
assert.match(syncSource, /upsert:\s*true/, 'Selfie uploads must be retry-safe');
assert.match(syncSource, /samePunchTime/, 'Retries must recognize an already-saved punch');
assert.match(syncSource, /\.is\('clock_out', null\)/, 'Clock-out updates must guard against overwriting another clock-out');

assert.match(source, /const OFFLINE_QUEUE_KEY = 'ks_offline_punch_queue'/, 'Existing offline queue key must remain unchanged');
assert.match(source, /https:\/\/uqrzeslpnuylhtntbkrq\.supabase\.co/, 'Production Supabase project must remain unchanged');

console.log('Reliability regression checks passed.');
