BEGIN;
SELECT pg_advisory_xact_lock(316020036);

CREATE TABLE IF NOT EXISTS notice_images (
  "imageId" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "serviceId" uuid NOT NULL REFERENCES services ON DELETE CASCADE,
  data bytea NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("imageId", "serviceId")
);

CREATE TABLE IF NOT EXISTS notices (
  "noticeId" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "serviceId" uuid NOT NULL REFERENCES services ON DELETE CASCADE,
  mode text NOT NULL CHECK (mode IN ('release','debug')),
  platform text NOT NULL CHECK (platform IN ('all','android','ios')),
  "minVersion" text,
  "maxVersion" text,
  kind text NOT NULL CHECK (kind IN ('normal','urgent','maintenance')),
  title text NOT NULL,
  content text NOT NULL,
  "imageId" uuid UNIQUE,
  "linkUrl" text,
  "startsAt" timestamptz NOT NULL,
  "endsAt" timestamptz,
  "isActive" boolean NOT NULL,
  popup boolean NOT NULL,
  "blockAccess" boolean NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  "publishedAt" timestamptz NOT NULL DEFAULT now(),
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY ("imageId", "serviceId") REFERENCES notice_images ("imageId", "serviceId"),
  CHECK ("endsAt" IS NULL OR "startsAt" < "endsAt"),
  CHECK (popup OR kind = 'normal'),
  CHECK (NOT "blockAccess" OR (kind = 'maintenance' AND "endsAt" IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS notices_service_mode ON notices ("serviceId", mode, "createdAt" DESC);
COMMIT;
