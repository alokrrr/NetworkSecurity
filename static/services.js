const configuredBase = document.querySelector('meta[name="api-base-url"]')?.content?.trim() || "";
const API_BASE_URL = configuredBase.replace(/\/+$/, "");

function apiUrl(path) {
  return `${API_BASE_URL}${path}`;
}

async function errorMessage(response) {
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const body = await response.json();
    const detail = body.detail;
    if (typeof detail === "string") return detail;
    if (detail?.message) {
      const missing = detail.missing_features?.length
        ? ` Missing: ${detail.missing_features.join(", ")}.`
        : "";
      return `${detail.message}${missing}`;
    }
    return JSON.stringify(detail || body);
  }
  const text = await response.text();
  return text.slice(0, 400) || `Request failed with status ${response.status}.`;
}

export async function checkApi() {
  const response = await fetch(apiUrl("/openapi.json"), { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Backend API is unavailable.");
  const schema = await response.json();
  return Boolean(schema.paths?.["/predict"] && schema.paths?.["/train"]);
}

export function predictCsv(blob, filename, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", apiUrl("/predict"));
    request.setRequestHeader("Accept", "application/json");
    request.timeout = 5 * 60 * 1000;
    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });
    request.addEventListener("load", () => {
      if (request.status < 200 || request.status >= 300) {
        try {
          const body = JSON.parse(request.responseText);
          const detail = body.detail;
          if (typeof detail === "string") return reject(new Error(detail));
          if (detail?.message) {
            const missing = detail.missing_features?.length
              ? ` Missing: ${detail.missing_features.join(", ")}.`
              : "";
            return reject(new Error(`${detail.message}${missing}`));
          }
          return reject(new Error(JSON.stringify(detail || body)));
        } catch {
          return reject(new Error(request.responseText.slice(0, 400) || `Prediction failed (${request.status}).`));
        }
      }
      try {
        resolve(JSON.parse(request.responseText));
      } catch {
        reject(new Error("The prediction API returned an unreadable response."));
      }
    });
    request.addEventListener("error", () => reject(new Error("Network error while contacting the prediction API.")));
    request.addEventListener("timeout", () => reject(new Error("Prediction timed out. Try a smaller CSV file.")));
    request.addEventListener("abort", () => reject(new Error("Prediction request was cancelled.")));
    const form = new FormData();
    form.append("file", blob, filename);
    request.send(form);
  });
}

export async function trainModel() {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10 * 60 * 1000);
  try {
    const response = await fetch(apiUrl("/train"), {
      method: "GET",
      headers: { Accept: "text/plain" },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(await errorMessage(response));
    return (await response.text()) || "Training pipeline completed.";
  } catch (error) {
    if (error.name === "AbortError") throw new Error("Training request timed out after 10 minutes.");
    if (error instanceof TypeError) throw new Error("Network error while contacting the training API.");
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}
