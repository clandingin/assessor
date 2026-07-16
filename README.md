# Headway Assessor

Chrome extension that extracts recent assessment results from a Headway provider portal client **Assessments** page.

## What it does

On `https://sigmund.headway.co/clients/*/assessments`, it can:

1. Switch chart-view assessments to **table view** (via each assessment’s view menu)
2. Extract result badges from completed assessments within the last **14 days**
3. Skip **C-SSRS / Columbia-Suicide**
4. Prefer **PHQ-9** over **PHQ-8** (omit PHQ-8 when PHQ-9 is present)
5. Show formatted text in the popup, with optional copy to clipboard

Example output (date is today’s date):

```
Client's 7/15/26 GAD-7 results
Mild anxiety

Client's 7/15/26 PHQ-9 results
Minimal depression
```

Multiple badges under one test appear on separate lines. Test blocks are separated by one blank line.

## Install (Load unpacked)

1. Open Chrome and go to `chrome://extensions`
2. Turn on **Developer mode**
3. Click **Load unpacked**
4. Select this folder (`assessor`)
5. Pin **Headway Assessor** if you want it on the toolbar

## Use

1. Open a client in Sigmund and go to the **Assessments** tab
2. Click the extension → **Switch to table view** (skips assessments already in table view or without a view menu)
3. Click **Extract results** — text appears in the Results box below
4. Click **Copy** if you want it on the clipboard

## Notes

- Extraction needs **table view** so Completed / Result badge spans exist in the DOM
- If Switch reports 0 switched, assessments may already be tables or lack a view menu
- Empty extract output usually means no completed dates within 14 days (or still on chart view)
- After changing extension files, click **Reload** on `chrome://extensions`

## Files

| File | Purpose |
|------|---------|
| `manifest.json` | Manifest V3 config |
| `content.js` | Table-view switching + DOM extraction |
| `popup.html` / `popup.js` | Switch / Extract / Copy UI and results dialog |
