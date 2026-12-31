// GitHub-authenticated issue comments, not PR text or an Actions status, own this evidence.
const BOT_ID = 136622811;
const CODEX_ID = 199175422;
const CODEX_LOGIN = 'chatgpt-codex-connector';
const SUMMARY = '<!-- codex-pull-request-review-summary -->';
const STATE = '<!-- codex-review-state:';
function codexIdentity(user) {
  return [user?.id === CODEX_ID, user?.type === 'Bot', user?.login === `${CODEX_LOGIN}[bot]`].every(
    Boolean
  );
}
function codexSummary(body) {
  return typeof body === 'string' && body.startsWith(SUMMARY);
}
export function codexCommentEvent({ comment, changes }) {
  return codexIdentity(comment?.user) && [comment.body, changes?.body?.from].some(codexSummary);
}
function codexStateMatch(body) {
  if (body.indexOf(STATE) !== body.lastIndexOf(STATE)) return false;
  const line = body.split(/\r?\n/, 2)[1] ?? '';
  return /^<!-- codex-review-state:v1 (\{.*\}) -->$/.exec(line);
}
function cleanCodexState(body, head) {
  const match = codexStateMatch(body);
  if (!match) return false;
  try {
    const review = JSON.parse(match[1]).code_review;
    return [
      review.commit_sha === head,
      review.status === 'completed',
      review.has_any_findings === false,
      review.has_unresolved_findings === false,
    ].every(Boolean);
  } catch {
    return false;
  }
}
export function codexCommentReview(comments, head) {
  const summaries = comments.filter(codexCommentEventForSnapshot);
  if (summaries.length !== 1) return null;
  const [comment] = summaries;
  if (!editProvenance(comment, CODEX_ID, CODEX_LOGIN)) return null;
  if (!cleanCodexState(comment.body, head)) return null;
  return { provider: 'Codex', reviewId: comment.id, commit: head, kind: 'issue-comment' };
}
function codexCommentEventForSnapshot(comment) {
  return codexCommentEvent({ comment });
}
const CLEAN_REVIEW = 'No actionable comments were generated in the recent review.';
function providerIdentity(user = {}) {
  return [user?.id === BOT_ID, user?.type === 'Bot', user?.login === 'coderabbitai[bot]'].every(
    Boolean
  );
}
function reviewMarkers(body) {
  return (
    typeof body === 'string' &&
    /<!-- (?:recent_review_start|final_review_risk_coverage:)/.test(body)
  );
}
export function codeRabbitCommentEvent(payload) {
  const { comment = {}, changes = {} } = payload;
  return providerIdentity(comment.user) && [comment.body, changes.body?.from].some(reviewMarkers);
}
const COMMENT_SNAPSHOT = `query($id: ID!) {
  node(id: $id) { __typename ... on IssueComment {
    id fullDatabaseId body createdAt updatedAt lastEditedAt
    author { __typename login ... on Bot { databaseId } }
    editor { __typename login ... on Bot { databaseId } }
  } }
}`;
// REST is only a locator. The evaluated body, author, and editor come from one GraphQL response.
export async function readCodeRabbitComments(github, comments) {
  return Promise.all(
    comments.map((comment) =>
      codeRabbitCommentEvent({ comment }) || codexCommentEvent({ comment })
        ? commentSnapshot(github, comment)
        : comment
    )
  );
}
async function commentSnapshot(github, comment) {
  const response = await github.graphql(COMMENT_SNAPSHOT, { id: comment.node_id });
  const node = response.node ?? {};
  if (
    ![
      node.__typename === 'IssueComment',
      node.id === comment.node_id,
      sameCommentId(node.fullDatabaseId, comment.id),
    ].every(Boolean)
  )
    throw new Error('CodeRabbit comment snapshot identity is missing or changed.');
  return snapshotComment(node, comment.id);
}
function sameCommentId(fullId, restId) {
  return [
    Number.isSafeInteger(restId),
    restId > 0,
    typeof fullId === 'string',
    fullId === String(restId),
  ].every(Boolean);
}
function snapshotComment(node, restId) {
  return {
    id: restId,
    node_id: node.id,
    user: {
      id: node.author?.databaseId,
      type: node.author?.__typename,
      login: `${node.author?.login}[bot]`,
    },
    body: node.body,
    created_at: node.createdAt,
    updated_at: node.updatedAt,
    lastEditedAt: node.lastEditedAt,
    editor: node.editor,
  };
}
function editProvenance(comment, id = BOT_ID, login = 'coderabbitai') {
  if (comment.lastEditedAt === null) return comment.editor === null;
  const edited = Date.parse(comment.lastEditedAt);
  return [
    Number.isFinite(edited),
    graphProviderIdentity(comment.editor, id, login),
    edited >= Date.parse(comment.created_at),
    edited <= Date.parse(comment.updated_at),
  ].every(Boolean);
}
function graphProviderIdentity(actor, id, login) {
  return [actor?.databaseId === id, actor?.__typename === 'Bot', actor?.login === login].every(
    Boolean
  );
}
function authenticated(comment) {
  return [
    providerIdentity(comment.user),
    editProvenance(comment),
    typeof comment.node_id === 'string',
    Number.isSafeInteger(comment.id) && comment.id > 0,
    Number.isFinite(Date.parse(comment.created_at)),
    Number.isFinite(Date.parse(comment.updated_at)),
    Date.parse(comment.updated_at) >= Date.parse(comment.created_at),
    typeof comment.body === 'string',
  ].every(Boolean);
}
function uniqueSection(body, name) {
  const start = `<!-- ${name}_start -->`;
  const end = `<!-- ${name}_end -->`;
  if (![start, end].every((marker) => body.split(marker).length === 2)) return null;
  const expression = new RegExp(`^${start}\\r?\\n([\\s\\S]*?)^${end}$`, 'm');
  return expression.exec(body)?.[1] ?? null;
}
function withoutCode(body) {
  return body
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t\r]*$/gm, '')
    .replace(/^ {0,3}(?:`{3,}|~{3,})[^\n]*\n[\s\S]*$/m, '');
}
function exactCoverage(body, head) {
  if (body.split('<!-- final_review_risk_coverage:').length !== 2) return false;
  // Deliberately accept only the observed schema, including unique fields and reviewed kind.
  const marker =
    /^<!-- final_review_risk_coverage:\{"sourceCommitId":"([a-f0-9]{40})","coveredCommitId":"([a-f0-9]{40})","kind":"reviewed"\} -->$/m;
  const [, source, covered] = marker.exec(body) ?? [];
  return [source === head, covered === head].every(Boolean);
}
function noConflicts(body) {
  return ![
    /<!-- review_in_progress_start -->/,
    /(?:Actionable comments posted|Outside diff range comments)\s*[:(]\s*\*{0,2}0*[1-9]\d*/i,
    /\b0*[1-9]\d* (?:actionable )?(?:issues?|findings?) (?:found|remain)\b/i,
    /^\s*(?:[-*>]\s*)?(?:\*\*)?(?:Review skipped|Review incomplete|Review failed|Review in progress|Review is in progress|Rate limit exceeded)\b/im,
  ].some((pattern) => pattern.test(body));
}
function minimalRisk(body) {
  if (body.split('**Merge Risk:**').length !== 2) return false;
  return /^\*\*Merge Risk:\*\* \*\*⚪ Minimal\*\* · up to `[a-f0-9]{5}`$/m.test(body);
}
function consistentRisk(body) {
  return (body.match(/Merge Risk:[^\n]*/g) ?? []).every(
    (statement) =>
      /\bMinimal\b/.test(statement) && !/\b(?:High|Medium|Low|Critical|Unknown)\b/i.test(statement)
  );
}
function hasCleanRecentReview(text) {
  const recent = uniqueSection(text, 'recent_review');
  if (recent === null) return false;
  const inline = recent.trimStart().startsWith(CLEAN_REVIEW + ' 🎉\n');
  if (!/<!-- recent_review_status_(?:start|end) -->/.test(text)) return inline;
  // Split markers require their own clean verdict and rule out an inline verdict.
  const split = uniqueSection(text, 'recent_review_status')?.trim() === CLEAN_REVIEW;
  return [split, !inline].every(Boolean);
}
function completed(body, head) {
  const text = withoutCode(body);
  const risk = uniqueSection(text, 'final_review_risk');
  return [
    hasCleanRecentReview(text),
    body.split('**Merge Risk:**').length === 2,
    consistentRisk(body),
    minimalRisk(risk ?? ''),
    exactCoverage(body, head),
    exactCoverage(risk ?? '', head),
    noConflicts(body),
  ].every(Boolean);
}
export function codeRabbitCommentReview(comments, head) {
  const candidates = comments.filter(
    (comment) => authenticated(comment) && reviewMarkers(comment.body)
  );
  if (candidates.length !== 1) return null;
  const comment = candidates[0];
  if (!completed(comment.body.replaceAll('\r\n', '\n'), head)) return null;
  return { provider: 'CodeRabbit', reviewId: comment.id, commit: head, kind: 'issue-comment' };
}
// A Crowdin exemption removes the requirement to request review, never existing findings.
export function codeRabbitOutstandingFindings(comments, head) {
  return comments.some((comment) =>
    [
      authenticated(comment),
      exactCoverage(comment.body ?? '', head),
      /(?:Actionable comments posted|Outside diff range comments)\s*[:(]\s*\*{0,2}0*[1-9]\d*|\b0*[1-9]\d* (?:actionable )?(?:issues?|findings?) (?:found|remain)\b/i.test(
        comment.body ?? ''
      ),
    ].every(Boolean)
  );
}
// Informational only. Admission continues to use its own exact-head reviewed/clean evidence.
const RISK_LEVEL =
  /^\*\*Merge Risk:\*\* \*\*(?:\S+ )?(Minimal|Low|Moderate|High|Critical)\*\* · up to `([a-f0-9]{5,40})`$/m;
const INCOMPLETE_RATING =
  /<!-- review_in_progress_start -->|^\s*(?:[-*>]\s*)?(?:\*\*)?(?:Review skipped|Review incomplete|Review failed|Review in progress|Review is in progress|Rate limit exceeded)\b/im;
function ratingSummary(comment) {
  return providerIdentity(comment.user) && reviewMarkers(comment.body);
}
function latestRatingSummary(comments) {
  return comments
    .filter(ratingSummary)
    .toSorted(
      (left, right) =>
        Date.parse(right.updated_at) - Date.parse(left.updated_at) || right.id - left.id
    )[0];
}
function ratingSection(comment, head) {
  const text = withoutCode(comment.body.replaceAll('\r\n', '\n'));
  if (INCOMPLETE_RATING.test(text) || !exactCoverage(text, head)) return null;
  return uniqueSection(text, 'final_review_risk');
}
function parseRating(section, head) {
  if (!section || section.split('**Merge Risk:**').length !== 2) return null;
  const label = ratingLabel(section, head);
  return label ? { label, rationale: ratingRationale(section) } : null;
}
function ratingLabel(section, head) {
  const match = RISK_LEVEL.exec(section);
  return match && head.startsWith(match[2]) ? match[1] : null;
}
function ratingRationale(section) {
  const lines = section.split('\n');
  const coverage = lines.findIndex((line) => line.startsWith('<!-- final_review_risk_coverage:'));
  if (coverage < 0) return null;
  const reason = lines
    .slice(coverage + 1)
    .find((line) => line.trim())
    ?.trim();
  return reason && !/[<>]/.test(reason) ? reason.slice(0, 240) : null;
}
export function codeRabbitMergeRisk(comments, head) {
  const summary = latestRatingSummary(comments);
  if (!validSummary(summary)) return null;
  const rating = parseRating(ratingSection(summary, head), head);
  if (!rating || conflictingRatings(comments, head, rating.label)) return null;
  return { ...rating, head, commentId: summary.id };
}
function validSummary(summary) {
  return summary && authenticated(summary);
}
function conflictingRatings(comments, head, label) {
  return comments
    .filter(authenticated)
    .filter(ratingSummary)
    .some((comment) => {
      const section = ratingSection(comment, head);
      return section && parseRating(section, head)?.label !== label;
    });
}
