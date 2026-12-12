CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE OR REPLACE FUNCTION kusuriso_unaccent(TEXT)
RETURNS TEXT
AS $$
  SELECT unaccent($1);
$$
LANGUAGE SQL IMMUTABLE STRICT PARALLEL SAFE;

CREATE OR REPLACE FUNCTION kusuriso_array_unaccent(TEXT[])
RETURNS TEXT
AS $$
  SELECT kusuriso_unaccent(array_to_string($1, ' '));
$$
LANGUAGE SQL IMMUTABLE STRICT PARALLEL SAFE;

CREATE INDEX IF NOT EXISTS idx_medicines_name_unaccent_trgm
  ON medicines USING GIN (kusuriso_unaccent(name) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_medicines_generic_name_unaccent_trgm
  ON medicines USING GIN (kusuriso_unaccent(generic_name) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_medicines_brands_unaccent_trgm
  ON medicines USING GIN (kusuriso_array_unaccent(brands) gin_trgm_ops);
