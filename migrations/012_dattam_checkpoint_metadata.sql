-- ==============================================================================
-- 012_dattam_checkpoint_metadata.sql (PROPOSED - NOT YET APPLIED)
-- Extends release_court_sync_lock (011) to persist S3 ContinuationToken & cursor metadata
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.release_court_sync_lock(
    p_court_code VARCHAR(16),
    p_worker_id UUID,
    p_lock_generation BIGINT,
    p_success BOOLEAN,
    p_new_judgment_date DATE DEFAULT NULL,
    p_new_diary_no TEXT DEFAULT NULL,
    p_error TEXT DEFAULT NULL,
    p_metadata JSONB DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_now TIMESTAMPTZ := pg_catalog.now();
    v_released BOOLEAN;
BEGIN
    IF p_court_code IS NULL OR p_worker_id IS NULL OR p_lock_generation IS NULL OR p_success IS NULL THEN
        RAISE EXCEPTION 'Required parameter is null';
    END IF;

    UPDATE public.court_sync_checkpoints c
    SET
        is_locked = false,
        locked_at = NULL,
        locked_by = NULL,
        last_sync_attempt_at = v_now,
        last_successful_sync_at = CASE WHEN p_success THEN v_now ELSE c.last_successful_sync_at END,
        last_scanned_judgment_date = CASE WHEN p_success AND p_new_judgment_date IS NOT NULL THEN p_new_judgment_date ELSE c.last_scanned_judgment_date END,
        last_scanned_diary_number = CASE WHEN p_success AND p_new_diary_no IS NOT NULL THEN p_new_diary_no ELSE c.last_scanned_diary_number END,
        consecutive_failures = CASE WHEN p_success THEN 0 ELSE c.consecutive_failures + 1 END,
        last_error_message = CASE WHEN p_success THEN NULL ELSE COALESCE(p_error, c.last_error_message) END,
        metadata = CASE WHEN p_metadata IS NOT NULL THEN c.metadata || p_metadata ELSE c.metadata END,
        updated_at = v_now
    WHERE c.court_code = p_court_code
      AND c.locked_by = p_worker_id
      AND c.lock_generation = p_lock_generation;

    v_released := FOUND;
    RETURN v_released;
END;
$$;
