SET LOCAL lock_timeout = '5s';

-- jsonb_build_object and jsonb_agg are STABLE. Keep the same bound on the
-- task sanitizer's callers so the planner cannot fold the outer call either.
ALTER FUNCTION public.merge_manual_activity_progress(jsonb, jsonb) STABLE;
ALTER FUNCTION public.sanitize_user_progress_api_task_updates(jsonb) STABLE;
ALTER FUNCTION public.sanitize_user_progress_api_update_meta(jsonb) STABLE;
ALTER FUNCTION public.sanitize_user_progress_api_update_history(jsonb) STABLE;
ALTER FUNCTION public.sanitize_user_progress_mode_data(jsonb) STABLE;
