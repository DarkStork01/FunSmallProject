// Shared by every logged-in page.
const timeFormat = new Intl.DateTimeFormat(dateLocale, { dateStyle: 'medium', timeStyle: 'short' });

// Show stored UTC times in the visitor's own time zone.
for (const el of document.querySelectorAll('time[datetime]')) {
  el.textContent = timeFormat.format(new Date(el.dateTime));
}

for (const form of document.querySelectorAll('form[data-confirm]')) {
  form.addEventListener('submit', (event) => {
    if (!confirm(form.dataset.confirm)) event.preventDefault();
  });
}

for (const form of document.querySelectorAll('form[data-autosubmit]')) {
  form.addEventListener('change', () => form.submit());
}
