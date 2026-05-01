/* ============================================================
   DevX Admin Helper — Content Script
   Runs on all pages at document_idle.
   Provides:
     - Text insertion into focused fields (snippet paste)
     - JQL issue count fetching (same-origin fetch to Jira REST API)
     - Subtle field-ready indicator on Atlassian pages
   Does not modify or break normal page behaviour.
   ============================================================ */

'use strict';

(function () {
  if (window.__devxAdminHelperLoaded) return;
  window.__devxAdminHelperLoaded = true;

  // ---- Detect system from URL ----
  function detectSystem(url) {
    if (/jira|\/browse\/|\/issues\/|\/plugins\/servlet\/project-config/.test(url)) return 'Jira';
    if (/confluence|\/display\/|\/wiki\/|\/pages\/viewpage\.action/.test(url)) return 'Confluence';
    if (/bitbucket/.test(url)) return 'Bitbucket';
    if (/bamboo/.test(url)) return 'Bamboo';
    return 'Other';
  }

  const system = detectSystem(window.location.href);

  // ---- Find the active editable field ----
  function getActiveField() {
    const el = document.activeElement;
    if (!el) return null;
    const tag = el.tagName.toLowerCase();
    if (tag === 'input' && ['text', 'search', 'email', 'url', ''].includes(el.type || ''))
      return { el, type: 'input' };
    if (tag === 'textarea')
      return { el, type: 'textarea' };
    if (el.isContentEditable)
      return { el, type: 'contenteditable' };
    return null;
  }

  // ---- Insert text at cursor position ----
  function insertTextIntoField(field, text) {
    if (!field) return false;
    try {
      if (field.type === 'input' || field.type === 'textarea') {
        const el    = field.el;
        const start = el.selectionStart ?? el.value.length;
        const end   = el.selectionEnd   ?? el.value.length;
        el.value = el.value.slice(0, start) + text + el.value.slice(end);
        el.selectionStart = el.selectionEnd = start + text.length;
        el.dispatchEvent(new Event('input',  { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }
      if (field.type === 'contenteditable') {
        field.el.focus();
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          range.deleteContents();
          range.insertNode(document.createTextNode(text));
          range.collapse(false);
          sel.removeAllRanges();
          sel.addRange(range);
        } else {
          field.el.textContent += text;
        }
        field.el.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
      }
    } catch (err) {
      console.warn('[DevX] Text insertion error:', err);
    }
    return false;
  }

  // ---- JQL issue count fetch ----
  // Fetches against the current page's origin, so only works on Jira pages.
  // maxResults=0 means we only get the total count, no issue data transferred.
  async function fetchIssueCount(jql) {
    const url = `/rest/api/2/search?jql=${encodeURIComponent(jql)}&maxResults=0&fields=total`;
    const res  = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) throw new Error(`Jira API returned ${res.status}`);
    const data = await res.json();
    return typeof data.total === 'number' ? data.total : null;
  }

  // ---- Message listener ----
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message?.type) return;

    // Snippet insertion
    if (message.type === 'INSERT_TEXT') {
      const field = getActiveField();
      if (field) {
        const ok = insertTextIntoField(field, message.text);
        sendResponse({ success: ok, reason: ok ? null : 'insertion failed' });
      } else {
        sendResponse({ success: false, reason: 'no active editable field' });
      }
      return true;
    }

    // JQL issue count — only sensible on Jira pages
    if (message.type === 'GET_ISSUE_COUNT') {
      fetchIssueCount(message.jql)
        .then(total  => sendResponse({ total }))
        .catch(err   => sendResponse({ error: err.message }));
      return true; // keep channel open for async response
    }
  });

  // ---- Atlassian: field-ready focus indicator ----
  if (system === 'Jira' || system === 'Confluence') {
    let tooltip = null;

    function getEditableTarget(e) {
      const el = e.target;
      if (!el || el === document.body) return null;
      const tag = el.tagName?.toLowerCase();
      if (tag === 'textarea' || tag === 'input') return el;
      if (el.isContentEditable) return el;
      return null;
    }

    document.addEventListener('focusin', e => {
      const el = getEditableTarget(e);
      if (!el) return;
      if (!tooltip) {
        tooltip = document.createElement('div');
        tooltip.style.cssText = [
          'position:fixed', 'z-index:2147483647',
          'background:rgba(0,82,204,0.85)', 'color:#fff',
          'font:11px/1.4 -apple-system,sans-serif',
          'padding:3px 8px', 'border-radius:4px',
          'pointer-events:none', 'transition:opacity .2s',
          'white-space:nowrap',
        ].join(';');
        tooltip.textContent = 'DevX: field ready for snippet insertion';
        document.body.appendChild(tooltip);
      }
      const rect = el.getBoundingClientRect();
      tooltip.style.top  = Math.max(0, rect.top - 26) + 'px';
      tooltip.style.left = rect.left + 'px';
      tooltip.style.opacity = '1';
    }, true);

    document.addEventListener('focusout', () => {
      if (tooltip) tooltip.style.opacity = '0';
    }, true);
  }

})();
