import { readFileSync } from 'node:fs';

const migrationPath = 'supabase/migrations/20261219000000_auth_identity_foundation.sql';
const sql = readFileSync(migrationPath, 'utf8');
const normalized = sql.toLowerCase();

const required = [
  'create schema if not exists private',
  'private.employee_auth_map',
  'private.employee_credentials',
  'private.employee_access_roles',
  'private.auth_login_rate_limits',
  'alter table private.employee_auth_map enable row level security',
  'alter table private.employee_credentials enable row level security',
  'alter table private.employee_access_roles enable row level security',
  'alter table private.auth_login_rate_limits enable row level security',
  'revoke all on all tables in schema private from public, anon, authenticated',
  'grant usage on schema private to service_role',
  'begin;',
  'commit;'
];

const missing = required.filter(fragment => !normalized.includes(fragment));
if (missing.length) {
  console.error('AUTH MIGRATION CHECK FAILED: missing required SQL fragments:');
  for (const fragment of missing) console.error(` - ${fragment}`);
  process.exit(1);
}

const forbidden = [
  { label: 'destructive SQL operation', pattern: /\\b(drop\\s+(table|schema|column|policy)|truncate\\s+|delete\\s+from)\\b/i },
  { label: 'modification of existing operational tables', pattern: /\\b(alter\\s+table|update|insert\\s+into|delete\\s+from)\\s+public\\.(employees|attendance_logs|locations|holidays)\\b/i },
  { label: 'Storage policy or bucket mutation', pattern: /\\b(storage\\.objects|storage\\.buckets)\\b/i },
  { label: 'Auth user creation or mutation', pattern: /\\b(insert\\s+into|update|delete\\s+from)\\s+auth\\.users\\b/i }
];

for (const rule of forbidden) {
  if (rule.pattern.test(sql)) {
    console.error(`AUTH MIGRATION CHECK FAILED: ${rule.label} detected.`);
    process.exit(1);
  }
}

if (!/do not execute against the live\/only supabase project/i.test(sql)) {
  console.error('AUTH MIGRATION CHECK FAILED: missing live-project safety warning.');
  process.exit(1);
}

console.log('Auth migration static checks passed. This validates file shape only; it does not validate SQL against Supabase and does not authorize deployment.');
