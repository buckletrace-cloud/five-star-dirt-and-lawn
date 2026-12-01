// Load Log printing (Load History and Driver History). Each screen has a "What to print" list of
// columns; the printout goes on a sheet that is the only thing on the printed page.

// Columns a printed load table can show. Load #, date and driver always print.
const BBB_PRINT_COLUMNS = [
  { key: "truck", label: "Truck #" },
  { key: "type", label: "Job type" },
  { key: "pickup_location", label: "Pick-up location" },
  { key: "dropoff_location", label: "Drop-off location" },
  { key: "pickup_time", label: "Pick-up time" },
  { key: "dropoff_time", label: "Drop-off time" },
  { key: "haul", label: "Haul time" },
  { key: "material", label: "Material" },
  { key: "cell", label: "Cell" },
  { key: "weight_in", label: "Weight-In" },
  { key: "weight_out", label: "Weight-Out" },
  { key: "moved", label: "Weight moved" },
  { key: "total", label: "Totals" }
];

// Fills a "What to print" box and remembers the choices on this device.
function bbbPrintOptionsSetup(container, storageKey) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey) || "{}") || {}; } catch { /* storage unavailable */ }
  container.innerHTML = `<legend>What to print</legend><div class="bbb-report-option-grid">${BBB_PRINT_COLUMNS.map(column => `
    <label class="check-row"><input type="checkbox" data-bbb-print-col="${column.key}"${saved[column.key] === false ? "" : " checked"}>
      <span>${escapeHtml(column.label)}</span></label>`).join("")}</div>
    <p class="helper">Load #, date and driver always print. Boxes nobody filled in are left off automatically.</p>`;
  container.addEventListener("change", () => {
    const choices = Object.fromEntries([...container.querySelectorAll("[data-bbb-print-col]")]
      .map(input => [input.dataset.bbbPrintCol, input.checked]));
    try { localStorage.setItem(storageKey, JSON.stringify(choices)); } catch { /* storage unavailable */ }
  });
}

// Column keys that are unchecked.
function bbbPrintHidden(container) {
  return new Set([...container.querySelectorAll("[data-bbb-print-col]")]
    .filter(input => !input.checked).map(input => input.dataset.bbbPrintCol));
}

let bbbPrintPreviousTitle = "";
function bbbPrintLoadSheet(pages, title) {
  if (!pages.length) return;
  $("bbbLoadPrintSheet").innerHTML = pages.join("");
  document.body.classList.add("printing-bbb-load-history");
  // No browser header and footer (title, date, URL); the saved PDF is named after the report.
  bbbPrintPreviousTitle = document.title;
  document.title = title;
  const pageStyle = document.createElement("style");
  pageStyle.id = "bbbHistoryPageStyle";
  pageStyle.textContent = "@media print { @page { margin: 0; } }";
  document.head.appendChild(pageStyle);
  window.print();
}
window.addEventListener("afterprint", () => {
  if (!document.body.classList.contains("printing-bbb-load-history")) return;
  document.body.classList.remove("printing-bbb-load-history");
  document.getElementById("bbbHistoryPageStyle")?.remove();
  $("bbbLoadPrintSheet").replaceChildren();
  if (bbbPrintPreviousTitle) {
    document.title = bbbPrintPreviousTitle;
    bbbPrintPreviousTitle = "";
  }
});

bbbPrintOptionsSetup($("bbbHistoryPrintOptions"), "bbb-load-history-print-columns");
bbbPrintOptionsSetup($("bbbDriversPrintOptions"), "bbb-load-drivers-print-columns");

/* ---------- Driver History printing ---------- */

function bbbPrintDriverChoices() {
  const select = $("bbbDriversPrintDriver");
  const previous = select.value;
  select.innerHTML = '<option value="">Choose driver</option>' + bbbDriversShown.people.map(person =>
    `<option value="${escapeHtml(person.id)}">${escapeHtml(person.name)}</option>`).join("");
  if (bbbDriversShown.people.some(person => person.id === previous)) select.value = previous;
}

function bbbDriversPrintMode() {
  return document.querySelector('input[name="bbbDriversPrintMode"]:checked')?.value || "summary";
}
document.querySelectorAll('input[name="bbbDriversPrintMode"]').forEach(input => input.addEventListener("change", () => {
  $("bbbDriversPrintDriverWrap").classList.toggle("hidden", bbbDriversPrintMode() !== "driver");
  // The column list is for load tables; the summary has its own fixed columns.
  $("bbbDriversPrintOptions").classList.toggle("hidden", bbbDriversPrintMode() === "summary");
}));

function bbbDriversPrintHeading(company, title, range, right = "") {
  return `<div class="bbb-history-print-heading"><div><h2>${escapeHtml(company)}</h2>
    <p class="bbb-history-print-form">${escapeHtml(title)} · ${escapeHtml(range)}</p></div>
    ${right ? `<strong>${escapeHtml(right)}</strong>` : ""}</div>`;
}

// Totals for every driver in one table, plus an all-drivers line.
function bbbDriversSummaryPage(company, range) {
  const haul = bbbHaulAnyOn();
  const all = bbbDriverStats(bbbDriversShown.records);
  const line = (name, truck, stats, strong = false) => {
    const cells = [name, truck, String(stats.loads), String(stats.days), stats.weighed ? bbbFormatWeight(stats.moved) : "—",
      ...(haul ? [stats.timed ? bbbFormatDuration(stats.haulTotal) : "—", stats.timed ? bbbFormatDuration(stats.haulAverage) : "—"] : [])];
    return `<tr>${cells.map(cell => `<td>${strong ? `<strong>${escapeHtml(cell)}</strong>` : escapeHtml(cell)}</td>`).join("")}</tr>`;
  };
  const heads = ["Driver", "Truck #", "Loads", "Days worked", "Weight moved", ...(haul ? ["Total haul time", "Average per load"] : [])];
  return `<section class="bbb-history-print-page">${bbbDriversPrintHeading(company, "Driver Summary", range)}
    <div class="lawn-table-wrap"><table class="report-table bbb-history-table">
      <thead><tr>${heads.map(head => `<th>${escapeHtml(head)}</th>`).join("")}</tr></thead>
      <tbody>${bbbDriversShown.people.map(person => line(person.name, person.truck || "Not set", person.stats)).join("")}</tbody>
      <tfoot>${line("All drivers", "", all, true)}</tfoot>
    </table></div></section>`;
}

function bbbByDateThenNumber(a, b) {
  return a.load_date.localeCompare(b.load_date) || a.driver_name.localeCompare(b.driver_name) || a.load_number - b.load_number;
}

$("bbbDriversPrint").addEventListener("click", async () => {
  const companyId = $("bbbDriversCompany").value;
  const from = $("bbbDriversFrom").value;
  const to = $("bbbDriversTo").value;
  // Print what the dates say, even if Show Drivers wasn't pressed after changing them.
  if (bbbDriversShown.key !== `${companyId}|${from}|${to}`) await bbbDriversRefresh();
  if (bbbDriversShown.key !== `${companyId}|${from}|${to}`) return;
  if (!bbbDriversShown.records.length) {
    $("bbbDriversPrintStatus").textContent = "No loads in these dates to print.";
    return;
  }
  const select = $("bbbDriversCompany");
  const company = select.options[select.selectedIndex]?.textContent || "Load Log";
  const range = from || to ? (from === to ? formatDisplayDate(from)
    : `${from ? formatDisplayDate(from) : "First load"} – ${to ? formatDisplayDate(to) : "Today"}`) : "All time";
  const hide = bbbPrintHidden($("bbbDriversPrintOptions"));
  const table = rows => bbbHistoryTable(rows, rows, rows, { showType: true, hide });
  const mode = bbbDriversPrintMode();
  const pages = [];
  if (mode === "summary") pages.push(bbbDriversSummaryPage(company, range));
  if (mode === "drivers" || mode === "driver") {
    const people = mode === "driver"
      ? bbbDriversShown.people.filter(person => person.id === $("bbbDriversPrintDriver").value) : bbbDriversShown.people;
    if (!people.length) {
      $("bbbDriversPrintStatus").textContent = "Choose a driver to print.";
      return;
    }
    // One section per driver, each starting on a new page.
    for (const person of people) {
      const rows = [...(bbbDriversRows.get(person.id) || [])].sort(bbbByDateThenNumber);
      pages.push(`<section class="bbb-history-print-page">
        ${bbbDriversPrintHeading(company, "Driver Loads", range, `${person.name}${person.truck ? ` · Truck ${person.truck}` : ""}`)}
        ${table(rows)}</section>`);
    }
  }
  if (mode === "days") {
    // One section per day, every driver's loads for that day.
    const days = new Map();
    for (const row of [...bbbDriversShown.records].sort(bbbByDateThenNumber)) {
      if (!days.has(row.load_date)) days.set(row.load_date, []);
      days.get(row.load_date).push(row);
    }
    for (const [day, rows] of days) {
      pages.push(`<section class="bbb-history-print-page">
        ${bbbDriversPrintHeading(company, "Daily Loads", formatDisplayDate(day), `${rows.length} load${rows.length === 1 ? "" : "s"}`)}
        ${table(rows)}</section>`);
    }
  }
  $("bbbDriversPrintStatus").textContent = "";
  bbbPrintLoadSheet(pages, mode === "summary" ? "Driver Summary" : "Driver Loads");
});
