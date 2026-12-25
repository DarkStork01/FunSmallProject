// Requests to Telegram: https://core.telegram.org/bots/api
const { setTimeout: sleep } = require('timers/promises');

// The token gives full control over the Telegram bot. It leaves this file only in the address of a request, and is
// taken out of the environment so that no program started by this app can see it.
const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
delete process.env.TELEGRAM_BOT_TOKEN;

const KEEP_TRYING = 24 * 3600_000;

// code: Telegram's number for what is wrong, or 0 when it could not be reached. wait: how many seconds it wants to be left alone.
const failure = (message, code, wait = 0) => Object.assign(new Error(message), { code, wait });

async function call(method, params = {}, seconds = 15) {
  let answer;
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(seconds * 1000),
    });
    answer = await response.json();
  } catch (err) {
    // Only the kind of error, never the error itself: that could contain the address, and so the token.
    throw failure(`Telegram cannot be reached (${err.cause?.code || err.name})`, 0);
  }
  if (!answer.ok) throw failure(`Telegram refused ${method}: ${answer.description}`, answer.error_code, answer.parameters?.retry_after);
  return answer.result;
}

// For what has to arrive, such as the result of an order: tries again while Telegram cannot be reached or is busy, and
// while it is still wanted.
async function deliver(method, params, wanted = () => true) {
  const giveUp = Date.now() + KEEP_TRYING;
  for (let pause = 1; ; pause = Math.min(pause * 2, 60)) {
    try {
      return await call(method, params);
    } catch (err) {
      const mayWork = err.code === 0 || err.code === 429 || err.code >= 500;
      if (!mayWork || !wanted() || Date.now() > giveUp) throw err;
      await sleep(Math.max(pause, err.wait) * 1000);
    }
  }
}

module.exports = {
  hasToken: token !== '',
  looksRight: /^\d{5,}:[\w-]{30,}$/.test(token),
  call,
  deliver,
};
