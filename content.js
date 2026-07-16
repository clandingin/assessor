/**
 * Extracts recent (≤14 days) assessment results from Headway Assessments tables.
 * Ignores C-SSRS / Columbia-Suicide. Requires table view (not chart view).
 */

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseCompletedDate(dateText) {
  const cleaned = (dateText || "").trim();
  if (!cleaned || cleaned === "—" || cleaned === "-" || cleaned === "–") {
    return null;
  }

  // Strip annotations like "(scheduled)"
  const match = cleaned.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (!match) {
    const fallback = new Date(cleaned);
    return Number.isNaN(fallback.getTime()) ? null : fallback;
  }

  const month = Number(match[1]) - 1;
  const day = Number(match[2]);
  let year = Number(match[3]);
  if (year < 100) {
    year += 2000;
  }

  const date = new Date(year, month, day);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Today's date as M/D/YY (Headway-style). */
function formatTodayMdyy() {
  const now = new Date();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const year = String(now.getFullYear()).slice(-2);
  return `${month}/${day}/${year}`;
}

function getTestName(headerText) {
  const parts = headerText.split("|");
  if (parts.length < 2) return null;
  return parts[1]
    .replace(/\[Fill out with client in session\]/gi, "")
    .replace(/Fill out with client in session/gi, "")
    .trim();
}

function isColumbiaSeverity(headerText) {
  return (
    headerText.includes("Columbia-Suicide") || headerText.includes("C-SSRS")
  );
}

function findAssessmentSection(header) {
  // Prefer the assessment block that wraps h3 + table/chart
  return header.closest(".flex.flex-col") || header.parentElement;
}

function findAssessmentTable(section) {
  if (!section) return null;
  return (
    section.querySelector("table.hlx-table") ||
    section.querySelector('table[role="grid"]') ||
    section.querySelector("table")
  );
}

function isAlreadyTableView(section) {
  const table = findAssessmentTable(section);
  if (!table) return false;
  const headers = Array.from(table.querySelectorAll("th")).map((th) =>
    (th.innerText || th.textContent || "").trim().toLowerCase()
  );
  return (
    headers.some((h) => h.includes("completed")) &&
    headers.some((h) => h.includes("result"))
  );
}

function getCellByKey(row, key, fallbackIndex) {
  const byKey = row.querySelector(`td[data-key="${key}"]`);
  if (byKey) return byKey;
  return row.cells && row.cells[fallbackIndex] ? row.cells[fallbackIndex] : null;
}

function extractBadgesFromRow(row) {
  // Headway renders result/score/delta as .hlx-badge-content spans
  const badges = row.querySelectorAll("span.hlx-badge-content");
  const texts = [];
  badges.forEach((badge) => {
    const text = (badge.innerText || badge.textContent || "").trim();
    if (text && text !== "—") {
      texts.push(text);
    }
  });
  return texts;
}

function getAssessmentRoot() {
  const labeled = document.querySelectorAll('b[id^="assessment-table-label-"]');
  if (labeled.length > 0) {
    const panel = labeled[0].closest('[role="tabpanel"]');
    if (panel) return panel;
  }

  const assessmentsPanel = document.querySelector(
    '[role="tabpanel"][id*="assessments"], [role="tabpanel"][aria-labelledby*="assessments"]'
  );
  if (assessmentsPanel) return assessmentsPanel;

  return document;
}

function getAssessmentHeaders(root) {
  const labels = root.querySelectorAll('b[id^="assessment-table-label-"]');
  if (labels.length > 0) {
    return Array.from(labels).map((label) => label.closest("h3") || label);
  }
  return Array.from(root.querySelectorAll("h3"));
}

function findViewMenuButton(section) {
  if (!section) return null;
  const h3 = section.querySelector("h3") || section;
  const byLabel = h3.querySelector('button[aria-label="Open view menu"]');
  if (byLabel) return byLabel;

  const chartSvg = h3.querySelector('svg[aria-label="Line chart"]');
  if (chartSvg) {
    return chartSvg.closest("button");
  }

  return null;
}

function findOpenMenuContainer() {
  const candidates = Array.from(
    document.querySelectorAll(
      '[role="menu"], [role="listbox"], [data-rac][role="dialog"]'
    )
  );
  // Prefer the most recently added / visible menu
  for (let i = candidates.length - 1; i >= 0; i--) {
    const el = candidates[i];
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") continue;
    if (el.getClientRects().length === 0) continue;
    return el;
  }
  return null;
}

function findTableMenuItem(menu) {
  if (!menu) return null;
  const items = menu.querySelectorAll(
    '[role="menuitem"], [role="option"], button, [role="menuitemradio"]'
  );
  const list = Array.from(items);
  const tableItem = list.find((item) =>
    /table/i.test((item.innerText || item.textContent || "").trim())
  );
  if (tableItem) return tableItem;
  return list.find((item) =>
    /list/i.test((item.innerText || item.textContent || "").trim())
  );
}

function dismissOpenMenus() {
  document.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      code: "Escape",
      keyCode: 27,
      which: 27,
      bubbles: true,
    })
  );
}

async function switchSectionToTableView(section) {
  const viewBtn = findViewMenuButton(section);
  if (!viewBtn) {
    return { status: "skipped", reason: "no_view_button" };
  }

  if (isAlreadyTableView(section)) {
    return { status: "skipped", reason: "already_table" };
  }

  dismissOpenMenus();
  await sleep(100);

  viewBtn.click();
  await sleep(220);

  let menu = findOpenMenuContainer();
  // Brief retry — React Aria menus can mount a tick later
  if (!menu) {
    await sleep(180);
    menu = findOpenMenuContainer();
  }

  if (!menu) {
    dismissOpenMenus();
    return { status: "error", reason: "menu_not_found" };
  }

  const tableItem = findTableMenuItem(menu);
  if (!tableItem) {
    dismissOpenMenus();
    return { status: "error", reason: "table_option_not_found" };
  }

  tableItem.click();
  await sleep(200);
  dismissOpenMenus();
  await sleep(80);

  return { status: "switched" };
}

async function switchAllToTableView() {
  const root = getAssessmentRoot();
  const headers = getAssessmentHeaders(root);
  let switched = 0;
  let skipped = 0;
  const errors = [];

  for (const header of headers) {
    const headerText = (header.innerText || header.textContent || "").trim();
    if (!headerText) continue;
    if (isColumbiaSeverity(headerText)) {
      skipped += 1;
      continue;
    }

    const section = findAssessmentSection(header);
    if (!section) {
      skipped += 1;
      continue;
    }

    try {
      const result = await switchSectionToTableView(section);
      if (result.status === "switched") {
        switched += 1;
      } else if (result.status === "skipped") {
        skipped += 1;
      } else {
        errors.push(result.reason || "unknown");
        skipped += 1;
      }
    } catch (err) {
      errors.push(err?.message || "switch_failed");
      skipped += 1;
      dismissOpenMenus();
    }
  }

  return { ok: true, switched, skipped, errors };
}

function extractRecentTestResults() {
  const twoWeeksAgo = new Date();
  twoWeeksAgo.setHours(0, 0, 0, 0);
  twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);

  const todayText = formatTodayMdyy();
  const root = getAssessmentRoot();
  const collected = [];
  const headers = getAssessmentHeaders(root);

  headers.forEach((header) => {
    const headerText = (header.innerText || header.textContent || "").trim();
    if (!headerText) return;
    if (isColumbiaSeverity(headerText)) return;

    const testName = getTestName(headerText);
    if (!testName) return;

    const section = findAssessmentSection(header);
    const table = findAssessmentTable(section);
    if (!table) return;

    // One result per test: most recent completed row within 14 days
    let bestRow = null;
    let bestDate = null;
    const rows = table.querySelectorAll("tbody tr, tr");

    rows.forEach((row) => {
      if (row.querySelector("th")) return;

      const dateCell = getCellByKey(row, "completed", 1);
      if (!dateCell) return;

      const dateText = (dateCell.innerText || dateCell.textContent || "").trim();
      const completedDate = parseCompletedDate(dateText);
      if (!completedDate) return;

      const completedDay = new Date(completedDate);
      completedDay.setHours(0, 0, 0, 0);
      if (completedDay < twoWeeksAgo) return;

      if (!bestDate || completedDay > bestDate) {
        bestDate = completedDay;
        bestRow = row;
      }
    });

    if (!bestRow) return;

    const testResults = extractBadgesFromRow(bestRow);
    if (testResults.length > 0) {
      collected.push({
        testName,
        text:
          `Client's ${todayText} ${testName} results\n` +
          testResults.join("\n"),
      });
    }
  });

  // Prefer PHQ-9 over PHQ-8 when both are present
  const hasPhq9 = collected.some((item) => item.testName === "PHQ-9");
  const filtered = hasPhq9
    ? collected.filter((item) => item.testName !== "PHQ-8")
    : collected;

  return filtered.map((item) => item.text).join("\n\n");
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "PING") {
    sendResponse({ ok: true });
    return false;
  }

  if (message?.type === "SWITCH_TO_TABLE_VIEW") {
    switchAllToTableView()
      .then((result) => sendResponse(result))
      .catch((error) =>
        sendResponse({
          ok: false,
          error: error?.message || "Failed to switch to table view.",
          switched: 0,
          skipped: 0,
          errors: [],
        })
      );
    return true;
  }

  if (message?.type === "EXTRACT_RESULTS") {
    try {
      const text = extractRecentTestResults();
      sendResponse({ ok: true, text });
    } catch (error) {
      sendResponse({
        ok: false,
        error: error?.message || "Failed to extract assessment results.",
      });
    }
    return false;
  }

  return false;
});
