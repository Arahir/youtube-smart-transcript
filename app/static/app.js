const urlInput = document.querySelector("#url");
const buttons = document.querySelectorAll("button[data-action]");
const statusEl = document.querySelector("#status");
const resultsEl = document.querySelector("#results");
const libraryFolderFilter = document.querySelector("#libraryFolderFilter");
const savedRunList = document.querySelector("#savedRunList");
let currentPayload = null;
let loadingTimer = null;
let folders = [];
let savedRuns = [];

function setBusy(isBusy) {
  buttons.forEach((button) => {
    button.disabled = isBusy;
    if (!button.dataset.originalText) {
      button.dataset.originalText = button.textContent;
    }
    button.textContent = isBusy ? "Analyzing..." : button.dataset.originalText;
  });
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function timestampLink(item) {
  if (!item?.url) {
    return "";
  }
  return `<a class="timestamp" href="${escapeHtml(item.url)}" target="_blank" rel="noreferrer">${escapeHtml(item.timestamp)}</a>`;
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

function cleanTierText(value) {
  const text = String(value ?? "").trim();
  if (!text || /^[.\-•·]+$/.test(text)) {
    return "";
  }
  return text;
}

function inferTierRank(tier) {
  const counts = new Map();
  for (const item of tier.items ?? []) {
    const reason = String(item.reason ?? "");
    const matches = [
      ...reason.matchAll(/\b([SABCDF][+-]?)\s*(?:-|\/)?\s*tier\b/gi),
      ...reason.matchAll(/\b(?:place|placed|classe|classement|rang[eé]?)\s+(?:en|in)\s+([SABCDF][+-]?)\b/gi),
    ];
    for (const match of matches) {
      const rank = match[1].toUpperCase();
      counts.set(rank, (counts.get(rank) ?? 0) + 1);
    }
  }

  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

function formatTierHeading(tier, index) {
  const rank = cleanTierText(tier.rank) || inferTierRank(tier);
  const label = cleanTierText(tier.label);

  if (rank && label && !label.toLowerCase().includes(rank.toLowerCase())) {
    return `${rank} · ${label}`;
  }
  if (label) {
    return label;
  }
  if (rank) {
    return `${rank} Tier`;
  }
  return `Tier ${index + 1}`;
}

function renderTierlist(data) {
  const tiers = data.tiers ?? [];
  const tierHtml = tiers
    .map((tier, index) => {
      const heading = formatTierHeading(tier, index);
      const items = (tier.items ?? [])
        .map(
          (item, itemIndex) => `
            <li class="list-item">
              <div class="item-top">
                <strong>${escapeHtml(itemName(item, itemIndex))}</strong>
                ${timestampLink(item)}
              </div>
              ${itemReason(item) ? `<div class="reason">${escapeHtml(itemReason(item))}</div>` : ""}
            </li>
          `,
        )
        .join("");

      return `
        <section class="tier">
          <div class="tier-heading">
            <span class="tier-rank">${escapeHtml(heading)}</span>
            <span class="tier-count">${(tier.items ?? []).length} items</span>
          </div>
          <ul class="item-list">${items}</ul>
        </section>
      `;
    })
    .join("");

  const notTierlist = data.not_a_tierlist_reason
    ? `<p class="warning">${escapeHtml(data.not_a_tierlist_reason)}</p>`
    : "";

  return `
    <article class="result-card">
      <h2>${escapeHtml(data.title || "Tierlist")}</h2>
      ${data.summary ? `<p class="summary">${escapeHtml(data.summary)}</p>` : ""}
      <p class="meta">Confidence: ${escapeHtml(data.confidence)}</p>
      ${notTierlist}
      ${tierHtml}
    </article>
  `;
}

function formatBasicMarkdown(value) {
  return escapeHtml(value)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
}

function inlineMarkdown(value) {
  const text = String(value ?? "");
  const linkRe = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
  let html = "";
  let cursor = 0;

  for (const match of text.matchAll(linkRe)) {
    html += formatBasicMarkdown(text.slice(cursor, match.index));
    html += `<a href="${escapeHtml(match[2])}" target="_blank" rel="noreferrer">${formatBasicMarkdown(match[1])}</a>`;
    cursor = match.index + match[0].length;
  }

  html += formatBasicMarkdown(text.slice(cursor));
  return html;
}

function markdownToHtml(markdown) {
  const lines = String(markdown ?? "").split(/\r?\n/);
  const html = [];
  let listType = null;

  function closeList() {
    if (listType) {
      html.push(`</${listType}>`);
      listType = null;
    }
  }

  function openList(type) {
    if (listType === type) {
      return;
    }
    closeList();
    listType = type;
    html.push(`<${type} class="markdown-list">`);
  }

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeList();
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      closeList();
      const level = Math.min(heading[1].length + 1, 4);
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
  return html.join("");
}

function renderMarkdownStudySheet(data) {
  return `
    <article class="result-card markdown-body">
      ${markdownToHtml(data.markdown || "")}
    </article>
  `;
}

function renderDownloadToolbar(payload) {
  const label =
    payload.action === "tierlist"
      ? "Download tierlist as Markdown"
      : payload.action === "deep_learn"
        ? "Download deep notes as Markdown"
        : "Download study notes as Markdown";

  return `
    <div class="download-toolbar">
      <button type="button" class="secondary-button" id="downloadMarkdown">${label}</button>
      <div class="save-controls">
        <select id="saveFolderSelect" aria-label="Folder to save this run">
          <option value="">No folder</option>
          ${folders
            .map((folder) => `<option value="${escapeHtml(folder.id)}">${escapeHtml(folder.name)}</option>`)
            .join("")}
        </select>
        <input id="newFolderName" type="text" placeholder="New folder" aria-label="New folder name" />
        <button type="button" class="secondary-button" id="createFolder">Create folder</button>
        <button type="button" id="saveRun">Save run</button>
      </div>
      <span class="save-message" id="saveMessage" aria-live="polite"></span>
    </div>
  `;
}

function renderResponse(payload) {
  currentPayload = payload;
  const resultHtml =
    payload.action === "tierlist"
      ? renderTierlist(payload.result)
      : renderMarkdownStudySheet(payload.result);

  const usage = payload.usage
    ? ` · ${payload.usage.total_tokens ?? "?"} tokens`
    : "";
  const transcriptType =
    payload.transcript_is_generated === null
      ? ""
      : payload.transcript_is_generated
        ? "auto-generated"
        : "manual";

  resultsEl.innerHTML = `
    ${renderDownloadToolbar(payload)}
    ${resultHtml}
    <p class="meta">Transcript: ${escapeHtml(payload.transcript_language || "unknown")} ${escapeHtml(transcriptType)} · Model: ${escapeHtml(payload.model)}${usage}</p>
    ${payload.warning ? `<p class="warning">${escapeHtml(payload.warning)}</p>` : ""}
  `;
}

function loadingMessage(elapsed) {
  if (elapsed >= 45) {
    return {
      title: "Still working",
      body: "The model is structuring timestamps and notes. Long videos can take one or two minutes.",
      step: 3,
    };
  }
  if (elapsed >= 20) {
    return {
      title: "Analyzing the transcript",
      body: "This slower part is normal: the model is building a useful timestamped result.",
      step: 2,
    };
  }
  if (elapsed >= 6) {
    return {
      title: "Calling the model",
      body: "The transcript has been sent to OpenRouter. This screen will stay active while the response comes back.",
      step: 1,
    };
  }
  return {
    title: "Fetching the transcript",
    body: "I am retrieving YouTube captions, then starting the analysis.",
    step: 0,
  };
}

function renderLoading(elapsed, action) {
  const message = loadingMessage(elapsed);
  const labels =
    action === "tierlist"
      ? ["Transcript", "Model", "Extraction", "Finalizing"]
      : action === "deep_learn"
        ? ["Transcript", "Model", "Deep synthesis", "Finalizing"]
        : ["Transcript", "Model", "Synthesis", "Finalizing"];

  statusEl.innerHTML = `
    <div class="loading-card">
      <div class="spinner" aria-hidden="true"></div>
      <div class="loading-copy">
        <strong>${message.title}</strong>
        <p>${message.body}</p>
        <span>${elapsed}s elapsed</span>
      </div>
    </div>
    <div class="loading-steps" aria-label="Progression">
      ${labels
        .map((label, index) => {
          const className =
            index < message.step ? "done" : index === message.step ? "active" : "";
          return `<span class="${className}">${label}</span>`;
        })
        .join("")}
    </div>
  `;
}

function startLoading(action) {
  const startedAt = Date.now();
  renderLoading(0, action);
  loadingTimer = window.setInterval(() => {
    const elapsed = Math.floor((Date.now() - startedAt) / 1000);
    renderLoading(elapsed, action);
  }, 1000);
}

function stopLoading() {
  if (loadingTimer) {
    window.clearInterval(loadingTimer);
    loadingTimer = null;
  }
}

function markdownLink(item) {
  const timestamp = item.timestamp || "";
  if (!item.url) {
    return timestamp;
  }
  return `[${timestamp}](${item.url})`;
}

function markdownTierlist(payload) {
  const data = payload.result;
  const lines = [
    `# ${data.title || "Tierlist"}`,
    "",
    data.summary ? data.summary : "",
    "",
    `Confidence: ${data.confidence || "unknown"}`,
    "",
  ];

  if (data.not_a_tierlist_reason) {
    lines.push(`> ${data.not_a_tierlist_reason}`, "");
  }

  for (const [index, tier] of (data.tiers ?? []).entries()) {
    lines.push(`## ${formatTierHeading(tier, index)}`, "");
    for (const [itemIndex, item] of (tier.items ?? []).entries()) {
      const reason = itemReason(item);
      lines.push(
        `- **${itemName(item, itemIndex)}** (${markdownLink(item)})${reason ? `: ${reason}` : ""}`,
      );
    }
    lines.push("");
  }

  lines.push(`Source: ${payload.video_url}`);
  return lines.filter((line, index, all) => line || all[index - 1] !== "").join("\n");
}

function markdownStudySheet(payload) {
  return payload.result?.markdown || "# Study notes\n";
}

function slugify(value) {
  return String(value || "youtube-notes")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function downloadMarkdown() {
  if (!currentPayload) {
    return;
  }

  const markdown =
    currentPayload.action === "tierlist"
      ? markdownTierlist(currentPayload)
      : markdownStudySheet(currentPayload);
  const title = currentPayload.result?.title || currentPayload.video_id || "youtube-notes";
  const filename = `${slugify(title)}.md`;
  const url = URL.createObjectURL(
    new Blob([markdown], { type: "text/markdown;charset=utf-8" }),
  );

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function loadFolders() {
  const response = await fetch("/api/folders");
  if (!response.ok) {
    throw new Error("Could not load folders.");
  }
  folders = await response.json();
  renderFolderFilter();
  if (currentPayload) {
    renderResponse(currentPayload);
  }
}

function renderFolderFilter() {
  const selected = libraryFolderFilter.value;
  libraryFolderFilter.innerHTML = `
    <option value="">All folders</option>
    ${folders
      .map((folder) => `<option value="${escapeHtml(folder.id)}">${escapeHtml(folder.name)} (${folder.run_count})</option>`)
      .join("")}
  `;
  libraryFolderFilter.value = folders.some((folder) => folder.id === selected) ? selected : "";
}

async function createFolderFromInput() {
  const input = document.querySelector("#newFolderName");
  const select = document.querySelector("#saveFolderSelect");
  const name = input?.value.trim();
  if (!name) {
    setSaveMessage("Type a folder name first.", true);
    input?.focus();
    return;
  }

  const response = await fetch("/api/folders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.detail || "Could not create folder.");
  }

  folders.push(payload);
  folders.sort((a, b) => a.name.localeCompare(b.name));
  if (input) {
    input.value = "";
  }
  renderResponse(currentPayload);
  const nextSelect = document.querySelector("#saveFolderSelect");
  if (nextSelect) {
    nextSelect.value = payload.id;
  } else if (select) {
    select.value = payload.id;
  }
  renderFolderFilter();
  setSaveMessage(`Created "${payload.name}".`);
}

async function saveCurrentRun() {
  if (!currentPayload?.analysis_id) {
    setSaveMessage("Open or run a fresh analysis before saving.", true);
    return;
  }

  const folderId = document.querySelector("#saveFolderSelect")?.value || null;
  const response = await fetch("/api/runs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      analysis_id: currentPayload.analysis_id,
      folder_id: folderId,
      title: currentPayload.result?.title || currentPayload.video_id,
    }),
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.detail || "Could not save run.");
  }

  setSaveMessage("Saved.");
  await loadFolders();
  await loadSavedRuns(libraryFolderFilter.value);
}

function setSaveMessage(message, isError = false) {
  const element = document.querySelector("#saveMessage");
  if (!element) {
    statusEl.textContent = message;
    return;
  }
  element.textContent = message;
  element.classList.toggle("error", isError);
}

async function loadSavedRuns(folderId = "") {
  const query = folderId ? `?folder_id=${encodeURIComponent(folderId)}` : "";
  const response = await fetch(`/api/runs${query}`);
  if (!response.ok) {
    throw new Error("Could not load saved runs.");
  }
  savedRuns = await response.json();
  renderSavedRuns();
}

function renderSavedRuns() {
  if (!savedRuns.length) {
    savedRunList.innerHTML = `<p class="empty-state">No saved runs yet.</p>`;
    return;
  }

  savedRunList.innerHTML = savedRuns
    .map((run) => {
      const folder = folders.find((item) => item.id === run.folder_id);
      return `
        <button type="button" class="saved-run" data-run-id="${escapeHtml(run.id)}">
          <span>${escapeHtml(run.title)}</span>
          <small>${escapeHtml(actionLabel(run.action))} · ${escapeHtml(run.transcript_language || "unknown")} · ${escapeHtml(folder?.name || "No folder")}</small>
        </button>
      `;
    })
    .join("");
}

function actionLabel(action) {
  if (action === "tierlist") {
    return "Tierlist";
  }
  if (action === "deep_learn") {
    return "Deep dive";
  }
  return "Study notes";
}

async function openSavedRun(runId) {
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}`);
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.detail || "Could not open saved run.");
  }

  currentPayload = {
    analysis_id: null,
    action: payload.action,
    video_id: payload.video_id,
    video_url: payload.video_url,
    transcript_language: payload.transcript_language,
    transcript_is_generated: payload.transcript_is_generated,
    model: payload.model,
    result: payload.result,
    usage: payload.usage,
    warning: null,
  };
  statusEl.textContent = "";
  renderResponse(currentPayload);
  setSaveMessage("Opened saved run.");
}

async function analyze(action) {
  const url = urlInput.value.trim();
  if (!url) {
    statusEl.textContent = "Paste a YouTube link first.";
    urlInput.focus();
    return;
  }

  setBusy(true);
  currentPayload = null;
  startLoading(action);
  resultsEl.innerHTML = "";

  try {
    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, action }),
    });
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.detail || "Analysis failed.");
    }

    statusEl.textContent = "";
    renderResponse(payload);
  } catch (error) {
    statusEl.textContent = error.message;
  } finally {
    stopLoading();
    setBusy(false);
  }
}

buttons.forEach((button) => {
  button.addEventListener("click", () => analyze(button.dataset.action));
});

resultsEl.addEventListener("click", (event) => {
  if (event.target?.id === "downloadMarkdown") {
    downloadMarkdown();
  }
  if (event.target?.id === "createFolder") {
    createFolderFromInput().catch((error) => setSaveMessage(error.message, true));
  }
  if (event.target?.id === "saveRun") {
    saveCurrentRun().catch((error) => setSaveMessage(error.message, true));
  }
});

libraryFolderFilter.addEventListener("change", () => {
  loadSavedRuns(libraryFolderFilter.value).catch((error) => {
    savedRunList.innerHTML = `<p class="empty-state error">${escapeHtml(error.message)}</p>`;
  });
});

savedRunList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-run-id]");
  if (!button) {
    return;
  }
  openSavedRun(button.dataset.runId).catch((error) => {
    statusEl.textContent = error.message;
  });
});

Promise.all([loadFolders(), loadSavedRuns()]).catch((error) => {
  savedRunList.innerHTML = `<p class="empty-state error">${escapeHtml(error.message)}</p>`;
});
