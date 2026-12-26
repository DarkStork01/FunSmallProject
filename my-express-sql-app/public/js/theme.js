// Light/dark switch. Loaded in <head> so the saved theme applies before the page is drawn.
// Until the visitor uses the switch, the page follows the computer's own setting.
// Charts redraw on the "themechange" event; currentTheme() is 'light' or 'dark'.
(() => {
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const current = () => root.dataset.theme || (system.matches ? 'dark' : 'light');
  window.currentTheme = current;

  try {
    const saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') root.dataset.theme = saved;
  } catch {} // storage is blocked: the switch still works for this page

  document.addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById('theme');
    const label = () => { button.textContent = current() === 'dark' ? say('Light theme') : say('Dark theme'); };
    const changed = () => {
      label();
      document.dispatchEvent(new Event('themechange'));
    };
    button.hidden = false;
    label();
    system.addEventListener('change', changed);
    button.addEventListener('click', () => {
      root.dataset.theme = current() === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem('theme', root.dataset.theme); } catch {}
      changed();
    });
  });
})();
