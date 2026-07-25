-- Let search_catalog filter in the database instead of loading every product
-- and filtering in JS. A generated column folds the name + aliases into one
-- lowercased text, and a trigram GIN index makes ILIKE substring search fast.
create extension if not exists pg_trgm;

alter table public.products
  add column if not exists search_text text
  generated always as (
    lower(coalesce(name, '') || ' ' || coalesce(metadata->>'aliases', ''))
  ) stored;

create index if not exists products_search_trgm_idx
  on public.products using gin (search_text gin_trgm_ops);
