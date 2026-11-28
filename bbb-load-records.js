let bbbEntrySequence = 0;
let bbbEntryOptionsSequence = 0;
let bbbHistorySequence = 0;
let bbbEntryRequestId = "";
let bbbEntryPending = "";
let bbbHistoryRows = [];
let bbbHistoryPreviousTitle = "";

function bbbHistoryAllowed() {
  return bbbLoadCanManage() || bbbLoadMembership?.role === "driver";
}

function bbbOptions(rows, label) {
  return `<option value="">${escapeHtml(label)}</option>` + rows.map(row =>
    `<option value="${escapeHtml(row.id)}">${escapeHtml(row.name)}</option>`).join("");
}

async function bbbLoadFetchRows(client, table, columns, filters = {}) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    let query = client.from(table).select(columns);
    for (const [key, value] of Object.entries(filters)) query = query.eq(key, value);
    const { data, error } = await query.order("id").range(offset, offset + 499);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("Records were not returned.");
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

async function bbbEntryLoadDrivers() {
  const client = bbbLoadActiveClient();
  const companyId = $("bbbEntryCompany").value;
  const sequence = ++bbbEntrySequence;
  $("bbbEntrySave").disabled = true;
  $("bbbEntryDriver").innerHTML = '<option value="">Choose driver</option>';
  if (!client || !companyId) return;
  $("bbbEntryStatus").textContent = "Loading drivers...";
  try {
    const rows = await bbbLoadFetchRows(client, "bbb_load_crew", "id,first_name,last_name,truck_number", { company_id: companyId });
    if (sequence !== bbbEntrySequence || client !== bbbLoadActiveClient() || companyId !== $("bbbEntryCompany").value) return;
    $("bbbEntryDriver").innerHTML = bbbOptions(rows.map(row => ({
      id: row.id, name: `${row.first_name} ${row.last_name}${row.truck_number ? ` · Truck ${row.truck_number}` : ""}`
    })), "Choose driver");
    const isDriver = bbbLoadMembership?.role === "driver";
    if (isDriver) {
      $("bbbEntryDriver").value = bbbLoadMembership.crew_id;
      const own = rows.find(row => row.id === bbbLoadMembership.crew_id);
      $("bbbEntryDriverSummary").textContent = own ? `Driver: ${own.first_name} ${own.last_name}` : "";
      $("bbbEntryTruckSummary").textContent = own ? `Truck #: ${own.truck_number || "Not set"}` : "";
      $("bbbEntryDriverSummary").classList.toggle("hidden", !own);
      $("bbbEntryTruckSummary").classList.toggle("hidden", !own);
      $("bbbEntryDriverLabel").classList.add("hidden");
      $("bbbEntryDriver").classList.add("hidden");
    }
    $("bbbEntryDriver").disabled = isDriver;
    $("bbbEntrySave").disabled = !rows.length || (isDriver && !$("bbbEntryDriver").value);
    $("bbbEntryStatus").textContent = !rows.length ? "No drivers are available for this company."
      : isDriver && !$("bbbEntryDriver").value ? "Your crew profile is unavailable. Contact your company admin."
      : "";
  } catch (error) {
    if (sequence === bbbEntrySequence && client === bbbLoadActiveClient()) {
      $("bbbEntryStatus").textContent = bbbLoadError(error, "load drivers");
    }
  }
}

async function bbbEntryLoadOptions() {
  const client = bbbLoadActiveClient();
  const companyId = $("bbbEntryCompany").value;
  const sequence = ++bbbEntryOptionsSequence;
  $("bbbEntryPid").innerHTML = '<option value="">Choose PID</option>';
  $("bbbEntryMaterial").innerHTML = '<option value="">Choose material</option>';
  $("bbbEntryCell").innerHTML = '<option value="">None</option>';
  if (!client || !companyId) return;
  try {
    const [pids, materials, cells] = await Promise.all([
      bbbLoadFetchRows(client, "bbb_load_pids", "id,pid", { company_id: companyId }),
      bbbLoadFetchRows(client, "bbb_load_materials", "id,name", { company_id: companyId }),
      bbbLoadFetchRows(client, "bbb_load_cells", "id,cell", { company_id: companyId })
    ]);
    if (sequence !== bbbEntryOptionsSequence || client !== bbbLoadActiveClient() || companyId !== $("bbbEntryCompany").value) return;
    pids.sort((a, b) => a.pid.localeCompare(b.pid));
    materials.sort((a, b) => a.name.localeCompare(b.name));
    cells.sort((a, b) => a.cell.localeCompare(b.cell));
    $("bbbEntryPid").innerHTML = '<option value="">Choose PID</option>' +
      pids.map(row => `<option value="${escapeHtml(row.pid)}">${escapeHtml(row.pid)}</option>`).join("");
    $("bbbEntryMaterial").innerHTML = '<option value="">Choose material</option>' +
      materials.map(row => `<option value="${escapeHtml(row.name)}">${escapeHtml(row.name)}</option>`).join("");
    $("bbbEntryCell").innerHTML = '<option value="">None</option>' +
      cells.map(row => `<option value="${escapeHtml(row.cell)}">${escapeHtml(row.cell)}</option>`).join("");
    if (!pids.length || !materials.length) {
      $("bbbEntryStatus").textContent = "A company admin must add PIDs and materials under My Company before loads can be logged.";
    }
  } catch (error) {
    if (sequence === bbbEntryOptionsSequence && client === bbbLoadActiveClient()) {
      $("bbbEntryStatus").textContent = bbbLoadError(error, "load PIDs, materials, and cells");
    }
  }
}

async function bbbEntryOpen() {
  const client = bbbLoadActiveClient();
  if (!client) return;
  bbbEntrySequence++;
  bbbEntryRequestId = makeId();
  bbbEntryPending = "";
  $("bbbLoadEntryForm").reset();
  $("bbbEntryDate").value = todayLocal();
  $("bbbEntrySave").disabled = true;
  $("bbbEntryCompany").disabled = false;
  $("bbbEntryDriver").disabled = false;
  $("bbbEntryCompanyLabel").classList.remove("hidden");
  $("bbbEntryCompany").classList.remove("hidden");
  $("bbbEntryDriverLabel").classList.remove("hidden");
  $("bbbEntryDriver").classList.remove("hidden");
  $("bbbEntryDriverSummary").classList.add("hidden");
  $("bbbEntryDriverSummary").textContent = "";
  $("bbbEntryTruckSummary").classList.add("hidden");
  $("bbbEntryTruckSummary").textContent = "";
  $("bbbEntryStatus").textContent = "Loading companies...";
  showScreen("bbbLoadEntryScreen");
  const sequence = ++bbbEntrySequence;
  try {
    const companies = await bbbLoadFetchRows(client, "bbb_load_companies", "id,name");
    if (sequence !== bbbEntrySequence || client !== bbbLoadActiveClient()) return;
    $("bbbEntryCompany").innerHTML = bbbOptions(companies, "Choose company");
    if (bbbLoadMembership) {
      $("bbbEntryCompany").value = bbbLoadMembership.company_id;
      $("bbbEntryCompany").disabled = true;
      if (!$("bbbEntryCompany").value) throw new Error("Your company is unavailable.");
      // Members belong to one company, so the locked selector stays hidden.
      $("bbbEntryCompanyLabel").classList.add("hidden");
      $("bbbEntryCompany").classList.add("hidden");
      await Promise.all([bbbEntryLoadDrivers(), bbbEntryLoadOptions()]);
    } else $("bbbEntryStatus").textContent = companies.length ? "Choose a company and driver." : "Add a company and crew profile first.";
  } catch (error) {
    if (sequence === bbbEntrySequence && client === bbbLoadActiveClient()) {
      $("bbbEntryStatus").textContent = bbbLoadError(error, "load companies");
    }
  }
}

$("openBbbLogLoad").addEventListener("click", bbbEntryOpen);
$("bbbEntryCompany").addEventListener("change", () => { bbbEntryLoadDrivers(); bbbEntryLoadOptions(); });
$("bbbEntryToday").addEventListener("click", () => { $("bbbEntryDate").value = todayLocal(); });
$("bbbEntryStampPickup").addEventListener("click", () => { $("bbbEntryPickupTime").value = currentTime(); });
$("bbbEntryStampDropoff").addEventListener("click", () => { $("bbbEntryDropoffTime").value = currentTime(); });
$("bbbLoadEntryForm").addEventListener("submit", async event => {
  event.preventDefault();
  const client = bbbLoadActiveClient();
  if (!client || bbbLoadSaving) return;
  const payload = {
    p_request_id: bbbEntryRequestId, p_company_id: $("bbbEntryCompany").value,
    p_crew_id: $("bbbEntryDriver").value, p_date: $("bbbEntryDate").value,
    p_pid: $("bbbEntryPid").value, p_pickup_time: $("bbbEntryPickupTime").value,
    p_dropoff_time: $("bbbEntryDropoffTime").value, p_material: $("bbbEntryMaterial").value.trim(),
    p_cell: $("bbbEntryCell").value.trim() || null
  };
  if (!payload.p_company_id || !payload.p_crew_id || !payload.p_pid.trim() || !payload.p_material) {
    $("bbbEntryStatus").textContent = "Complete all load details.";
    return;
  }
  if (bbbEntryPending && bbbEntryPending !== JSON.stringify(payload)) {
    $("bbbEntryStatus").textContent = "The previous submission was not confirmed. Restore its original details and retry to avoid duplicate loads.";
    return;
  }
  bbbEntryPending = JSON.stringify(payload);
  bbbLoadSaving = true;
  $("bbbEntrySave").disabled = true;
  $("bbbEntryStatus").textContent = "Submitting load...";
  try {
    const { data, error, status } = await client.rpc("bbb_load_submit", payload);
    if (error) {
      if (status >= 400 && status < 500 && status !== 408 && status !== 429) bbbEntryPending = "";
      throw error;
    }
    if (!Number.isInteger(data) || data < 1) throw new Error("The load number was not returned.");
    for (const id of ["bbbEntryPid", "bbbEntryPickupTime", "bbbEntryDropoffTime", "bbbEntryMaterial", "bbbEntryCell"]) $(id).value = "";
    bbbEntryRequestId = makeId();
    bbbEntryPending = "";
    $("bbbEntryStatus").textContent = `Load ${data} saved for this driver and date.`;
  } catch (error) {
    console.error("Could not confirm the load submission.", error);
    $("bbbEntryStatus").textContent = bbbEntryPending
      ? "Could not confirm the load was saved. Retry with the same details to avoid duplicates."
      : bbbLoadError(error, "save the load");
  } finally {
    bbbLoadSaving = false;
    $("bbbEntrySave").disabled = false;
  }
});

async function bbbHistoryOpen() {
  const client = bbbLoadActiveClient();
  if (!client || !bbbHistoryAllowed()) return;
  bbbHistorySequence++;
  bbbHistoryRows = [];
  $("bbbHistoryList").replaceChildren();
  $("bbbHistoryDate").value = todayLocal();
  $("bbbHistoryCompany").disabled = false;
  $("bbbHistoryStatus").textContent = "Loading companies...";
  showScreen("bbbLoadHistoryScreen");
  const sequence = ++bbbHistorySequence;
  try {
    const companies = await bbbLoadFetchRows(client, "bbb_load_companies", "id,name");
    if (sequence !== bbbHistorySequence || client !== bbbLoadActiveClient()) return;
    $("bbbHistoryCompany").innerHTML = bbbOptions(companies, "Choose company");
    if (bbbLoadMembership) {
      $("bbbHistoryCompany").value = bbbLoadMembership.company_id;
      $("bbbHistoryCompany").disabled = true;
      if (!$("bbbHistoryCompany").value) throw new Error("Your company is unavailable.");
      await bbbHistoryRefresh();
    } else $("bbbHistoryStatus").textContent = companies.length ? "Choose a company and date, then view loads." : "No companies available.";
  } catch (error) {
    if (sequence === bbbHistorySequence && client === bbbLoadActiveClient()) {
      $("bbbHistoryStatus").textContent = bbbLoadError(error, "load companies");
    }
  }
}

function bbbHistoryTable(rows) {
  return `<div class="lawn-table-wrap"><table class="report-table bbb-history-table">
    <thead><tr><th>Load #</th><th>Date</th><th>Driver</th><th>Truck #</th><th>Picked up</th><th>Dropped off</th><th>Material hauled</th><th>Cell</th></tr></thead>
    <tbody>${rows.map(row => `<tr><td>${escapeHtml(row.load_number)}</td><td>${escapeHtml(formatDisplayDate(row.load_date))}</td>
      <td>${escapeHtml(row.driver_name)}</td><td>${escapeHtml(row.truck_number || "Not recorded")}</td>
      <td>${escapeHtml(row.pickup_time.slice(0, 5))}</td><td>${escapeHtml(row.dropoff_time.slice(0, 5))}</td>
      <td>${escapeHtml(row.material)}</td><td>${escapeHtml(row.cell || "")}</td></tr>`).join("")}</tbody></table></div>`;
}

function bbbHistoryGroups(rows) {
  const groups = new Map();
  rows.forEach(row => {
    if (!groups.has(row.crew_id)) groups.set(row.crew_id, { name: row.driver_name, pids: new Map() });
    const driver = groups.get(row.crew_id);
    if (!driver.pids.has(row.pid)) driver.pids.set(row.pid, []);
    driver.pids.get(row.pid).push(row);
  });
  return groups;
}

function bbbHistoryRender() {
  const drivers = bbbHistoryGroups(bbbHistoryRows);
  $("bbbHistoryList").innerHTML = drivers.size ? [...drivers.entries()].map(([id, driver]) => `
    <section class="panel bbb-history-driver">
      <div class="section-heading"><h3>${escapeHtml(driver.name)}</h3>
        <button class="button button-secondary" type="button" data-bbb-print-driver="${escapeHtml(id)}">Print Driver / PDF</button></div>
      ${[...driver.pids.entries()].map(([pid, rows]) => `<section class="bbb-history-pid"><div class="section-heading">
        <h4>PID: ${escapeHtml(pid)}</h4><button class="button button-secondary" type="button"
          data-bbb-print-driver="${escapeHtml(id)}" data-bbb-print-pid="${escapeHtml(pid)}">Print PID / PDF</button></div>
        ${bbbHistoryTable(rows)}</section>`).join("")}
    </section>`).join("") : '<p class="helper">No loads found for this date.</p>';
}

async function bbbHistoryRefresh() {
  const client = bbbLoadActiveClient();
  const companyId = $("bbbHistoryCompany").value;
  const date = $("bbbHistoryDate").value;
  if (!client || !bbbHistoryAllowed()) return;
  if (!companyId || !date) {
    $("bbbHistoryStatus").textContent = "Choose a company and date.";
    return;
  }
  const sequence = ++bbbHistorySequence;
  $("bbbHistoryRefresh").disabled = true;
  $("bbbHistoryList").replaceChildren();
  $("bbbHistoryStatus").textContent = "Loading loads...";
  try {
    const filters = { company_id: companyId, load_date: date };
    // Drivers see only their own loads.
    if (bbbLoadMembership?.role === "driver") filters.crew_id = bbbLoadMembership.crew_id;
    const rows = await bbbLoadFetchRows(client, "bbb_load_records",
      "id,crew_id,driver_name,truck_number,pid,load_date,load_number,pickup_time,dropoff_time,material,cell",
      filters);
    if (sequence !== bbbHistorySequence || client !== bbbLoadActiveClient() ||
      companyId !== $("bbbHistoryCompany").value || date !== $("bbbHistoryDate").value) return;
    bbbHistoryRows = rows.sort((a, b) => a.driver_name.localeCompare(b.driver_name) ||
      a.crew_id.localeCompare(b.crew_id) || a.load_number - b.load_number);
    $("bbbHistoryStatus").textContent = `${rows.length} load${rows.length === 1 ? "" : "s"}.`;
    bbbHistoryRender();
  } catch (error) {
    if (sequence === bbbHistorySequence && client === bbbLoadActiveClient()) {
      $("bbbHistoryStatus").textContent = bbbLoadError(error, "load history");
    }
  } finally {
    if (sequence === bbbHistorySequence) $("bbbHistoryRefresh").disabled = false;
  }
}

$("openBbbLoadHistory").addEventListener("click", bbbHistoryOpen);
$("bbbHistoryRefresh").addEventListener("click", bbbHistoryRefresh);
for (const id of ["bbbHistoryCompany", "bbbHistoryDate"]) $(id).addEventListener("change", () => {
  bbbHistorySequence++;
  bbbHistoryRows = [];
  $("bbbHistoryList").replaceChildren();
  $("bbbHistoryRefresh").disabled = false;
  $("bbbHistoryStatus").textContent = "Select View Loads to refresh.";
});
$("bbbHistoryList").addEventListener("click", event => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("[data-bbb-print-driver]");
  if (!button) return;
  const driver = bbbHistoryGroups(bbbHistoryRows).get(button.dataset.bbbPrintDriver);
  if (!driver) return;
  const pids = [...driver.pids.entries()].filter(([pid]) =>
    !Object.hasOwn(button.dataset, "bbbPrintPid") || pid === button.dataset.bbbPrintPid);
  const pages = [];
  for (const [pid, rows] of pids) {
    for (let offset = 0; offset < rows.length; offset += 10) {
      pages.push(`<section class="bbb-history-print-page">
        <div class="bbb-history-print-heading"><h2>Load Log</h2><strong>PID: ${escapeHtml(pid)}</strong></div>
        ${bbbHistoryTable(rows.slice(offset, offset + 10))}</section>`);
    }
  }
  if (!pages.length) return;
  $("bbbHistoryPrint").innerHTML = pages.join("");
  document.body.classList.add("printing-bbb-load-history");
  // Remove the browser's printed header and footer (title, date, URL) and
  // name the saved PDF "Load Log".
  bbbHistoryPreviousTitle = document.title;
  document.title = "Load Log";
  const pageStyle = document.createElement("style");
  pageStyle.id = "bbbHistoryPageStyle";
  pageStyle.textContent = "@media print { @page { margin: 0; } }";
  document.head.appendChild(pageStyle);
  window.print();
});
window.addEventListener("afterprint", () => {
  document.body.classList.remove("printing-bbb-load-history");
  document.getElementById("bbbHistoryPageStyle")?.remove();
  if (bbbHistoryPreviousTitle) {
    document.title = bbbHistoryPreviousTitle;
    bbbHistoryPreviousTitle = "";
  }
});
