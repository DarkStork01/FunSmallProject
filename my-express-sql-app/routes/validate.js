// Checks shared by every form that creates or changes a user.
// Each function returns an error message, or null when the value is fine.

const text = (value) => (typeof value === 'string' ? value.trim() : '');

function checkProfile({ username, email }) {
  if (!/^[A-Za-z0-9_.-]{3,30}$/.test(username)) {
    return 'Username must be 3 to 30 characters: letters, numbers, dots, dashes or underscores.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'Enter a valid email address.';
  return null;
}

function checkPassword(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Password must be at least 8 characters.';
  if (Buffer.byteLength(password) > 72) return 'Password is too long (72 characters at most).';
  return null;
}

const isDuplicate = (err) => err.code === 'SQLITE_CONSTRAINT_UNIQUE';

module.exports = { text, checkProfile, checkPassword, isDuplicate };
