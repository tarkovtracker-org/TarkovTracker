import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createErrorResponse,
  createSuccessResponse,
  validateRequiredFields,
} from '../_shared/auth.ts';
import {
  acceptMutationStep,
  authenticateMutation,
  readJoinCodeBody,
  rejectMutationStep,
  type MutationStep,
} from '../_shared/authenticated-mutation.ts';
import { isTeamGameMode, type TeamGameMode } from '../_shared/team-mode.ts';
import { rejectExistingTeamMembership } from '../_shared/team-membership.ts';
import { isMembershipConflict } from '../_shared/team-create-error.ts';
const DEFAULT_MAX_TEAM_MEMBERS = 5;
const MIN_JOIN_CODE_LENGTH = 12;
type TeamRow = {
  created_at: string;
  id: string;
  join_code: string;
  max_members: number;
  name: string;
  owner_id: string;
};
type CreateContext = {
  gameMode: TeamGameMode;
  joinCode: string;
  maxMembers: number;
  req: Request;
  supabase: SupabaseClient;
  userId: string;
};
type PersistedCreateContext = CreateContext & { team: TeamRow };
// Members can read the unique name but nothing displays it. A requested name is ignored because
// app versions before this change build it from the owner's login account name.
const buildTeamName = () => `Team-${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
const validateJoinCode = (req: Request, joinCode: string): Response | null => {
  if (joinCode.length < MIN_JOIN_CODE_LENGTH) {
    return createErrorResponse(
      `Join code must be at least ${MIN_JOIN_CODE_LENGTH} characters`,
      400,
      req
    );
  }
  if (joinCode.length > 255) {
    return createErrorResponse('Join code cannot exceed 255 characters', 400, req);
  }
  return null;
};
const validateMaxMembers = (req: Request, maxMembers: unknown): Response | null => {
  if (typeof maxMembers !== 'number') {
    return createErrorResponse('Max members must be between 2 and 10', 400, req);
  }
  if (maxMembers < 2) return createErrorResponse('Max members must be between 2 and 10', 400, req);
  if (maxMembers > 10) return createErrorResponse('Max members must be between 2 and 10', 400, req);
  return null;
};
const getMaxMembers = (value: unknown): unknown =>
  value === undefined ? DEFAULT_MAX_TEAM_MEMBERS : value;
const getRequestedGameMode = (value: unknown): TeamGameMode | null => {
  if (value === undefined) return 'pvp';
  if (typeof value !== 'string') return null;
  const normalized = value.toLowerCase();
  return isTeamGameMode(normalized) ? normalized : null;
};
const parseCreateInput = async (
  req: Request,
  supabase: SupabaseClient,
  userId: string
): Promise<MutationStep<CreateContext>> => {
  const { body, joinCode } = await readJoinCodeBody(req);
  const fieldsError = validateRequiredFields(req, { ...body, join_code: joinCode }, ['join_code']);
  if (fieldsError) return rejectMutationStep(fieldsError);
  const maxMembers = getMaxMembers(body.maxMembers);
  const validationError = [
    validateJoinCode(req, joinCode as string),
    validateMaxMembers(req, maxMembers),
  ].find(Boolean);
  if (validationError) return rejectMutationStep(validationError);
  const gameMode = getRequestedGameMode(body.game_mode);
  if (!gameMode) {
    return rejectMutationStep(createErrorResponse('Invalid game_mode', 400, req));
  }
  return acceptMutationStep({
    gameMode,
    joinCode: joinCode as string,
    maxMembers: maxMembers as number,
    req,
    supabase,
    userId,
  });
};
const prepareCreate = async (req: Request): Promise<MutationStep<CreateContext>> => {
  const auth = await authenticateMutation(req, 'team-create');
  if (auth.response) return rejectMutationStep(auth.response);
  return parseCreateInput(req, auth.supabase, auth.user.id);
};
const createTeamInsertError = (
  req: Request,
  error: { code?: string; details?: string | null; message?: string } | null,
  gameMode: TeamGameMode
): Response => {
  console.error('Team creation failed:', error);
  if (isMembershipConflict(error)) {
    return createErrorResponse(
      `You are already a member of a ${gameMode.toUpperCase()} team. Leave your current team first.`,
      400,
      req
    );
  }
  if (error?.code === '23505') {
    return createErrorResponse('A team with this name or join code already exists', 409, req);
  }
  return createErrorResponse('Failed to create team', 500, req);
};
const insertTeam = async (context: CreateContext): Promise<MutationStep<TeamRow>> => {
  const { data, error } = await context.supabase.rpc('create_team_with_owner', {
    p_game_mode: context.gameMode,
    p_join_code: context.joinCode,
    p_max_members: context.maxMembers,
    p_name: buildTeamName(),
    p_owner_id: context.userId,
  });
  if (error || !data) {
    return rejectMutationStep(createTeamInsertError(context.req, error, context.gameMode));
  }
  return acceptMutationStep(data as TeamRow);
};
const persistTeamCreate = async (
  context: CreateContext
): Promise<MutationStep<PersistedCreateContext>> => {
  const inserted = await insertTeam(context);
  if (inserted.response) return rejectMutationStep(inserted.response);
  const persisted = { ...context, team: inserted.value };
  return acceptMutationStep(persisted);
};
const createTeamResponse = (context: PersistedCreateContext) =>
  createSuccessResponse(
    {
      success: true,
      message: 'Team created successfully',
      team: {
        id: context.team.id,
        name: context.team.name,
        maxMembers: context.team.max_members,
        ownerId: context.team.owner_id,
        createdAt: context.team.created_at,
        joinCode: context.team.join_code,
        gameMode: context.gameMode,
      },
    },
    201,
    context.req
  );
const handleTeamCreate = async (req: Request): Promise<Response> => {
  const prepared = await prepareCreate(req);
  if (prepared.response) return prepared.response;
  const membershipError = await rejectExistingTeamMembership(
    req,
    prepared.value.supabase,
    prepared.value.userId,
    prepared.value.gameMode
  );
  if (membershipError) return membershipError;
  const persisted = await persistTeamCreate(prepared.value);
  if (persisted.response) return persisted.response;
  return createTeamResponse(persisted.value);
};
Deno.serve((req) =>
  handleTeamCreate(req).catch((error) => {
    console.error('Team creation error:', error);
    return createErrorResponse('Internal server error', 500, req);
  })
);
