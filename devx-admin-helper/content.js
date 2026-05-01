/* ============================================================
   DevX Admin Helper — Content Script
   Runs on all pages at document_idle.
   Provides optional text-insertion assistance for Atlassian
   products. Does not modify or break normal page behavior.
   ============================================================ */

'use strict';

(function () {
  // Guard against multiple injections (e.g. SPA navigations)
  if (window.__devxAdminHelperLoaded) return;
  window.__devxAdminHelperLoaded = true;

  // ---- Detect Atlassian product from URL ----
  function detectSystem(url) {
    if (/jira|\/browse\/|\/issues\/|\/plugins\/servlet\/project-config/.test(url)) return 'Jira';
    if (/confluence|\/display\/|\/wiki\/|\/pages\/viewpage\.action/.test(url)) return 'Confluence';
    if (/bitbucket/.test(url)) return 'Bitbucket';
    if (/bamboo/.test(url)) return 'Bamboo';
    return 'Other';
  }

  const system = detectSystem(window.location.href);

  // ---- Helper: find the best focused / active editable field ----
  // Supports <input>, <textarea>, and contenteditable elements.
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
        const before = el.value.slice(0, start);
        const after  = el.value.slice(end);
        el.value = before + text + after;
        el.selectionStart = el.selectionEnd = start + text.length;

        // Trigger React/Vue/Angular synthetic change events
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
          // Fallback: append to content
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

  // ---- Message listener ----
  // The popup sends { type: 'INSERT_TEXT', text: '...' } after copying a snippet.
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== 'INSERT_TEXT') return;

    const text  = message.text;
    const field = getActiveField();

    if (field) {
      const ok = insertTextIntoField(field, text);
      sendResponse({ success: ok, reason: ok ? null : 'insertion failed' });
    } else {
      sendResponse({ success: false, reason: 'no active editable field' });
    }

    return true; // keep channel open for async sendResponse
  });

  // ---- Atlassian-specific: highlight editable fields on hover ----
  // This is purely cosmetic/optional and only activates on Atlassian products.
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

      // Show a subtle indicator that the field can receive snippet text
      if (!tooltip) {
        tooltip = document.createElement('div');
        tooltip.style.cssText = [
          'position:fixed',
          'z-index:2147483647',
          'background:rgba(0,82,204,0.85)',
          'color:#fff',
          'font:11px/1.4 -apple-system,sans-serif',
          'padding:3px 8px',
          'border-radius:4px',
          'pointer-events:none',
          'transition:opacity .2s',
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
