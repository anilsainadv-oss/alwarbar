-- ==============================================================================
-- 013_chunk_embedding_metadata.sql
-- Tracks which embedding provider & model generated each chunk vector,
-- and marks all pre-existing chunks as deterministic-sha-1536.
-- ==============================================================================

ALTER TABLE public.legal_document_chunks
  ADD COLUMN IF NOT EXISTS embedding_provider TEXT,
  ADD COLUMN IF NOT EXISTS embedding_model TEXT;

UPDATE public.legal_document_chunks
SET
  embedding_provider = COALESCE(embedding_provider, 'deterministic_local'),
  embedding_model = COALESCE(embedding_model, 'deterministic-sha-1536')
WHERE embedding_provider IS NULL
   OR embedding_model IS NULL;

CREATE INDEX IF NOT EXISTS idx_legal_chunks_embedding_model
  ON public.legal_document_chunks (embedding_provider, embedding_model);
