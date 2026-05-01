# DevX Admin Helper

A personal-use Chrome Extension for Atlassian administration work. Capture notes, save page context, classify pages, manage reusable snippets, and export/import your saved records — all stored locally with no external services.

---

## Installation

1. **Download / clone** this repository so you have the `devx-admin-helper/` folder on your machine.
2. Open Chrome and navigate to **`chrome://extensions`**.
3. Enable **Developer Mode** (toggle in the top-right corner).
4. Click **"Load unpacked"**.
5. Select the `devx-admin-helper/` folder.
6. The extension icon will appear in your Chrome toolbar. Pin it for easy access.

> No build step required. The extension runs directly from the source files.

---

## Usage

### Popup (click the toolbar icon)

| Area | What it does |
|---|---|
| **Page context** | Shows the current tab's title, URL, and auto-detected Atlassian system (Jira / Confluence / Bitbucket / Bamboo / Other). |
| **Capture tab** | Select a page type, write notes, add tags, then click **Save Record**. |
| **Recent tab** | Shows the 10 most recently saved records. Click a record to open its URL. |
| **Snippets tab** | Browse canned responses. Click **Copy** to copy to clipboard. If an editable field is focused on a Jira or Confluence page the snippet is also inserted there automatically. |
| **⚙ Options** | Opens the full management page. |

### Options page

| Tab | What it does |
|---|---|
| **Records** | Search by keyword, filter by system or page type, edit or delete individual records, open original URLs. |
| **Snippets** | Edit or delete existing snippets, add new ones. |
| **Export / Import** | Download all data as a JSON backup, or restore from a previous backup. |

---

## Detection rules

The extension classifies the current page automatically based on URL patterns:

| System | URL patterns matched |
|---|---|
| **Jira** | contains `jira`, `/browse/`, `/issues/`, or `/plugins/servlet/project-config` |
| **Confluence** | contains `confluence`, `/display/`, `/wiki/`, or `/pages/viewpage.action` |
| **Bitbucket** | contains `bitbucket` |
| **Bamboo** | contains `bamboo` |
| **Other** | anything else |

You can change the classified system per record after saving (via the Edit modal in the Options page).

---

## Page types

Choose the type that best describes why you're on this page:

- **Customer Request** — handling a support or access request
- **Admin Screen** — inside an admin configuration area
- **Documentation Gap** — page or topic that lacks documentation
- **Investigation** — researching an issue or incident
- **SOP/Runbook** — following or authoring a standard procedure
- **Meeting Reference** — context captured during or for a meeting
- **Other** — anything that doesn't fit the above

---

## Data model

All data is stored in `chrome.storage.local`. No data leaves the browser.

### Record

```json
{
  "id":             "string — unique identifier (time-based random)",
  "createdAt":      "ISO 8601 timestamp",
  "updatedAt":      "ISO 8601 timestamp",
  "title":          "page title at time of save",
  "url":            "full page URL",
  "detectedSystem": "Jira | Confluence | Bitbucket | Bamboo | Other",
  "pageType":       "one of the seven page types above",
  "tags":           ["array", "of", "strings"],
  "notes":          "free-form text"
}
```

### Snippet

```json
{
  "id":    "string — unique identifier",
  "label": "short display name",
  "text":  "full canned response text"
}
```

### Export format

```json
{
  "records":    [ ...record objects ],
  "snippets":   [ ...snippet objects ],
  "exportedAt": "ISO 8601 timestamp"
}
```

**Import behaviour:**
- Records are merged by `id` — existing IDs are skipped, new IDs are appended.
- Snippets are **replaced in full** by the imported set.

---

## File structure

```
devx-admin-helper/
├── manifest.json       Chrome Extension Manifest V3
├── popup.html          Toolbar popup UI
├── popup.js            Popup logic (tab detect, save, snippets, recents)
├── options.html        Full management page UI
├── options.js          Options logic (CRUD, search/filter, export/import)
├── content.js          Content script (snippet insertion into active fields)
├── styles.css          Shared CSS (variables, light/dark mode, components)
└── data/
    └── snippets.json   Default starter snippets (loaded once on first use)
```

---

## Limitations & assumptions

- **`chrome.storage.local` quota** is 10 MB by default. This is sufficient for thousands of text records but very large notes/exports may approach limits over time.
- **Snippet insertion** only works if an editable field (`<input>`, `<textarea>`, or `contenteditable`) is focused *before* clicking Copy in the popup. Modern Atlassian Cloud UIs (especially Jira's new editor and Confluence's Fabric editor) use complex contenteditable trees — insertion may land at an unexpected position or not fire the editor's internal change handlers.
- **Clipboard access** (`navigator.clipboard.writeText`) requires the page to be in a secure context (HTTPS) and the popup to have focus. This should always be the case for extension popups.
- **Detection is URL-based** — it won't distinguish between a Jira Cloud instance and a self-hosted one; it just looks for the pattern in the URL string.
- **No sync** — data lives in `chrome.storage.local` on one Chrome profile. Use Export/Import to move data between machines or profiles.

---

## Future enhancement ideas

- [ ] Keyboard shortcut to open popup and immediately focus notes (`Ctrl+Shift+D`)
- [ ] Tagging autocomplete from previously used tags
- [ ] Per-record reminders or follow-up due dates
- [ ] Grouping/pinning favourite snippets
- [ ] Full-text notes search using a lightweight index
- [ ] Badge on the toolbar icon showing the number of records saved for the current domain
- [ ] Markdown rendering in notes preview
- [ ] One-click copy for record URL + title as formatted link
- [ ] Optional cloud sync via a self-hosted endpoint (personal use)
