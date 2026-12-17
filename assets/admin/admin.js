// Fire Light Films Admin Console — strictly in-memory Bearer token, safe DOM rendering.

const STATUS_LABELS = {
  new: 'New',
  in_review: 'In review',
  replied: 'Replied',
  archived: 'Archived',
};

const FORM_LABELS = {
  pigeon: 'Pigeon — Quick hello',
  owl: 'Owl — Creative idea',
  script: 'Script share',
  eagle: 'Eagle — Coordination',
  files: 'File delivery',
  dragon: 'Dragon — Production brief',
  call: 'Call request',
  visit: 'Studio visit',
  'studio-brief': 'Homepage brief',
  services: 'Services enquiry',
  contact: 'Contact form',
};

// In-memory session state (never written to localStorage or sessionStorage)
let authToken = null;
let currentUser = '';
let authMode = 'claimed';
let allSubmissions = [];
let selectedId = null;
let activeStatusFilter = 'all';
let activeFormFilter = 'all';
let searchQuery = '';

const $ = (id) => document.getElementById(id);

const authView = $('auth-view');
const authHeading = $('auth-heading');
const authSubtitle = $('auth-subtitle');
const authForm = $('auth-form');
const authUsername = $('auth-username');
const authPassword = $('auth-password');
const confirmField = $('confirm-password-field');
const authPasswordConfirm = $('auth-password-confirm');
const togglePasswordBtn = $('toggle-password');
const authError = $('auth-error');
const authSubmit = $('auth-submit');

const workspaceView = $('workspace-view');
const signedInUserEl = $('signed-in-user');
const exportCsvBtn = $('export-csv-btn');
const signoutBtn = $('signout-btn');

const countTotalEl = $('count-total');
const countNewEl = $('count-new');
const countReviewEl = $('count-review');
const countRepliedEl = $('count-replied');
const countArchivedEl = $('count-archived');

const searchInput = $('search-input');
const formFilter = $('form-filter');
const refreshBtn = $('refresh-btn');
const workspaceBanner = $('workspace-banner');
const listLoading = $('list-loading');
const submissionsList = $('submissions-list');
const emptyState = $('empty-state');
const emptyTitle = $('empty-title');
const emptyBody = $('empty-body');
const clearFiltersBtn = $('clear-filters-btn');

const detailEmpty = $('detail-empty');
const detailContent = $('detail-content');
const detailName = $('detail-name');
const detailMeta = $('detail-meta');
const detailReplyLink = $('detail-reply-link');
const detailCopyBtn = $('detail-copy-btn');
const detailMessage = $('detail-message');
const detailFieldsSection = $('detail-fields-section');
const detailFields = $('detail-fields');
const detailStatus = $('detail-status');
const detailNotes = $('detail-notes');
const saveWorkflowBtn = $('save-workflow-btn');
const saveFeedback = $('save-feedback');
const deleteBtn = $('delete-btn');
const confirmDeleteBtn = $('confirm-delete-btn');
const cancelDeleteBtn = $('cancel-delete-btn');

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function formatShortDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

function isSafeHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function showAuthError(message) {
  authError.textContent = message;
  authError.hidden = !message;
}

function showWorkspaceBanner(message) {
  workspaceBanner.textContent = message;
  workspaceBanner.hidden = !message;
}

function setAuthModeUI(mode) {
  authMode = mode;
  const isSetup = mode === 'setup_required';
  authHeading.textContent = isSetup ? 'Set Up Admin Access' : 'Admin Sign In';
  authSubtitle.textContent = isSetup
    ? 'Create the admin username and password for this studio console. This one-time setup locks automatically once saved.'
    : 'Sign in with your studio credentials to review contact form responses.';
  confirmField.hidden = !isSetup;
  authPasswordConfirm.required = isSetup;
  authPassword.autocomplete = isSetup ? 'new-password' : 'current-password';
  authSubmit.textContent = isSetup ? 'Create admin account' : 'Sign in';
  showAuthError('');
}

function showAuthScreen() {
  authToken = null;
  currentUser = '';
  allSubmissions = [];
  selectedId = null;
  workspaceView.hidden = true;
  authView.hidden = false;
  authForm.reset();
  authUsername.focus();
}

function showWorkspaceScreen() {
  authView.hidden = true;
  workspaceView.hidden = false;
  signedInUserEl.textContent = currentUser ? `Signed in as ${currentUser}` : '';
}

async function apiFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && authToken) {
    showAuthScreen();
    await loadAuthStatus();
    showAuthError('Your session expired. Please sign in again.');
    throw new Error('Unauthorized');
  }
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

async function loadAuthStatus() {
  try {
    const res = await fetch('/api/admin/status');
    const data = await res.json();
    setAuthModeUI(data.mode || 'claimed');
  } catch {
    setAuthModeUI('claimed');
  }
}

function updateCounts() {
  const counts = { total: allSubmissions.length, new: 0, in_review: 0, replied: 0, archived: 0 };
  for (const item of allSubmissions) {
    if (item.status in counts) counts[item.status] += 1;
  }
  countTotalEl.textContent = String(counts.total);
  countNewEl.textContent = String(counts.new);
  countReviewEl.textContent = String(counts.in_review);
  countRepliedEl.textContent = String(counts.replied);
  countArchivedEl.textContent = String(counts.archived);
}

function getFilteredSubmissions() {
  const q = searchQuery.trim().toLowerCase();
  return allSubmissions.filter((item) => {
    if (activeStatusFilter !== 'all' && item.status !== activeStatusFilter) {
      return false;
    }
    if (activeFormFilter !== 'all' && item.formType !== activeFormFilter) {
      return false;
    }
    if (!q) return true;
    const extraText = Object.entries(item.fields || {})
      .map(([k, v]) => `${k} ${v}`)
      .join(' ');
    const haystack = [
      item.name,
      item.email,
      item.company,
      item.message,
      item.formTitle,
      item.formType,
      item.notes,
      extraText,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

function renderList() {
  const filtered = getFilteredSubmissions();
  submissionsList.replaceChildren();

  if (filtered.length === 0) {
    emptyState.hidden = false;
    const hasFilters =
      activeStatusFilter !== 'all' ||
      activeFormFilter !== 'all' ||
      searchQuery.trim().length > 0;
    emptyTitle.textContent = hasFilters ? 'No matching responses' : 'No responses yet';
    emptyBody.textContent = hasFilters
      ? 'Try clearing your search or status filter to view all website submissions.'
      : 'When visitors submit a brief or enquiry on the website, it will appear here immediately.';
    clearFiltersBtn.hidden = !hasFilters;
    if (!allSubmissions.some((s) => s.id === selectedId)) {
      selectedId = null;
      renderDetail();
    }
    return;
  }

  emptyState.hidden = true;
  const fragment = document.createDocumentFragment();

  for (const item of filtered) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'submission-row';
    if (item.id === selectedId) btn.classList.add('is-selected');
    btn.setAttribute('aria-pressed', String(item.id === selectedId));

    const top = document.createElement('div');
    top.className = 'row-top';

    const nameEl = document.createElement('span');
    nameEl.className = 'row-name';
    nameEl.textContent = item.name || 'Unnamed sender';

    const dateEl = document.createElement('span');
    dateEl.className = 'row-date';
    dateEl.textContent = formatShortDate(item.createdAt);

    top.append(nameEl, dateEl);

    const meta = document.createElement('div');
    meta.className = 'row-meta';

    const statusSpan = document.createElement('span');
    statusSpan.className = `status-text status-${item.status}`;
    statusSpan.textContent = STATUS_LABELS[item.status] || item.status;

    const sep1 = document.createElement('span');
    sep1.setAttribute('aria-hidden', 'true');
    sep1.textContent = '·';

    const formSpan = document.createElement('span');
    formSpan.textContent = FORM_LABELS[item.formType] || item.formTitle || 'Enquiry';

    meta.append(statusSpan, sep1, formSpan);

    if (item.company) {
      const sep2 = document.createElement('span');
      sep2.setAttribute('aria-hidden', 'true');
      sep2.textContent = '·';
      const companySpan = document.createElement('span');
      companySpan.textContent = item.company;
      meta.append(sep2, companySpan);
    }

    const preview = document.createElement('p');
    preview.className = 'row-preview';
    preview.textContent = item.message || item.email || '';

    btn.append(top, meta, preview);
    btn.addEventListener('click', () => {
      selectedId = item.id;
      resetDeleteConfirm();
      saveFeedback.textContent = '';
      renderList();
      renderDetail();
    });

    fragment.append(btn);
  }

  submissionsList.append(fragment);
}

function resetDeleteConfirm() {
  deleteBtn.hidden = false;
  confirmDeleteBtn.hidden = true;
  cancelDeleteBtn.hidden = true;
}

function renderDetail() {
  const item = allSubmissions.find((s) => s.id === selectedId);
  if (!item) {
    detailEmpty.hidden = false;
    detailContent.hidden = true;
    return;
  }

  detailEmpty.hidden = true;
  detailContent.hidden = false;

  detailName.textContent = item.name || 'Unnamed sender';

  const metaParts = [
    item.email,
    item.company,
    FORM_LABELS[item.formType] || item.formTitle,
    formatDate(item.createdAt),
  ].filter(Boolean);
  if (item.nda) metaParts.push('NDA requested');
  detailMeta.textContent = metaParts.join(' · ');

  const subject = `Re: Fire Light Films — ${item.formTitle || 'Your enquiry'}`;
  if (item.email && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(item.email)) {
    detailReplyLink.href = `mailto:${encodeURIComponent(item.email)}?subject=${encodeURIComponent(subject)}`;
    detailReplyLink.hidden = false;
  } else {
    detailReplyLink.hidden = true;
  }

  detailMessage.textContent = item.message || 'No message body included.';

  detailFields.replaceChildren();
  const skipKeys = new Set(['Name', 'Email', 'Company', 'Message', 'Brief', 'Idea', 'Feedback', 'Notes']);
  const extraEntries = Object.entries(item.fields || {}).filter(
    ([k, v]) => !skipKeys.has(k) && v,
  );
  if (item.source) {
    extraEntries.push(['Page', item.source]);
  }
  if (item.nda) {
    extraEntries.push(['NDA', 'Requested prior to sharing confidential material']);
  }

  if (extraEntries.length > 0) {
    detailFieldsSection.hidden = false;
    const frag = document.createDocumentFragment();
    for (const [key, val] of extraEntries) {
      const pair = document.createElement('div');
      pair.className = 'field-pair';
      const dt = document.createElement('dt');
      dt.textContent = key;
      const dd = document.createElement('dd');
      if (isSafeHttpUrl(val)) {
        const a = document.createElement('a');
        a.href = val;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = val;
        dd.append(a);
      } else {
        dd.textContent = val;
      }
      pair.append(dt, dd);
      frag.append(pair);
    }
    detailFields.append(frag);
  } else {
    detailFieldsSection.hidden = true;
  }

  detailStatus.value = item.status || 'new';
  detailNotes.value = item.notes || '';
  resetDeleteConfirm();
}

async function fetchSubmissions() {
  showWorkspaceBanner('');
  listLoading.hidden = false;
  submissionsList.hidden = true;
  emptyState.hidden = true;
  try {
    const data = await apiFetch('/api/admin/submissions');
    allSubmissions = Array.isArray(data.submissions) ? data.submissions : [];
    if (!selectedId && allSubmissions.length > 0) {
      selectedId = allSubmissions[0].id;
    } else if (selectedId && !allSubmissions.some((s) => s.id === selectedId)) {
      selectedId = allSubmissions.length > 0 ? allSubmissions[0].id : null;
    }
    updateCounts();
    renderList();
    renderDetail();
  } catch (err) {
    if (err.message !== 'Unauthorized') {
      showWorkspaceBanner(err.message || 'Could not load responses.');
    }
  } finally {
    listLoading.hidden = true;
    submissionsList.hidden = false;
  }
}

function escapeCsvCell(value) {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function exportCsv() {
  const rows = getFilteredSubmissions();
  if (rows.length === 0) {
    showWorkspaceBanner('No responses to export for the current filter.');
    return;
  }
  const headers = [
    'Date',
    'Status',
    'Form',
    'Source Page',
    'Name',
    'Email',
    'Company',
    'NDA',
    'Message',
    'Additional Fields',
    'Producer Notes',
  ];
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const item of rows) {
    const extra = Object.entries(item.fields || {})
      .map(([k, v]) => `${k}: ${v}`)
      .join(' | ');
    lines.push(
      [
        item.createdAt,
        STATUS_LABELS[item.status] || item.status,
        FORM_LABELS[item.formType] || item.formTitle,
        item.source,
        item.name,
        item.email,
        item.company,
        item.nda ? 'Yes' : 'No',
        item.message,
        extra,
        item.notes,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `firelight-contact-responses-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// Event wiring
togglePasswordBtn.addEventListener('click', () => {
  const showing = authPassword.type === 'text';
  authPassword.type = showing ? 'password' : 'text';
  togglePasswordBtn.textContent = showing ? 'Show' : 'Hide';
  togglePasswordBtn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
});

authForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  showAuthError('');

  const username = authUsername.value.trim();
  const password = authPassword.value;

  if (!username || !password) {
    showAuthError('Please enter both username and password.');
    return;
  }

  if (authMode === 'setup_required') {
    if (password.length < 6) {
      showAuthError('Password must be at least 6 characters.');
      return;
    }
    if (password !== authPasswordConfirm.value) {
      showAuthError('Passwords do not match.');
      return;
    }
  }

  authSubmit.disabled = true;
  try {
    const endpoint =
      authMode === 'setup_required' ? '/api/admin/bootstrap' : '/api/admin/login';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (data.mode === 'setup_required') {
        setAuthModeUI('setup_required');
      }
      showAuthError(data.error || 'Authentication failed.');
      return;
    }
    authToken = data.token;
    currentUser = data.username || username;
    authMode = data.mode || 'claimed';
    showWorkspaceScreen();
    await fetchSubmissions();
  } catch {
    showAuthError('Could not reach the server. Please try again.');
  } finally {
    authSubmit.disabled = false;
  }
});

signoutBtn.addEventListener('click', async () => {
  try {
    if (authToken) {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
    }
  } catch {
    // Clear local memory regardless
  }
  showAuthScreen();
  await loadAuthStatus();
});

searchInput.addEventListener('input', () => {
  searchQuery = searchInput.value;
  renderList();
});

document.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeStatusFilter = btn.dataset.status || 'all';
    document.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('is-active', b === btn);
    });
    renderList();
  });
});

formFilter.addEventListener('change', () => {
  activeFormFilter = formFilter.value;
  renderList();
});

clearFiltersBtn.addEventListener('click', () => {
  searchQuery = '';
  searchInput.value = '';
  activeStatusFilter = 'all';
  activeFormFilter = 'all';
  formFilter.value = 'all';
  document.querySelectorAll('.seg-btn').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.status === 'all');
  });
  renderList();
});

refreshBtn.addEventListener('click', () => {
  fetchSubmissions();
});

exportCsvBtn.addEventListener('click', exportCsv);

detailCopyBtn.addEventListener('click', async () => {
  const item = allSubmissions.find((s) => s.id === selectedId);
  if (!item) return;
  const lines = [
    `Name: ${item.name}`,
    `Email: ${item.email}`,
    item.company ? `Company: ${item.company}` : '',
    `Form: ${FORM_LABELS[item.formType] || item.formTitle}`,
    `Date: ${formatDate(item.createdAt)}`,
    item.nda ? 'NDA: Requested' : '',
    '',
    item.message,
  ].filter((line) => line !== '');
  try {
    await navigator.clipboard.writeText(lines.join('\n'));
    detailCopyBtn.textContent = 'Copied';
    setTimeout(() => {
      detailCopyBtn.textContent = 'Copy';
    }, 1800);
  } catch {
    showWorkspaceBanner('Clipboard access is unavailable in this browser.');
  }
});

saveWorkflowBtn.addEventListener('click', async () => {
  if (!selectedId) return;
  saveWorkflowBtn.disabled = true;
  saveFeedback.textContent = 'Saving...';
  try {
    const data = await apiFetch(`/api/admin/submissions/${encodeURIComponent(selectedId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: detailStatus.value,
        notes: detailNotes.value,
      }),
    });
    const idx = allSubmissions.findIndex((s) => s.id === selectedId);
    if (idx !== -1 && data.submission) {
      allSubmissions[idx] = data.submission;
    }
    updateCounts();
    renderList();
    renderDetail();
    saveFeedback.textContent = 'Saved';
  } catch (err) {
    saveFeedback.textContent = '';
    if (err.message !== 'Unauthorized') {
      showWorkspaceBanner(err.message || 'Could not save changes.');
    }
  } finally {
    saveWorkflowBtn.disabled = false;
  }
});

deleteBtn.addEventListener('click', () => {
  deleteBtn.hidden = true;
  confirmDeleteBtn.hidden = false;
  cancelDeleteBtn.hidden = false;
});

cancelDeleteBtn.addEventListener('click', resetDeleteConfirm);

confirmDeleteBtn.addEventListener('click', async () => {
  if (!selectedId) return;
  confirmDeleteBtn.disabled = true;
  try {
    await apiFetch(`/api/admin/submissions/${encodeURIComponent(selectedId)}`, {
      method: 'DELETE',
    });
    allSubmissions = allSubmissions.filter((s) => s.id !== selectedId);
    selectedId = allSubmissions.length > 0 ? allSubmissions[0].id : null;
    updateCounts();
    renderList();
    renderDetail();
  } catch (err) {
    if (err.message !== 'Unauthorized') {
      showWorkspaceBanner(err.message || 'Could not delete response.');
    }
  } finally {
    confirmDeleteBtn.disabled = false;
    resetDeleteConfirm();
  }
});

// Boot
async function boot() {
  await loadAuthStatus();
  showAuthScreen();
}

boot();
