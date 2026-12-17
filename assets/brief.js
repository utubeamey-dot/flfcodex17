// Submits studio brief & services enquiry forms directly to /api/contact.
for (const form of document.querySelectorAll('.studio-form')) {
  const status = form.querySelector('output');
  const copy = form.querySelector('.copy-brief');
  const submitBtn = form.querySelector('button[type="submit"]');

  const brief = () => {
    const fields = new FormData(form);
    return [
      'Name: ' + fields.get('name'),
      'Email: ' + fields.get('email'),
      fields.has('discipline') && 'Discipline: ' + fields.get('discipline'),
      '\r\n' + fields.get('brief'),
    ]
      .filter(Boolean)
      .join('\r\n');
  };

  form.addEventListener('input', () => {
    if (status) status.textContent = '';
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    const fd = new FormData(form);
    const name = String(fd.get('name') || '').trim();
    const email = String(fd.get('email') || '').trim();
    const discipline = String(fd.get('discipline') || '').trim();
    const message = String(fd.get('brief') || '').trim();

    const isServices = form.id === 'services-enquiry-form';
    const fieldsObj = {};
    if (discipline) fieldsObj['Service of Interest'] = discipline;

    if (submitBtn) submitBtn.disabled = true;
    if (status) status.textContent = 'Sending your brief...';

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: window.location.pathname || '/',
          formType: isServices ? 'services' : 'studio-brief',
          formTitle: isServices ? 'Services Enquiry' : 'Start a Film Brief',
          name,
          email,
          company: '',
          message,
          nda: false,
          fields: fieldsObj,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (status) {
          status.textContent =
            data.error || 'Could not send your brief. Please try again.';
        }
        return;
      }
      form.reset();
      if (status) {
        status.textContent =
          'Thank you — your brief has been received. A producer will reply within one business day.';
      }
    } catch {
      if (status) {
        status.textContent =
          'Network error while sending. Copy your brief or try again shortly.';
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  if (navigator.clipboard && copy) {
    copy.hidden = false;
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(brief());
        if (status) {
          status.textContent =
            'Brief copied. You can also paste it into an email to the studio.';
        }
      } catch {
        if (status) {
          status.textContent =
            'Clipboard access is unavailable. Select and copy your text manually.';
        }
      }
    });
  }
}
