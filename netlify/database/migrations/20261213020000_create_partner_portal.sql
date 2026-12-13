-- Partner portal (2026-12-13): distribution partners, their Shopify discount codes, short links (/p/<slug>) and QR
-- scans, and the Shopify orders that used a partner code. Admin sign-in lives here too.
-- Privacy (PIPEDA): scans keep no IP address (only a daily-salted hash for unique counts), orders keep amounts and
-- province only, never the buyer's name, email or address.

CREATE TABLE admin_users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT NOT NULL UNIQUE,                 -- stored lower-cased
  name          TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,                        -- scrypt$N$r$p$salt$hash (base64url)
  role          TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('owner', 'admin', 'viewer')),
  disabled      BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE admin_sessions (
  token_hash  TEXT PRIMARY KEY,                       -- sha256 of the cookie value; the cookie itself is never stored
  user_id     UUID NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX admin_sessions_user_idx ON admin_sessions (user_id);

CREATE TABLE admin_login_attempts (                   -- throttles password guessing (per email and per client)
  id         BIGSERIAL PRIMARY KEY,
  email      TEXT NOT NULL,
  client     TEXT NOT NULL,                           -- hashed IP
  ok         BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX admin_login_attempts_idx ON admin_login_attempts (created_at DESC);

CREATE TABLE partners (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT NOT NULL,
  kind            TEXT NOT NULL DEFAULT 'pharmacy',     -- pharmacy, clinic, dental, distributor, retailer, other
  contact_name    TEXT,
  email           TEXT,
  phone           TEXT,
  city            TEXT,
  province        TEXT,                                 -- two-letter code (ON, QC, ...)
  notes           TEXT,
  commission_rate NUMERIC(5,2),                         -- percent of net sales; NULL = no commission
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'archived')),
  created_by      UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX partners_status_idx ON partners (status, name);

CREATE TABLE discount_codes (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code              TEXT NOT NULL,                      -- as shown to buyers (upper-case)
  partner_id        UUID REFERENCES partners(id) ON DELETE SET NULL,   -- NULL = campaign code, not a partner
  kind              TEXT NOT NULL CHECK (kind IN ('percent', 'amount')),
  value             NUMERIC(10,2) NOT NULL CHECK (value > 0),         -- 10 = 10 % or $10
  once_per_customer BOOLEAN NOT NULL DEFAULT TRUE,
  usage_limit       INTEGER CHECK (usage_limit IS NULL OR usage_limit > 0),
  starts_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ends_at           TIMESTAMPTZ,
  active            BOOLEAN NOT NULL DEFAULT TRUE,
  shopify_id        TEXT,                               -- gid://shopify/DiscountCodeNode/...
  sync_state        TEXT NOT NULL DEFAULT 'pending' CHECK (sync_state IN ('pending', 'synced', 'error')),
  sync_error        TEXT,
  shopify_uses      INTEGER,                            -- Shopify's own (asynchronous) usage count
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX discount_codes_code_idx ON discount_codes (UPPER(code));
CREATE INDEX discount_codes_partner_idx ON discount_codes (partner_id);

CREATE TABLE links (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        TEXT NOT NULL,                            -- aquoralspray.ca/p/<slug>, lower-case
  label       TEXT NOT NULL,
  partner_id  UUID REFERENCES partners(id) ON DELETE SET NULL,
  code_id     UUID REFERENCES discount_codes(id) ON DELETE SET NULL,
  destination TEXT NOT NULL DEFAULT 'order' CHECK (destination IN ('order', 'checkout', 'home')),
  lang        TEXT NOT NULL DEFAULT 'auto' CHECK (lang IN ('auto', 'en', 'fr')),
  quantity    SMALLINT NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 10),
  utm_source  TEXT,
  utm_medium  TEXT,
  utm_campaign TEXT,
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX links_slug_idx ON links (LOWER(slug));
CREATE INDEX links_partner_idx ON links (partner_id);

CREATE TABLE link_hits (                               -- one row per visit to /p/<slug> (bots and link previews skipped)
  id         BIGSERIAL PRIMARY KEY,
  link_id    UUID NOT NULL REFERENCES links(id) ON DELETE CASCADE,
  via        TEXT NOT NULL DEFAULT 'link' CHECK (via IN ('qr', 'link')),
  visitor    TEXT,                                     -- sha256(daily salt + IP + user agent), first 16 chars
  device     TEXT,                                     -- mobile, tablet, desktop
  country    TEXT,
  region     TEXT,
  lang       TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX link_hits_link_time_idx ON link_hits (link_id, created_at DESC);
CREATE INDEX link_hits_time_idx ON link_hits (created_at DESC);

CREATE TABLE partner_orders (                          -- Shopify orders that used a code in discount_codes
  shopify_id      TEXT PRIMARY KEY,                    -- gid://shopify/Order/...
  name            TEXT NOT NULL,                       -- #1001
  code            TEXT NOT NULL,
  code_id         UUID REFERENCES discount_codes(id) ON DELETE SET NULL,
  partner_id      UUID REFERENCES partners(id) ON DELETE SET NULL,
  currency        TEXT NOT NULL DEFAULT 'CAD',
  subtotal        NUMERIC(12,2) NOT NULL DEFAULT 0,    -- current line subtotal after discounts, before tax and shipping
  discount        NUMERIC(12,2) NOT NULL DEFAULT 0,
  total           NUMERIC(12,2) NOT NULL DEFAULT 0,
  refunded        NUMERIC(12,2) NOT NULL DEFAULT 0,
  units           INTEGER NOT NULL DEFAULT 0,
  province        TEXT,
  financial_status TEXT,
  cancelled       BOOLEAN NOT NULL DEFAULT FALSE,
  test            BOOLEAN NOT NULL DEFAULT FALSE,
  ordered_at      TIMESTAMPTZ NOT NULL,
  synced_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX partner_orders_partner_idx ON partner_orders (partner_id, ordered_at DESC);
CREATE INDEX partner_orders_time_idx ON partner_orders (ordered_at DESC);

CREATE TABLE app_state (                               -- small key/value store: Shopify token cache, sync cursor
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  expires_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE admin_audit (                             -- who changed what, for the Activity list
  id         BIGSERIAL PRIMARY KEY,
  user_id    UUID REFERENCES admin_users(id) ON DELETE SET NULL,
  action     TEXT NOT NULL,
  subject    TEXT,
  detail     JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX admin_audit_time_idx ON admin_audit (created_at DESC);
