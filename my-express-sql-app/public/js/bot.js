// Keeps the Bot page up to date while the bot runs. The settings are locked then, so reloading loses nothing.
(() => {
  const { shown } = document.currentScript.dataset; // the state and newest log entry this page was made with

  async function look() {
    try {
      const response = await fetch('/api/overview');
      if (response.status === 401) return location.replace('/login');
      if (response.ok) {
        const { bot, logs } = await response.json();
        if (`${bot.state} ${logs.length ? logs[0].id : 0}` !== shown) {
          // After a refused form this page has the form's address, and reloading that would send the form again.
          return location.pathname === '/bot' ? location.reload() : location.replace('/bot');
        }
        document.getElementById('bot-note').textContent = bot.note || '';
      }
    } catch {} // the server is away for a moment
    setTimeout(look, 2000);
  }
  look();
})();
