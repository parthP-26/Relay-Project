-- migrate:up
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TYPE ai_source_type AS ENUM ('DOC', 'EVENT', 'DELIVERY');

CREATE TABLE ai_documents (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  source_type ai_source_type NOT NULL,
  source_id TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ai_documents_project_source_unique UNIQUE (project_id, source_type, source_id)
);

CREATE UNIQUE INDEX idx_ai_documents_global_source
  ON ai_documents (source_type, source_id)
  WHERE project_id IS NULL;

CREATE INDEX idx_ai_documents_project_source ON ai_documents(project_id, source_type);

CREATE TABLE ai_embeddings (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  document_id TEXT NOT NULL REFERENCES ai_documents(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  chunk_text TEXT NOT NULL,
  embedding vector(1536) NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_ai_embeddings_project_id ON ai_embeddings(project_id);
CREATE INDEX idx_ai_embeddings_document_id ON ai_embeddings(document_id);
CREATE INDEX idx_ai_embeddings_vector_hnsw
  ON ai_embeddings USING hnsw (embedding vector_cosine_ops);

-- migrate:down
DROP TABLE IF EXISTS ai_embeddings CASCADE;
DROP TABLE IF EXISTS ai_documents CASCADE;
DROP TYPE IF EXISTS ai_source_type;
