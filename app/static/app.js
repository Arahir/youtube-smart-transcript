const sidebarEl = document.querySelector("#sidebar");
const topbarEl = document.querySelector("#topbar");
const contentEl = document.querySelector("#content");
const scrimEl = document.querySelector("#scrim");
const toastRoot = document.querySelector("#toastRoot");
const modalRoot = document.querySelector("#modalRoot");

const config = {
  hasKey: document.body.dataset.hasKey === "true",
  model: document.body.dataset.model || "model",
};

const SAMPLE_URL = "https://www.youtube.com/watch?v=ZXsQAXx_ao0";
const NO_FOLDER_ID = "__none";

const ACTIONS = {
  tier: {
    api: "tierlist",
    label: "Tierlist",
    cta: "Get tierlist",
    loading: "Building tierlist...",
    description: "Extract tier rankings with clickable timestamps. Best for review videos.",
    shortcut: "&#8984;1",
    icon: "tier",
  },
  learn: {
    api: "learn",
    label: "Learn",
    cta: "I want to learn",
    loading: "Writing study notes...",
    description: "Concise timestamped study notes. The default for most lectures.",
    shortcut: "&#8984;2",
    icon: "bulb",
    primary: true,
  },
  deep: {
    api: "deep_learn",
    label: "Deep dive",
    cta: "Deep dive",
    loading: "Deep dive in progress...",
    description: "Long-form, advanced notes with derivations, edge cases, references.",
    shortcut: "&#8984;3",
    icon: "mountain",
  },
};

const API_TO_KIND = Object.fromEntries(
  Object.entries(ACTIONS).map(([kind, action]) => [action.api, kind]),
);

const STAGES = [
  { name: "Fetching transcript", hint: "Pulling captions from YouTube" },
  { name: "Model warming up", hint: "Streaming context to model" },
  { name: "Synthesis", hint: "Building structured output" },
  { name: "Finalizing", hint: "Formatting timestamps and markdown" },
];

const state = {
  view: "idle",
  url: "",
  action: "learn",
  error: config.hasKey ? null : "no-key",
  errorMessage: "",
  folders: [],
  savedRuns: [],
  activeFolderId: "all",
  typeFilter: "all",
  search: "",
  currentPayload: null,
  saveState: "idle",
  savedFolderId: "",
  loadingStartedAt: 0,
  loadingStage: 0,
  loadingTimer: null,
  abortController: null,
  mobileOpen: false,
  folderModalOpen: false,
  folderModalError: "",
};

const icons = {
  menu: '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M2.5 4h11M2.5 8h11M2.5 12h11"/></svg>',
  settings: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="1.8"/><path d="M8 1.5v1.8M8 12.7v1.8M14.5 8h-1.8M3.3 8H1.5M12.6 3.4l-1.3 1.3M4.7 11.3l-1.3 1.3M12.6 12.6l-1.3-1.3M4.7 4.7 3.4 3.4"/></svg>',
  refresh: '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 8a5.5 5.5 0 0 1 9.8-3.4M13.5 8a5.5 5.5 0 0 1-9.8 3.4"/><path d="M12 1.5v3.4H8.6M4 14.5v-3.4h3.4"/></svg>',
  folder: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.7c.4 0 .8.16 1.06.44L8.3 4.5h4.2A1.5 1.5 0 0 1 14 6v6a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 12V4.5z"/></svg>',
  search: '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg>',
  yt: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M21.6 7.2c-.2-1-.9-1.7-1.9-1.9-1.7-.5-8.7-.5-8.7-.5s-7 0-8.7.5c-1 .2-1.7.9-1.9 1.9C0 9 0 12 0 12s0 3 .4 4.8c.2 1 .9 1.7 1.9 1.9 1.7.5 8.7.5 8.7.5s7 0 8.7-.5c1-.2 1.7-.9 1.9-1.9.4-1.8.4-4.8.4-4.8s0-3-.4-4.8zM9.6 15.6V8.4l6 3.6-6 3.6z"/></svg>',
  tier: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="12" height="3" rx=".5"/><rect x="2" y="7" width="9" height="2.5" rx=".5"/><rect x="2" y="10.5" width="6" height="2.5" rx=".5"/></svg>',
  bulb: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 11h5"/><path d="M6 13h4"/><path d="M8 2.5a4 4 0 0 1 2.4 7.2c-.3.3-.4.6-.4.9V11H6v-.4c0-.3-.1-.6-.4-.9A4 4 0 0 1 8 2.5z"/></svg>',
  mountain: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 13l3.5-6L8 11l2-3.5L14 13H2z"/><circle cx="11.5" cy="4.5" r="1.2"/></svg>',
  arrowLeft: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 3.5 4 8l4.5 4.5M4 8h9"/></svg>',
  copy: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="5" width="8" height="8" rx="1.2"/><path d="M3 10.5V4a1 1 0 0 1 1-1h6.5"/></svg>',
  download: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v8"/><path d="M4.5 7 8 10.5 11.5 7"/><path d="M3 13h10"/></svg>',
  save: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3h7l3 3v7a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M5 3v4h6V3"/></svg>',
  trash: '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3a1 1 0 0 1 1-1h1a1 1 0 0 1 1 1v1.5M4.5 4.5l.7 8a1 1 0 0 0 1 .9h3.6a1 1 0 0 0 1-.9l.7-8"/></svg>',
  alert: '<svg viewBox="0 0 22 22" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4 2 19h18L11 4z"/><path d="M11 10v4M11 16.5v.1"/></svg>',
  key: '<svg viewBox="0 0 22 22" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="14" r="3.5"/><path d="m9.4 11.6 8.6-8.6M14 7l3 3M16 5l2.5 2.5"/></svg>',
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function firstText(source, keys, fallback = "") {
  for (const key of keys) {
    const value = source?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      return String(value).trim();
    }
  }
  return fallback;
}

function cleanTierText(value) {
  const text = String(value ?? "").trim();
  if (!text || /^[.\-_*:|]+$/.test(text)) {
    return "";
  }
  return text;
}

function actionKindFromApi(action) {
  return API_TO_KIND[action] || "learn";
}

function folderRows() {
  const inboxCount = state.savedRuns.filter((run) => !run.folder_id).length;
  return [
    { id: "all", name: "All runs", count: state.savedRuns.length, system: true },
    ...state.folders.map((folder) => ({
      id: folder.id,
      name: folder.name,
      count: folder.run_count ?? state.savedRuns.filter((run) => run.folder_id === folder.id).length,
    })),
    { id: NO_FOLDER_ID, name: "Inbox", count: inboxCount, system: true },
  ];
}

function folderName(folderId = state.activeFolderId) {
  if (folderId === "all") {
    return "All runs";
  }
  if (folderId === NO_FOLDER_ID || !folderId) {
    return "Inbox";
  }
  return state.folders.find((folder) => folder.id === folderId)?.name || "Folder";
}

function folderSlug(folderId) {
  return folderName(folderId).toLowerCase().replace(/\s+/g, "-");
}

function folderMatches(run, folderId = state.activeFolderId) {
  if (folderId === "all") {
    return true;
  }
  if (folderId === NO_FOLDER_ID) {
    return !run.folder_id;
  }
  return run.folder_id === folderId;
}

function visibleRuns() {
  return state.savedRuns
    .filter((run) => folderMatches(run))
    .filter((run) => state.typeFilter === "all" || actionKindFromApi(run.action) === state.typeFilter)
    .filter((run) => !state.search || run.title.toLowerCase().includes(state.search.toLowerCase()));
}

function timeAgo(isoValue) {
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) {
    return "recently";
  }

  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) {
    return "Just now";
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes} min ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours} hr ago`;
  }
  const days = Math.floor(hours / 24);
  if (days < 14) {
    return `${days} day${days === 1 ? "" : "s"} ago`;
  }
  const weeks = Math.floor(days / 7);
  if (weeks < 8) {
    return `${weeks} week${weeks === 1 ? "" : "s"} ago`;
  }
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function runMeta(run) {
  return [
    `/${folderSlug(run.folder_id || NO_FOLDER_ID)}`,
    run.transcript_language || "unknown",
    run.video_id,
  ];
}

function resultTitle(payload = state.currentPayload) {
  return (
    payload?.result?.title ||
    payload?.result?.videoTitle ||
    payload?.video_id ||
    "Untitled run"
  );
}

function render() {
  renderSidebar();
  renderTopbar();
  renderContent();
  renderModal();
  syncMobile();
}

function renderSidebar() {
  const rows = folderRows();
  const recent = state.savedRuns.slice(0, 5);

  sidebarEl.innerHTML = `
    <div class="brand">
      <span class="brand-dot"></span>
      <span>Smart Transcribe</span>
      <small>v0.4</small>
    </div>

    <button class="btn" type="button" data-new-run>
      ${icons.refresh}
      New run
    </button>

    <div class="side-section">
      <div class="side-h">
        <span>Folders</span>
        <button type="button" title="New folder" data-create-folder>+</button>
      </div>
      ${rows
        .map(
          (folder) => `
            <button
              class="folder${state.activeFolderId === folder.id ? " active" : ""}"
              type="button"
              data-sidebar-folder="${escapeHtml(folder.id)}"
            >
              <span class="glyph">${folder.id === "all" ? icons.tier : icons.folder}</span>
              <span class="label">${escapeHtml(folder.name)}</span>
              <span class="count">${folder.count}</span>
            </button>
          `,
        )
        .join("")}
    </div>

    <div class="side-section">
      <div class="side-h"><span>Recent</span></div>
      ${
        recent.length
          ? recent.map(renderSavedSidebarRow).join("")
          : '<div class="saved-row"><span class="saved-copy"><span class="meta">No saved runs</span></span></div>'
      }
    </div>

    <div class="sidebar-foot">
      <span class="led${config.hasKey ? "" : " bad"}"></span>
      <span>openrouter<br />${escapeHtml(config.model)}</span>
    </div>
  `;
}

function renderSavedSidebarRow(run) {
  const kind = actionKindFromApi(run.action);
  return `
    <button class="saved-row" type="button" data-open-run="${escapeHtml(run.id)}">
      <span class="glyph">${icons[ACTIONS[kind].icon]}</span>
      <span class="saved-copy">
        <span class="title">${escapeHtml(run.title)}</span>
        <span class="meta">${escapeHtml(timeAgo(run.created_at))}</span>
      </span>
    </button>
  `;
}

function renderTopbar() {
  const crumb = topbarCrumb();
  topbarEl.innerHTML = `
    <button class="menu" type="button" data-menu-open aria-label="Open navigation">
      ${icons.menu}
    </button>
    <div class="crumb">${crumb}</div>
    <div class="right">
      <span class="keystatus${config.hasKey ? "" : " bad"}">
        <span class="led"></span>
        OPENROUTER_API_KEY
      </span>
      <button class="btn ghost" type="button" title="Settings">${icons.settings}</button>
    </div>
  `;
}

function topbarCrumb() {
  if (state.view === "result" && state.currentPayload) {
    const kind = actionKindFromApi(state.currentPayload.action);
    return `<span>~/</span><b>${escapeHtml(ACTIONS[kind].label.toLowerCase())}</b> &middot; ${escapeHtml(truncate(resultTitle(), 64))}`;
  }
  if (state.view === "loading") {
    return `<span>~/</span><b>${escapeHtml(ACTIONS[state.action].label.toLowerCase())}</b> &middot; processing`;
  }
  if (state.view === "saved") {
    return `<span>~/</span><b>saved</b> &middot; ${escapeHtml(folderName(state.activeFolderId).toLowerCase())}`;
  }
  return '<span>~/</span><b>new</b> &middot; paste a URL to begin';
}

function renderContent() {
  if (state.view === "result" && state.currentPayload) {
    contentEl.innerHTML = `
      ${renderResultToolbar()}
      ${renderResultBody(state.currentPayload)}
    `;
    return;
  }

  if (state.view === "saved") {
    contentEl.innerHTML = renderSavedView();
    return;
  }

  const banner = state.error ? renderErrorBanner(state.error) : "";
  const loading = state.view === "loading" ? renderLoadingPanel() : "";
  contentEl.innerHTML = `
    ${banner}
    ${renderComposer()}
    ${loading}
  `;
}

function renderComposer() {
  const runs = visibleRuns();
  const folderPart = state.activeFolderId === "all" ? "" : ` in /${escapeHtml(folderSlug(state.activeFolderId))}`;

  return `
    <div class="composer">
      <div class="head">
        <h1>New run</h1>
        <span class="sub">Paste a YouTube URL, then choose what to extract.</span>
      </div>

      <div class="url-row${state.error === "no-url" ? " error" : ""}">
        <span class="yt">${icons.yt}</span>
        <input
          id="url"
          name="url"
          type="url"
          placeholder="Paste a YouTube URL - youtube.com/watch?v=... or youtu.be/..."
          autocomplete="off"
          spellcheck="false"
          value="${escapeHtml(state.url)}"
          ${state.view === "loading" ? "disabled" : ""}
        />
        ${
          state.url
            ? '<button class="clear" type="button" data-clear-url aria-label="Clear URL">&times;</button>'
            : ""
        }
        <button class="paste" type="button" data-paste-sample>paste sample</button>
      </div>

      <div class="actions">
        ${Object.entries(ACTIONS).map(([kind, action]) => renderActionButton(kind, action)).join("")}
      </div>

      <div class="recent">
        <div class="head">
          <h2>Recent</h2>
          <span class="sub">${runs.length} run${runs.length === 1 ? "" : "s"}${folderPart}</span>
          ${renderTypeFilter()}
        </div>
        ${
          runs.length
            ? `<div class="runs">${runs.slice(0, 6).map(renderRunCard).join("")}</div>`
            : '<div class="empty"><b>Nothing here yet.</b>Saved runs will appear here. Pick a folder or paste a URL above to start a new one.</div>'
        }
      </div>
    </div>
  `;
}

function renderActionButton(kind, action) {
  const disabled = !state.url || state.view === "loading";
  return `
    <button
      class="act${action.primary ? " primary" : ""}"
      data-kind="${kind}"
      data-run-action="${kind}"
      type="button"
      ${disabled ? "disabled" : ""}
    >
      <span class="row1">
        <span class="icon-chip">${icons[action.icon]}</span>
        ${escapeHtml(action.cta)}
        <span class="kbd">${action.shortcut}</span>
      </span>
      <span class="desc">${escapeHtml(action.description)}</span>
    </button>
  `;
}

function renderTypeFilter() {
  return `
    <div class="filter" role="group" aria-label="Filter by run type">
      ${["all", "tier", "learn", "deep"]
        .map(
          (kind) => `
            <button
              type="button"
              class="${state.typeFilter === kind ? "active" : ""}"
              data-type-filter="${kind}"
            >
              ${kind === "all" ? "All" : escapeHtml(ACTIONS[kind].label)}
            </button>
          `,
        )
        .join("")}
    </div>
  `;
}

function renderRunCard(run) {
  const kind = actionKindFromApi(run.action);
  const meta = runMeta(run);
  return `
    <button class="run" type="button" data-open-run="${escapeHtml(run.id)}">
      <span class="r-top">
        <span class="pill ${kind}">${escapeHtml(ACTIONS[kind].label)}</span>
        <span>${escapeHtml(timeAgo(run.created_at))}</span>
      </span>
      <span class="title">${escapeHtml(run.title)}</span>
      <span class="r-bot">
        ${meta.map((item, index) => `<span class="${index === 0 ? "folder-tag" : ""}">${escapeHtml(item)}</span>`).join("")}
      </span>
    </button>
  `;
}

function renderLoadingPanel() {
  const elapsed = Math.floor((Date.now() - state.loadingStartedAt) / 1000);
  const stage = state.loadingStage;
  const progress = Math.min(92, Math.round((stage / STAGES.length) * 100 + 8));
  const current = STAGES[stage] || STAGES[STAGES.length - 1];

  return `
    <div class="loading">
      <div class="row">
        <span class="spinner-inline"></span>
        <h3>${escapeHtml(ACTIONS[state.action].loading)}</h3>
        <span class="elapsed">${formatElapsed(elapsed)}</span>
      </div>
      <div class="progress-track">
        <div class="progress-fill" style="width: ${progress}%"></div>
      </div>
      <div class="stages">
        ${STAGES.map((item, index) => renderStage(item, index, stage)).join("")}
      </div>
      <div class="reassurance">
        <div class="left">
          <span class="pulse"></span>
          <span>${escapeHtml(current.hint)}. Long videos can take a few minutes - feel free to switch tabs, this view keeps working.</span>
        </div>
        <button class="cancel" type="button" data-cancel-run>Cancel</button>
      </div>
    </div>
  `;
}

function renderStage(item, index, currentIndex) {
  const status = index < currentIndex ? "done" : index === currentIndex ? "active" : "pending";
  const statusLabel = status === "done" ? "done" : status === "active" ? "running" : "queued";
  return `
    <div class="stage ${status}">
      <span class="glyph">${status === "done" ? "&#10003;" : ""}</span>
      <span>
        <span class="name">${escapeHtml(item.name)}</span>
        <span class="hint">${escapeHtml(item.hint)}</span>
      </span>
      <span class="ms">${statusLabel}</span>
    </div>
  `;
}

function renderResultToolbar() {
  const payload = state.currentPayload;
  const kind = actionKindFromApi(payload.action);
  const title = resultTitle(payload);
  const language = payload.transcript_language || "unknown";
  const usage = payload.usage?.total_tokens ? `${payload.usage.total_tokens} tokens` : payload.model;
  const isSavedRun = Boolean(payload.saved_run_id);
  const saveDisabled = !payload.analysis_id && !isSavedRun;

  return `
    <div class="result-toolbar">
      <button class="btn ghost" type="button" data-back title="Back to composer">${icons.arrowLeft}</button>
      <div class="meta">
        <div class="video-title" title="${escapeHtml(title)}">${escapeHtml(title)}</div>
        <div class="breadcrumb">
          <span class="pill ${kind}">${escapeHtml(ACTIONS[kind].label)}</span>
          <span class="dot">&middot;</span>
          <span>${escapeHtml(payload.video_id || "YouTube")}</span>
          <span class="dot">&middot;</span>
          <span>${escapeHtml(language)}</span>
          <span class="dot">&middot;</span>
          <span>${escapeHtml(usage)}</span>
        </div>
      </div>
      <div class="tools">
        <button class="btn" type="button" data-copy>${icons.copy} Copy</button>
        <button class="btn primary" type="button" data-download>${icons.download} Markdown</button>
        <div class="save-bar${state.saveState === "saved" ? " saved" : ""}">
          <select class="folder-select" data-save-folder aria-label="Folder to save this run" ${saveDisabled ? "disabled" : ""}>
            <option value="" ${state.savedFolderId ? "" : "selected"}>/inbox</option>
            ${state.folders
              .map(
                (folder) => `
                  <option value="${escapeHtml(folder.id)}" ${state.savedFolderId === folder.id ? "selected" : ""}>
                    /${escapeHtml(folder.name.toLowerCase())}
                  </option>
                `,
              )
              .join("")}
          </select>
          <button class="save-btn" type="button" data-save-run ${saveDisabled || state.saveState !== "idle" ? "disabled" : ""}>
            ${saveButtonLabel(saveDisabled, isSavedRun)}
          </button>
        </div>
      </div>
    </div>
  `;
}

function saveButtonLabel(disabled, isSavedRun = false) {
  if (disabled) {
    return "Saved run";
  }
  if (state.saveState === "saving") {
    return '<span class="spinner-inline"></span> Saving';
  }
  if (state.saveState === "saved") {
    return "&#10003; Saved";
  }
  return `${icons.save} ${isSavedRun ? "Move" : "Save"}`;
}

function renderResultBody(payload) {
  if (payload.action === "tierlist") {
    return renderTierlist(payload.result);
  }
  return renderNotes(payload.result?.markdown || payload.result_markdown || "# Study notes\n");
}

function renderTierlist(data) {
  const tiers = data?.tiers ?? [];
  const warning = data?.not_a_tierlist_reason
    ? `<div class="banner warn"><span class="icon">${icons.alert}</span><span class="body"><span class="ttl">Not a clear tierlist</span><span class="desc">${escapeHtml(data.not_a_tierlist_reason)}</span></span></div>`
    : "";

  if (!tiers.length) {
    return `${warning}<div class="empty"><b>No tier data found.</b>The model response did not include tier sections.</div>`;
  }

  return `
    ${warning}
    <div class="tiers">
      ${tiers.map((tier, index) => renderTier(tier, index)).join("")}
    </div>
  `;
}

function renderTier(tier, index) {
  const rank = cleanTierText(tier.rank) || inferTierRank(tier) || ["S", "A", "B", "C", "D", "F"][index] || `${index + 1}`;
  const letter = rank.match(/[SABCDF]/i)?.[0]?.toUpperCase() || String(index + 1);
  const label = cleanTierText(tier.label) || `${rank} tier`;
  const desc = firstText(tier, ["desc", "description", "summary", "reason"]);
  const items = tier.items ?? [];

  return `
    <section class="tier">
      <div class="band" style="--band-color: var(--tier-${letter.toLowerCase()}, var(--tier-f))">
        <span class="letter">${escapeHtml(letter)}</span>
        <span class="label">${escapeHtml(label)}</span>
        ${desc ? `<span class="desc">- ${escapeHtml(desc)}</span>` : ""}
        <span class="count">${items.length} item${items.length === 1 ? "" : "s"}</span>
      </div>
      <div class="items">
        ${items.map((item, itemIndex) => renderTierItem(item, itemIndex)).join("")}
      </div>
    </section>
  `;
}

function renderTierItem(item, index) {
  const name = itemName(item, index);
  const reason = itemReason(item);
  const timestamps = timestampItems(item);

  return `
    <div class="tier-item">
      <div class="name">${escapeHtml(name)}</div>
      ${reason ? `<div class="reason">${escapeHtml(reason)}</div>` : ""}
      ${
        timestamps.length
          ? `<div class="timestamps">${timestamps.map(renderTimestamp).join("")}</div>`
          : ""
      }
    </div>
  `;
}

function renderTimestamp(item) {
  const href = item.url ? ` href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer"` : ' href="#"';
  return `<a class="ts"${href}>${escapeHtml(item.timestamp)}</a>`;
}

function itemName(item, index) {
  return firstText(
    item,
    ["name", "item", "item_name", "lens", "lens_name", "product", "product_name", "title"],
    `Item ${index + 1}`,
  );
}

function itemReason(item) {
  return firstText(item, [
    "reason",
    "rationale",
    "justification",
    "notes",
    "note",
    "comment",
    "commentary",
    "explanation",
    "description",
    "summary",
    "why",
  ]);
}

function inferTierRank(tier) {
  const counts = new Map();
  for (const item of tier.items ?? []) {
    const reason = String(itemReason(item) || "");
    const matches = [
      ...reason.matchAll(/\b([SABCDF][+-]?)\s*(?:-|\/)?\s*tier\b/gi),
      ...reason.matchAll(/\b(?:place|placed|ranked|ranking|rank)\s+(?:in|as)\s+([SABCDF][+-]?)\b/gi),
    ];
    for (const match of matches) {
      const rank = match[1].toUpperCase();
      counts.set(rank, (counts.get(rank) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

function timestampItems(item) {
  const values = [];
  const add = (value) => {
    if (!value) {
      return;
    }
    if (typeof value === "string") {
      values.push({ timestamp: value, url: "" });
      return;
    }
    values.push({
      timestamp: value.timestamp || secondsToTimestamp(value.seconds) || String(value.label || ""),
      url: value.url || "",
    });
  };

  if (Array.isArray(item.timestamps)) {
    item.timestamps.forEach(add);
  }
  if (Array.isArray(item.ts)) {
    item.ts.forEach(add);
  }
  if (item.timestamp || item.url || item.seconds !== undefined) {
    add(item);
  }

  return values.filter((value) => value.timestamp);
}

function secondsToTimestamp(seconds) {
  if (typeof seconds !== "number" || Number.isNaN(seconds)) {
    return "";
  }
  const rounded = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function renderNotes(markdown) {
  return `<article class="notes">${markdownToHtml(markdown)}</article>`;
}

function markdownToHtml(markdown) {
  const lines = String(markdown ?? "").split(/\r?\n/);
  const html = [];
  let listType = null;
  let table = null;

  function closeList() {
    if (listType) {
      html.push(`</${listType}>`);
      listType = null;
    }
  }

  function closeTable() {
    if (table) {
      html.push(`${table.rows.join("")}</tbody></table>`);
      table = null;
    }
  }

  function openList(type) {
    closeTable();
    if (listType === type) {
      return;
    }
    closeList();
    listType = type;
    html.push(`<${type}>`);
  }

  for (let index = 0; index < lines.length; index += 1) {
    const rawLine = lines[index];
    const line = rawLine.trim();
    if (!line) {
      closeList();
      closeTable();
      continue;
    }

    if (line.includes("|") && lines[index + 1]?.trim().match(/^\|?[\s:\-|]+\|?$/)) {
      closeList();
      const headings = splitTableRow(line);
      table = { rows: [] };
      html.push(`<table><thead><tr>${headings.map((cell) => `<th>${inlineMarkdown(cell)}</th>`).join("")}</tr></thead><tbody>`);
      index += 1;
      continue;
    }

    if (table && line.includes("|")) {
      table.rows.push(`<tr>${splitTableRow(line).map((cell) => `<td>${inlineMarkdown(cell)}</td>`).join("")}</tr>`);
      continue;
    }

    closeTable();

    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      closeList();
      const level = Math.min(heading[1].length, 4);
      html.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`);
      continue;
    }

    const unordered = line.match(/^[-*]\s+(.+)$/);
    if (unordered) {
      openList("ul");
      html.push(`<li>${inlineMarkdown(unordered[1])}</li>`);
      continue;
    }

    const ordered = line.match(/^\d+\.\s+(.+)$/);
    if (ordered) {
      openList("ol");
      html.push(`<li>${inlineMarkdown(ordered[1])}</li>`);
      continue;
    }

    const quote = line.match(/^>\s+(.+)$/);
    if (quote) {
      closeList();
      html.push(`<blockquote>${inlineMarkdown(quote[1])}</blockquote>`);
      continue;
    }

    closeList();
    html.push(`<p>${inlineMarkdown(line)}</p>`);
  }

  closeList();
  closeTable();
  return html.join("");
}

function splitTableRow(line) {
  return line
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

function inlineMarkdown(value) {
  const text = String(value ?? "");
  const linkRe = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
  let html = "";
  let cursor = 0;

  for (const match of text.matchAll(linkRe)) {
    html += formatBasicMarkdown(text.slice(cursor, match.index));
    const label = formatBasicMarkdown(match[1]);
    const isTimestamp = /^\d{1,2}:\d{2}(?::\d{2})?$/.test(match[1].trim());
    html += `<a class="${isTimestamp ? "ts" : ""}" href="${escapeHtml(match[2])}" target="_blank" rel="noreferrer">${label}</a>`;
    cursor = match.index + match[0].length;
  }

  html += formatBasicMarkdown(text.slice(cursor));
  return html;
}

function formatBasicMarkdown(value) {
  return escapeHtml(value)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
}

function renderSavedView() {
  const runs = visibleRuns();
  const folder = folderName(state.activeFolderId);
  const canDeleteFolder = state.folders.some((item) => item.id === state.activeFolderId);

  return `
    <div class="saved-page">
      <div class="saved-head">
        <h1>${escapeHtml(folder)}</h1>
        <span class="count">${runs.length}</span>
        ${
          canDeleteFolder
            ? `<button class="btn ghost danger" type="button" data-delete-folder="${escapeHtml(state.activeFolderId)}" title="Delete folder">${icons.trash} Delete</button>`
            : ""
        }
        <div class="recent-filter" role="group" aria-label="Filter saved runs by type">
          ${["all", "tier", "learn", "deep"]
            .map(
              (kind) => `
                <button
                  type="button"
                  class="${state.typeFilter === kind ? "active" : ""}"
                  data-type-filter="${kind}"
                >
                  ${kind === "all" ? "All" : escapeHtml(ACTIONS[kind].label)}
                </button>
              `,
            )
            .join("")}
        </div>
        <div class="search-wrap">
          ${icons.search}
          <input
            type="search"
            placeholder="Search saved runs..."
            value="${escapeHtml(state.search)}"
            data-search-runs
          />
        </div>
      </div>
      ${
        runs.length
          ? `<div class="runs">${runs.map(renderRunCard).join("")}</div>`
          : `<div class="empty"><b>Nothing here.</b>${state.search ? `No runs match "${escapeHtml(state.search)}".` : `No saved runs in /${escapeHtml(folderSlug(state.activeFolderId))}.`}</div>`
      }
    </div>
  `;
}

function renderErrorBanner(kind) {
  const detail = state.errorMessage ? `<div class="desc">${escapeHtml(state.errorMessage)}</div>` : "";

  if (kind === "no-key") {
    return `
      <div class="banner err">
        <span class="icon">${icons.key}</span>
        <div class="body">
          <div class="ttl">Missing API key</div>
          <div class="desc">Set <code>OPENROUTER_API_KEY</code> in your environment or <code>.env</code>, then restart the app before running an analysis.</div>
        </div>
      </div>
    `;
  }

  if (kind === "no-url") {
    return `
      <div class="banner warn">
        <span class="icon">${icons.alert}</span>
        <div class="body">
          <div class="ttl">Paste a YouTube URL first</div>
          <div class="desc">Smart Transcribe needs a URL to fetch captions. <code>youtube.com/watch?v=...</code> and <code>youtu.be/...</code> links both work.</div>
        </div>
      </div>
    `;
  }

  if (kind === "no-transcript") {
    return `
      <div class="banner err">
        <span class="icon">${icons.alert}</span>
        <div class="body">
          <div class="ttl">No transcript available</div>
          ${detail || '<div class="desc">This video has captions disabled or captions in a language the app could not pull.</div>'}
        </div>
      </div>
    `;
  }

  return `
    <div class="banner err">
      <span class="icon">${icons.alert}</span>
      <div class="body">
        <div class="ttl">Model request failed</div>
        ${detail || '<div class="desc">The analysis could not complete. The transcript may still be cached locally; try again in a moment.</div>'}
        <div class="actions-inline">
          <button class="btn primary" type="button" data-retry>Retry</button>
        </div>
      </div>
    </div>
  `;
}

function renderModal() {
  if (!state.folderModalOpen) {
    modalRoot.innerHTML = "";
    return;
  }

  modalRoot.innerHTML = `
    <div class="modal-backdrop" data-modal-close>
      <form class="modal" data-folder-form>
        <h3>New folder</h3>
        <div class="desc">Create a place for saved runs.</div>
        <input name="folderName" autocomplete="off" placeholder="Folder name" />
        ${state.folderModalError ? `<div class="desc" style="color: var(--error); margin-top: 8px;">${escapeHtml(state.folderModalError)}</div>` : ""}
        <div class="row">
          <button class="btn ghost" type="button" data-modal-close>Cancel</button>
          <button class="btn primary" type="submit">Create</button>
        </div>
      </form>
    </div>
  `;

  requestAnimationFrame(() => {
    modalRoot.querySelector("input")?.focus();
  });
}

function syncMobile() {
  sidebarEl.classList.toggle("open", state.mobileOpen);
  scrimEl.hidden = !state.mobileOpen;
}

function syncUrlButtons() {
  const hasUrl = Boolean(state.url.trim());
  document.querySelectorAll("[data-run-action]").forEach((button) => {
    button.disabled = !hasUrl || state.view === "loading";
  });
  document.querySelector(".url-row")?.classList.toggle("error", state.error === "no-url");
}

async function loadFolders() {
  const response = await fetch("/api/folders");
  if (!response.ok) {
    throw new Error("Could not load folders.");
  }
  state.folders = await response.json();
}

async function loadSavedRuns() {
  const response = await fetch("/api/runs");
  if (!response.ok) {
    throw new Error("Could not load saved runs.");
  }
  state.savedRuns = await response.json();
}

async function startRun(kind) {
  state.url = state.url.trim();
  if (!state.url) {
    state.error = "no-url";
    state.errorMessage = "";
    state.view = "idle";
    render();
    document.querySelector("#url")?.focus();
    return;
  }

  if (!config.hasKey) {
    state.error = "no-key";
    state.errorMessage = "";
    state.view = "idle";
    render();
    return;
  }

  state.action = kind;
  state.error = null;
  state.errorMessage = "";
  state.currentPayload = null;
  state.saveState = "idle";
  state.view = "loading";
  state.loadingStartedAt = Date.now();
  state.loadingStage = 0;
  state.abortController = new AbortController();
  render();
  startLoadingClock();

  try {
    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: state.url, action: ACTIONS[kind].api }),
      signal: state.abortController.signal,
    });
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.detail || "Analysis failed.");
    }

    stopLoadingClock();
    state.currentPayload = payload;
    state.view = "result";
    state.error = null;
    state.errorMessage = "";
    state.saveState = "idle";
    render();
  } catch (error) {
    stopLoadingClock();
    if (error.name === "AbortError") {
      state.view = "idle";
      state.error = null;
      state.errorMessage = "";
      render();
      return;
    }

    state.view = "idle";
    state.error = classifyError(error.message);
    state.errorMessage = error.message;
    render();
  } finally {
    state.abortController = null;
  }
}

function classifyError(message) {
  const lower = String(message || "").toLowerCase();
  if (lower.includes("transcript") || lower.includes("caption")) {
    return "no-transcript";
  }
  if (lower.includes("url") || lower.includes("youtube")) {
    return "no-url";
  }
  return "api";
}

function startLoadingClock() {
  stopLoadingClock();
  state.loadingTimer = window.setInterval(() => {
    const elapsed = Math.floor((Date.now() - state.loadingStartedAt) / 1000);
    if (elapsed >= 45) {
      state.loadingStage = 3;
    } else if (elapsed >= 20) {
      state.loadingStage = 2;
    } else if (elapsed >= 6) {
      state.loadingStage = 1;
    } else {
      state.loadingStage = 0;
    }
    render();
  }, 1000);
}

function stopLoadingClock() {
  if (state.loadingTimer) {
    window.clearInterval(state.loadingTimer);
    state.loadingTimer = null;
  }
}

function cancelRun() {
  state.abortController?.abort();
  stopLoadingClock();
  state.view = "idle";
  state.error = null;
  state.errorMessage = "";
  render();
}

async function openSavedRun(runId) {
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}`);
  const payload = await response.json();
  if (!response.ok) {
    showToast(payload.detail || "Could not open saved run.", false);
    return;
  }

  state.currentPayload = {
    analysis_id: null,
    saved_run_id: payload.id,
    folder_id: payload.folder_id,
    action: payload.action,
    video_id: payload.video_id,
    video_url: payload.video_url,
    transcript_language: payload.transcript_language,
    transcript_is_generated: payload.transcript_is_generated,
    model: payload.model,
    result: payload.result,
    result_markdown: payload.result_markdown,
    usage: payload.usage,
  };
  state.url = payload.video_url || "";
  state.action = actionKindFromApi(payload.action);
  state.savedFolderId = payload.folder_id || "";
  state.view = "result";
  state.error = null;
  state.errorMessage = "";
  state.saveState = "idle";
  state.mobileOpen = false;
  render();
}

async function saveCurrentRun() {
  if (!state.currentPayload || state.saveState === "saving") {
    return;
  }

  state.saveState = "saving";
  render();

  try {
    const response = state.currentPayload.saved_run_id
      ? await fetch(`/api/runs/${encodeURIComponent(state.currentPayload.saved_run_id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ folder_id: state.savedFolderId || null }),
        })
      : await fetch("/api/runs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            analysis_id: state.currentPayload.analysis_id,
            folder_id: state.savedFolderId || null,
            title: resultTitle(),
          }),
        });
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.detail || "Could not save run.");
    }

    state.saveState = "saved";
    state.currentPayload.analysis_id = null;
    state.currentPayload.saved_run_id = payload.id;
    state.currentPayload.folder_id = payload.folder_id;
    state.savedFolderId = payload.folder_id || "";
    await Promise.all([loadFolders(), loadSavedRuns()]);
    render();
    showToast(`Saved to /${folderSlug(state.savedFolderId || NO_FOLDER_ID)}`);
  } catch (error) {
    state.saveState = "idle";
    render();
    showToast(error.message, false);
  }
}

async function createFolder(name) {
  const response = await fetch("/api/folders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.detail || "Could not create folder.");
  }

  state.folders.push(payload);
  state.folders.sort((a, b) => a.name.localeCompare(b.name));
  state.activeFolderId = payload.id;
  state.savedFolderId = payload.id;
  state.folderModalOpen = false;
  state.folderModalError = "";
  render();
  showToast(`Created /${payload.name.toLowerCase()}`);
}

async function deleteFolder(folderId) {
  const folder = state.folders.find((item) => item.id === folderId);
  if (!folder) {
    return;
  }

  const runCount = state.savedRuns.filter((run) => run.folder_id === folderId).length;
  const message = runCount
    ? `Delete /${folder.name.toLowerCase()}? ${runCount} saved run${runCount === 1 ? "" : "s"} will move to /inbox.`
    : `Delete /${folder.name.toLowerCase()}?`;
  if (!window.confirm(message)) {
    return;
  }

  const response = await fetch(`/api/folders/${encodeURIComponent(folderId)}`, {
    method: "DELETE",
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const staleServer =
      response.status === 404 && String(payload.detail || "").toLowerCase() === "not found";
    showToast(
      staleServer
        ? "Delete endpoint not loaded. Restart the dev server."
        : payload.detail || "Could not delete folder.",
      false,
    );
    return;
  }

  if (state.activeFolderId === folderId) {
    state.activeFolderId = "all";
  }
  if (state.savedFolderId === folderId) {
    state.savedFolderId = "";
  }
  if (state.currentPayload?.folder_id === folderId) {
    state.currentPayload.folder_id = null;
  }

  await Promise.all([loadFolders(), loadSavedRuns()]);
  render();
  showToast(`Deleted /${folder.name.toLowerCase()}`);
}

function markdownForPayload(payload = state.currentPayload) {
  if (!payload) {
    return "";
  }
  if (payload.result_markdown) {
    return payload.result_markdown;
  }
  if (payload.action === "tierlist") {
    return markdownTierlist(payload);
  }
  return payload.result?.markdown || "# Study notes\n";
}

function markdownTierlist(payload) {
  const data = payload.result || {};
  const lines = [
    `# ${data.title || "Tierlist"}`,
    "",
    data.summary || "",
    "",
    `Confidence: ${data.confidence || "unknown"}`,
    "",
  ];

  if (data.not_a_tierlist_reason) {
    lines.push(`> ${data.not_a_tierlist_reason}`, "");
  }

  for (const [index, tier] of (data.tiers ?? []).entries()) {
    const rank = cleanTierText(tier.rank) || inferTierRank(tier) || `Tier ${index + 1}`;
    const label = cleanTierText(tier.label);
    lines.push(`## ${label && !label.includes(rank) ? `${rank} - ${label}` : label || rank}`, "");
    for (const [itemIndex, item] of (tier.items ?? []).entries()) {
      const timestamps = timestampItems(item)
        .map((ts) => (ts.url ? `[${ts.timestamp}](${ts.url})` : ts.timestamp))
        .join(", ");
      const reason = itemReason(item);
      lines.push(`- **${itemName(item, itemIndex)}**${timestamps ? ` (${timestamps})` : ""}${reason ? `: ${reason}` : ""}`);
    }
    lines.push("");
  }

  lines.push(`Source: ${payload.video_url}`);
  return lines.filter((line, index, all) => line || all[index - 1] !== "").join("\n");
}

function downloadMarkdown() {
  const markdown = markdownForPayload();
  if (!markdown) {
    return;
  }

  const title = resultTitle();
  const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${slugify(title)}.md`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast("Downloaded Markdown");
}

async function copyMarkdown() {
  const markdown = markdownForPayload();
  if (!markdown) {
    return;
  }

  try {
    await navigator.clipboard.writeText(markdown);
    showToast("Copied Markdown");
  } catch {
    showToast("Copy is not available in this browser.", false);
  }
}

function slugify(value) {
  return String(value || "youtube-notes")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "youtube-notes";
}

function showToast(text, ok = true) {
  window.clearTimeout(showToast.timer);
  toastRoot.innerHTML = `
    <div class="toast">
      <span class="check">${ok ? "&#10003;" : "!"}</span>
      ${escapeHtml(text)}
    </div>
  `;
  showToast.timer = window.setTimeout(() => {
    toastRoot.innerHTML = "";
  }, 2200);
}

function formatElapsed(seconds) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

function truncate(value, max) {
  const text = String(value || "");
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

function newRun() {
  stopLoadingClock();
  state.abortController?.abort();
  state.view = "idle";
  state.url = "";
  state.currentPayload = null;
  state.error = config.hasKey ? null : "no-key";
  state.errorMessage = "";
  state.saveState = "idle";
  state.mobileOpen = false;
  render();
  requestAnimationFrame(() => document.querySelector("#url")?.focus());
}

document.addEventListener("input", (event) => {
  if (event.target.matches("#url")) {
    state.url = event.target.value;
    if (state.error === "no-url") {
      state.error = null;
      state.errorMessage = "";
      contentEl.querySelector(".banner")?.remove();
    }
    syncUrlButtons();
  }

  if (event.target.matches("[data-search-runs]")) {
    state.search = event.target.value;
    render();
    requestAnimationFrame(() => {
      const input = document.querySelector("[data-search-runs]");
      input?.focus();
      input?.setSelectionRange(state.search.length, state.search.length);
    });
  }
});

document.addEventListener("keydown", (event) => {
  if (event.target.matches("#url") && event.key === "Enter") {
    event.preventDefault();
    startRun("learn");
  }

  if ((event.metaKey || event.ctrlKey) && ["1", "2", "3"].includes(event.key)) {
    event.preventDefault();
    const kind = { 1: "tier", 2: "learn", 3: "deep" }[event.key];
    startRun(kind);
  }
});

document.addEventListener("click", (event) => {
  const button = event.target.closest("button, a");
  if (!button) {
    return;
  }

  if (button.matches("[data-run-action]")) {
    startRun(button.dataset.runAction);
  } else if (button.matches("[data-paste-sample]")) {
    state.url = SAMPLE_URL;
    state.error = null;
    state.errorMessage = "";
    render();
    document.querySelector("#url")?.focus();
  } else if (button.matches("[data-clear-url]")) {
    state.url = "";
    render();
    document.querySelector("#url")?.focus();
  } else if (button.matches("[data-type-filter]")) {
    state.typeFilter = button.dataset.typeFilter;
    render();
  } else if (button.matches("[data-sidebar-folder]")) {
    state.activeFolderId = button.dataset.sidebarFolder;
    state.view = "saved";
    state.mobileOpen = false;
    render();
  } else if (button.matches("[data-open-run]")) {
    openSavedRun(button.dataset.openRun);
  } else if (button.matches("[data-new-run]")) {
    newRun();
  } else if (button.matches("[data-menu-open]")) {
    state.mobileOpen = true;
    render();
  } else if (button.matches("[data-cancel-run]")) {
    cancelRun();
  } else if (button.matches("[data-back]")) {
    newRun();
  } else if (button.matches("[data-save-run]")) {
    saveCurrentRun();
  } else if (button.matches("[data-download]")) {
    downloadMarkdown();
  } else if (button.matches("[data-copy]")) {
    copyMarkdown();
  } else if (button.matches("[data-create-folder]")) {
    state.folderModalOpen = true;
    state.folderModalError = "";
    renderModal();
  } else if (button.matches("[data-delete-folder]")) {
    deleteFolder(button.dataset.deleteFolder).catch((error) => showToast(error.message, false));
  } else if (button.matches("[data-modal-close]")) {
    state.folderModalOpen = false;
    state.folderModalError = "";
    renderModal();
  } else if (button.matches("[data-retry]")) {
    startRun(state.action || "learn");
  }
});

scrimEl.addEventListener("click", () => {
  state.mobileOpen = false;
  render();
});

modalRoot.addEventListener("click", (event) => {
  if (event.target.matches(".modal-backdrop")) {
    state.folderModalOpen = false;
    state.folderModalError = "";
    renderModal();
  }
});

modalRoot.addEventListener("submit", (event) => {
  if (!event.target.matches("[data-folder-form]")) {
    return;
  }

  event.preventDefault();
  const formData = new FormData(event.target);
  const name = String(formData.get("folderName") || "").trim();
  if (!name) {
    state.folderModalError = "Type a folder name first.";
    renderModal();
    return;
  }

  createFolder(name).catch((error) => {
    state.folderModalError = error.message;
    renderModal();
  });
});

document.addEventListener("change", (event) => {
  if (event.target.matches("[data-save-folder]")) {
    state.savedFolderId = event.target.value;
    state.saveState = "idle";
    render();
  }
});

async function init() {
  render();
  try {
    await Promise.all([loadFolders(), loadSavedRuns()]);
    render();
  } catch (error) {
    state.error = "api";
    state.errorMessage = error.message;
    render();
  }
}

init();
