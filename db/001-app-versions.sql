BEGIN;
SELECT pg_advisory_xact_lock(316020036);
CREATE TABLE IF NOT EXISTS admin_sessions (
  id uuid PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS services (
  "serviceId" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  "androidBundleId" text UNIQUE,
  "iosBundleId" text UNIQUE,
  "managementUrl" text,
  memo text NOT NULL DEFAULT '',
  "isActive" boolean NOT NULL DEFAULT true,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  CHECK ("androidBundleId" IS NOT NULL OR "iosBundleId" IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS services_name ON services (lower(name));
CREATE TABLE IF NOT EXISTS app_files (
  "fileId" uuid PRIMARY KEY,
  "serviceId" uuid NOT NULL REFERENCES services,
  platform text NOT NULL CHECK(platform IN ('android','ios')),
  "fileName" text NOT NULL,
  "fileSize" integer NOT NULL,
  "contentType" text NOT NULL,
  "uploadedAt" timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("fileId", "serviceId", platform)
);
CREATE TABLE IF NOT EXISTS app_versions (
  "versionId" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "serviceId" uuid NOT NULL REFERENCES services,
  platform text NOT NULL CHECK(platform IN ('android','ios')),
  mode text NOT NULL CHECK(mode IN ('release','debug')),
  version text NOT NULL,
  "forceUpdate" boolean NOT NULL,
  "optionalUpdate" boolean NOT NULL,
  "showContent" boolean NOT NULL,
  "storeDeploy" boolean NOT NULL,
  "updateContent" text NOT NULL,
  "installUrl" text,
  "fileId" uuid,
  "createdAt" timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY ("fileId", "serviceId", platform) REFERENCES app_files ("fileId", "serviceId", platform),
  UNIQUE ("serviceId", platform, mode, version)
);
CREATE TABLE IF NOT EXISTS app_users (
  "serviceId" uuid NOT NULL REFERENCES services,
  os text NOT NULL CHECK(os IN ('android','ios')),
  mode text NOT NULL CHECK(mode IN ('release','debug')),
  "userUuid" uuid NOT NULL,
  "appVersion" text NOT NULL,
  "deviceName" text NOT NULL,
  "lastAccessAt" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("serviceId", os, mode, "userUuid")
);
CREATE INDEX IF NOT EXISTS app_users_recent ON app_users ("serviceId", "lastAccessAt" DESC);
CREATE TABLE IF NOT EXISTS api_counts (
  day date NOT NULL,
  "serviceId" uuid REFERENCES services,
  menu text NOT NULL,
  success boolean NOT NULL,
  calls bigint NOT NULL DEFAULT 1,
  UNIQUE NULLS NOT DISTINCT (day,"serviceId",menu,success)
);
COMMIT;
