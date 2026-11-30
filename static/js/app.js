const state = { toastTimer: null, apiStatus: "pending", auditStatus: "pending" };
const byId = (id) => document.getElementById(id);
const navButtons = Array.from(document.querySelectorAll(".nav-item[data-view]"));
const views = Array.from(document.querySelectorAll(".view-panel"));

function showView(viewId) {
  views.forEach((view) => view.classList.toggle("active", view.id === viewId));
  navButtons.forEach((button) => button.classList.toggle("active", button.dataset.view === viewId));
  const active = navButtons.find((button) => button.dataset.view === viewId);
  byId("page-breadcrumb").textContent = active ? active.querySelector("span").textContent : "Workspace";
  if (viewId === "operations-view") {
    refreshHealth();
    refreshAudit();
  }
}

function showToast(message, isError = false) {
  const toast = byId("toast");
  toast.textContent = message;
  toast.classList.toggle("error-toast", isError);
  toast.classList.add("visible");
  window.clearTimeout(state.toastTimer);
  state.toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 3200);
}

function setHealthState(elementId, status) {
  const element = byId(elementId);
  const dot = element.querySelector(".health-dot");
  dot.classList.remove("ok", "pending", "error");
  dot.classList.add(status === "ok" ? "ok" : "error");
  element.lastChild.textContent = status === "ok" ? "Operational" : "Unavailable";
}

function setOperationCheck(elementId, status, label) {
  const element = byId(elementId);
  element.textContent = label;
  element.classList.remove("pending", "error");
  if (status !== "ok") element.classList.add(status === "pending" ? "pending" : "error");
}

function updateOverallStatus() {
  const status = byId("overall-status");
  if (state.apiStatus === "pending" || state.auditStatus === "pending") {
    status.innerHTML = '<i class="health-dot pending"></i> Checking';
  } else if (state.apiStatus === "ok" && state.auditStatus === "ok") {
    status.innerHTML = '<i class="health-dot ok"></i> Operational';
  } else {
    status.innerHTML = '<i class="health-dot error"></i> Degraded';
  }
}

async function refreshHealth() {
  const indicator = byId("api-indicator");
  const statusText = byId("api-status-text");
  const checkedAt = new Date();
  try {
    const response = await fetch("/api/health", { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`Health check returned ${response.status}`);
    const health = await response.json();
    if (health.status !== "ok") throw new Error("The health endpoint reported an unhealthy service.");
    state.apiStatus = "ok";
    indicator.classList.remove("is-error");
    statusText.textContent = "All systems operational";
    setHealthState("health-api", "ok");
    setOperationCheck("ops-api", "ok", "Operational");
    updateOverallStatus();
    byId("ops-checked-at").textContent = `Last checked ${checkedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    byId("health-caption").textContent = "Last checked just now";
    byId("health-rag").innerHTML = '<i class="health-dot ok"></i> Loaded';
    byId("ops-rag").textContent = "Loaded";
  } catch (error) {
    state.apiStatus = "error";
    indicator.classList.add("is-error");
    statusText.textContent = "API unavailable";
    setHealthState("health-api", "error");
    setOperationCheck("ops-api", "error", "Unavailable");
    updateOverallStatus();
    byId("ops-checked-at").textContent = `Check failed at ${checkedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    byId("health-caption").textContent = "Unable to reach the API";
    console.error("System health check failed:", error);
  }
}

function formatSource(source) {
  return source ? source.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()) : "Unknown";
}

function formatTimestamp(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function formatDuration(duration) {
  if (duration === null || duration === undefined) return "—";
  return duration < 1000 ? `${duration}ms` : `${(duration / 1000).toFixed(1)}s`;
}

function updateLatencyMetric(average) {
  const formatted = formatDuration(average);
  byId("avg-latency").textContent = formatted;
  byId("ops-avg-latency").textContent = formatted;
}

async function refreshAudit() {
  try {
    const response = await fetch("/api/audit", { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`Audit request returned ${response.status}`);
    const audit = await response.json();
    state.auditStatus = "ok";
    byId("query-count").textContent = audit.total_queries.toLocaleString();
    byId("ops-query-count").textContent = audit.total_queries.toLocaleString();
    byId("ops-last-query").textContent = audit.latest_at ? formatTimestamp(audit.latest_at) : "No queries yet";
    updateLatencyMetric(audit.average_duration_ms);
    setOperationCheck("ops-audit", "ok", "Available");
    updateOverallStatus();
    const rows = byId("audit-rows");
    rows.replaceChildren();
    if (!audit.recent.length) {
      const empty = document.createElement("tr");
      empty.innerHTML = '<td class="empty-audit" colspan="4">No audited agent runs yet. Start a chat to see activity.</td>';
      rows.append(empty);
      return;
    }
    audit.recent.forEach((entry) => {
      const row = document.createElement("tr");
      const cellTime = document.createElement("td");
      cellTime.textContent = formatTimestamp(entry.created_at);
      const cellSource = document.createElement("td");
      const sourceWrap = document.createElement("span");
      sourceWrap.className = "audit-source";
      const source = document.createElement("span");
      source.className = "source-mark";
      if (entry.source === "web" || entry.source === "web_search") source.classList.add("web");
      if (entry.source === "direct") source.classList.add("direct");
      source.textContent = formatSource(entry.source);
      sourceWrap.append(source);
      cellSource.append(sourceWrap);
      const cellSteps = document.createElement("td");
      cellSteps.textContent = `${entry.steps} ${entry.steps === 1 ? "step" : "steps"}`;
      const cellDuration = document.createElement("td");
      cellDuration.textContent = formatDuration(entry.duration_ms);
      row.append(cellTime, cellSource, cellSteps, cellDuration);
      rows.append(row);
    });
  } catch (error) {
    state.auditStatus = "error";
    byId("query-count").textContent = "—";
    byId("ops-query-count").textContent = "—";
    byId("ops-last-query").textContent = "Unavailable";
    byId("audit-rows").innerHTML = '<tr><td class="empty-audit" colspan="4">Audit activity is unavailable.</td></tr>';
    setOperationCheck("ops-audit", "error", "Unavailable");
    updateOverallStatus();
    updateLatencyMetric(null);
    console.error("Audit summary could not be loaded:", error);
  }
}

function addMessage(role, text, options = {}) {
  const conversation = byId("conversation");
  const welcome = byId("welcome-card");
  if (welcome) welcome.remove();
  const message = document.createElement("article");
  message.className = `message ${role}${options.thinking ? " thinking" : ""}`;
  const avatar = document.createElement("span");
  avatar.className = "message-avatar";
  avatar.textContent = role === "user" ? "Y" : "N";
  const content = document.createElement("div");
  content.className = "message-content";
  const author = document.createElement("div");
  author.className = "message-author";
  author.textContent = role === "user" ? "You" : "Nexus AI";
  const bubble = document.createElement("div");
  bubble.className = "message-bubble";
  if (options.thinking) {
    bubble.textContent = "Thinking";
    const dots = document.createElement("span");
    dots.className = "thinking-dots";
    dots.innerHTML = "<i></i><i></i><i></i>";
    bubble.append(dots);
  } else {
    bubble.textContent = text;
  }
  content.append(author, bubble);
  message.append(avatar, content);
  conversation.append(message);
  conversation.scrollTop = conversation.scrollHeight;
  return message;
}

function renderAnswer(message, result, elapsed) {
  const bubble = message.querySelector(".message-bubble");
  bubble.textContent = result.answer || "The agent returned an empty response.";
  const content = message.querySelector(".message-content");
  const meta = document.createElement("div");
  meta.className = "message-meta";
  meta.textContent = `${formatSource(result.source_used)} · ${(elapsed / 1000).toFixed(1)}s`;
  content.append(meta);
  if (Array.isArray(result.citations) && result.citations.length) {
    const citations = document.createElement("div");
    citations.className = "citation-list";
    result.citations.forEach((item) => {
      const link = document.createElement(item.url ? "a" : "span");
      link.className = "citation";
      link.textContent = item.title || "Knowledge source";
      if (item.url) {
        link.href = item.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      }
      citations.append(link);
    });
    content.append(citations);
  }
  renderWorkflow(result.trace || []);
}

function renderWorkflow(trace) {
  const empty = byId("workflow-empty");
  const list = byId("workflow-list");
  empty.hidden = true;
  list.hidden = false;
  list.replaceChildren();
  (trace.length ? trace : ["Response generated"]).forEach((step) => {
    const item = document.createElement("li");
    item.textContent = step;
    list.append(item);
  });
}

async function submitQuestion(question) {
  const value = question.trim();
  if (value.length < 2) return;
  byId("chat-input").value = "";
  byId("chat-input").style.height = "auto";
  addMessage("user", value);
  const pending = addMessage("assistant", "", { thinking: true });
  const send = byId("send-button");
  send.disabled = true;
  const startedAt = performance.now();
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ question: value }),
    });
    const elapsed = Math.round(performance.now() - startedAt);
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      throw new Error(detail.detail || `The request failed (${response.status}).`);
    }
    const result = await response.json();
    pending.classList.remove("thinking");
    renderAnswer(pending, result, result.duration_ms ?? elapsed);
    await refreshAudit();
  } catch (error) {
    pending.classList.remove("thinking");
    pending.querySelector(".message-bubble").classList.add("chat-error");
    pending.querySelector(".message-bubble").textContent = error.message || "Unable to reach the chat service.";
    console.error("Chat request failed:", error);
  } finally {
    send.disabled = false;
    byId("chat-input").focus();
  }
}

function setSelectedFile(file) {
  if (!file) return;
  const transfer = new DataTransfer();
  transfer.items.add(file);
  byId("document-file").files = transfer.files;
  byId("file-prompt").textContent = file.name;
}

async function uploadDocument(event) {
  event.preventDefault();
  const file = byId("document-file").files[0];
  const adminKey = byId("admin-key").value.trim();
  if (!file || !adminKey) {
    showToast("Choose a document and enter the admin key.", true);
    return;
  }
  if (file.size > 20 * 1024 * 1024) {
    showToast("Files must be 20 MB or smaller.", true);
    return;
  }
  const button = byId("upload-button");
  const message = byId("upload-message");
  button.disabled = true;
  button.querySelector("span").textContent = "Processing document…";
  message.hidden = true;
  const formData = new FormData();
  formData.append("file", file);
  try {
    const response = await fetch("/api/ingest", {
      method: "POST",
      headers: { "X-Admin-Key": adminKey },
      body: formData,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.detail || `Upload failed (${response.status}).`);
    message.textContent = `${result.file} indexed successfully · ${result.chunks} searchable chunks created.`;
    message.className = "upload-message success";
    message.hidden = false;
    byId("document-file").value = "";
    byId("file-prompt").innerHTML = 'Drop a document here, or <span>browse files</span>';
    showToast("Document added to the knowledge base.");
  } catch (error) {
    message.textContent = error.message || "The document could not be indexed.";
    message.className = "upload-message error";
    message.hidden = false;
    console.error("Document upload failed:", error);
  } finally {
    button.disabled = false;
    button.querySelector("span").textContent = "Upload & index";
  }
}

navButtons.forEach((button) => button.addEventListener("click", () => showView(button.dataset.view)));
document.querySelectorAll("[data-view-link]").forEach((button) => button.addEventListener("click", () => showView(button.dataset.viewLink)));
document.querySelectorAll(".suggestion[data-prompt]").forEach((button) => button.addEventListener("click", () => submitQuestion(button.dataset.prompt)));
byId("chat-form").addEventListener("submit", (event) => {
  event.preventDefault();
  submitQuestion(byId("chat-input").value);
});
byId("chat-input").addEventListener("input", (event) => {
  event.target.style.height = "auto";
  event.target.style.height = `${Math.min(event.target.scrollHeight, 100)}px`;
});
byId("chat-input").addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    byId("chat-form").requestSubmit();
  }
});
byId("refresh-health").addEventListener("click", refreshHealth);
byId("refresh-observability").addEventListener("click", () => {
  refreshHealth();
  refreshAudit();
});
byId("upload-form").addEventListener("submit", uploadDocument);
byId("document-file").addEventListener("change", (event) => setSelectedFile(event.target.files[0]));
const dropzone = byId("dropzone");
dropzone.addEventListener("dragover", (event) => {
  event.preventDefault();
  dropzone.classList.add("drag-over");
});
dropzone.addEventListener("dragleave", () => dropzone.classList.remove("drag-over"));
dropzone.addEventListener("drop", (event) => {
  event.preventDefault();
  dropzone.classList.remove("drag-over");
  setSelectedFile(event.dataTransfer.files[0]);
});
document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    showView("chat-view");
    byId("chat-input").focus();
  }
});

refreshHealth();
refreshAudit();
