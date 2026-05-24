-- Deduplication helper
-- Atomically increments seen_count and updates last_seen_at for a batch of links.
-- Called by the deduplicator script when known listing_links are re-fetched.
create or replace function increment_seen_batch(p_links text[], p_now timestamptz)
returns void as $$
  update jobs
  set seen_count   = seen_count + 1,
      last_seen_at = p_now
  where listing_link = any(p_links);
$$ language sql;
