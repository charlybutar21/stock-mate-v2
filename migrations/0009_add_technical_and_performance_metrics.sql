-- Migration 0009: Add Volume, Technical Indicators, and Multi-Horizon Performance columns to shared idx_stocks catalog
-- Uses integer Rupiah / share counts and fixed-point scaled integers (x100, bps) for zero floating-point drift.

ALTER TABLE idx_stocks ADD COLUMN volume INTEGER;
ALTER TABLE idx_stocks ADD COLUMN relative_volume_x100 INTEGER;
ALTER TABLE idx_stocks ADD COLUMN rsi14_x100 INTEGER;
ALTER TABLE idx_stocks ADD COLUMN macd_x100 INTEGER;
ALTER TABLE idx_stocks ADD COLUMN macd_signal_x100 INTEGER;
ALTER TABLE idx_stocks ADD COLUMN ema20 INTEGER;
ALTER TABLE idx_stocks ADD COLUMN ema50 INTEGER;
ALTER TABLE idx_stocks ADD COLUMN sma200 INTEGER;
ALTER TABLE idx_stocks ADD COLUMN atr14 INTEGER;
ALTER TABLE idx_stocks ADD COLUMN adx14_x100 INTEGER;
ALTER TABLE idx_stocks ADD COLUMN high_52w INTEGER;
ALTER TABLE idx_stocks ADD COLUMN low_52w INTEGER;
ALTER TABLE idx_stocks ADD COLUMN pivot_s1 INTEGER;
ALTER TABLE idx_stocks ADD COLUMN pivot_r1 INTEGER;
ALTER TABLE idx_stocks ADD COLUMN tv_tech_rating_x100 INTEGER;
ALTER TABLE idx_stocks ADD COLUMN perf_1w_bps INTEGER;
ALTER TABLE idx_stocks ADD COLUMN perf_1m_bps INTEGER;
ALTER TABLE idx_stocks ADD COLUMN perf_3m_bps INTEGER;
ALTER TABLE idx_stocks ADD COLUMN perf_6m_bps INTEGER;
ALTER TABLE idx_stocks ADD COLUMN perf_ytd_bps INTEGER;
ALTER TABLE idx_stocks ADD COLUMN perf_1y_bps INTEGER;
