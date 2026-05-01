/* ============================================================
   DevX Admin Helper — Options Page Script
   ============================================================ */

'use strict';

// ---- Utilities -------------------------------------------------------

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function formatDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch (_) { return iso; }
}

function formatTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  } catch (_) { return ''; }
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function systemBadgeClass(system) {
  return 'badge-' + (system || 'other').toLowerCase();
}

function pageTypeSlug(pt) {
  return (pt || '').toLowerCase().replace(/[\s/]+/g, '-');
}

function localDateKey(iso) {
  // Returns "YYYY-MM-DD" in local time for grouping
  const d = new Date(iso);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}

function friendlyDate(isoDateKey) {
  const [y, m, d] = isoDateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const today = new Date(); today.setHours(0,0,0,0);
  const diff  = Math.round((today - date) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

// ---- Toast -----------------------------------------------------------

let toastTimer = null;
function showToast(msg, duration = 2500) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}

// ---- Storage helpers -------------------------------------------------

function loadAll() {
  return new Promise(resolve => {
    chrome.storage.local.get(['records','snippets','jqlQueries','journalNotes'], data => {
      resolve({
        records:      Array.isArray(data.records)      ? data.records      : [],
        snippets:     Array.isArray(data.snippets)     ? data.snippets     : [],
        jqlQueries:   Array.isArray(data.jqlQueries)   ? data.jqlQueries   : [],
        journalNotes: (typeof data.journalNotes === 'object' && data.journalNotes)
                        ? data.journalNotes : {},
      });
    });
  });
}

function saveAll(patch) {
  return new Promise(resolve => chrome.storage.local.set(patch, resolve));
}

function loadSnippets() {
  return new Promise(resolve => {
    chrome.storage.local.get('snippets', data => {
      if (Array.isArray(data.snippets) && data.snippets.length > 0) {
        resolve(data.snippets);
      } else {
        fetch(chrome.runtime.getURL('data/snippets.json'))
          .then(r => r.json())
          .then(defaults => { chrome.storage.local.set({ snippets: defaults }); resolve(defaults); })
          .catch(() => resolve([]));
      }
    });
  });
}

// ---- Nav panel tabs --------------------------------------------------

function initNavTabs() {
  document.querySelectorAll('.nav-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.panel;
      document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.nav-panel').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('panel-' + target).classList.add('active');
      if (target === 'snippets') renderSnippets();
      if (target === 'jql')      renderJqlQueries();
      if (target === 'journal')  renderJournal();
    });
  });
}

// ---- Records ---------------------------------------------------------

let allRecords = [];
let filterState = { keyword: '', system: '', pageType: '' };

function applyFilters(records) {
  const { keyword, system, pageType } = filterState;
  const kw = keyword.trim().toLowerCase();
  return records.filter(r => {
    if (system   && r.detectedSystem !== system)   return false;
    if (pageType && r.pageType       !== pageType) return false;
    if (kw) {
      const hay = [r.title, r.url, r.notes, ...(r.tags || [])].join(' ').toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    return true;
  });
}

async function renderRecords() {
  const { records } = await loadAll();
  allRecords = records;
  renderFilteredRecords();
}

function renderFilteredRecords() {
  const filtered  = applyFilters(allRecords);
  const container = document.getElementById('records-list');
  const countEl   = document.getElementById('records-count');

  countEl.textContent = `${filtered.length} of ${allRecords.length} records`;

  if (filtered.length === 0) {
    container.innerHTML = '<div class="empty-state">No records match your filters.</div>';
    return;
  }

  container.innerHTML = '';
  filtered.forEach(r => {
    const row = document.createElement('div');
    row.className = 'record-row';
    row.dataset.id = r.id;

    const tagsHtml = (r.tags || []).map(t => `<span class="tag-pill">${escapeHtml(t)}</span>`).join('');
    const notesPreview = r.notes
      ? `<div class="text-sm text-subtle mt-1" style="white-space:pre-wrap;max-height:3.6em;overflow:hidden;">${escapeHtml(r.notes)}</div>`
      : '';
    const screenshotHtml = r.screenshot
      ? `<img src="${r.screenshot}" class="record-screenshot-thumb" title="Click to enlarge" alt="screenshot" />`
      : '';

    row.innerHTML = `
      <div class="record-row-header">
        <span class="page-type-dot pt-${pageTypeSlug(r.pageType)}" title="${escapeHtml(r.pageType)}"></span>
        <span class="record-row-title" title="${escapeHtml(r.title)}">${escapeHtml(r.title)}</span>
        <span class="badge ${systemBadgeClass(r.detectedSystem)}">${escapeHtml(r.detectedSystem)}</span>
      </div>
      <div class="record-row-meta">
        <span class="text-xs text-muted">${escapeHtml(r.pageType)}</span>
        <span class="text-xs text-muted">·</span>
        <span class="text-xs text-muted">${formatDate(r.createdAt)}</span>
        ${tagsHtml ? `<span class="text-xs text-muted">·</span>${tagsHtml}` : ''}
      </div>
      <div class="record-row-url" title="${escapeHtml(r.url)}">${escapeHtml(r.url)}</div>
      ${notesPreview}
      ${screenshotHtml}
      <div class="record-row-actions">
        <button class="btn btn-ghost btn-xs edit-btn" data-id="${r.id}">Edit</button>
        <button class="btn btn-danger btn-xs delete-btn" data-id="${r.id}">Delete</button>
        ${r.url ? `<a class="btn btn-secondary btn-xs" href="${escapeHtml(r.url)}" target="_blank" rel="noopener">Open</a>` : ''}
      </div>
    `;

    // Screenshot lightbox
    const thumb = row.querySelector('.record-screenshot-thumb');
    if (thumb) {
      thumb.addEventListener('click', () => {
        document.getElementById('lightbox-img').src = r.screenshot;
        document.getElementById('lightbox').style.display = 'flex';
      });
    }

    container.appendChild(row);
  });

  container.querySelectorAll('.edit-btn').forEach(btn =>
    btn.addEventListener('click', () => openEditModal(btn.dataset.id)));
  container.querySelectorAll('.delete-btn').forEach(btn =>
    btn.addEventListener('click', () => deleteRecord(btn.dataset.id)));
}

async function deleteRecord(id) {
  if (!confirm('Delete this record? This cannot be undone.')) return;
  allRecords = allRecords.filter(r => r.id !== id);
  await saveAll({ records: allRecords });
  renderFilteredRecords();
  showToast('Record deleted.');
}

// ---- Edit modal ------------------------------------------------------

function openEditModal(id) {
  const r = allRecords.find(r => r.id === id);
  if (!r) return;
  document.getElementById('edit-record-id').value = r.id;
  document.getElementById('edit-title').value      = r.title    || '';
  document.getElementById('edit-url').value        = r.url      || '';
  document.getElementById('edit-notes').value      = r.notes    || '';
  document.getElementById('edit-tags').value       = (r.tags || []).join(', ');
  setSelectValue('edit-system',    r.detectedSystem);
  setSelectValue('edit-page-type', r.pageType);
  document.getElementById('edit-modal').style.display = 'flex';
}

function setSelectValue(id, val) {
  const sel = document.getElementById(id);
  for (const opt of sel.options) {
    if (opt.value === val) { sel.value = val; return; }
  }
}

function closeEditModal() {
  document.getElementById('edit-modal').style.display = 'none';
}

async function saveEditedRecord() {
  const id  = document.getElementById('edit-record-id').value;
  const idx = allRecords.findIndex(r => r.id === id);
  if (idx === -1) return;

  const tags = document.getElementById('edit-tags').value
    .split(',').map(t => t.trim()).filter(Boolean);

  allRecords[idx] = {
    ...allRecords[idx],
    title:          document.getElementById('edit-title').value.trim(),
    url:            document.getElementById('edit-url').value.trim(),
    detectedSystem: document.getElementById('edit-system').value,
    pageType:       document.getElementById('edit-page-type').value,
    notes:          document.getElementById('edit-notes').value.trim(),
    tags,
    updatedAt:      new Date().toISOString(),
  };

  await saveAll({ records: allRecords });
  closeEditModal();
  renderFilteredRecords();
  showToast('Record updated.');
}

function initEditModal() {
  document.getElementById('edit-modal-close').addEventListener('click', closeEditModal);
  document.getElementById('edit-cancel-btn').addEventListener('click', closeEditModal);
  document.getElementById('edit-save-btn').addEventListener('click', saveEditedRecord);
  document.getElementById('edit-modal').addEventListener('click', e => {
    if (e.target === document.getElementById('edit-modal')) closeEditModal();
  });
}

// ---- Filters ---------------------------------------------------------

function initFilters() {
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  document.getElementById('search-input').addEventListener('input', debounce(e => {
    filterState.keyword = e.target.value;
    renderFilteredRecords();
  }, 200));

  document.getElementById('filter-system').addEventListener('change', e => {
    filterState.system = e.target.value;
    renderFilteredRecords();
  });

  document.getElementById('filter-page-type').addEventListener('change', e => {
    filterState.pageType = e.target.value;
    renderFilteredRecords();
  });

  document.getElementById('clear-filters-btn').addEventListener('click', () => {
    filterState = { keyword: '', system: '', pageType: '' };
    document.getElementById('search-input').value     = '';
    document.getElementById('filter-system').value    = '';
    document.getElementById('filter-page-type').value = '';
    renderFilteredRecords();
  });
}

// ---- Snippets --------------------------------------------------------

let allSnippets = [];

async function renderSnippets() {
  allSnippets = await loadSnippets();
  const container = document.getElementById('snippets-manage-list');

  if (allSnippets.length === 0) {
    container.innerHTML = '<div class="empty-state">No snippets.</div>';
    return;
  }

  container.innerHTML = '';
  allSnippets.forEach(s => {
    const row = document.createElement('div');
    row.className = 'snippet-manage-row';
    row.dataset.id = s.id;
    row.innerHTML = `
      <div class="snippet-manage-body">
        <div class="snippet-label">${escapeHtml(s.label)}</div>
        <div class="snippet-text">${escapeHtml(s.text)}</div>
        <div class="snippet-edit-area" id="sn-edit-${s.id}">
          <div class="form-group">
            <label>Label</label>
            <input type="text" class="sn-label-input" value="${escapeHtml(s.label)}" />
          </div>
          <div class="form-group">
            <label>Text</label>
            <textarea class="sn-text-input" style="min-height:80px;">${escapeHtml(s.text)}</textarea>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-primary btn-sm sn-save-btn" data-id="${s.id}">Save</button>
            <button class="btn btn-secondary btn-sm sn-cancel-btn" data-id="${s.id}">Cancel</button>
          </div>
        </div>
      </div>
      <div class="snippet-manage-actions">
        <button class="btn btn-ghost btn-xs sn-edit-btn" data-id="${s.id}">Edit</button>
        <button class="btn btn-danger btn-xs sn-delete-btn" data-id="${s.id}">Delete</button>
      </div>
    `;
    container.appendChild(row);
  });

  container.querySelectorAll('.sn-edit-btn').forEach(btn =>
    btn.addEventListener('click', () =>
      document.getElementById(`sn-edit-${btn.dataset.id}`).classList.toggle('open')));
  container.querySelectorAll('.sn-cancel-btn').forEach(btn =>
    btn.addEventListener('click', () =>
      document.getElementById(`sn-edit-${btn.dataset.id}`).classList.remove('open')));
  container.querySelectorAll('.sn-save-btn').forEach(btn =>
    btn.addEventListener('click', () => saveSnippetEdit(btn.dataset.id)));
  container.querySelectorAll('.sn-delete-btn').forEach(btn =>
    btn.addEventListener('click', () => deleteSnippet(btn.dataset.id)));
}

async function saveSnippetEdit(id) {
  const area  = document.getElementById(`sn-edit-${id}`);
  const label = area.querySelector('.sn-label-input').value.trim();
  const text  = area.querySelector('.sn-text-input').value.trim();
  if (!label || !text) { showToast('Label and text are required.'); return; }
  const idx = allSnippets.findIndex(s => s.id === id);
  if (idx === -1) return;
  allSnippets[idx] = { ...allSnippets[idx], label, text };
  await saveAll({ snippets: allSnippets });
  await renderSnippets();
  showToast('Snippet updated.');
}

async function deleteSnippet(id) {
  if (!confirm('Delete this snippet?')) return;
  allSnippets = allSnippets.filter(s => s.id !== id);
  await saveAll({ snippets: allSnippets });
  await renderSnippets();
  showToast('Snippet deleted.');
}

function initAddSnippet() {
  document.getElementById('add-snippet-btn').addEventListener('click', async () => {
    const label = document.getElementById('new-snippet-label').value.trim();
    const text  = document.getElementById('new-snippet-text').value.trim();
    if (!label || !text) { showToast('Both label and text are required.'); return; }
    allSnippets.push({ id: generateId(), label, text });
    await saveAll({ snippets: allSnippets });
    document.getElementById('new-snippet-label').value = '';
    document.getElementById('new-snippet-text').value  = '';
    await renderSnippets();
    showToast('Snippet added.');
  });
  document.getElementById('clear-snippet-btn').addEventListener('click', () => {
    document.getElementById('new-snippet-label').value = '';
    document.getElementById('new-snippet-text').value  = '';
  });
}

// ---- JQL Queries -----------------------------------------------------

let allJqlQueries = [];

async function renderJqlQueries() {
  const { jqlQueries } = await loadAll();
  allJqlQueries = jqlQueries;
  const container = document.getElementById('jql-manage-list');

  if (allJqlQueries.length === 0) {
    container.innerHTML = '<div class="empty-state">No JQL queries yet. Add one below.</div>';
    return;
  }

  container.innerHTML = '';
  allJqlQueries.forEach(q => {
    const row = document.createElement('div');
    row.className = 'jql-manage-row';
    row.dataset.id = q.id;
    row.innerHTML = `
      <div class="jql-manage-body">
        <div class="jql-manage-name">${escapeHtml(q.name)}</div>
        <div class="jql-manage-query">${escapeHtml(q.jql)}</div>
        <div class="jql-edit-area" id="jql-edit-${q.id}">
          <div class="form-group">
            <label>Name</label>
            <input type="text" class="jql-name-input" value="${escapeHtml(q.name)}" />
          </div>
          <div class="form-group">
            <label>JQL</label>
            <textarea class="jql-query-input" style="min-height:60px;font-family:monospace;font-size:12px;">${escapeHtml(q.jql)}</textarea>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-primary btn-sm jql-save-btn" data-id="${q.id}">Save</button>
            <button class="btn btn-secondary btn-sm jql-cancel-btn" data-id="${q.id}">Cancel</button>
          </div>
        </div>
      </div>
      <div class="jql-manage-actions">
        <button class="btn btn-ghost btn-xs jql-edit-btn" data-id="${q.id}">Edit</button>
        <button class="btn btn-danger btn-xs jql-delete-btn" data-id="${q.id}">Delete</button>
      </div>
    `;
    container.appendChild(row);
  });

  container.querySelectorAll('.jql-edit-btn').forEach(btn =>
    btn.addEventListener('click', () =>
      document.getElementById(`jql-edit-${btn.dataset.id}`).classList.toggle('open')));
  container.querySelectorAll('.jql-cancel-btn').forEach(btn =>
    btn.addEventListener('click', () =>
      document.getElementById(`jql-edit-${btn.dataset.id}`).classList.remove('open')));
  container.querySelectorAll('.jql-save-btn').forEach(btn =>
    btn.addEventListener('click', () => saveJqlEdit(btn.dataset.id)));
  container.querySelectorAll('.jql-delete-btn').forEach(btn =>
    btn.addEventListener('click', () => deleteJqlQuery(btn.dataset.id)));
}

async function saveJqlEdit(id) {
  const area = document.getElementById(`jql-edit-${id}`);
  const name = area.querySelector('.jql-name-input').value.trim();
  const jql  = area.querySelector('.jql-query-input').value.trim();
  if (!name || !jql) { showToast('Name and JQL are required.'); return; }
  const idx = allJqlQueries.findIndex(q => q.id === id);
  if (idx === -1) return;
  allJqlQueries[idx] = { ...allJqlQueries[idx], name, jql };
  await saveAll({ jqlQueries: allJqlQueries });
  await renderJqlQueries();
  showToast('Query updated.');
}

async function deleteJqlQuery(id) {
  if (!confirm('Delete this JQL query?')) return;
  allJqlQueries = allJqlQueries.filter(q => q.id !== id);
  await saveAll({ jqlQueries: allJqlQueries });
  await renderJqlQueries();
  showToast('Query deleted.');
}

function initAddJqlQuery() {
  document.getElementById('add-jql-btn').addEventListener('click', async () => {
    const name = document.getElementById('new-jql-name').value.trim();
    const jql  = document.getElementById('new-jql-query').value.trim();
    if (!name || !jql) { showToast('Both name and JQL are required.'); return; }
    allJqlQueries.push({ id: generateId(), name, jql });
    await saveAll({ jqlQueries: allJqlQueries });
    document.getElementById('new-jql-name').value  = '';
    document.getElementById('new-jql-query').value = '';
    await renderJqlQueries();
    showToast('Query added.');
  });
  document.getElementById('clear-jql-btn').addEventListener('click', () => {
    document.getElementById('new-jql-name').value  = '';
    document.getElementById('new-jql-query').value = '';
  });
}

// ---- Journal ---------------------------------------------------------

// journalNotes is { "2026-05-01": "free text..." }
let journalNotes = {};

async function renderJournal() {
  const days      = parseInt(document.getElementById('journal-days-select').value, 10);
  const { records, journalNotes: notes } = await loadAll();
  journalNotes = notes;

  const container = document.getElementById('journal-list');

  // Filter records by date range
  const cutoff = days > 0 ? Date.now() - days * 86400000 : 0;
  const filtered = records.filter(r => new Date(r.createdAt).getTime() >= cutoff);

  if (filtered.length === 0 && Object.keys(journalNotes).length === 0) {
    container.innerHTML = '<div class="empty-state">No records in this date range.</div>';
    return;
  }

  // Collect all unique day keys from records + journal notes
  const daySet = new Set(filtered.map(r => localDateKey(r.createdAt)));
  Object.keys(journalNotes).forEach(k => {
    if (days === 0 || new Date(k).getTime() >= cutoff) daySet.add(k);
  });

  // Sort days descending (newest first)
  const days_sorted = [...daySet].sort((a, b) => (a < b ? 1 : -1));

  // Group records by day key
  const byDay = {};
  filtered.forEach(r => {
    const key = localDateKey(r.createdAt);
    (byDay[key] = byDay[key] || []).push(r);
  });

  container.innerHTML = '';

  days_sorted.forEach(dayKey => {
    const dayRecords = byDay[dayKey] || [];
    const section    = document.createElement('div');
    section.className = 'journal-day';

    const noteText = journalNotes[dayKey] || '';

    section.innerHTML = `
      <div class="journal-day-header">
        <span class="journal-day-date">${friendlyDate(dayKey)}</span>
        <span class="journal-day-count">${dayRecords.length} record${dayRecords.length !== 1 ? 's' : ''}</span>
        <span class="text-xs text-muted">${dayKey}</span>
      </div>
      <div class="journal-note-wrap">
        <textarea class="journal-note-ta" data-day="${dayKey}" placeholder="Daily notes for ${dayKey}…">${escapeHtml(noteText)}</textarea>
        <div class="journal-note-saved" id="note-saved-${dayKey}"></div>
      </div>
      <div class="journal-records-list">
        ${dayRecords.length === 0 ? '' : dayRecords.map(r => `
          <div class="journal-record">
            <span class="journal-record-dot page-type-dot pt-${pageTypeSlug(r.pageType)}" title="${escapeHtml(r.pageType)}"></span>
            <div class="journal-record-body">
              <div class="journal-record-title" title="${escapeHtml(r.title)}">${escapeHtml(r.title)}</div>
              <div class="journal-record-meta">
                <span class="badge ${systemBadgeClass(r.detectedSystem)}" style="font-size:10px;padding:1px 6px;">${escapeHtml(r.detectedSystem)}</span>
                <span class="journal-record-time">${formatTime(r.createdAt)}</span>
                ${(r.tags||[]).map(t => `<span class="tag-pill">${escapeHtml(t)}</span>`).join('')}
              </div>
              ${r.notes ? `<div class="text-xs text-muted mt-1" style="white-space:pre-wrap;max-height:2.8em;overflow:hidden;">${escapeHtml(r.notes)}</div>` : ''}
            </div>
          </div>
        `).join('')}
      </div>
    `;
    container.appendChild(section);
  });

  // Wire up auto-saving journal notes
  container.querySelectorAll('.journal-note-ta').forEach(ta => {
    let saveTimer = null;
    ta.addEventListener('input', () => {
      const key  = ta.dataset.day;
      const text = ta.value;
      clearTimeout(saveTimer);
      saveTimer = setTimeout(async () => {
        if (text.trim()) {
          journalNotes[key] = text;
        } else {
          delete journalNotes[key];
        }
        await saveAll({ journalNotes });
        const indicator = document.getElementById(`note-saved-${key}`);
        if (indicator) {
          indicator.textContent = '✓ Saved';
          setTimeout(() => { indicator.textContent = ''; }, 2000);
        }
      }, 600);
    });
  });
}

function initJournalControls() {
  document.getElementById('journal-days-select').addEventListener('change', renderJournal);
}

// ---- Export ----------------------------------------------------------

document.getElementById('export-btn').addEventListener('click', async () => {
  try {
    const data = await loadAll();
    const blob  = new Blob(
      [JSON.stringify({ ...data, exportedAt: new Date().toISOString() }, null, 2)],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a   = Object.assign(document.createElement('a'), {
      href:     url,
      download: `devx-admin-helper-export-${new Date().toISOString().slice(0,10)}.json`,
    });
    a.click();
    URL.revokeObjectURL(url);
    showToast('Data exported.');
  } catch (err) {
    console.error('[DevX] Export failed:', err);
    showToast('Export failed. Check console.');
  }
});

// ---- Import ----------------------------------------------------------

document.getElementById('import-file').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  const statusEl = document.getElementById('import-status');
  statusEl.textContent = 'Reading file…';

  try {
    const parsed = JSON.parse(await file.text());

    const importRecords      = Array.isArray(parsed.records)    ? parsed.records    : [];
    const importSnippets     = Array.isArray(parsed.snippets)   ? parsed.snippets   : [];
    const importJqlQueries   = Array.isArray(parsed.jqlQueries) ? parsed.jqlQueries : [];
    const importJournalNotes = (typeof parsed.journalNotes === 'object' && parsed.journalNotes)
                                 ? parsed.journalNotes : {};

    const { records: existing } = await loadAll();
    const existingIds  = new Set(existing.map(r => r.id));
    const newRecords   = importRecords.filter(r => !existingIds.has(r.id));
    const merged       = [...existing, ...newRecords]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    await saveAll({
      records:      merged,
      snippets:     importSnippets,
      jqlQueries:   importJqlQueries,
      journalNotes: importJournalNotes,
    });

    // Refresh in-memory caches
    allRecords     = merged;
    allSnippets    = importSnippets;
    allJqlQueries  = importJqlQueries;
    journalNotes   = importJournalNotes;
    renderFilteredRecords();

    statusEl.textContent =
      `✓ Imported ${newRecords.length} new records, ${importSnippets.length} snippets, ` +
      `${importJqlQueries.length} JQL queries.`;
    showToast('Import complete.');
  } catch (err) {
    console.error('[DevX] Import failed:', err);
    statusEl.textContent = '✗ Import failed — invalid JSON?';
    showToast('Import failed. Check the file format.');
  }
  e.target.value = '';
});

// ---- Init ------------------------------------------------------------

async function init() {
  initNavTabs();
  initFilters();
  initEditModal();
  initAddSnippet();
  initAddJqlQuery();
  initJournalControls();
  await renderRecords();
}

init();
