// @vitest-environment node
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { promisify } from 'node:util';
import { expect, it, vi } from 'vitest';
const require = createRequire(import.meta.url);
const from = (parent, name) => createRequire(parent).resolve(`${name}/package.json`);
const server = from(require.resolve('nuxt/package.json'), '@nuxt/nitro-server');
const nitro = from(server, 'nitropack');
const tracer = from(nitro, '@vercel/nft');
const nodePreGyp = createRequire(from(tracer, '@mapbox/node-pre-gyp'));
const gyp = { opts: {}, package_json: { name: 'tar-compatibility-fixture' } };
it('stages and extracts a native addon through the actual node-pre-gyp commands', async () => {
  const root = await mkdtemp(join(tmpdir(), 'node-pre-gyp-tar-'));
  const modulePath = join(root, 'native');
  const addon = join(modulePath, 'binding.node');
  const archive = join(root, 'stage', 'binding.tgz');
  const versioning = nodePreGyp('./lib/util/versioning.js');
  const evaluate = vi.spyOn(versioning, 'evaluate').mockReturnValue({
    module_path: modulePath,
    module_name: 'binding',
    staged_tarball: archive,
    hosted_tarball: `file://${archive}`,
  });
  try {
    await mkdir(modulePath);
    await writeFile(addon, 'native addon fixture');
    await promisify(nodePreGyp('./lib/package.js'))(gyp, []);
    await rm(addon);
    await promisify(nodePreGyp('./lib/install.js'))(gyp, []);
    await expect(readFile(addon, 'utf8')).resolves.toBe('native addon fixture');
  } finally {
    evaluate.mockRestore();
    await rm(root, { recursive: true, force: true });
  }
});
it('awaits extraction from HTTP and authenticated S3 downloads before completing', async () => {
  const root = await mkdtemp(join(tmpdir(), 'node-pre-gyp-download-'));
  const modulePath = join(root, 'native');
  const addon = join(modulePath, 'binding.node');
  const archive = join(root, 'stage', 'binding.tgz');
  const versioning = nodePreGyp('./lib/util/versioning.js');
  const evaluate = vi.spyOn(versioning, 'evaluate').mockReturnValue({
    module_path: modulePath,
    module_name: 'binding',
    staged_tarball: archive,
    hosted_tarball: 'https://fixture.invalid/binding.tgz',
    package_name: 'binding.tgz',
  });
  const httpModuleId = nodePreGyp.resolve('node-fetch');
  const installerId = nodePreGyp.resolve('./lib/install.js');
  const previousInstaller = nodePreGyp.cache[installerId];
  const originalFetch = nodePreGyp(httpModuleId);
  const fetch = vi.fn();
  nodePreGyp.cache[httpModuleId].exports = fetch;
  delete nodePreGyp.cache[installerId];
  try {
    const s3 = nodePreGyp('./lib/util/s3_setup.js');
    vi.spyOn(s3, 'detect').mockReturnValue({ prefix: '', bucket: 'fixture' });
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'fixture');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'fixture');
    const install = promisify(nodePreGyp(installerId));
    await mkdir(modulePath);
    await writeFile(addon, 'downloaded addon fixture');
    await promisify(nodePreGyp('./lib/package.js'))(gyp, []);
    const fixture = await readFile(archive);
    fetch.mockResolvedValueOnce({ ok: true, body: Readable.from([fixture]) });
    vi.spyOn(s3, 'get_s3').mockReturnValue({
      getObject: (_options, callback) => callback(null, { Body: fixture }),
    });
    fetch.mockResolvedValueOnce({ ok: false, status: 403 });
    for (const calls of [1, 2]) {
      await rm(addon);
      await install(gyp, []);
      expect(fetch).toHaveBeenCalledTimes(calls);
      await expect(readFile(addon, 'utf8')).resolves.toBe('downloaded addon fixture');
    }
    async function* interruptedDownload() {
      yield fixture.subarray(0, 16);
      throw new Error('fixture stream interrupted');
    }
    await rm(addon);
    fetch.mockResolvedValueOnce({ ok: true, body: Readable.from(interruptedDownload()) });
    await expect(install(gyp, [])).rejects.toThrow('fixture stream interrupted');
    expect(fetch).toHaveBeenCalledTimes(3);
  } finally {
    evaluate.mockRestore();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    nodePreGyp.cache[httpModuleId].exports = originalFetch;
    delete nodePreGyp.cache[installerId];
    if (previousInstaller) nodePreGyp.cache[installerId] = previousInstaller;
    await rm(root, { recursive: true, force: true });
  }
});
