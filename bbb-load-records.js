let bbbEntrySequence = 0;
let bbbEntryOptionsSequence = 0;
let bbbHistorySequence = 0;
let bbbEntryRequestId = "";
let bbbEntryPending = "";
let bbbEntryJobType = "";
let bbbEntryPids = [];
let bbbEntryDriversReady = false;
let bbbEntryDirty = false;
let bbbHistoryRows = [];

// Fields a driver fills in for each load; changing any of them marks the load unsaved.
const BBB_ENTRY_INPUTS = ["bbbEntryPid", "bbbEntryWeightIn", "bbbEntryWeightOut", "bbbEntryPickupLocation",
  "bbbEntryDropoffLocation", "bbbEntryPickupTime", "bbbEntryDropoffTime", "bbbEntryMaterial", "bbbEntryCell"];
// Each optional form field and the input it controls.
const BBB_ENTRY_FIELD_INPUTS = {
  weight_in: "bbbEntryWeightIn", weight_out: "bbbEntryWeightOut",
  pickup_location: "bbbEntryPickupLocation", dropoff_location: "bbbEntryDropoffLocation",
  pickup_time: "bbbEntryPickupTime", dropoff_time: "bbbEntryDropoffTime", cell: "bbbEntryCell"
};

function bbbEntryHasUnsaved() {
  return bbbEntryDirty;
}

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

function bbbEntryUpdateSave() {
  $("bbbEntrySave").disabled = !bbbEntryDriversReady || !bbbEntryJobType;
}

async function bbbEntryLoadDrivers() {
  const client = bbbLoadActiveClient();
  const companyId = $("bbbEntryCompany").value;
  const sequence = ++bbbEntrySequence;
  bbbEntryDriversReady = false;
  bbbEntryUpdateSave();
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
    } else if (bbbLoadMembership?.crew_id && rows.some(row => row.id === bbbLoadMembership.crew_id)) {
      // Admins start on their own name but can switch to log a load for another driver.
      $("bbbEntryDriver").value = bbbLoadMembership.crew_id;
    }
    $("bbbEntryDriver").disabled = isDriver;
    bbbEntryDriversReady = rows.length > 0 && !(isDriver && !$("bbbEntryDriver").value);
    bbbEntryUpdateSave();
    $("bbbEntryStatus").textContent = !rows.length ? "No drivers are available for this company."
      : isDriver && !$("bbbEntryDriver").value ? "Your crew profile is unavailable. Contact your company admin."
      : bbbEntryJobType ? "" : "Choose Backfill, Excavation, or Haul.";
  } catch (error) {
    if (sequence === bbbEntrySequence && client === bbbLoadActiveClient()) {
      $("bbbEntryStatus").textContent = bbbLoadError(error, "load drivers");
    }
  }
}

function bbbEntrySelectedPid() {
  return bbbEntryPids.find(row => row.pid === $("bbbEntryPid").value) || null;
}

function bbbEntryFields() {
  const row = bbbEntrySelectedPid();
  if (!row || !bbbEntryJobType) return new Set();
  return new Set(bbbNormalizeJobSettings(row.job_settings)[bbbEntryJobType].fields.filter(key => BBB_ENTRY_FIELD_KEYS.has(key)));
}

// Lists the PIDs that allow the chosen job type, keeping the current choice if it still fits.
function bbbEntryRenderPidOptions() {
  const previous = $("bbbEntryPid").value;
  const allowed = bbbEntryJobType ? bbbEntryPids.filter(row =>
    bbbNormalizeJobSettings(row.job_settings)[bbbEntryJobType].allowed) : [];
  $("bbbEntryPid").innerHTML = '<option value="">Choose PID</option>' +
    allowed.map(bbbPidOption).join("");
  if (allowed.some(row => row.pid === previous)) $("bbbEntryPid").value = previous;
  if (bbbEntryJobType && bbbEntryPids.length && !allowed.length) {
    $("bbbEntryStatus").textContent = `No PIDs allow ${bbbJobLabel(bbbEntryJobType)} loads yet. A company admin can turn it on under My Company → PIDs → View.`;
  }
  bbbEntryApplyPid();
}

// Shows the selected PID's details and only the fields its form asks for.
function bbbEntryApplyPid() {
  const row = bbbEntrySelectedPid();
  const fields = bbbEntryFields();
  $("bbbEntryPidFields").classList.toggle("hidden", !row);
  // PID notes (route directions, gate codes...) show above the rest of the form.
  $("bbbEntryPidNotesText").textContent = row?.notes || "";
  $("bbbEntryPidNotes").classList.toggle("hidden", !row?.notes);
  $("bbbEntryMaterial").required = Boolean(row);
  document.querySelectorAll("#bbbEntryPidFields [data-bbb-field]").forEach(wrapper => {
    const key = wrapper.dataset.bbbField;
    const on = fields.has(key);
    wrapper.classList.toggle("hidden", !on);
    $(BBB_ENTRY_FIELD_INPUTS[key]).required = on;
  });
  bbbEntryHideMoved();
}

// PID choices list the full name and address while picking; once chosen, the box shows only
// the PID number.
function bbbPidOption(row) {
  const full = [row.pid, row.name, row.address].filter(Boolean).join(" — ");
  return `<option value="${escapeHtml(row.pid)}" data-full="${escapeHtml(full)}" data-short="${escapeHtml(row.pid)}">${escapeHtml(row.pid)}</option>`;
}

function bbbPidSelectLabels(select, full) {
  for (const option of select.options) {
    if (option.dataset.full) option.textContent = full ? option.dataset.full : option.dataset.short;
  }
}

// The truck is weighed loaded coming in and empty going out.
function bbbEntryWeightProblem() {
  const fields = bbbEntryFields();
  const weightIn = $("bbbEntryWeightIn").value;
  const weightOut = $("bbbEntryWeightOut").value;
  return fields.has("weight_in") && fields.has("weight_out") && weightIn !== "" && weightOut !== "" &&
    Number(weightOut) > Number(weightIn);
}

// The weight moved shows only after a load is submitted, and clears once the next load is started.
function bbbEntryHideMoved() {
  $("bbbEntryWeightMoved").textContent = "";
  $("bbbEntryWeightMoved").classList.add("hidden");
}

function bbbEntrySetJobType(jobType) {
  bbbEntryJobType = jobType;
  document.querySelectorAll("[data-bbb-job]").forEach(button =>
    button.setAttribute("aria-pressed", String(button.dataset.bbbJob === jobType)));
  $("bbbEntryJobFields").classList.toggle("hidden", !jobType);
  if (jobType && $("bbbEntryStatus").textContent === "Choose Backfill, Excavation, or Haul.") $("bbbEntryStatus").textContent = "";
  bbbEntryRenderPidOptions();
  bbbEntryUpdateSave();
}

async function bbbEntryLoadOptions() {
  const client = bbbLoadActiveClient();
  const companyId = $("bbbEntryCompany").value;
  const sequence = ++bbbEntryOptionsSequence;
  bbbEntryPids = [];
  $("bbbEntryPid").innerHTML = '<option value="">Choose PID</option>';
  $("bbbEntryPickupLocation").innerHTML = '<option value="">Choose pick-up PID</option>';
  $("bbbEntryDropoffLocation").innerHTML = '<option value="">Choose drop-off PID</option>';
  $("bbbEntryMaterial").innerHTML = '<option value="">Choose material</option>';
  $("bbbEntryCell").innerHTML = '<option value="">Choose cell</option>';
  bbbEntryApplyPid();
  if (!client || !companyId) return;
  try {
    const [pids, materials, cells] = await Promise.all([
      bbbLoadFetchRows(client, "bbb_load_pids", BBB_PID_COLUMNS, { company_id: companyId }),
      bbbLoadFetchRows(client, "bbb_load_materials", "id,name", { company_id: companyId }),
      bbbLoadFetchRows(client, "bbb_load_cells", "id,cell", { company_id: companyId })
    ]);
    if (sequence !== bbbEntryOptionsSequence || client !== bbbLoadActiveClient() || companyId !== $("bbbEntryCompany").value) return;
    pids.sort((a, b) => a.pid.localeCompare(b.pid, undefined, { numeric: true }));
    materials.sort((a, b) => a.name.localeCompare(b.name));
    cells.sort((a, b) => a.cell.localeCompare(b.cell));
    // Inactive PIDs don't show up for new loads.
    bbbEntryPids = pids.filter(row => row.active !== false);
    const places = bbbEntryPids.map(bbbPidOption).join("");
    $("bbbEntryPickupLocation").innerHTML = '<option value="">Choose pick-up PID</option>' + places;
    $("bbbEntryDropoffLocation").innerHTML = '<option value="">Choose drop-off PID</option>' + places;
    $("bbbEntryMaterial").innerHTML = '<option value="">Choose material</option>' +
      materials.map(row => `<option value="${escapeHtml(row.name)}">${escapeHtml(row.name)}</option>`).join("");
    $("bbbEntryCell").innerHTML = '<option value="">Choose cell</option>' +
      cells.map(row => `<option value="${escapeHtml(row.cell)}">${escapeHtml(row.cell)}</option>`).join("");
    if (!bbbEntryPids.length || !materials.length) {
      $("bbbEntryStatus").textContent = "A company admin must add PIDs and materials under My Company before loads can be logged.";
    }
    bbbEntryRenderPidOptions();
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
  bbbEntryDirty = false;
  bbbEntryDriversReady = false;
  $("bbbLoadEntryForm").reset();
  bbbEntrySetJobType("");
  $("bbbEntryDate").value = todayLocal();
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
$("bbbEntryToday").addEventListener("click", () => { $("bbbEntryDate").value = todayLocal(); bbbEntrySaveDraft(); });
$("bbbEntryStampPickup").addEventListener("click", () => { $("bbbEntryPickupTime").value = currentTime(); bbbEntryDirty = true; bbbEntrySaveDraft(); });
$("bbbEntryStampDropoff").addEventListener("click", () => { $("bbbEntryDropoffTime").value = currentTime(); bbbEntryDirty = true; bbbEntrySaveDraft(); });
document.querySelectorAll("[data-bbb-job]").forEach(button => button.addEventListener("click", () => {
  if (bbbLoadSaving) return;
  bbbEntrySetJobType(button.dataset.bbbJob);
  bbbEntrySaveDraft();
}));
$("bbbEntryPid").addEventListener("change", bbbEntryApplyPid);
for (const id of ["bbbEntryWeightIn", "bbbEntryWeightOut"]) $(id).addEventListener("input", bbbEntryHideMoved);
for (const id of ["bbbEntryPid", "bbbEntryPickupLocation", "bbbEntryDropoffLocation"]) {
  const select = $(id);
  for (const type of ["pointerdown", "focus"]) select.addEventListener(type, () => bbbPidSelectLabels(select, true));
  for (const type of ["change", "blur"]) select.addEventListener(type, () => bbbPidSelectLabels(select, false));
}
// Anything typed or picked on Log Load is saved on the device, so a reload (phones do this when
// switching apps) brings the half-filled load back.
$("bbbLoadEntryForm").addEventListener("change", () => setTimeout(bbbEntrySaveDraft, 0));
$("bbbLoadEntryForm").addEventListener("input", () => setTimeout(bbbEntrySaveDraft, 0));
$("bbbLoadEntryForm").addEventListener("input", event => {
  if (BBB_ENTRY_INPUTS.includes(event.target.id)) {
    bbbEntryDirty = true;
    bbbEntryHideMoved();
  }
});

$("bbbLoadEntryForm").addEventListener("submit", async event => {
  event.preventDefault();
  const client = bbbLoadActiveClient();
  if (!client || bbbLoadSaving) return;
  const fields = bbbEntryFields();
  const value = (key, convert = v => v) => fields.has(key) && $(BBB_ENTRY_FIELD_INPUTS[key]).value !== ""
    ? convert($(BBB_ENTRY_FIELD_INPUTS[key]).value) : null;
  const pounds = text => Number(text);
  const payload = {
    p_request_id: bbbEntryRequestId, p_company_id: $("bbbEntryCompany").value,
    p_crew_id: $("bbbEntryDriver").value, p_date: $("bbbEntryDate").value,
    p_job_type: bbbEntryJobType, p_pid: $("bbbEntryPid").value,
    p_material: $("bbbEntryMaterial").value.trim(), p_cell: value("cell", v => v.trim()),
    p_pickup_time: value("pickup_time"), p_dropoff_time: value("dropoff_time"),
    p_weight_in: value("weight_in", pounds), p_weight_out: value("weight_out", pounds),
    p_pickup_pid: value("pickup_location"), p_dropoff_pid: value("dropoff_location")
  };
  if (!payload.p_company_id || !payload.p_crew_id || !payload.p_job_type || !payload.p_pid.trim() || !payload.p_material ||
      [...fields].some(key => value(key) === null)) {
    $("bbbEntryStatus").textContent = "Complete all load details.";
    return;
  }
  if ([payload.p_weight_in, payload.p_weight_out].some(w => w !== null && (!Number.isInteger(w) || w < 0 || w > 200000))) {
    $("bbbEntryStatus").textContent = "Enter weights in whole pounds, from 0 to 200,000.";
    return;
  }
  if (bbbEntryWeightProblem()) {
    $("bbbEntryStatus").textContent = "Weight-Out can't be more than Weight-In. Check the scale weights.";
    return;
  }
  if (bbbEntryPending && bbbEntryPending !== JSON.stringify(payload)) {
    $("bbbEntryStatus").textContent = "The previous submission was not confirmed. Restore its original details and retry to avoid duplicate loads.";
    return;
  }
  bbbEntryPending = JSON.stringify(payload);
  bbbEntrySaveDraft();
  bbbLoadSaving = true;
  $("bbbEntrySave").disabled = true;
  $("bbbEntryStatus").textContent = "Submitting load...";
  try {
    const { data, error, status } = await client.rpc("bbb_load_submit_job", payload);
    if (error) {
      if (status >= 400 && status < 500 && status !== 408 && status !== 429) bbbEntryPending = "";
      throw error;
    }
    if (!Number.isInteger(data) || data < 1) throw new Error("The load number was not returned.");
    const moved = payload.p_weight_in !== null && payload.p_weight_out !== null
      ? ` Weight moved: ${bbbFormatWeight(payload.p_weight_in - payload.p_weight_out)}.` : "";
    // Keep the job type, PID, locations and material for the next trip; clear weights and times.
    for (const id of ["bbbEntryWeightIn", "bbbEntryWeightOut", "bbbEntryPickupTime", "bbbEntryDropoffTime"]) $(id).value = "";
    if (moved) {
      $("bbbEntryWeightMoved").textContent = `Load ${data}:${moved}`;
      $("bbbEntryWeightMoved").classList.remove("hidden");
    }
    bbbEntryRequestId = makeId();
    bbbEntryPending = "";
    bbbEntryDirty = false;
    $("bbbEntryStatus").textContent = `Load ${data} saved for this driver and date.`;
  } catch (error) {
    console.error("Could not confirm the load submission.", error);
    const known = ["does not allow", "form for this PID has changed", "from the PID list", "PID from the company list", "cannot be more than", "subscription is not active", "PID is inactive"]
      .some(text => error.message?.includes(text));
    $("bbbEntryStatus").textContent = bbbEntryPending
      ? "Could not confirm the load was saved. Retry with the same details to avoid duplicates."
      : known ? `${error.message}.` : bbbLoadError(error, "save the load");
  } finally {
    bbbLoadSaving = false;
    bbbEntryUpdateSave();
    bbbEntrySaveDraft();
  }
});

const BBB_ENTRY_DRAFT_INPUTS = ["bbbEntryDate", "bbbEntryDriver", "bbbEntryPid", ...Object.values(BBB_ENTRY_FIELD_INPUTS),
  "bbbEntryMaterial"];

function bbbEntrySaveDraft() {
  if (typeof bbbLoadSavePlace !== "function" || $("bbbLoadEntryScreen").classList.contains("hidden")) return;
  bbbLoadSavePlace({
    entry: {
      values: Object.fromEntries(BBB_ENTRY_DRAFT_INPUTS.map(id => [id, $(id).value])),
      jobType: bbbEntryJobType, requestId: bbbEntryRequestId, pending: bbbEntryPending, dirty: bbbEntryDirty,
      savedAt: Date.now()
    }
  });
}

// Reopens Log Load with a saved draft. An unsaved load keeps its date and request number, so a
// retry after a lost connection still can't make a duplicate.
async function bbbEntryRestoreDraft(draft) {
  await bbbEntryOpen();
  if (!draft || $("bbbLoadEntryScreen").classList.contains("hidden")) return;
  const values = draft.values || {};
  const setIfOption = (id, value) => {
    if (value && [...$(id).options].some(option => option.value === value)) $(id).value = value;
  };
  if (!$("bbbEntryDriver").disabled) setIfOption("bbbEntryDriver", values.bbbEntryDriver);
  if (["backfill", "excavation", "haul"].includes(draft.jobType)) bbbEntrySetJobType(draft.jobType);
  setIfOption("bbbEntryPid", values.bbbEntryPid);
  bbbEntryApplyPid();
  bbbPidSelectLabels($("bbbEntryPid"), false);
  for (const id of [...Object.values(BBB_ENTRY_FIELD_INPUTS), "bbbEntryMaterial"]) {
    if ($(id).tagName === "SELECT") setIfOption(id, values[id]);
    else $(id).value = values[id] || "";
  }
  for (const id of ["bbbEntryPickupLocation", "bbbEntryDropoffLocation"]) bbbPidSelectLabels($(id), false);
  const unfinished = Boolean(draft.dirty || draft.pending);
  // A finished draft from an earlier day starts on today's date.
  if (unfinished && values.bbbEntryDate) $("bbbEntryDate").value = values.bbbEntryDate;
  if (unfinished && draft.requestId) bbbEntryRequestId = draft.requestId;
  bbbEntryPending = draft.pending || "";
  bbbEntryDirty = Boolean(draft.dirty);
  if (bbbEntryPending) $("bbbEntryStatus").textContent =
    "Could not confirm the last load was saved. Check the details and submit again; it won't be logged twice.";
  else if (bbbEntryDirty) $("bbbEntryStatus").textContent = "Your unsaved load was restored.";
  bbbEntryUpdateSave();
  bbbEntrySaveDraft();
}

async function bbbHistoryOpen() {
  const client = bbbLoadActiveClient();
  if (!client || !bbbHistoryAllowed()) return;
  bbbHistorySequence++;
  bbbHistoryRows = [];
  bbbHistoryEditClose();
  $("bbbHistoryTotals").replaceChildren();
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

const bbbTime = value => value ? String(value).slice(0, 5) : "";
const bbbHasWeight = row => row.weight_in_lbs !== null && row.weight_in_lbs !== undefined ||
  row.weight_out_lbs !== null && row.weight_out_lbs !== undefined;
const bbbSumMoved = rows => rows.reduce((sum, row) => sum + (Number(row.weight_moved_lbs) || 0), 0);

// Columns only appear when at least one load for that PID has that detail, so printed pages
// only show the boxes that PID's forms use. columnRows lets every page of a PID share columns.
// hide: column keys left off a printout (the "What to print" choices).
function bbbHistoryTable(rows, totalRows = null, columnRows = rows, { showType = false, editable = false, hide = new Set() } = {}) {
  const has = test => columnRows.some(test);
  const columns = [
    ["Load #", row => editable && row.edited_at ? `${row.load_number} (edited)` : row.load_number, true, "load"],
    ["Date", row => formatDisplayDate(row.load_date), true, "date"],
    ["Driver", row => row.driver_name, true, "driver"],
    ["Truck #", row => row.truck_number || "Not recorded", true, "truck"],
    ["Type", row => bbbJobLabel(row.job_type), showType && has(row => row.job_type), "type"],
    ["Pick-up location", row => row.pickup_destination || "", has(row => row.pickup_destination), "pickup_location"],
    ["Drop-off location", row => row.dropoff_destination || "", has(row => row.dropoff_destination), "dropoff_location"],
    ["Picked up", row => bbbTime(row.pickup_time), has(row => row.pickup_time), "pickup_time"],
    ["Dropped off", row => bbbTime(row.dropoff_time), has(row => row.dropoff_time), "dropoff_time"],
    ["Haul time", row => bbbFormatDuration(bbbHaulMinutes(row)), has(row => bbbHaulMinutes(row) !== null), "haul"],
    ["Material hauled", row => row.material, true, "material"],
    ["Cell", row => row.cell || "", has(row => row.cell), "cell"],
    ["Weight-In", row => bbbFormatLbs(row.weight_in_lbs), has(bbbHasWeight), "weight_in"],
    ["Weight-Out", row => bbbFormatLbs(row.weight_out_lbs), has(bbbHasWeight), "weight_out"],
    ["Moved", row => bbbFormatWeight(row.weight_moved_lbs), has(bbbHasWeight), "moved"]
  ].filter(column => column[2] !== false && !hide.has(column[3]));
  // Admins get an Edit button on each load (on screen only, never on printed pages).
  const actions = row => editable ? `<td data-label="" class="bbb-history-actions"><button class="button button-secondary"
    type="button" data-bbb-edit-load="${escapeHtml(row.id)}">Edit</button></td>` : "";
  const total = totalRows && totalRows.some(bbbHasWeight) && !hide.has("moved") && !hide.has("total")
    ? `<tfoot><tr><td colspan="${columns.length - 1}" data-label="">Total weight moved</td>
        <td data-label="Total moved"><strong>${escapeHtml(bbbFormatWeight(bbbSumMoved(totalRows)))}</strong></td>${editable ? '<td data-label=""></td>' : ""}</tr></tfoot>` : "";
  return `<div class="lawn-table-wrap"><table class="report-table bbb-history-table">
    <thead><tr>${columns.map(([label]) => `<th>${escapeHtml(label)}</th>`).join("")}${editable ? "<th></th>" : ""}</tr></thead>
    <tbody>${rows.map(row => `<tr>${columns.map(([label, cell]) =>
      `<td data-label="${escapeHtml(label)}">${escapeHtml(cell(row))}</td>`).join("")}${actions(row)}</tr>`).join("")}</tbody>${total}</table></div>`;
}

// Groups loads by driver, then by PID and form type (Backfill, Excavation, Haul).
function bbbHistoryGroups(rows) {
  const groups = new Map();
  rows.forEach(row => {
    if (!groups.has(row.crew_id)) groups.set(row.crew_id, { name: row.driver_name, forms: new Map() });
    const driver = groups.get(row.crew_id);
    const key = `${row.pid}|${row.job_type || ""}`;
    if (!driver.forms.has(key)) driver.forms.set(key, { pid: row.pid, jobType: row.job_type || "", rows: [] });
    driver.forms.get(key).rows.push(row);
  });
  return groups;
}

function bbbFormTitle(jobType) {
  return jobType ? `${bbbJobLabel(jobType)} Load Log` : "Load Log";
}

// Weight moved per PID for the day, combined across every driver shown.
function bbbHistoryRenderTotals() {
  const byPid = new Map();
  for (const row of bbbHistoryRows) {
    if (!byPid.has(row.pid)) byPid.set(row.pid, { loads: 0, drivers: new Set(), weightIn: 0, weightOut: 0, moved: 0, weighed: 0 });
    const total = byPid.get(row.pid);
    total.loads++;
    total.drivers.add(row.crew_id);
    total.weightIn += Number(row.weight_in_lbs) || 0;
    total.weightOut += Number(row.weight_out_lbs) || 0;
    total.moved += Number(row.weight_moved_lbs) || 0;
    if (bbbHasWeight(row)) total.weighed++;
  }
  if (!byPid.size) {
    $("bbbHistoryTotals").replaceChildren();
    return;
  }
  const mine = bbbLoadMembership?.role === "driver";
  $("bbbHistoryTotals").innerHTML = `<section class="panel bbb-history-totals">
    <h3>Weight moved by PID</h3>
    <p class="helper">${mine ? "Your loads" : "All drivers combined"} for ${escapeHtml(formatDisplayDate($("bbbHistoryDate").value))}.</p>
    <div class="lawn-table-wrap"><table class="report-table bbb-history-table bbb-totals-table">
      <thead><tr><th>PID</th><th>Loads</th><th>Drivers</th><th>Weight-In</th><th>Weight-Out</th><th>Moved</th></tr></thead>
      <tbody>${[...byPid.entries()].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true })).map(([pid, t]) => `<tr>
        <td data-label="PID"><strong>${escapeHtml(pid)}</strong></td>
        <td data-label="Loads">${t.loads}</td><td data-label="Drivers">${t.drivers.size}</td>
        <td data-label="Weight-In">${escapeHtml(t.weighed ? bbbFormatLbs(t.weightIn) : "—")}</td>
        <td data-label="Weight-Out">${escapeHtml(t.weighed ? bbbFormatLbs(t.weightOut) : "—")}</td>
        <td data-label="Moved"><strong>${escapeHtml(t.weighed ? bbbFormatWeight(t.moved) : "—")}</strong></td></tr>`).join("")}</tbody>
    </table></div></section>`;
}

function bbbHistoryRender() {
  bbbHistoryRenderTotals();
  const drivers = bbbHistoryGroups(bbbHistoryRows);
  $("bbbHistoryList").innerHTML = drivers.size ? [...drivers.entries()].map(([id, driver]) => `
    <section class="panel bbb-history-driver">
      <div class="section-heading"><h3>${escapeHtml(driver.name)}</h3>
        <button class="button button-secondary" type="button" data-bbb-print-driver="${escapeHtml(id)}">Print Driver / PDF</button></div>
      ${[...driver.forms.entries()].map(([key, form]) => `<section class="bbb-history-pid"><div class="section-heading">
        <h4>PID: ${escapeHtml(form.pid)}${form.jobType ? ` · ${escapeHtml(bbbJobLabel(form.jobType))}` : ""}${form.rows.some(bbbHasWeight)
          ? ` <span class="bbb-moved-chip">${escapeHtml(bbbFormatWeight(bbbSumMoved(form.rows)))} moved</span>` : ""}</h4>
        <button class="button button-secondary" type="button"
          data-bbb-print-driver="${escapeHtml(id)}" data-bbb-print-form="${escapeHtml(key)}">Print PID / PDF</button></div>
        ${bbbHistoryTable(form.rows, form.rows, form.rows, { editable: bbbLoadCanManage() })}</section>`).join("")}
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
  bbbHistoryEditClose();
  $("bbbHistoryRefresh").disabled = true;
  $("bbbHistoryTotals").replaceChildren();
  $("bbbHistoryList").replaceChildren();
  $("bbbHistoryStatus").textContent = "Loading loads...";
  try {
    const filters = { company_id: companyId, load_date: date };
    // Drivers see only their own loads.
    if (bbbLoadMembership?.role === "driver") filters.crew_id = bbbLoadMembership.crew_id;
    const [rows, pids] = await Promise.all([bbbLoadFetchRows(client, "bbb_load_records",
      "id,crew_id,driver_name,truck_number,pid,load_date,load_number,job_type,pickup_destination,dropoff_destination," +
      "pickup_time,dropoff_time,material,cell,weight_in_lbs,weight_out_lbs,weight_moved_lbs,edited_at",
      filters), bbbLoadFetchRows(client, "bbb_load_pids", "id,pid,job_settings", { company_id: companyId })]);
    if (sequence !== bbbHistorySequence || client !== bbbLoadActiveClient() ||
      companyId !== $("bbbHistoryCompany").value || date !== $("bbbHistoryDate").value) return;
    bbbSetHaulPids(pids);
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
  bbbHistoryEditClose();
  $("bbbHistoryTotals").replaceChildren();
  $("bbbHistoryList").replaceChildren();
  $("bbbHistoryRefresh").disabled = false;
  $("bbbHistoryStatus").textContent = "Select View Loads to refresh.";
});
// Builds the printed pages for some of the day's loads: one section per driver and PID form, ten
// loads to a page, with only the columns picked under "What to print".
function bbbHistoryPrintPages(driverIds, formKey = null) {
  const hide = bbbPrintHidden($("bbbHistoryPrintOptions"));
  const select = $("bbbHistoryCompany");
  const company = select.options[select.selectedIndex]?.textContent || "";
  const groups = bbbHistoryGroups(bbbHistoryRows);
  const pages = [];
  for (const id of driverIds) {
    const driver = groups.get(id);
    if (!driver) continue;
    for (const [key, form] of driver.forms) {
      if (formKey !== null && key !== formKey) continue;
      const rows = form.rows;
      for (let offset = 0; offset < rows.length; offset += 10) {
        const last = offset + 10 >= rows.length;
        // Each page names the company, the form type and the date.
        pages.push(`<section class="bbb-history-print-page">
          <div class="bbb-history-print-heading"><div><h2>${escapeHtml(company)}</h2>
            <p class="bbb-history-print-form">${escapeHtml(bbbFormTitle(form.jobType))} · ${escapeHtml(formatDisplayDate($("bbbHistoryDate").value))}</p></div>
            <strong>PID: ${escapeHtml(form.pid)}</strong></div>
          ${bbbHistoryTable(rows.slice(offset, offset + 10), last ? rows : null, rows, { hide })}</section>`);
      }
    }
  }
  return pages;
}

$("bbbHistoryList").addEventListener("click", event => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("[data-bbb-print-driver]");
  if (!button) return;
  const formKey = Object.hasOwn(button.dataset, "bbbPrintForm") ? button.dataset.bbbPrintForm : null;
  bbbPrintLoadSheet(bbbHistoryPrintPages([button.dataset.bbbPrintDriver], formKey), "Load Log");
});
$("bbbHistoryPrintAll").addEventListener("click", () => {
  if (!bbbHistoryRows.length) {
    $("bbbHistoryStatus").textContent = "View the day's loads first, then print.";
    return;
  }
  bbbPrintLoadSheet(bbbHistoryPrintPages([...bbbHistoryGroups(bbbHistoryRows).keys()]), "Load Log");
});

// ---- Admin load edits ----
// Company admins (and the BBB owner) can correct a submitted load from Load History. The driver,
// date and load number stay fixed; everything the driver filled in can be changed.
let bbbHistoryEditRow = null;
let bbbHistoryEditPids = [];
let bbbHistoryEditSequence = 0;
const BBB_EDIT_FIELD_INPUTS = {
  weight_in: "bbbEditWeightIn", weight_out: "bbbEditWeightOut",
  pickup_location: "bbbEditPickupLocation", dropoff_location: "bbbEditDropoffLocation",
  pickup_time: "bbbEditPickupTime", dropoff_time: "bbbEditDropoffTime", cell: "bbbEditCell"
};
// Which of the load's own values belong to each optional field.
const BBB_EDIT_ROW_VALUES = {
  weight_in: row => row.weight_in_lbs, weight_out: row => row.weight_out_lbs,
  pickup_location: row => row.pickup_destination, dropoff_location: row => row.dropoff_destination,
  pickup_time: row => row.pickup_time, dropoff_time: row => row.dropoff_time, cell: row => row.cell
};

function bbbHistoryEditClose() {
  bbbHistoryEditSequence++;
  bbbHistoryEditRow = null;
  $("bbbHistoryEditForm").classList.add("hidden");
  $("bbbHistoryEditStatus").textContent = "";
}

// Shows the boxes the chosen PID's form asks for, plus any this load already has filled in,
// so nothing that was recorded disappears without the admin seeing it.
function bbbHistoryEditApplyFields() {
  const row = bbbHistoryEditRow;
  if (!row) return;
  const pid = bbbHistoryEditPids.find(item => item.pid === $("bbbEditPid").value);
  const formFields = pid ? bbbNormalizeJobSettings(pid.job_settings)[$("bbbEditJobType").value]?.fields || [] : [];
  document.querySelectorAll("#bbbHistoryEditForm [data-bbb-edit-field]").forEach(wrapper => {
    const key = wrapper.dataset.bbbEditField;
    const had = BBB_EDIT_ROW_VALUES[key](row);
    const input = $(BBB_EDIT_FIELD_INPUTS[key]);
    wrapper.classList.toggle("hidden", !formFields.includes(key) && (had === null || had === undefined || had === "") && input.value === "");
  });
}

function bbbEditSelectOptions(select, values, current, emptyLabel) {
  const list = [...values];
  if (current && !list.includes(current)) list.push(current);
  select.innerHTML = `<option value="">${escapeHtml(emptyLabel)}</option>` +
    list.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("");
  select.value = current || "";
}

async function bbbHistoryEditOpen(row) {
  const client = bbbLoadActiveClient();
  const companyId = $("bbbHistoryCompany").value;
  if (!client || !bbbLoadCanManage() || !companyId) return;
  const sequence = ++bbbHistoryEditSequence;
  bbbHistoryEditRow = row;
  $("bbbHistoryEditForm").reset();
  $("bbbHistoryEditTitle").textContent = `Edit Load ${row.load_number}`;
  $("bbbHistoryEditSummary").textContent =
    `${row.driver_name} · Truck ${row.truck_number || "not recorded"} · ${formatDisplayDate(row.load_date)}`;
  $("bbbHistoryEditSave").disabled = true;
  $("bbbHistoryEditStatus").textContent = "Loading PIDs and materials...";
  $("bbbHistoryEditForm").classList.remove("hidden");
  $("bbbHistoryEditForm").scrollIntoView({ behavior: "smooth", block: "start" });
  try {
    const [pids, materials, cells] = await Promise.all([
      bbbLoadFetchRows(client, "bbb_load_pids", BBB_PID_COLUMNS, { company_id: companyId }),
      bbbLoadFetchRows(client, "bbb_load_materials", "id,name", { company_id: companyId }),
      bbbLoadFetchRows(client, "bbb_load_cells", "id,cell", { company_id: companyId })
    ]);
    if (sequence !== bbbHistoryEditSequence || client !== bbbLoadActiveClient()) return;
    // Every PID is listed here, inactive ones too, since old loads may need fixing.
    bbbHistoryEditPids = pids.sort((a, b) => a.pid.localeCompare(b.pid, undefined, { numeric: true }));
    const pidValues = bbbHistoryEditPids.map(item => item.pid);
    bbbEditSelectOptions($("bbbEditPid"), pidValues, row.pid, "Choose PID");
    bbbEditSelectOptions($("bbbEditPickupLocation"), pidValues, row.pickup_destination, "None");
    bbbEditSelectOptions($("bbbEditDropoffLocation"), pidValues, row.dropoff_destination, "None");
    bbbEditSelectOptions($("bbbEditMaterial"), materials.map(item => item.name).sort((a, b) => a.localeCompare(b)),
      row.material, "Choose material");
    bbbEditSelectOptions($("bbbEditCell"), cells.map(item => item.cell).sort((a, b) => a.localeCompare(b)), row.cell, "None");
    $("bbbEditJobType").value = row.job_type || "haul";
    $("bbbEditPickupTime").value = bbbTime(row.pickup_time);
    $("bbbEditDropoffTime").value = bbbTime(row.dropoff_time);
    $("bbbEditWeightIn").value = row.weight_in_lbs ?? "";
    $("bbbEditWeightOut").value = row.weight_out_lbs ?? "";
    bbbHistoryEditApplyFields();
    $("bbbHistoryEditStatus").textContent = "";
    $("bbbHistoryEditSave").disabled = false;
  } catch (error) {
    if (sequence === bbbHistoryEditSequence) {
      $("bbbHistoryEditStatus").textContent = bbbLoadError(error, "load PIDs and materials");
    }
  }
}

$("bbbHistoryList").addEventListener("click", event => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("[data-bbb-edit-load]");
  if (!button || bbbLoadSaving) return;
  const row = bbbHistoryRows.find(item => item.id === button.dataset.bbbEditLoad);
  if (row) bbbHistoryEditOpen(row);
});
$("bbbHistoryEditCancel").addEventListener("click", bbbHistoryEditClose);
$("bbbEditJobType").addEventListener("change", bbbHistoryEditApplyFields);
$("bbbEditPid").addEventListener("change", bbbHistoryEditApplyFields);

$("bbbHistoryEditForm").addEventListener("submit", async event => {
  event.preventDefault();
  const client = bbbLoadActiveClient();
  const row = bbbHistoryEditRow;
  if (!client || !row || bbbLoadSaving || !bbbLoadCanManage()) return;
  // Hidden boxes are cleared; shown boxes save whatever is in them (blank = not recorded).
  const shown = key => !document.querySelector(`#bbbHistoryEditForm [data-bbb-edit-field="${key}"]`).classList.contains("hidden");
  const value = key => shown(key) && $(BBB_EDIT_FIELD_INPUTS[key]).value !== "" ? $(BBB_EDIT_FIELD_INPUTS[key]).value : null;
  const pounds = key => value(key) === null ? null : Number(value(key));
  const payload = {
    p_load_id: row.id, p_job_type: $("bbbEditJobType").value, p_pid: $("bbbEditPid").value,
    p_material: $("bbbEditMaterial").value.trim(), p_cell: value("cell"),
    p_pickup_time: value("pickup_time"), p_dropoff_time: value("dropoff_time"),
    p_weight_in: pounds("weight_in"), p_weight_out: pounds("weight_out"),
    p_pickup_pid: value("pickup_location"), p_dropoff_pid: value("dropoff_location")
  };
  if (!payload.p_job_type || !payload.p_pid || !payload.p_material) {
    $("bbbHistoryEditStatus").textContent = "Choose a job type, PID and material.";
    return;
  }
  if ([payload.p_weight_in, payload.p_weight_out].some(w => w !== null && (!Number.isInteger(w) || w < 0 || w > 200000))) {
    $("bbbHistoryEditStatus").textContent = "Enter weights in whole pounds, from 0 to 200,000.";
    return;
  }
  if (payload.p_weight_in !== null && payload.p_weight_out !== null && payload.p_weight_out > payload.p_weight_in) {
    $("bbbHistoryEditStatus").textContent = "Weight-Out can't be more than Weight-In. Check the scale weights.";
    return;
  }
  bbbLoadSaving = true;
  $("bbbHistoryEditSave").disabled = true;
  $("bbbHistoryEditStatus").textContent = "Saving changes...";
  try {
    const { error } = await client.rpc("bbb_load_admin_update_job", payload);
    if (error) throw error;
    bbbHistoryEditClose();
    $("bbbHistoryStatus").textContent = `Load ${row.load_number} for ${row.driver_name} updated.`;
    bbbLoadSaving = false;
    const message = $("bbbHistoryStatus").textContent;
    await bbbHistoryRefresh();
    $("bbbHistoryStatus").textContent = `${message} ${$("bbbHistoryStatus").textContent}`;
  } catch (error) {
    console.error("Could not save the load changes.", error);
    const known = ["Only a company admin", "archived", "from the PID list", "PID from the company list",
      "cannot be more than", "subscription is not active", "valid load details"].some(text => error.message?.includes(text));
    $("bbbHistoryEditStatus").textContent = error.code === "PGRST202"
      ? "Load editing needs setup. Apply supabase/bbb_load_edit_loads.sql in the Five Star project, then refresh."
      : known ? `${error.message}.` : bbbLoadError(error, "save the load changes");
  } finally {
    bbbLoadSaving = false;
    if (bbbHistoryEditRow) $("bbbHistoryEditSave").disabled = false;
  }
});
