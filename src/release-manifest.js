const VERSION = /^\d{1,9}\.\d{1,9}\.\d{1,9}$/;

function manifestFields(value) {
  if (!value || typeof value !== 'object') return null;
  const { version, file, sha256, sig } = value;
  if (typeof version !== 'string' || !VERSION.test(version) || file !== 'update-' + version + '.zip' ||
      typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256) ||
      typeof sig !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(sig)) return null;
  return { version, file, sha256, sig };
}

const versionParts = (version) => version.split('.').map(Number);
const signedText = ({ version, sha256 }) => version + '\n' + sha256;

function compareVersions(a, b) {
  if (typeof b !== 'string' || !VERSION.test(b)) return 1;
  const right = versionParts(b);
  return versionParts(a).reduce((difference, value, index) => difference || value - right[index], 0);
}

module.exports = { manifestFields, versionParts, signedText, compareVersions };
