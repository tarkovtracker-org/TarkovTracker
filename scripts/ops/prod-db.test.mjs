import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
const isWindows = process.platform === 'win32';
const root = process.cwd();
const script = join(root, 'scripts/ops/prod-db');
const directory = mkdtempSync(join(tmpdir(), 'prod-db-'));
const emptyEnvFile = join(directory, 'empty.env');
writeFileSync(emptyEnvFile, '');
const certificate = join(directory, 'observer.crt');
writeFileSync(certificate, 'test certificate fixture');
const migration = join(directory, 'migration.sql');
const unsafeMigration = join(directory, 'unsafe-migration.sql');
const literalMigration = join(directory, 'literal-migration.sql');
const malformedMigration = join(directory, 'malformed-migration.sql');
const fakeSupabase = join(directory, 'supabase');
const shebangPreload = join(directory, 'shebang-preload.mjs');
writeFileSync(
  migration,
  `-- comments should not affect classification\nalter table public.events add column created_at timestamptz;\ncreate index concurrently idx_events_created_at on public.events(created_at);\n`
);
writeFileSync(unsafeMigration, "DO $$ BEGIN EXECUTE format('select %s', '1'); END $$;");
writeFileSync(
  literalMigration,
  "update public.events set status = 'ready--still-literal;drop table ignored';"
);
writeFileSync(malformedMigration, "update public.events set status = 'unterminated;");
writeFileSync(
  fakeSupabase,
  `#!/usr/bin/env node
import { readFileSync } from 'node:fs';
const args = process.argv.slice(2);
const sql = args.at(-1) ?? '';
const password = process.env.PGPASSFILE ? readFileSync(process.env.PGPASSFILE, 'utf8') : '';
if (process.env.FAKE_SUPABASE_FAIL === 'true') {
  console.error(\`failure password=\${password} url=\${process.env.PROD_DB_URL}\`);
  process.exit(1);
}
let data = [{
  database: 'postgres',
  observer_role: 'pi_prod_observer',
  observer_application_name: process.env.PGAPPNAME,
  statement_stats_reset: null,
  io_stats_reset: null,
  default_transaction_read_only: 'on',
  statement_timeout: '15s',
  lock_timeout: '1s',
  is_superuser: process.env.FAKE_SUPABASE_UNSAFE === 'true',
  can_create_database: false,
  can_create_role: false,
  can_administer_roles: false,
  has_unsafe_system_role: false,
  can_replicate: false,
  can_bypass_rls: false,
  is_write_role: false,
  has_table_write: false,
  can_create_in_public: false,
  can_create_in_schema: false,
  has_sequence_write: false,
  has_function_write: false,
  has_owned_objects: false,
  has_large_object_write: false,
  has_parameter_write: false,
  can_use_migration_schema: true,
  can_read_migration_versions: true,
  can_read_migration_statements: process.env.FAKE_SUPABASE_STATEMENT_ACCESS === 'true',
  can_create_in_database: false,
  custom_config: 'secret-setting',
  arguments: args,
  password_received: password.includes('observer\\\\:secret'),
  pgpass_database_matches_username: password.includes(':pi_prod_observer:pi_prod_observer:'),
  pgpass_file_received: Boolean(process.env.PGPASSFILE),
  pgpass_path: process.env.PGPASSFILE,
  prod_db_url_received: Boolean(process.env.PROD_DB_URL),
  literal_password_received: password.includes('literal$HOME'),
}];
if (process.env.FAKE_SUPABASE_INCOMPLETE === 'true') delete data[0].lock_timeout;
if (process.env.FAKE_SUPABASE_PRIVILEGE) data[0][process.env.FAKE_SUPABASE_PRIVILEGE] = true;
if (process.env.FAKE_SUPABASE_MISSING_PRIVILEGE) delete data[0][process.env.FAKE_SUPABASE_MISSING_PRIVILEGE];
if (sql.includes('pg_catalog.pg_attribute')) {
  data = [{ column_name: 'id' }, { column_name: 'email' }];
}
if (sql.includes('as effective_observer_privileges')) {
  data = [{
    schema: 'public',
    relation: 'events',
    relation_type: 'table',
    arguments: args,
    grants: [
      { grantee: 'PUBLIC', privilege: 'SELECT', grantable: false, inherited_by_observer: true },
      { grantee: 'pi_reader', privilege: 'UPDATE', grantable: false, inherited_by_observer: true },
    ],
    effective_observer_privileges: ['select', 'update'],
    public_privileges: ['SELECT'],
    effective_core_role_privileges: {
      anon: ['select'],
      authenticated: ['select'],
      service_role: ['select', 'insert', 'update', 'delete'],
    },
    schema_usage: { observer: true, anon: true, authenticated: true, service_role: true },
    column_grants: [
      { column: 'note', grantee: 'authenticated', privilege: 'UPDATE', grantable: false },
    ],
    effective_column_privileges: { authenticated: { note: ['update'] } },
  }];
}
if (sql.includes('from supabase_migrations.schema_migrations')) {
  if (process.env.FAKE_SUPABASE_DENY_HISTORY === 'true') {
    console.error('failed to execute query: error: permission denied for schema supabase_migrations');
    process.exit(1);
  }
  data = (process.env.FAKE_SUPABASE_REMOTE_VERSIONS ?? '')
    .split(',')
    .filter(Boolean)
    .map((version) => ({ version }));
}
if (process.env.FAKE_SUPABASE_NOISE === 'true') process.stdout.write('[warn] diagnostic\\n');
process.stdout.write(JSON.stringify({ rows: data }));
`
);
chmodSync(fakeSupabase, 0o755);
// Windows cannot spawn a shebang script. Preloading this into the observer there makes its
// `execFile(fakeSupabase, args)` start `node fakeSupabase args`, as the shebang does elsewhere.
writeFileSync(
  shebangPreload,
  `import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { promisify } from 'node:util';
const execFile = promisify(childProcess.execFile);
childProcess.execFile = Object.assign(() => { throw new Error('expected promisified execFile'); }, {
  [promisify.custom]: (file, args, options) => execFile(process.execPath, [file, ...args], options),
});
syncBuiltinESMExports();
`
);
const observerNodeOptions = isWindows ? ['--import', pathToFileURL(shebangPreload).href] : [];
afterAll(() => {
  rmSync(directory, { recursive: true, force: true });
});
function testEnvironment(extraEnv = {}) {
  const inherited = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith('PROD_DB_'))
  );
  return {
    ...inherited,
    PROD_DB_ENV_FILE: emptyEnvFile,
    PROD_DB_SUPABASE_BIN: fakeSupabase,
    PROD_DB_TARGET: 'local',
    ...extraEnv,
  };
}
/**
 * The Bash wrapper only execs Node on its sibling `.mjs`, so Windows starts that target directly.
 * The observer resolves `--migration` as a URL, where a drive letter needs a leading slash.
 */
function observerCommand(executable, args) {
  if (!isWindows) return [executable, args];
  const urlPaths = args.map((arg) => (isAbsolute(arg) ? pathToFileURL(arg).pathname : arg));
  return [process.execPath, [...observerNodeOptions, `${executable}.mjs`, ...urlPaths]];
}
function run(args, extraEnv = {}, executable = script) {
  return execFileSync(...observerCommand(executable, args), {
    cwd: root,
    env: testEnvironment(extraEnv),
    encoding: 'utf8',
    stdio: 'pipe',
  });
}
function writeFixture(source) {
  const path = join(directory, `fixture-${Math.random().toString(16).slice(2)}.sql`);
  writeFileSync(path, source);
  return path;
}
describe('prod-db observer', () => {
  // Windows filesystems have no POSIX executable bit to inspect.
  it.skipIf(isWindows)('keeps the tracked wrapper executable', () => {
    expect(statSync(script).mode & 0o111).not.toBe(0);
  });
  it('returns normalized JSON for health', () => {
    const result = JSON.parse(run(['health']));
    expect(result.ok).toBe(true);
    expect(result.operation).toBe('health');
    expect(result.target).toBe('local');
    expect(result.data.rows[0]).toHaveProperty('database');
    expect(result.data.rows[0].can_use_migration_schema).toBe(true);
    expect(result.data.rows[0].can_read_migration_versions).toBe(true);
    expect(result.data.rows[0].can_read_migration_statements).toBe(false);
    expect(result.observation.observer_application_name).toBe('pi-prod-observer');
    expect(result.observation).toHaveProperty('statement_stats_reset');
    expect(result.observation).toHaveProperty('io_stats_reset');
    expect(result.data.rows[0].custom_config).toBe('[REDACTED]');
  });
  it('keeps samples bounded and excludes sensitive columns', () => {
    const result = JSON.parse(run(['sample', '--table', 'user_progress', '--limit', '20']));
    expect(result.ok).toBe(true);
    expect(result.operation).toBe('sample');
    const query = result.data.rows[0].arguments.at(-1);
    expect(query).toContain('"id"');
    expect(query).not.toContain('email');
  });
  it('checks schema CREATE privileges across system schemas too', () => {
    const result = JSON.parse(run(['health']));
    const query = result.data.rows[0].arguments.at(-1);
    const end = query.indexOf('as can_create_in_schema');
    const createCheck = query.slice(query.lastIndexOf('select', end), end);
    expect(createCheck).toContain('from pg_catalog.pg_namespace n');
    expect(createCheck).not.toContain('application_schemas');
    expect(createCheck).toContain("n.nspname !~ '^pg_(toast_)?temp_'");
  });
  it('allowlists only the aggregate owner-only cleanup view', () => {
    const result = JSON.parse(run(['owner-only-teams']));
    expect(result.ok).toBe(true);
    expect(result.operation).toBe('owner-only-teams');
    const query = result.data.rows[0].arguments.at(-1);
    expect(query).toContain('from private.owner_only_team_cleanup_status');
    expect(query).toContain('recent_receipts');
    expect(query).toContain('limit 1');
    expect(query).not.toMatch(/owner_id|user_id|join_code|progress|select \*/i);
  });
  it('rejects sensitive distributions', () => {
    expect(() => run(['distribution', '--table', 'user_progress', '--column', 'email'])).toThrow(
      'distribution is not available for column'
    );
  });
  it('rejects invalid distribution column identifiers', () => {
    expect(() =>
      run(['distribution', '--table', 'user_progress', '--column', 'user_id;drop'])
    ).toThrow('invalid column');
  });
});
describe('prod-db migration preflight', () => {
  it('builds a migration-aware preflight report without executing the migration', () => {
    const result = JSON.parse(run(['preflight', '--migration', migration]));
    expect(result.operation).toBe('preflight');
    expect(result.migration.relations).toContain('public.events');
    expect(result.migration.classification.contains_ddl).toBe(true);
    expect(result.migration.classification.contains_index_build).toBe(true);
    expect(result.migration.classification.contains_concurrent_index).toBe(true);
    expect(result.migration.classification.statement_count).toBe(2);
    expect(result.assessment).toBe('incomplete');
    expect(result.risk).toBe('unknown');
    expect(result.requires_manual_review).toBe(true);
    expect(result.notes).toContain('This report is advisory and does not execute the migration.');
    expect(readFileSync(migration, 'utf8')).toContain('alter table');
  });
  it('fails closed for dynamic SQL', () => {
    const result = JSON.parse(run(['preflight', '--migration', unsafeMigration]));
    expect(result.assessment).toBe('incomplete');
    expect(result.risk).toBe('unknown');
    expect(result.requires_manual_review).toBe(true);
    expect(result.migration.classification.has_dynamic_sql).toBe(true);
    expect(result.migration.classification.unsupported_constructs.length).toBeGreaterThan(0);
  });
  it('does not split comments or semicolons inside SQL string literals', () => {
    const result = JSON.parse(run(['preflight', '--migration', literalMigration]));
    expect(result.migration.classification.statement_count).toBe(1);
    expect(result.migration.classification.contains_data_change).toBe(true);
    expect(result.migration.classification.contains_ddl).toBe(false);
    expect(result.migration.classification.has_unclassified_statement).toBe(false);
  });
  it('fails closed for malformed SQL string literals', () => {
    const result = JSON.parse(run(['preflight', '--migration', malformedMigration]));
    expect(result.migration.classification.has_malformed_literal).toBe(true);
    expect(result.assessment).toBe('incomplete');
    expect(result.risk).toBe('unknown');
  });
  it('does not let backslash-escaped quotes in E strings hide statements', () => {
    for (const source of [
      "comment on table public.events is E'\\' '; drop table public.events; -- ';",
      "comment on table public.events is e'\\\\\\' '; drop table public.events; -- ';",
      "comment on table public.events is E'a'\n'\\' '; drop table public.events; -- ';",
      "comment on table public.events is E'a' -- note\n-- more\n  '\\' '; drop table public.events; -- ';",
    ]) {
      const result = JSON.parse(run(['preflight', '--migration', writeFixture(source)]));
      expect(result.migration.classification.statement_count).toBe(2);
      expect(result.migration.classification.contains_ddl).toBe(true);
      expect(result.assessment).toBe('incomplete');
      expect(result.requires_manual_review).toBe(true);
    }
  });
  it('masks E string escapes without changing standard string handling', () => {
    for (const source of [
      "update public.events set status = E'it\\'s; drop table ignored';",
      "update public.events set status = E'trailing\\\\';",
      "update public.events set status = 'C:\\';",
    ]) {
      const result = JSON.parse(run(['preflight', '--migration', writeFixture(source)]));
      expect(result.migration.classification.statement_count).toBe(1);
      expect(result.migration.classification.contains_ddl).toBe(false);
      expect(result.migration.classification.has_malformed_literal).toBe(false);
      expect(result.migration.classification.has_unclassified_statement).toBe(false);
    }
  });
  it('continues E strings across vertical tabs before the newline', () => {
    const source =
      "comment on table public.events is E'a'\v\n'\\' '; drop table public.events; -- ';";
    const result = JSON.parse(run(['preflight', '--migration', writeFixture(source)]));
    expect(result.migration.classification.statement_count).toBe(2);
    expect(result.migration.classification.contains_ddl).toBe(true);
  });
  it('does not start E strings or literals inside dollar-quoted values', () => {
    for (const source of [
      "comment on table public.events is $$ E'\\' $$; drop table public.events; -- ';",
      "comment on table public.events is $tag$ it's $tag$; drop table public.events;",
    ]) {
      const result = JSON.parse(run(['preflight', '--migration', writeFixture(source)]));
      expect(result.migration.classification.statement_count).toBe(2);
      expect(result.migration.classification.contains_ddl).toBe(true);
      expect(result.migration.relations).toContain('public.events');
      expect(result.migration.classification.unsupported_constructs.length).toBeGreaterThan(0);
      expect(result.assessment).toBe('incomplete');
    }
  });
  it('handles many E string continuation segments without recursion', () => {
    const segments = Array.from({ length: 20000 }, () => "'\\x'").join('\n');
    const source = `update public.events set status = E${segments};`;
    const result = JSON.parse(run(['preflight', '--migration', writeFixture(source)]));
    expect(result.migration.classification.statement_count).toBe(1);
    expect(result.migration.classification.has_malformed_literal).toBe(false);
  });
  it('scans gaps of repeated comment markers without exponential backtracking', () => {
    const markers = ' --'.repeat(50000);
    const source = `update public.events set status = E'a' --${markers};`;
    const started = performance.now();
    const result = JSON.parse(run(['preflight', '--migration', writeFixture(source)]));
    expect(performance.now() - started).toBeLessThan(1500);
    expect(result.migration.classification.statement_count).toBe(1);
    expect(result.migration.classification.contains_ddl).toBe(false);
    expect(result.migration.classification.has_malformed_literal).toBe(false);
  });
  it('continues E strings across long gaps of many comment segments', () => {
    const comments = Array.from({ length: 5000 }, (_, index) => `-- marker ${index}\n`).join('');
    const source = `comment on table public.events is E'a' ${comments}'\\' '; drop table public.events; -- ';`;
    const result = JSON.parse(run(['preflight', '--migration', writeFixture(source)]));
    expect(result.migration.classification.statement_count).toBe(2);
    expect(result.migration.classification.contains_ddl).toBe(true);
  });
  it('fails closed for an unterminated E string', () => {
    const source = "update public.events set status = E'unterminated\\';";
    const result = JSON.parse(run(['preflight', '--migration', writeFixture(source)]));
    expect(result.migration.classification.has_malformed_literal).toBe(true);
    expect(result.assessment).toBe('incomplete');
  });
  it('classifies table grants without treating UPDATE or DELETE privileges as data changes', () => {
    for (const statement of [
      'GRANT UPDATE, DELETE ON TABLE public.events TO pi_reader;',
      'REVOKE UPDATE, DELETE ON public.events FROM PUBLIC;',
    ]) {
      const result = JSON.parse(run(['preflight', '--migration', writeFixture(statement)]));
      expect(result.migration.classification.contains_data_change).toBe(false);
      expect(result.migration.relations).toEqual(['public.events']);
      expect(result.migration.classification.assessment).toBe('classified');
    }
  });
  it('keeps ACL migrations incomplete when syntax is unsupported or mixed with DML', () => {
    const unsupported = JSON.parse(
      run([
        'preflight',
        '--migration',
        writeFixture('GRANT EXECUTE ON FUNCTION public.read_event() TO PUBLIC;'),
      ])
    );
    expect(unsupported.migration.classification.assessment).toBe('incomplete');
    expect(unsupported.migration.classification.contains_data_change).toBe(false);
    const malformed = JSON.parse(
      run([
        'preflight',
        '--migration',
        writeFixture('GRANT ALL, SELECT ON public.events TO pi_reader;'),
      ])
    );
    expect(malformed.migration.classification.assessment).toBe('incomplete');
    for (const statement of [
      'GRANT SELECT ON TABLE select TO authenticated;',
      'GRANT SELECT ON public.events TO table;',
      'REVOKE SELECT ON user FROM anon;',
    ]) {
      const reserved = JSON.parse(run(['preflight', '--migration', writeFixture(statement)]));
      expect(reserved.migration.classification.assessment).toBe('incomplete');
    }
    const specialRoles = JSON.parse(
      run([
        'preflight',
        '--migration',
        writeFixture(
          'GRANT SELECT ON public.select_log, public.user$events TO current_user, public, public_reader;'
        ),
      ])
    );
    expect(specialRoles.migration.classification.assessment).toBe('classified');
    const mixedCase = JSON.parse(
      run([
        'preflight',
        '--migration',
        writeFixture('GRANT SELECT ON Public.Events, Audit_Log TO authenticated;'),
      ])
    );
    expect(mixedCase.migration.relations).toEqual(['public.audit_log', 'public.events']);
    const quotedRole = JSON.parse(
      run([
        'preflight',
        '--migration',
        writeFixture("GRANT SELECT ON public.events TO authenticated 'invalid';"),
      ])
    );
    expect(quotedRole.migration.classification.assessment).toBe('incomplete');
    const unclosedComment = JSON.parse(
      run([
        'preflight',
        '--migration',
        writeFixture('GRANT SELECT ON public.events TO authenticated /* unclosed'),
      ])
    );
    expect(unclosedComment.migration.classification.has_malformed_comment).toBe(true);
    expect(unclosedComment.migration.classification.assessment).toBe('incomplete');
    const nestedComment = JSON.parse(
      run([
        'preflight',
        '--migration',
        writeFixture('GRANT SELECT ON public.events TO authenticated /* outer /* inner */'),
      ])
    );
    expect(nestedComment.migration.classification.has_malformed_comment).toBe(true);
    expect(nestedComment.migration.classification.assessment).toBe('incomplete');
    const mixed = JSON.parse(
      run([
        'preflight',
        '--migration',
        writeFixture(
          "GRANT UPDATE ON public.events TO pi_reader; UPDATE public.events SET status = 'ready';"
        ),
      ])
    );
    expect(mixed.migration.classification.assessment).toBe('incomplete');
    expect(mixed.migration.classification.contains_data_change).toBe(true);
  });
  it('classifies the multi-table billing ACL transaction and excludes privilege words from DML', () => {
    const billingAcl = `BEGIN;
REVOKE ALL ON TABLE public.stripe_events, public.supporters, public.admin_audit_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.supporters, public.admin_audit_log TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.stripe_events, public.supporters, public.admin_audit_log TO service_role;
COMMIT;`;
    const result = JSON.parse(run(['preflight', '--migration', writeFixture(billingAcl)]));
    expect(result.migration.classification.assessment).toBe('classified');
    expect(result.migration.classification.contains_ddl).toBe(false);
    expect(result.migration.classification.contains_data_change).toBe(false);
    expect(result.migration.classification.contains_transaction_control).toBe(true);
    expect(result.migration.relations).toEqual([
      'public.admin_audit_log',
      'public.stripe_events',
      'public.supporters',
    ]);
  });
  it('reports raw ACL entries and effective table privileges from catalog evidence', () => {
    const result = JSON.parse(run(['schema']));
    const query = result.data.rows[0];
    expect(query.grants).toContainEqual(
      expect.objectContaining({
        grantee: 'PUBLIC',
        privilege: 'SELECT',
        inherited_by_observer: true,
      })
    );
    expect(query.grants).toContainEqual(
      expect.objectContaining({
        grantee: 'pi_reader',
        privilege: 'UPDATE',
        inherited_by_observer: true,
      })
    );
    expect(query.effective_observer_privileges).toEqual(['select', 'update']);
    expect(query.public_privileges).toEqual(['SELECT']);
    expect(query.effective_core_role_privileges).toEqual({
      anon: ['select'],
      authenticated: ['select'],
      service_role: ['select', 'insert', 'update', 'delete'],
    });
    const sql = query.arguments.at(-1);
    expect(sql).toContain('aclexplode');
    expect(sql).toContain('pg_has_role');
    expect(sql).toContain('has_table_privilege');
    expect(sql).toContain("has_schema_privilege(current_user, n.oid, 'usage')");
    expect(sql).toContain("has_schema_privilege(core_role.oid, n.oid, 'usage')");
    expect(query.schema_usage).toEqual({
      observer: true,
      anon: true,
      authenticated: true,
      service_role: true,
    });
    expect(query.column_grants).toEqual([
      { column: 'note', grantee: 'authenticated', privilege: 'UPDATE', grantable: false },
    ]);
    expect(query.effective_column_privileges).toEqual({ authenticated: { note: ['update'] } });
    expect(sql).toContain('aclexplode(a.attacl)');
    expect(sql).toContain(
      'has_column_privilege(checked.role_oid, c.oid, a.attnum, column_privilege)'
    );
  });
});
describe('prod-db command boundary', () => {
  it('rejects transaction-pooler connection URLs', () => {
    expect(() =>
      run(['health'], {
        PROD_DB_TARGET: 'primary',
        PROD_DB_URL: 'postgresql://pi_prod_observer:secret@example.test:6543/postgres',
      })
    ).toThrow('transaction pooler');
  });
  it('rejects credentials supplied through URL query parameters', () => {
    expect(() =>
      run(['health'], {
        PROD_DB_TARGET: 'primary',
        PROD_DB_URL:
          'postgresql://pi_prod_observer:secret@example.test:5432/postgres?password=leaked',
      })
    ).toThrow('credentials must use URL userinfo');
  });
  it('requires TLS for primary connections', () => {
    expect(() =>
      run(['health'], {
        PROD_DB_TARGET: 'primary',
        PROD_DB_URL: 'postgresql://pi_prod_observer:secret@example.test:5432/postgres',
      })
    ).toThrow('must set sslmode');
  });
  it('matches the pgpass database to the libpq default', () => {
    const result = JSON.parse(
      run(['health'], {
        PROD_DB_TARGET: 'primary',
        PROD_DB_URL:
          'postgresql://pi_prod_observer:observer%3Asecret@example.test?sslmode=verify-full',
      })
    );
    expect(result.data.rows[0].pgpass_database_matches_username).toBe(true);
  });
  it('keeps credentials out of child arguments and redacts command failures', () => {
    const connection =
      'postgresql://pi_prod_observer:observer%3Asecret@example.test:5432/postgres?sslmode=verify-full';
    const result = JSON.parse(
      run(['health'], { PROD_DB_TARGET: 'primary', PROD_DB_URL: connection })
    );
    expect(result.data.rows[0].arguments.join(' ')).not.toContain('observer:secret');
    expect(result.data.rows[0].password_received).toBe(true);
    expect(result.data.rows[0].pgpass_file_received).toBe(true);
    expect(existsSync(result.data.rows[0].pgpass_path)).toBe(false);
    expect(result.data.rows[0].prod_db_url_received).toBe(false);
    let failure;
    try {
      run(['health'], {
        FAKE_SUPABASE_FAIL: 'true',
        PROD_DB_TARGET: 'primary',
        PROD_DB_URL: connection,
      });
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(Error);
    expect(failure.message).not.toContain('observer:secret');
    expect(failure.message).not.toContain(String.raw`observer\:secret`);
  });
  it('ignores bracket-prefixed CLI noise before JSON output', () => {
    const result = JSON.parse(run(['health'], { FAKE_SUPABASE_NOISE: 'true' }));
    expect(result.ok).toBe(true);
  });
});
describe('prod-db canary', () => {
  it.each([
    'can_administer_roles',
    'has_unsafe_system_role',
    'can_create_in_schema',
    'has_sequence_write',
    'has_function_write',
    'has_owned_objects',
    'has_large_object_write',
    'has_parameter_write',
  ])('rejects effective privilege %s before telemetry', (field) => {
    expect(() => run(['canary'], { FAKE_SUPABASE_PRIVILEGE: field })).toThrow(
      'unsafe observer configuration'
    );
  });
  it.each([
    'can_administer_roles',
    'has_unsafe_system_role',
    'can_create_in_schema',
    'has_sequence_write',
    'has_function_write',
    'has_owned_objects',
    'has_large_object_write',
    'has_parameter_write',
  ])('fails closed if effective privilege %s is unreported', (field) => {
    expect(() => run(['canary'], { FAKE_SUPABASE_MISSING_PRIVILEGE: field })).toThrow(
      `incomplete observer health report; missing: ${field}`
    );
  });
  it('runs a telemetry-only canary without data-shape operations', () => {
    const result = JSON.parse(run(['canary']));
    expect(result.operation).toBe('canary');
    expect(result.checks.map((check) => check.operation)).toEqual([
      'health',
      'db-stats',
      'role-stats',
      'table-stats',
      'index-stats',
      'outliers',
    ]);
    expect(result.notes[0]).toContain('Telemetry-only canary');
  });
  it('rejects an unsafe observer role before running the canary reports', () => {
    expect(() => run(['canary'], { FAKE_SUPABASE_UNSAFE: 'true' })).toThrow(
      'unsafe observer configuration: observer role is a superuser'
    );
  });
  it('rejects an observer that can read stored migration statements', () => {
    expect(() => run(['canary'], { FAKE_SUPABASE_STATEMENT_ACCESS: 'true' })).toThrow(
      'unsafe observer configuration: observer role can read stored migration statements'
    );
  });
  it('fails closed when observer health fields are missing', () => {
    expect(() => run(['canary'], { FAKE_SUPABASE_INCOMPLETE: 'true' })).toThrow(
      'incomplete observer health report; missing: lock_timeout'
    );
  });
  describe('migration-history', () => {
    const localVersions = readdirSync(join(root, 'supabase/migrations'))
      .map((entry) => /^(\d+)_.+\.sql$/.exec(entry)?.[1])
      .filter((version) => typeof version === 'string')
      .sort();
    function history(remoteVersions) {
      return JSON.parse(
        run(['migration-history'], { FAKE_SUPABASE_REMOTE_VERSIONS: remoteVersions.join(',') })
      );
    }
    it('reads the checkout so a full local history reports in sync', () => {
      expect(localVersions.length).toBeGreaterThan(0);
      const result = history(localVersions);
      expect(result.operation).toBe('migration-history');
      expect(result.data.in_sync).toBe(true);
      expect(result.data.remote_total).toBe(localVersions.length);
      expect(result.data.local_total).toBe(localVersions.length);
      expect(result.data.missing_locally).toEqual([]);
      expect(result.data.pending_remotely).toEqual([]);
    });
    it('names a version applied remotely but absent from the checkout', () => {
      const result = history([...localVersions, '29991231235959']);
      expect(result.data.in_sync).toBe(false);
      expect(result.data.missing_locally).toEqual(['29991231235959']);
      expect(result.data.pending_remotely).toEqual([]);
    });
    it('names a checkout version that has not been applied remotely', () => {
      const [pending, ...applied] = localVersions;
      const result = history(applied);
      expect(result.data.in_sync).toBe(false);
      expect(result.data.pending_remotely).toEqual([pending]);
      expect(result.data.missing_locally).toEqual([]);
    });
    it('explains the read-only grant when history access is denied', () => {
      expect(() => run(['migration-history'], { FAKE_SUPABASE_DENY_HISTORY: 'true' })).toThrow(
        'GRANT SELECT (version) ON TABLE supabase_migrations.schema_migrations'
      );
    });
    it('refuses to compare a history that reached the read limit', () => {
      const saturated = Array.from({ length: 2000 }, (_, index) => String(20000101000000 + index));
      expect(() => history(saturated)).toThrow('reached the 2000-version read limit');
    });
    it('refuses to compare when the checkout has duplicate versions', () => {
      const isolated = mkdtempSync(join(tmpdir(), 'prod-db-duplicate-'));
      try {
        mkdirSync(join(isolated, 'scripts/ops'), { recursive: true });
        mkdirSync(join(isolated, 'supabase/migrations'), { recursive: true });
        copyFileSync(
          join(root, 'scripts/ops/prod-db.mjs'),
          join(isolated, 'scripts/ops/prod-db.mjs')
        );
        for (const suffix of ['first', 'second'])
          writeFileSync(
            join(isolated, `supabase/migrations/20260101000000_${suffix}.sql`),
            '-- isolated fixture for the duplicate-version guard\n'
          );
        expect(() =>
          execFileSync(
            process.execPath,
            [
              ...observerNodeOptions,
              join(isolated, 'scripts/ops/prod-db.mjs'),
              'migration-history',
            ],
            {
              env: testEnvironment({ FAKE_SUPABASE_REMOTE_VERSIONS: '20260101000000' }),
              encoding: 'utf8',
              stdio: 'pipe',
            }
          )
        ).toThrow('duplicate migration versions (20260101000000)');
      } finally {
        rmSync(isolated, { recursive: true, force: true });
      }
    });
    it('reports no project identity for a local target', () => {
      expect(history(localVersions).project_ref).toBeNull();
    });
    it('reports the observed project identity for a primary target', () => {
      const result = JSON.parse(
        run(['migration-history'], {
          PROD_DB_TARGET: 'primary',
          PROD_DB_URL:
            'postgresql://pi_prod_observer:observer%3Asecret@db.knptqelvsodccnoehmbj.supabase.co:5432/postgres?sslmode=verify-full',
          FAKE_SUPABASE_REMOTE_VERSIONS: localVersions.join(','),
        })
      );
      expect(result.project_ref).toBe('knptqelvsodccnoehmbj');
    });
    it('refuses to report history for an unidentifiable primary target', () => {
      expect(() =>
        run(['migration-history'], {
          PROD_DB_TARGET: 'primary',
          PROD_DB_URL:
            'postgresql://pi_prod_observer:observer%3Asecret@example.test:5432/postgres?sslmode=verify-full',
          FAKE_SUPABASE_REMOTE_VERSIONS: localVersions.join(','),
        })
      ).toThrow('cannot identify the Supabase project from PROD_DB_URL');
    });
  });
});
describe('prod-db environment file', () => {
  const observerEnvFile = join(directory, 'observer.env');
  it('loads the default env relative to the script, independent of working directory', () => {
    const fixtureRoot = join(directory, 'default-env');
    const fixtureScripts = join(fixtureRoot, 'scripts/ops');
    mkdirSync(fixtureScripts, { recursive: true });
    const executable = join(fixtureScripts, 'prod-db');
    copyFileSync(script, executable);
    copyFileSync(join(root, 'scripts/ops/prod-db.mjs'), join(fixtureScripts, 'prod-db.mjs'));
    chmodSync(executable, 0o755);
    const env = { PROD_DB_ENV_FILE: undefined, PROD_DB_APPLICATION_NAME: undefined };
    expect(JSON.parse(run(['health'], env, executable)).ok).toBe(true);
    writeFileSync(join(fixtureRoot, '.env'), 'PROD_DB_APPLICATION_NAME=default-file-observer\n');
    const result = JSON.parse(run(['health'], env, executable));
    expect(result.observation.observer_application_name).toBe('default-file-observer');
  });
  it('loads PROD_DB_* values from the configured env file', () => {
    writeFileSync(observerEnvFile, 'PROD_DB_APPLICATION_NAME=env-loaded-observer\n');
    const result = JSON.parse(run(['health'], { PROD_DB_ENV_FILE: observerEnvFile }));
    expect(result.ok).toBe(true);
    expect(result.observation.observer_application_name).toBe('env-loaded-observer');
  });
  it('preserves literal passwords and absolute certificate paths', () => {
    // Forward slashes keep parseEnv from reading `\n` in a quoted Windows path as a newline.
    const certificatePath = certificate.replaceAll('\\', '/');
    writeFileSync(
      observerEnvFile,
      `PROD_DB_URL="postgresql://pi_prod_observer:literal$HOME@example.test:5432/postgres?sslmode=verify-full&sslrootcert=${certificatePath}"\n`
    );
    const result = JSON.parse(
      run(['health'], { PROD_DB_ENV_FILE: observerEnvFile, PROD_DB_TARGET: 'primary' })
    );
    const row = result.data.rows[0];
    expect(row.literal_password_received).toBe(true);
    expect(row.prod_db_url_received).toBe(false);
    expect(row.arguments[row.arguments.indexOf('--db-url') + 1]).toContain(
      `sslrootcert=${encodeURI(certificatePath)}`
    );
    expect(row.arguments.join(' ')).not.toContain('literal$HOME');
  });
  it('rejects literal home-variable certificate paths before invoking Supabase', () => {
    expect(() =>
      run(['health'], {
        PROD_DB_TARGET: 'primary',
        PROD_DB_URL:
          'postgresql://pi_prod_observer:secret@example.test:5432/postgres?sslmode=verify-full&sslrootcert=$HOME%2Fcerts%2Fca.crt',
      })
    ).toThrow('environment values are literal, so expand $HOME');
  });
  it('rejects missing absolute certificate files with the configured path', () => {
    expect(() =>
      run(['health'], {
        PROD_DB_TARGET: 'primary',
        PROD_DB_URL:
          'postgresql://pi_prod_observer:secret@example.test:5432/postgres?sslmode=verify-full&sslrootcert=%2Fmissing%2Fprod-db-ca.crt',
      })
    ).toThrow('sslrootcert certificate file does not exist: /missing/prod-db-ca.crt');
  });
  it('fails when an explicitly selected env file is empty', () => {
    expect(() => run(['health'], { PROD_DB_ENV_FILE: '' })).toThrow('failed to read');
  });
  it('fails when an explicitly selected env file is missing', () => {
    expect(() => run(['health'], { PROD_DB_ENV_FILE: join(directory, 'missing.env') })).toThrow(
      'failed to read'
    );
  });
  it('ignores non-PROD_DB keys in the env file', () => {
    writeFileSync(observerEnvFile, 'FAKE_SUPABASE_FAIL=true\n');
    const result = JSON.parse(run(['health'], { PROD_DB_ENV_FILE: observerEnvFile }));
    expect(result.ok).toBe(true);
  });
  it('lets explicit environment variables override the env file', () => {
    writeFileSync(observerEnvFile, 'PROD_DB_APPLICATION_NAME=env-loaded-observer\n');
    const result = JSON.parse(
      run(['health'], {
        PROD_DB_ENV_FILE: observerEnvFile,
        PROD_DB_APPLICATION_NAME: 'explicit-observer',
      })
    );
    expect(result.observation.observer_application_name).toBe('explicit-observer');
  });
});
