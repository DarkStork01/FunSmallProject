// Show / hide a password on the Users page.
for (const button of document.querySelectorAll('button[data-password]')) {
  const output = button.previousElementSibling;
  button.addEventListener('click', async () => {
    if (output.textContent) {
      output.textContent = '';
      button.textContent = 'Show';
      return;
    }
    button.disabled = true;
    try {
      const response = await fetch(button.dataset.password, { method: 'POST' });
      if (!response.ok || response.redirected) throw new Error(`Server answered ${response.status}`);
      const { password } = await response.json();
      if (password === null) {
        button.replaceWith('Not available');
        return;
      }
      output.textContent = password;
      button.textContent = 'Hide';
    } catch (err) {
      console.error(err);
      alert('Could not load the password. Reload the page and try again.');
    } finally {
      button.disabled = false;
    }
  });
}
