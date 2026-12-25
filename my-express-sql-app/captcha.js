// The "I'm not a robot" check on the login page.
// Admins turn it on and off on the Security page. It also needs both reCAPTCHA keys in .env.
// CAPTCHA_ENABLED=false in .env always turns it off, in case it ever locks everyone out.
const db = require('./db');

const siteKey = process.env.RECAPTCHA_SITE_KEY;
const secretKey = process.env.RECAPTCHA_SECRET_KEY;

// Why the switch cannot be used, or null when it can.
const blocked =
  process.env.CAPTCHA_ENABLED === 'false' ? 'CAPTCHA_ENABLED=false in the .env file keeps it off. Remove that line and restart the app to use this button.'
  : !siteKey || !secretKey ? 'The reCAPTCHA keys are missing from the .env file.'
  : null;

const isOn = () => !blocked && db.settings.getCaptcha();

async function passed(answer) {
  if (typeof answer !== 'string' || !answer) return false;
  const response = await fetch('https://www.google.com/recaptcha/api/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: secretKey, response: answer }),
    signal: AbortSignal.timeout(10_000),
  });
  return (await response.json()).success === true;
}

module.exports = { siteKey, blocked, isOn, passed };
