/* ============================================================
   DevX Admin Helper — Popup Script
   ============================================================ */

'use strict';

// ---- Utilities -------------------------------------------------------

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function detectSystem(url) {
  if (!url) return 'Other';
  if (/jira|\/browse\/|\/issues\/|\/plugins\/servlet\/project-config/.test(url)) return 'Jira';
  if (/confluence|\/display\/|\/wiki\/|\/pages\/viewpage\.action/.test(url)) return 'Confluence';
  if (/bitbucket/.test(url)) return 'Bitbucket';
  if (/bamboo/.test(url)) return 'Bamboo';
  return 'Other';
}

function systemBadgeClass(system) {
  return 'badge-' + system.toLowerCase();
}

function pageTypeSlug(pt) {
  return pt.toLowerCase().replace(/[\s/]+/g, '-');
}

function formatRelativeDate(iso) {
  const now = Date.now();
  const diff = now - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1)  return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)  return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7)  return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

// ---- Toast -----------------------------------------------------------

let toastTimer = null;

function showToast(msg, duration = 2000) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}

// ---- Storage helpers -------------------------------------------------

function loadRecords() {
  return new Promise(resolve => {
    chrome.storage.local.get('records', data => {
      resolve(Array.isArray(data.records) ? data.records : []);
    });
  });
}

function saveRecords(records) {
  return new Promise(resolve => {
    chrome.storage.local.set({ records }, resolve);
  });
}

function loadSnippets() {
  return new Promise(resolve => {
    chrome.storage.local.get('snippets', data => {
      if (Array.isArray(data.snippets) && data.snippets.length > 0) {
        resolve(data.snippets);
      } else {
        // Load defaults from bundled snippets.json then persist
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

// ---- Tab system ------------------------------------------------------

function initTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('tab-' + target).classList.add('active');

      // Lazy-load content on switch
      if (target === 'recent')   renderRecentTab();
      if (target === 'snippets') renderSnippetsTab();
    });
  });
}

// ---- Tags input ------------------------------------------------------

const activeTags = new Set();

function renderTagPills() {
  const container = document.getElementById('tags-container');
  // Remove existing pills (keep the input)
  container.querySelectorAll('.tag-pill').forEach(p => p.remove());
  const input = document.getElementById('tag-input');

  activeTags.forEach(tag => {
    const pill = document.createElement('span');
    pill.className = 'tag-pill';
    pill.innerHTML = `${escapeHtml(tag)}<button title="Remove" aria-label="Remove tag ${tag}">×</button>`;
    pill.querySelector('button').addEventListener('click', e => {
      e.stopPropagation();
      activeTags.delete(tag);
      renderTagPills();
    });
    container.insertBefore(pill, input);
  });
}

function addTag(raw) {
  raw.split(',').map(t => t.trim()).filter(Boolean).forEach(t => activeTags.add(t));
  document.getElementById('tag-input').value = '';
  renderTagPills();
}

function initTagsInput() {
  const input = document.getElementById('tag-input');
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(input.value);
    } else if (e.key === 'Backspace' && input.value === '' && activeTags.size > 0) {
      const last = [...activeTags].pop();
      activeTags.delete(last);
      renderTagPills();
    }
  });
  input.addEventListener('blur', () => {
    if (input.value.trim()) addTag(input.value);
  });
}

// ---- Escape HTML helper ----------------------------------------------

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ---- Current tab state -----------------------------------------------

let currentTab = null;
let detectedSystem = 'Other';

async function loadCurrentTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) return;
    currentTab = tab;
    detectedSystem = detectSystem(tab.url);

    document.getElementById('page-title-display').textContent = tab.title || '(no title)';
    document.getElementById('page-url-display').textContent   = tab.url  || '';

    const badge = document.getElementById('detected-system-badge');
    badge.textContent = detectedSystem;
    badge.className   = 'badge ' + systemBadgeClass(detectedSystem);
  } catch (err) {
    console.warn('[DevX] Could not get active tab:', err);
  }
}

// ---- Save record -----------------------------------------------------

async function handleSave() {
  const notes    = document.getElementById('notes-input').value.trim();
  const pageType = document.getElementById('page-type-select').value;

  // Flush any pending typed tag
  const rawTag = document.getElementById('tag-input').value.trim();
  if (rawTag) addTag(rawTag);

  const now = new Date().toISOString();
  const record = {
    id:             generateId(),
    createdAt:      now,
    updatedAt:      now,
    title:          currentTab?.title || '(unknown)',
    url:            currentTab?.url   || '',
    detectedSystem,
    pageType,
    tags:           [...activeTags],
    notes,
  };

  try {
    const records = await loadRecords();
    records.unshift(record); // newest first
    await saveRecords(records);

    // Reset form
    document.getElementById('notes-input').value = '';
    activeTags.clear();
    renderTagPills();

    showToast('Record saved!');
    showSaveStatus();
  } catch (err) {
    console.error('[DevX] Save failed:', err);
    showToast('Save failed. Check console.');
  }
}

function showSaveStatus() {
  const el = document.getElementById('save-status');
  el.textContent = '✓ Saved successfully';
  setTimeout(() => { el.textContent = ''; }, 3000);
}

// ---- Recent tab ------------------------------------------------------

async function renderRecentTab() {
  const container = document.getElementById('recent-list');
  const records   = await loadRecords();

  if (records.length === 0) {
    container.innerHTML = '<div class="empty-state">No saved records yet.</div>';
    return;
  }

  const recent = records.slice(0, 10);
  container.innerHTML = '';

  recent.forEach(r => {
    const item = document.createElement('div');
    item.className = 'recent-item';
    item.title = r.url;

    const tagsHtml = r.tags && r.tags.length
      ? `<div class="recent-item-tags">${r.tags.map(t => `<span class="tag-pill">${escapeHtml(t)}</span>`).join('')}</div>`
      : '';

    item.innerHTML = `
      <div class="recent-item-header">
        <span class="badge ${systemBadgeClass(r.detectedSystem)}">${escapeHtml(r.detectedSystem)}</span>
        <span class="recent-item-title">${escapeHtml(r.title)}</span>
        <span class="recent-item-date">${formatRelativeDate(r.createdAt)}</span>
      </div>
      <div class="recent-item-url">${escapeHtml(r.url)}</div>
      ${tagsHtml}
      ${r.notes ? `<div class="text-sm text-subtle mt-1" style="white-space:pre-wrap;overflow:hidden;max-height:3.6em;">${escapeHtml(r.notes)}</div>` : ''}
    `;

    // Click item to open its URL
    item.addEventListener('click', () => {
      if (r.url) chrome.tabs.create({ url: r.url });
    });

    container.appendChild(item);
  });
}

// ---- Snippets tab ----------------------------------------------------

async function renderSnippetsTab() {
  const container = document.getElementById('snippets-list');
  const snippets  = await loadSnippets();

  if (snippets.length === 0) {
    container.innerHTML = '<div class="empty-state">No snippets found.</div>';
    return;
  }

  container.innerHTML = '';

  snippets.forEach(s => {
    const row = document.createElement('div');
    row.className = 'snippet-row';
    row.innerHTML = `
      <div class="snippet-body">
        <div class="snippet-label">${escapeHtml(s.label)}</div>
        <div class="snippet-text">${escapeHtml(s.text)}</div>
      </div>
      <button class="btn btn-secondary btn-xs copy-snippet-btn" title="Copy to clipboard">Copy</button>
    `;

    row.querySelector('.copy-snippet-btn').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(s.text);
        showToast('Snippet copied!');

        // Optionally instruct content script to insert into focused field
        try {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (tab?.id) {
            chrome.tabs.sendMessage(tab.id, { type: 'INSERT_TEXT', text: s.text });
          }
        } catch (_) { /* content script may not be available */ }
      } catch (err) {
        showToast('Copy failed — try again.');
        console.warn('[DevX] Clipboard error:', err);
      }
    });

    container.appendChild(row);
  });
}

// ---- Options page link -----------------------------------------------

document.getElementById('open-options-btn').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

// ---- Init ------------------------------------------------------------

async function init() {
  initTabs();
  initTagsInput();
  await loadCurrentTab();
  document.getElementById('save-btn').addEventListener('click', handleSave);
}

init();
