/* ============================================================
   DevX Admin Helper — Options Page Script
   ============================================================ */

'use strict';

// ---- Utilities -------------------------------------------------------

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function systemBadgeClass(system) {
  return 'badge-' + (system || 'other').toLowerCase();
}

function pageTypeSlug(pt) {
  return (pt || '').toLowerCase().replace(/[\s/]+/g, '-');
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
    chrome.storage.local.get(['records', 'snippets'], data => {
      const records  = Array.isArray(data.records)  ? data.records  : [];
      const snippets = Array.isArray(data.snippets) ? data.snippets : [];
      resolve({ records, snippets });
    });
  });
}

function saveAll(records, snippets) {
  return new Promise(resolve => {
    chrome.storage.local.set({ records, snippets }, resolve);
  });
}

function loadSnippets() {
  return new Promise(resolve => {
    chrome.storage.local.get('snippets', data => {
      if (Array.isArray(data.snippets) && data.snippets.length > 0) {
        resolve(data.snippets);
      } else {
        fetch(chrome.runtime.getURL('data/snippets.json'))
          .then(r => r.json())
          .then(defaults => {
            chrome.storage.local.set({ snippets: defaults });
            resolve(defaults);
          })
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
      const haystack = [r.title, r.url, r.notes, ...(r.tags || [])].join(' ').toLowerCase();
      if (!haystack.includes(kw)) return false;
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
  const filtered = applyFilters(allRecords);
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
      <div class="record-row-actions">
        <button class="btn btn-ghost btn-xs edit-btn" data-id="${r.id}">Edit</button>
        <button class="btn btn-danger btn-xs delete-btn" data-id="${r.id}">Delete</button>
        ${r.url ? `<a class="btn btn-secondary btn-xs" href="${escapeHtml(r.url)}" target="_blank" rel="noopener">Open</a>` : ''}
      </div>
    `;

    container.appendChild(row);
  });

  // Wire up edit / delete
  container.querySelectorAll('.edit-btn').forEach(btn => {
    btn.addEventListener('click', () => openEditModal(btn.dataset.id));
  });
  container.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', () => deleteRecord(btn.dataset.id));
  });
}

async function deleteRecord(id) {
  if (!confirm('Delete this record? This cannot be undone.')) return;
  allRecords = allRecords.filter(r => r.id !== id);
  const { snippets } = await loadAll();
  await saveAll(allRecords, snippets);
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
  const id = document.getElementById('edit-record-id').value;
  const idx = allRecords.findIndex(r => r.id === id);
  if (idx === -1) return;

  const rawTags = document.getElementById('edit-tags').value;
  const tags = rawTags.split(',').map(t => t.trim()).filter(Boolean);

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

  const { snippets } = await loadAll();
  await saveAll(allRecords, snippets);
  closeEditModal();
  renderFilteredRecords();
  showToast('Record updated.');
}

function initEditModal() {
  document.getElementById('edit-modal-close').addEventListener('click', closeEditModal);
  document.getElementById('edit-cancel-btn').addEventListener('click', closeEditModal);
  document.getElementById('edit-save-btn').addEventListener('click', saveEditedRecord);

  // Close on backdrop click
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
    document.getElementById('search-input').value    = '';
    document.getElementById('filter-system').value   = '';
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
        <div class="snippet-edit-area" id="edit-area-${s.id}">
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

  // Wire up snippet actions
  container.querySelectorAll('.sn-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const area = document.getElementById(`edit-area-${btn.dataset.id}`);
      area.classList.toggle('open');
    });
  });
  container.querySelectorAll('.sn-cancel-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.getElementById(`edit-area-${btn.dataset.id}`).classList.remove('open');
    });
  });
  container.querySelectorAll('.sn-save-btn').forEach(btn => {
    btn.addEventListener('click', () => saveSnippetEdit(btn.dataset.id));
  });
  container.querySelectorAll('.sn-delete-btn').forEach(btn => {
    btn.addEventListener('click', () => deleteSnippet(btn.dataset.id));
  });
}

async function saveSnippetEdit(id) {
  const area  = document.getElementById(`edit-area-${id}`);
  const label = area.querySelector('.sn-label-input').value.trim();
  const text  = area.querySelector('.sn-text-input').value.trim();
  if (!label || !text) { showToast('Label and text are required.'); return; }

  const idx = allSnippets.findIndex(s => s.id === id);
  if (idx === -1) return;
  allSnippets[idx] = { ...allSnippets[idx], label, text };

  const { records } = await loadAll();
  await saveAll(records, allSnippets);
  await renderSnippets();
  showToast('Snippet updated.');
}

async function deleteSnippet(id) {
  if (!confirm('Delete this snippet?')) return;
  allSnippets = allSnippets.filter(s => s.id !== id);
  const { records } = await loadAll();
  await saveAll(records, allSnippets);
  await renderSnippets();
  showToast('Snippet deleted.');
}

function initAddSnippet() {
  document.getElementById('add-snippet-btn').addEventListener('click', async () => {
    const label = document.getElementById('new-snippet-label').value.trim();
    const text  = document.getElementById('new-snippet-text').value.trim();
    if (!label || !text) { showToast('Both label and text are required.'); return; }

    const newSnippet = { id: generateId(), label, text };
    allSnippets.push(newSnippet);

    const { records } = await loadAll();
    await saveAll(records, allSnippets);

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

// ---- Export ----------------------------------------------------------

document.getElementById('export-btn').addEventListener('click', async () => {
  try {
    const { records, snippets } = await loadAll();
    const data = JSON.stringify({ records, snippets, exportedAt: new Date().toISOString() }, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `devx-admin-helper-export-${new Date().toISOString().slice(0,10)}.json`;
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
    const text  = await file.text();
    const parsed = JSON.parse(text);

    const importRecords  = Array.isArray(parsed.records)  ? parsed.records  : [];
    const importSnippets = Array.isArray(parsed.snippets) ? parsed.snippets : [];

    const { records: existing } = await loadAll();
    const existingIds = new Set(existing.map(r => r.id));

    // Merge records: skip duplicates by ID
    const newRecords = importRecords.filter(r => !existingIds.has(r.id));
    const merged = [...existing, ...newRecords].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );

    // Snippets are replaced entirely
    await saveAll(merged, importSnippets);

    // Reload
    allRecords  = merged;
    allSnippets = importSnippets;
    renderFilteredRecords();

    statusEl.textContent = `✓ Imported ${newRecords.length} new records, ${importSnippets.length} snippets.`;
    showToast('Import complete.');
  } catch (err) {
    console.error('[DevX] Import failed:', err);
    statusEl.textContent = '✗ Import failed — invalid JSON?';
    showToast('Import failed. Check the file format.');
  }

  // Reset file input
  e.target.value = '';
});

// ---- Init ------------------------------------------------------------

async function init() {
  initNavTabs();
  initFilters();
  initEditModal();
  initAddSnippet();
  await renderRecords();
}

init();
