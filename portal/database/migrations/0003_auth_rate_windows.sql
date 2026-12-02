-- Staging rate counters; never store raw client IP addresses.
CREATE TABLE auth_rate_windows (
  endpoint TEXT NOT NULL CHECK (endpoint IN ('login','callback')),
  rate_key TEXT NOT NULL CHECK (rate_key='global' OR length(rate_key)=64),
  window_start INTEGER NOT NULL CHECK (window_start>=0),
  hits INTEGER NOT NULL CHECK (hits>0),
  PRIMARY KEY (endpoint,rate_key)
);
CREATE INDEX idx_auth_rate_window_start ON auth_rate_windows(window_start);
