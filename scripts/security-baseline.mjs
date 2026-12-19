import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const roots = ['src', 'public', 'dist', 'android/app/src/main/assets/public'].filter(path => { try { return statSync(path).isDirectory(); } catch { return false; } });
const files = [];
function walk(path) {
  for (const name of readdirSync(path)) {
    const full = join(path, name);
    if (statSync(full).isDirectory()) walk(full);
    else if (/\.(html?|m?js|tsx?|json|css)$/i.test(name)) files.push(full);
  }
}
for (const root of roots) walk(root);

const secretPatterns = [
  { label: 'Supabase service-role or secret key marker', pattern: /\bservice_role\b|\bsb_secret_[A-Za-z0-9_-]{12,}/i },
  { label: 'Private key material', pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ }
];
let failed = false;
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  for (const rule of secretPatterns) {
    if (rule.pattern.test(source)) {
      console.error(`SECURITY ERROR: ${rule.label} found in client file ${file}`);
      failed = true;
    }
  }
}

// Guard against adding new credential exposure while legacy PIN migration is pending.
let diff = '';
try {
  diff = execFileSync('git', ['diff', '--unified=0', 'origin/main...HEAD', '--', 'src', 'public'], { encoding: 'utf8' });
} catch {
  console.error('SECURITY ERROR: Could not compare against origin/main; refusing to skip the changed-line PIN guard.');
  failed = true;
}
const addedLines = diff.split('\n').filter(line => line.startsWith('+') && !line.startsWith('+++'));
const pinExposure = /pin_code|currentUser\.pin_code|localStorage\.setItem\(['"]ks_user|PIN \$\{[^}]*pin_code/i;
const violations = addedLines.filter(line => pinExposure.test(line));
if (violations.length) {
  console.error('SECURITY ERROR: New client-side PIN exposure pattern added in this branch:');
  for (const line of violations) console.error(line.slice(0, 300));
  failed = true;
}

// Existing PIN handling in public/app.js is a known migration blocker, not a passed security control.
const legacy = readFileSync('public/app.js', 'utf8');
const legacyMarkers = ['.eq(\'pin_code\', pin)', 'localStorage.setItem(\'ks_user\'', 'currentUser.pin_code', 'PIN ${e.pin_code}'];
const present = legacyMarkers.filter(marker => legacy.includes(marker));
if (present.length) {
  console.warn(`SECURITY DEBT: ${present.length} known legacy PIN exposure patterns remain in public/app.js. Do not enable RLS or deploy Auth changes until these are removed and tested.`);
} else {
  console.log('No known legacy PIN exposure markers found in public/app.js.');
}

if (failed) process.exit(1);
console.log(`Client security baseline passed for secret-key/private-key markers and newly added PIN exposure patterns. Scanned ${files.length} client files.`);
