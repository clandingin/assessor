const switchBtn = document.getElementById("switchBtn");
const extractBtn = document.getElementById("extractBtn");
const copyBtn = document.getElementById("copyBtn");
const statusEl = document.getElementById("status");
const outputEl = document.getElementById("output");

function setStatus(message, kind) {
  statusEl.textContent = message;
  statusEl.className = kind || "";
}

function setOutput(text) {
  outputEl.value = text || "";
  copyBtn.disabled = !(text && text.trim());
}

async function ensureContentScript(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: "PING" });
    return true;
  } catch {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["content.js"],
    });
    return true;
  }
}

async function getActiveClientTab() {
  const [tab] = await chrome.tabs.query({
    active: true,
    currentWindow: true,
  });

  if (!tab?.id) {
    throw new Error("No active tab found.");
  }

  if (!tab.url || !tab.url.includes("sigmund.headway.co/clients/")) {
    throw new Error("Open a Headway client Assessments page first.");
  }

  await ensureContentScript(tab.id);
  return tab;
}

async function sendToTab(type) {
  const tab = await getActiveClientTab();
  return chrome.tabs.sendMessage(tab.id, { type });
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

function setBusy(busy) {
  switchBtn.disabled = busy;
  extractBtn.disabled = busy;
  if (busy) {
    copyBtn.disabled = true;
  } else {
    copyBtn.disabled = !outputEl.value.trim();
  }
}

switchBtn.addEventListener("click", async () => {
  setBusy(true);
  setStatus("Switching assessments to table view…");

  try {
    const response = await sendToTab("SWITCH_TO_TABLE_VIEW");

    if (!response?.ok) {
      setStatus(response?.error || "Failed to switch to table view.", "error");
      return;
    }

    const switched = response.switched || 0;
    const skipped = response.skipped || 0;
    const errorCount = (response.errors || []).length;

    if (switched === 0 && errorCount > 0) {
      setStatus(
        `Could not switch views (${errorCount} error${errorCount === 1 ? "" : "s"}). Check view menus manually.`,
        "error"
      );
      return;
    }

    if (switched === 0) {
      setStatus(
        `No chart views to switch (${skipped} already table or no view button).`,
        "success"
      );
      return;
    }

    setStatus(
      `Switched ${switched} to table view` +
        (skipped ? ` (${skipped} skipped)` : "") +
        ".",
      "success"
    );
  } catch (error) {
    setStatus(
      error?.message ||
        "Could not reach this page. Refresh the Assessments tab and try again.",
      "error"
    );
  } finally {
    setBusy(false);
  }
});

extractBtn.addEventListener("click", async () => {
  setBusy(true);
  setStatus("Extracting…");

  try {
    const response = await sendToTab("EXTRACT_RESULTS");

    if (!response?.ok) {
      setOutput("");
      setStatus(response?.error || "Extraction failed.", "error");
      return;
    }

    const text = (response.text || "").trim();
    setOutput(text);

    if (!text) {
      setStatus(
        "No recent results found. Switch to table view first and ensure completed dates are within 14 days.",
        "error"
      );
      return;
    }

    const blockCount = text.split(/\n\n+/).filter(Boolean).length;
    setStatus(
      `Found ${blockCount} assessment${blockCount === 1 ? "" : "s"}.`,
      "success"
    );
  } catch (error) {
    setOutput("");
    setStatus(
      error?.message ||
        "Could not reach this page. Refresh the Assessments tab and try again.",
      "error"
    );
  } finally {
    setBusy(false);
  }
});

copyBtn.addEventListener("click", async () => {
  const text = outputEl.value.trim();
  if (!text) return;

  try {
    await copyText(text);
    setStatus("Copied results to clipboard.", "success");
  } catch (error) {
    setStatus(error?.message || "Could not copy to clipboard.", "error");
  }
});
