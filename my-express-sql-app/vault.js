// Keeps an encrypted copy of each password so that admins can view it.
// The key is PASSWORD_VIEW_KEY in .env (64 hex characters). Without it, no copy is kept.
// Logging in never uses this copy; it uses the bcrypt hash.
const crypto = require('crypto');

const setting = process.env.PASSWORD_VIEW_KEY;
if (setting && !/^[0-9a-f]{64}$/i.test(setting)) throw new Error('PASSWORD_VIEW_KEY in .env must be 64 hex characters.');
const key = setting ? Buffer.from(setting, 'hex') : null;

function seal(text) {
  if (!key) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

// Returns null when there is no copy, or when the key has changed since it was made.
function open(sealed) {
  if (!key || !sealed) return null;
  try {
    const bytes = Buffer.from(sealed, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

module.exports = { enabled: Boolean(key), seal, open };
