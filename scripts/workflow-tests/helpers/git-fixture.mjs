/** A fixture must never initialize or write to a caller's repository. */
export function initFixtureGit(git, ...args) {
  for (const key of [
    'GIT_DIR',
    'GIT_COMMON_DIR',
    'GIT_WORK_TREE',
    'GIT_INDEX_FILE',
    'GIT_OBJECT_DIRECTORY',
  ]) {
    if (process.env[key] !== undefined)
      throw new Error(`Unset ${key} before running Git fixture tests.`);
  }
  git('init', ...args);
}
