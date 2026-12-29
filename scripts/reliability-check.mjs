import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../public/app.js', import.meta.url), 'utf8');
const html = await readFile(new URL('../src/index.html', import.meta.url), 'utf8');
const loader = await readFile(new URL('../src/native-loader.js', import.meta.url), 'utf8');
const serviceWorker = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');

const adminStart = source.indexOf('async function loadAdminDashboard() {');
const adminEnd = source.indexOf('\n  const today = getISTDateString();', adminStart);
assert.ok(adminStart >= 0 && adminEnd > adminStart, 'Admin dashboard function must exist');
assert.doesNotMatch(source.slice(adminStart, adminEnd), /autoCleanOld(Selfies|AttendanceLogs)/, 'Dashboard must not automatically delete company records');

const enqueueStart = source.indexOf('async function enqueueOfflinePunch(item) {');
const syncStart = source.indexOf('\nlet offlineQueueSyncInProgress', enqueueStart);
assert.ok(enqueueStart >= 0 && syncStart > enqueueStart, 'Offline queue writer must exist');
assert.doesNotMatch(source.slice(enqueueStart, syncStart), /queue\.shift\(/, 'Queue overflow must never discard an older offline punch');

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

assert.match(html, /type="module" src="\.\/native-loader\.js"/, 'HTML must initialize the bundled Capacitor bridge before app.js');
assert.doesNotMatch(html, /https:\/\/(cdn\.jsdelivr\.net|cdn\.tailwindcss\.com|unpkg\.com|cdnjs\.cloudflare\.com)/, 'Core app runtime must not depend on external CDNs');
assert.match(loader, /Capacitor\.isNativePlatform\(\)/, 'Native file bridge must only activate inside the Android app');
assert.match(source, /await saveAttendanceWorkbook\(wb,/, 'Excel reports must use the native-aware save helper');
assert.match(source, /pdfWorker\.outputPdf\('blob'\)/, 'PDF reports must be saved through the native bridge on Android');
assert.match(source, /await saveAttendanceBlob\(/, 'CSV reports must use the native-aware save helper');
assert.match(serviceWorker, /ks-electro-attendance-v8/, 'Service-worker cache must be refreshed for the new runtime');

console.log('Reliability regression checks passed.');
