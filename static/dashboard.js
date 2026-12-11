import { predictCsv, trainModel, checkApi } from "./services.js";

const MODEL_FEATURES = [
  { name: "having_IP_Address", group: "url", description: "IP address used instead of a domain" },
  { name: "URL_Length", group: "url", description: "Length of the submitted URL" },
  { name: "Shortining_Service", group: "url", description: "URL shortening service detected" },
  { name: "having_At_Symbol", group: "url", description: "@ symbol present in URL" },
  { name: "double_slash_redirecting", group: "url", description: "Unusual double-slash redirect pattern" },
  { name: "Prefix_Suffix", group: "url", description: "Hyphen used in the domain name" },
  { name: "having_Sub_Domain", group: "url", description: "Number of subdomains in the URL" },
  { name: "SSLfinal_State", group: "reputation", description: "SSL certificate state signal" },
  { name: "Domain_registeration_length", group: "reputation", description: "Domain registration duration signal" },
  { name: "Favicon", group: "page", description: "Favicon loaded from the expected source" },
  { name: "port", group: "url", description: "Port used by the web service" },
  { name: "HTTPS_token", group: "url", description: "HTTPS token appears in the domain" },
  { name: "Request_URL", group: "page", description: "External resources requested by the page" },
  { name: "URL_of_Anchor", group: "page", description: "Anchor links point to external destinations" },
  { name: "Links_in_tags", group: "page", description: "External links embedded in page tags" },
  { name: "SFH", group: "page", description: "Form handler destination signal" },
  { name: "Submitting_to_email", group: "page", description: "Form submits information to an email address" },
  { name: "Abnormal_URL", group: "url", description: "URL differs from expected domain patterns" },
  { name: "Redirect", group: "page", description: "Number of redirects encountered" },
  { name: "on_mouseover", group: "page", description: "Mouse-over behavior changes displayed links" },
  { name: "RightClick", group: "page", description: "Right-click interaction is restricted" },
  { name: "popUpWidnow", group: "page", description: "Popup window behavior signal" },
  { name: "Iframe", group: "page", description: "Iframe usage signal" },
  { name: "age_of_domain", group: "reputation", description: "Age of the registered domain" },
  { name: "DNSRecord", group: "reputation", description: "DNS record availability signal" },
  { name: "web_traffic", group: "reputation", description: "Website traffic rank signal" },
  { name: "Page_Rank", group: "reputation", description: "Page rank signal" },
  { name: "Google_Index", group: "reputation", description: "Page indexing signal" },
  { name: "Links_pointing_to_page", group: "reputation", description: "Number of links pointing to the page" },
  { name: "Statistical_report", group: "reputation", description: "Statistical report flag" },
];

const $ = (selector) => document.querySelector(selector);
const featureNames = MODEL_FEATURES.map((feature) => feature.name);
const storageKey = "cybersentinel.prediction-history.v1";
const state = {
  file: null,
  parsed: null,
  predictions: null,
  predictionCounts: null,
  filter: "all",
  history: readHistory(),
};

const fileInput = $("#csv-file");
const analyzeButton = $("#analyze-button");

function readHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function setEngineStatus(available) {
  $("#api-status").textContent = available ? "API ONLINE" : "API UNAVAILABLE";
  $("#engine-status").textContent = available ? "Backend API connected" : "Backend API unavailable";
  $("#api-status").classList.toggle("offline", !available);
}

function toast(message, type = "success") {
  const item = document.createElement("div");
  item.className = `toast ${type}`;
  item.textContent = message;
  $("#toast-region").append(item);
  window.setTimeout(() => item.remove(), 4200);
}

function formatNumber(value) {
  return new Intl.NumberFormat().format(value);
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function parseCsv(text) {
  const records = [];
  let record = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      record.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      record.push(field);
      if (record.some((value) => value.trim() !== "")) records.push(record);
      record = [];
      field = "";
    } else {
      field += char;
    }
  }
  record.push(field);
  if (record.some((value) => value.trim() !== "")) records.push(record);

  if (quoted) throw new Error("The CSV contains an unclosed quoted field.");
  if (records.length < 2) throw new Error("The CSV needs a header row and at least one data record.");

  const headers = records[0].map((value, index) => {
    const cleaned = value.trim().replace(/^\uFEFF/, "");
    return index === 0 ? cleaned.replace(/^\uFEFF/, "") : cleaned;
  });
  if (new Set(headers).size !== headers.length) throw new Error("The CSV has duplicate column names.");
  const rows = records.slice(1);
  if (rows.some((row) => row.length !== headers.length)) {
    throw new Error("Some CSV rows have a different number of values than the header.");
  }
  return { headers, rows };
}

function validateData(data) {
  const missing = featureNames.filter((name) => !data.headers.includes(name));
  if (missing.length) {
    return {
      valid: false,
      message: `Missing ${missing.length} required model feature${missing.length === 1 ? "" : "s"}: ${missing.slice(0, 4).join(", ")}${missing.length > 4 ? "…" : ""}`,
    };
  }

  const positions = featureNames.map((name) => data.headers.indexOf(name));
  for (let rowIndex = 0; rowIndex < data.rows.length; rowIndex += 1) {
    for (let featureIndex = 0; featureIndex < positions.length; featureIndex += 1) {
      const value = data.rows[rowIndex][positions[featureIndex]].trim();
      if (value !== "" && !Number.isFinite(Number(value))) {
        return {
          valid: false,
          message: `Non-numeric value in “${featureNames[featureIndex]}” at data row ${rowIndex + 1}.`,
        };
      }
    }
  }
  return { valid: true, message: "All 30 model features are present. Empty values can be handled by the model preprocessor." };
}

function rowObject(headers, row) {
  return Object.fromEntries(headers.map((header, index) => [header, row[index] ?? ""]));
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function setUploadMessage(message, type = "") {
  const element = $("#validation-message");
  element.textContent = message;
  element.classList.remove("error", "success");
  if (type) element.classList.add(type);
}

async function selectFile(file) {
  if (!file) return;
  state.file = file;
  state.parsed = null;
  state.predictions = null;
  state.predictionCounts = null;
  clearDistribution("Upload a labeled dataset or run a prediction to see the distribution.");
  $("#analytics-scope").textContent = "NO DATASET LOADED";
  ["metric-total", "metric-normal", "metric-threat", "metric-rate"].forEach((id) => { $(`#${id}`).textContent = "—"; });
  $("#metric-total-note").textContent = "Upload data to begin";
  $("#metric-normal-note").textContent = "Awaiting labeled data";
  $("#metric-threat-note").textContent = "Awaiting labeled data";
  $("#metric-rate-note").textContent = "Unavailable until labeled data";
  $("#file-card").classList.remove("hidden");
  $("#file-name").textContent = file.name;
  $("#file-size").textContent = formatSize(file.size);
  $("#file-validity").textContent = "READING";
  $("#file-validity").className = "file-validity";
  $("#upload-progress").style.width = "0%";
  $("#preview-panel").classList.add("hidden");
  $("#result-content").classList.add("hidden");
  $("#result-empty").classList.remove("hidden");
  analyzeButton.disabled = true;

  try {
    const parsed = parseCsv(await file.text());
    const validation = validateData(parsed);
    state.parsed = parsed;
    $("#file-validity").textContent = validation.valid ? "VALID SCHEMA" : "SCHEMA ERROR";
    $("#file-validity").classList.add(validation.valid ? "valid" : "invalid");
    setUploadMessage(validation.message, validation.valid ? "success" : "error");
    analyzeButton.disabled = !validation.valid;
    $("#preview-panel").classList.remove("hidden");
    $("#preview-caption").textContent = `${formatNumber(parsed.rows.length)} records · previewing first ${Math.min(5, parsed.rows.length)} rows`;
    renderPreview(parsed);
    renderInputLabelDistribution(parsed);
    if (validation.valid) {
      toast(`Loaded ${formatNumber(parsed.rows.length)} records from ${file.name}.`);
    }
  } catch (error) {
    $("#file-validity").textContent = "INVALID CSV";
    $("#file-validity").classList.add("invalid");
    setUploadMessage(error.message || "Could not read this CSV file.", "error");
  }
}

function renderPreview(data) {
  const previewColumns = data.headers.slice(0, 7);
  const hasMore = data.headers.length > previewColumns.length;
  const html = `<table class="data-table"><thead><tr>${previewColumns.map((column) => `<th>${escapeHtml(column)}</th>`).join("")}${hasMore ? "<th>…</th>" : ""}</tr></thead><tbody>${data.rows.slice(0, 5).map((row) => `<tr>${previewColumns.map((_, index) => `<td>${escapeHtml(row[index])}</td>`).join("")}${hasMore ? "<td>…</td>" : ""}</tr>`).join("")}</tbody></table>`;
  $("#preview-table").innerHTML = html;
}

function getTargetCounts(data) {
  const targetIndex = data.headers.indexOf("Result");
  if (targetIndex < 0) return null;
  let malicious = 0;
  let normal = 0;
  let recognized = 0;
  data.rows.forEach((row) => {
    const value = row[targetIndex].trim();
    if (value === "-1" || value === "0") {
      malicious += 1;
      recognized += 1;
    } else if (value === "1") {
      normal += 1;
      recognized += 1;
    }
  });
  return recognized ? { 0: malicious, 1: normal, total: recognized } : null;
}

function renderInputLabelDistribution(data) {
  const counts = getTargetCounts(data);
  if (counts) {
    renderDistribution(counts, "CSV LABELS", "Distribution from the uploaded Result labels. This is dataset composition, not model accuracy.");
  } else {
    clearDistribution("No Result label in this CSV. Distribution appears after model classification.");
  }
  $("#analytics-scope").textContent = counts ? "SOURCE: UPLOADED LABELS" : "NO LABELED DATA";
  populateFeatureSelect(data);
  renderFeatureChart();
}

function clearDistribution(note) {
  $("#donut-normal").style.strokeDasharray = "0 427";
  $("#donut-threat").style.strokeDasharray = "0 427";
  $("#donut-center-value").textContent = "—";
  $("#legend-normal").textContent = "—";
  $("#legend-threat").textContent = "—";
  $("#legend-total").textContent = "—";
  $("#chart-footnote").textContent = note;
}

function classLabel(value) {
  const normalized = String(value);
  if (normalized === "0" || normalized === "0.0" || normalized === "-1" || normalized === "-1.0") {
    return { label: "Phishing / malicious", short: "MALICIOUS", kind: "threat" };
  }
  if (normalized === "1" || normalized === "1.0") {
    return { label: "Legitimate / normal", short: "NORMAL", kind: "safe" };
  }
  return { label: `Model class ${normalized}`, short: `CLASS ${normalized}`, kind: "unknown" };
}

function renderDistribution(counts, source, note) {
  const malicious = Number(counts["0"] || counts["-1"] || 0);
  const normal = Number(counts["1"] || 0);
  const other = Object.entries(counts).filter(([key]) => !["0", "-1", "1", "total"].includes(key));
  const total = Number(counts.total ?? (malicious + normal + other.reduce((sum, entry) => sum + Number(entry[1]), 0)));
  const circumference = 427;
  const safeFraction = total ? normal / total : 0;
  const threatFraction = total ? malicious / total : 0;
  $("#donut-normal").style.strokeDasharray = `${circumference * safeFraction} ${circumference}`;
  $("#donut-threat").style.strokeDasharray = `${circumference * threatFraction} ${circumference}`;
  $("#donut-threat").style.strokeDashoffset = `${-circumference * safeFraction}`;
  $("#donut-center-value").textContent = formatNumber(total);
  $("#legend-normal").textContent = formatNumber(normal);
  $("#legend-threat").textContent = formatNumber(malicious);
  $("#legend-total").textContent = formatNumber(total);
  $("#chart-footnote").textContent = `${source}: ${note}`;
  if (total && source === "MODEL OUTPUT") {
    $("#metric-total").textContent = formatNumber(total);
    $("#metric-total-note").textContent = source === "MODEL OUTPUT" ? "Records classified by the model" : "Records in uploaded labels";
    $("#metric-normal").textContent = formatNumber(normal);
    $("#metric-normal-note").textContent = "Legitimate / normal class";
    $("#metric-threat").textContent = formatNumber(malicious);
    $("#metric-threat-note").textContent = "Phishing / malicious class";
    $("#metric-rate").textContent = `${((malicious / total) * 100).toFixed(1)}%`;
    $("#metric-rate-note").textContent = "Malicious share · not accuracy";
  }
}

function populateFeatureSelect(data) {
  const select = $("#chart-feature");
  const available = featureNames.filter((name) => data.headers.includes(name));
  select.innerHTML = available.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join("");
  select.disabled = !available.length;
}

function renderFeatureChart() {
  const name = $("#chart-feature").value;
  const data = state.parsed;
  const featureIndex = data?.headers.indexOf(name) ?? -1;
  if (!data || featureIndex < 0) {
    $("#feature-chart").className = "feature-chart-empty";
    $("#feature-chart").textContent = "Feature distributions will appear here after a valid CSV is loaded.";
    return;
  }
  const counts = new Map();
  data.rows.forEach((row) => {
    const value = row[featureIndex].trim() || "Missing";
    counts.set(value, (counts.get(value) || 0) + 1);
  });
  const items = [...counts.entries()].sort((a, b) => {
    const left = Number(a[0]);
    const right = Number(b[0]);
    if (Number.isFinite(left) && Number.isFinite(right)) return left - right;
    return b[1] - a[1];
  }).slice(0, 10);
  const max = Math.max(...items.map((item) => item[1]), 1);
  $("#feature-chart").className = "feature-bars";
  $("#feature-chart").innerHTML = items.map(([value, count]) => {
    const height = Math.max(3, (count / max) * 48);
    return `<div class="feature-bar-item" title="${escapeHtml(name)} = ${escapeHtml(value)}: ${formatNumber(count)} records"><span class="feature-bar-value">${formatNumber(count)}</span><div class="feature-bar-track"><span class="feature-bar" style="height:${height}px"></span></div><span class="feature-bar-label">${escapeHtml(value)}</span></div>`;
  }).join("");
}

function toCsvCell(value) {
  const text = value == null ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function buildModelInputCsv(data) {
  const positions = featureNames.map((name) => data.headers.indexOf(name));
  const lines = [featureNames.map(toCsvCell).join(",")];
  data.rows.forEach((row) => lines.push(positions.map((position) => toCsvCell(row[position])).join(",")));
  return lines.join("\r\n");
}

function updateResults(response) {
  if (!Array.isArray(response.predictions) || response.predictions.length !== state.parsed.rows.length) {
    throw new Error("The model response did not contain one prediction for every input record.");
  }
  state.predictions = response.predictions;
  state.predictionCounts = response.class_counts;
  const counts = { ...response.class_counts, total: response.total_records };
  renderDistribution(counts, "MODEL OUTPUT", "Share of model predictions. This does not indicate model accuracy.");
  $("#analytics-scope").textContent = "SOURCE: MODEL PREDICTIONS";
  $("#result-empty").classList.add("hidden");
  $("#result-content").classList.remove("hidden");
  $("#result-total").textContent = formatNumber(response.total_records);
  $("#result-time").textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const entries = Object.entries(response.class_counts).sort(([a], [b]) => Number(a) - Number(b));
  $("#result-class-list").innerHTML = entries.map(([value, amount]) => {
    const type = classLabel(value);
    const percent = response.total_records ? (Number(amount) / response.total_records) * 100 : 0;
    const dotKind = type.kind === "safe" ? "safe" : type.kind === "threat" ? "threat" : "";
    return `<div class="class-result-row"><span class="legend-dot ${dotKind}"></span><strong>${escapeHtml(type.label)}</strong><small>CLASS ${escapeHtml(value)}</small><span class="class-result-count">${formatNumber(amount)}</span><span class="class-result-pct">${percent.toFixed(1)}%</span></div>`;
  }).join("");
  $("#download-results").disabled = false;
  saveHistory(response);
}

function saveHistory(response) {
  const entry = {
    timestamp: new Date().toISOString(),
    filename: state.file.name,
    total: response.total_records,
    counts: response.class_counts,
  };
  state.history.unshift(entry);
  state.history = state.history.slice(0, 50);
  try {
    localStorage.setItem(storageKey, JSON.stringify(state.history));
  } catch {
    toast("Prediction succeeded, but browser storage is full; this run will not persist in history.", "error");
  }
  renderHistory();
}

function renderHistory() {
  const body = $("#history-body");
  const empty = $("#history-empty");
  $("#clear-history").disabled = !state.history.length;
  empty.classList.toggle("hidden", Boolean(state.history.length));
  body.innerHTML = state.history.map((entry) => {
    const classifications = Object.entries(entry.counts).map(([key, count]) => {
      const info = classLabel(key);
      return `<span class="history-class ${info.kind}">${escapeHtml(info.short)} ${formatNumber(count)}</span>`;
    }).join(" ");
    const date = new Date(entry.timestamp);
    return `<tr><td>${escapeHtml(date.toLocaleString())}</td><td title="${escapeHtml(entry.filename)}">${escapeHtml(entry.filename)}</td><td>${formatNumber(entry.total)}</td><td>${classifications}</td><td><span class="history-status">✓ COMPLETE</span></td></tr>`;
  }).join("");
}

function downloadResults() {
  if (!state.parsed || !state.predictions) return;
  const headers = [...state.parsed.headers.filter((name) => name !== "predicted_column"), "predicted_column"];
  const targetIndex = state.parsed.headers.indexOf("Result");
  const rows = state.parsed.rows.map((row, index) => {
    const values = headers.slice(0, -1).map((name) => row[state.parsed.headers.indexOf(name)] ?? "");
    values.push(state.predictions[index]);
    return values.map(toCsvCell).join(",");
  });
  const csv = [headers.map(toCsvCell).join(","), ...rows].join("\r\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = `${state.file.name.replace(/\.csv$/i, "")}_predictions.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
  if (targetIndex >= 0) toast("Downloaded original labels alongside model predictions.");
  else toast("Prediction results downloaded as CSV.");
}

function resetFile() {
  fileInput.value = "";
  state.file = null;
  state.parsed = null;
  state.predictions = null;
  state.predictionCounts = null;
  $("#file-card").classList.add("hidden");
  $("#preview-panel").classList.add("hidden");
  $("#result-content").classList.add("hidden");
  $("#result-empty").classList.remove("hidden");
  $("#upload-progress").style.width = "0%";
  setUploadMessage("Expected: the 30 model features. An optional Result label is ignored for prediction.");
  analyzeButton.disabled = true;
  clearDistribution("Upload a labeled dataset or run a prediction to see the distribution.");
  $("#analytics-scope").textContent = "NO DATASET LOADED";
  $("#chart-feature").innerHTML = "<option>Upload a dataset first</option>";
  $("#chart-feature").disabled = true;
  renderFeatureChart();
  ["metric-total", "metric-normal", "metric-threat", "metric-rate"].forEach((id) => { $(`#${id}`).textContent = "—"; });
  $("#metric-total-note").textContent = "Upload data to begin";
  $("#metric-normal-note").textContent = "Awaiting labeled data";
  $("#metric-threat-note").textContent = "Awaiting labeled data";
  $("#metric-rate-note").textContent = "Unavailable until labeled data";
}

function renderFeatures() {
  const query = $("#feature-search").value.trim().toLowerCase();
  const visible = MODEL_FEATURES.filter((feature) => {
    const matchesText = `${feature.name} ${feature.description}`.toLowerCase().includes(query);
    return matchesText && (state.filter === "all" || feature.group === state.filter);
  });
  $("#feature-grid").innerHTML = visible.map((feature) => {
    const color = feature.group === "url" ? "#4fd8d0" : feature.group === "page" ? "#a994ff" : "#62b8ee";
    return `<article class="feature-card"><div class="feature-card-top"><strong title="${escapeHtml(feature.name)}">${escapeHtml(feature.name)}</strong><span class="feature-group-dot" style="background:${color}"></span></div><small>${escapeHtml(feature.description)}</small></article>`;
  }).join("");
  $("#feature-empty").classList.toggle("hidden", Boolean(visible.length));
}

function setupInteractions() {
  fileInput.addEventListener("change", (event) => selectFile(event.target.files[0]));
  $("#remove-file").addEventListener("click", resetFile);
  $("#drop-zone").addEventListener("dragover", (event) => {
    event.preventDefault();
    $("#drop-zone").classList.add("dragging");
  });
  $("#drop-zone").addEventListener("dragleave", () => $("#drop-zone").classList.remove("dragging"));
  $("#drop-zone").addEventListener("drop", (event) => {
    event.preventDefault();
    $("#drop-zone").classList.remove("dragging");
    const file = event.dataTransfer.files[0];
    if (file && file.name.toLowerCase().endsWith(".csv")) selectFile(file);
    else toast("Please select a .csv file.", "error");
  });

  analyzeButton.addEventListener("click", async () => {
    if (!state.file || !state.parsed || analyzeButton.disabled) return;
    analyzeButton.disabled = true;
    $("#processing-state").classList.remove("hidden");
    $("#upload-progress").style.width = "0%";
    try {
      const normalized = new Blob([buildModelInputCsv(state.parsed)], { type: "text/csv" });
      const response = await predictCsv(normalized, state.file.name, (progress) => {
        $("#upload-progress").style.width = `${Math.min(progress, 95)}%`;
      });
      $("#upload-progress").style.width = "100%";
      updateResults(response);
      toast(`Model classified ${formatNumber(response.total_records)} records.`, "success");
      $("#result-panel").scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch (error) {
      toast(error.message || "Prediction request failed.", "error");
      setUploadMessage(error.message || "The backend could not process this CSV.", "error");
    } finally {
      $("#processing-state").classList.add("hidden");
      analyzeButton.disabled = !state.parsed || !validateData(state.parsed).valid;
    }
  });

  $("#download-results").addEventListener("click", downloadResults);
  $("#chart-feature").addEventListener("change", renderFeatureChart);
  $("#feature-search").addEventListener("input", renderFeatures);
  document.querySelectorAll(".filter-chip").forEach((button) => {
    button.addEventListener("click", () => {
      state.filter = button.dataset.filter;
      document.querySelectorAll(".filter-chip").forEach((chip) => chip.classList.toggle("active", chip === button));
      renderFeatures();
    });
  });
  $("#clear-history").addEventListener("click", () => {
    if (!state.history.length || !window.confirm("Clear prediction summaries stored in this browser?")) return;
    state.history = [];
    localStorage.removeItem(storageKey);
    renderHistory();
    toast("Browser prediction history cleared.");
  });
  $("#menu-toggle").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
  document.querySelectorAll(".nav-link").forEach((link) => link.addEventListener("click", () => $("#sidebar").classList.remove("open")));
  $("#help-button").addEventListener("click", () => {
    toast("This dashboard uses the project’s actual CSV prediction endpoint. Open API documentation for backend details.");
    window.open(`${document.querySelector('meta[name="api-base-url"]')?.content?.trim() || ""}/docs`, "_blank", "noopener,noreferrer");
  });
  $("#train-model").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    if (!window.confirm("Run the complete training pipeline? This can take several minutes.")) return;
    button.disabled = true;
    button.textContent = "Training pipeline running…";
    try {
      const result = await trainModel();
      toast(result, "success");
    } catch (error) {
      toast(error.message || "Training failed.", "error");
    } finally {
      button.disabled = false;
      button.textContent = "Run training pipeline";
    }
  });
}

async function initialize() {
  renderFeatures();
  renderHistory();
  setupInteractions();
  try {
    setEngineStatus(await checkApi());
  } catch {
    setEngineStatus(false);
  }
}

initialize();
