import releaseManifest from '../src/release-manifest.js';

const { manifestFields, versionParts, signedText, compareVersions } = releaseManifest;
const bytes = (base64) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
const encoder = new TextEncoder();

export const WINDOWS_RELEASE_SCHEMA = 'CREATE TABLE IF NOT EXISTS windows_release (id INTEGER PRIMARY KEY CHECK (id = 1), version TEXT NOT NULL, major INTEGER NOT NULL, minor INTEGER NOT NULL, patch INTEGER NOT NULL)';

export async function recordWindowsRelease(db, value, publicKey) {
  const fields = manifestFields(value);
  if (!fields) return null;
  const key = await crypto.subtle.importKey('spki', bytes(publicKey), 'Ed25519', false, ['verify']);
  if (!await crypto.subtle.verify('Ed25519', key, bytes(fields.sig), encoder.encode(signedText(fields)))) return null;

  // Gói đến chậm hoặc bị gửi lại không thể đưa nguồn phát hành về bản cũ.
  await db.prepare('INSERT INTO windows_release (id, version, major, minor, patch) VALUES (1, ?, ?, ?, ?)\n'
    + 'ON CONFLICT (id) DO UPDATE SET version = excluded.version, major = excluded.major, minor = excluded.minor, patch = excluded.patch\n'
    + 'WHERE (excluded.major, excluded.minor, excluded.patch) > (windows_release.major, windows_release.minor, windows_release.patch)')
    .bind(fields.version, ...versionParts(fields.version)).run();
  return db.prepare('SELECT version FROM windows_release WHERE id = 1').first();
}

export async function latestReleaseInfo(asset, db) {
  const info = await asset.json();
  const latest = await db.prepare('SELECT version FROM windows_release WHERE id = 1').first();
  if (latest && compareVersions(latest.version, info.windows?.version) >= 0) {
    info.windows = { version: latest.version, source: 'folder' };
  }
  return info;
}
