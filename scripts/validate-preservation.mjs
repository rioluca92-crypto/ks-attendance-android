import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const loader = readFileSync(new URL('../src/native-loader.js', import.meta.url), 'utf8');

const checks = [
  ['IST timezone preserved', app.includes("const IST_TZ = 'Asia/Kolkata'")],
  ['Offline queue key preserved', app.includes("const OFFLINE_QUEUE_KEY = 'ks_offline_punch_queue'")],
  ['Offline queue limit preserved', app.includes('const MAX_OFFLINE_QUEUE_ITEMS = 15')],
  ['200m geofence fallback used consistently', app.includes('radius_meters || 200') && !app.includes('radius_meters || 150')],
  ['GPS distance verification retained', app.includes('function haversineMeters(') && app.includes('function validatePunchGeofence(')],
  ['Automatic clock-out retained', app.includes('async function runAutoClockOutCheck(')],
  ['Offline queue sync retained', app.includes('async function syncOfflineQueue(')],
  ['Employee workspace panels exist', ['uiEmpClockPanel', 'uiEmpMenuPanel', 'uiEmpProfilePanel'].every(id => html.includes('id="' + id + '"'))],
  ['Supervisor workspace panels exist', ['uiSupLandingSec', 'uiSupMenuSec', 'uiSupProfileSec'].every(id => html.includes('id="' + id + '"'))],
  ['Admin workspace panels exist', ['uiAdminLogsPanel', 'uiAdminSitesPanel', 'uiAdminStaffPanel', 'uiAdminHolidaysPanel'].every(id => html.includes('id="' + id + '"'))],
  ['Supervisor crew overview exists', ['uiSupCrewCount', 'uiSupActiveCount', 'uiSupCompleteCount', 'uiSupMissingCount'].every(id => html.includes('id="' + id + '"'))],
  ['Admin export feedback exists', html.includes('id="uiAdminExportToast"')],
  ['Staff PIN is not displayed in directory', !app.includes('PIN ${e.pin_code}')],
  ['Native XLSX/PDF save bridge retained', loader.includes('ksNativeSaveBase64') && loader.includes('ksNativeSaveBlob')]
];

let failures = 0;
for (const [label, passed] of checks) {
  process.stdout.write((passed ? 'PASS' : 'FAIL') + '  ' + label + '\n');
  if (!passed) failures += 1;
}
if (failures) {
  process.stderr.write('\n' + failures + ' preservation check(s) failed.\n');
  process.exitCode = 1;
} else {
  process.stdout.write('\nAll ' + checks.length + ' preservation checks passed.\n');
}
