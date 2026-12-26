// Keeps the Bot page up to date. The bot can also be started, stopped and set up elsewhere, for example in Telegram.
(() => {
  const { shown } = document.currentScript.dataset; // what this page was made with
  const note = document.getElementById('bot-note');

  // Reloading would lose what was typed into the settings. After a mistake in them, the page shows them still unsaved.
  let edited = location.pathname === '/bot/settings';
  document.querySelector('form[action="/bot/settings"]').addEventListener('input', () => { edited = true; });

  async function look() {
    try {
      const response = await fetch('/bot/state');
      if (response.redirected) return location.replace('/login');
      if (response.ok) {
        const now = await response.json();
        const changed = now.shown !== shown;
        // After a refused form this page has the form's address, and reloading that would send the form again.
        if (changed && !edited) return location.pathname === '/bot' ? location.reload() : location.replace('/bot');
        if (!changed) note.textContent = now.note || '';
        else if (!note.querySelector('a')) {
          const link = Object.assign(document.createElement('a'), { href: '/bot', textContent: say('Show it') });
          note.replaceChildren(say('Something has changed.'), ' ', link, '. ', say('Settings that you did not save are lost then.'));
        }
      }
    } catch {} // the server is away for a moment
    setTimeout(look, 2000);
  }
  look();
})();
