import { spawn, spawnSync } from 'node:child_process';
import { localDockerEnvironment } from './check-supabase-ci.mjs';
// Resolve once so a Docker context change cannot redirect a later query or cleanup.
const { DOCKER_HOST, ...env } = localDockerEnvironment();
const dockerArgs = (args) => ['--host', DOCKER_HOST, ...args];
export const runDocker = (args) => spawnSync('docker', dockerArgs(args), { encoding: 'utf8', env });
export const spawnDocker = (args) => spawn('docker', dockerArgs(args), { env });
