import { adapter } from '../ci/review-admission-cli.mjs';
import { dependabotPreviewInput } from './ready-policy.mjs';
const [owner, repo] = process.env.GITHUB_REPOSITORY.split('/');
const number = Number(process.env.PR_NUMBER);
if (!Number.isSafeInteger(number) || number < 1) throw new Error('Invalid Dependabot PR number.');
process.stdout.write(await dependabotPreviewInput(adapter(), { owner, repo }, number));
