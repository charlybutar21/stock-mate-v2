-- Migration 0008_drop_unused_d1_indexes.sql
-- Eliminates Cloudflare D1 write-amplification from unused and redundant secondary indexes:
--   1. idx_idx_stocks_sector: never queried in SQL (sector filtering runs in memory on the snapshot)
--   2. idx_idx_stocks_synced_at: added +1 D1 row write per stock on every sync
--   3. idx_fundamentals_watchlist_item_id: duplicates the SQLite UNIQUE autoindex on watchlist_item_id

DROP INDEX IF EXISTS idx_idx_stocks_sector;
DROP INDEX IF EXISTS idx_idx_stocks_synced_at;
DROP INDEX IF EXISTS idx_fundamentals_watchlist_item_id;
