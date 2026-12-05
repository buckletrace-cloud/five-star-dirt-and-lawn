// Load Log PIDs: job sites with contact details, the job types each one allows
// (Backfill, Excavation, Haul) and, per job type, which fields the Log Load form asks for.
const BBB_JOB_TYPES = [
  { key: "backfill", label: "Backfill" },
  { key: "excavation", label: "Excavation" },
  { key: "haul", label: "Haul" }
];
const BBB_PID_FIELDS = [
  { key: "weight_in", label: "Weight-In" },
  { key: "weight_out", label: "Weight-Out" },
  { key: "pickup_location", label: "Pick-up Location" },
  { key: "dropoff_location", label: "Drop-off Location" },
  { key: "pickup_time", label: "Pick-up Time" },
  { key: "dropoff_time", label: "Drop-off Time" },
  { key: "cell", label: "Cell" },
  // Not typed by drivers: drop-off minus pick-up, worked out from the two times.
  { key: "haul_time", label: "Haul Time" }
];
// Log Load boxes are every field except Haul Time, which is calculated.
const BBB_ENTRY_FIELD_KEYS = new Set(BBB_PID_FIELDS.map(field => field.key).filter(key => key !== "haul_time"));
// PID number → job settings for the company being looked at, so haul time only counts where the
// PID's form for that job type has Haul Time turned on.
let bbbHaulPidSettings = new Map();
function bbbSetHaulPids(rows) {
  bbbHaulPidSettings = new Map(rows.map(row => [row.pid, bbbNormalizeJobSettings(row.job_settings)]));
}
function bbbHaulOn(row) {
  return Boolean(bbbHaulPidSettings.get(row.pid)?.[row.job_type]?.fields.includes("haul_time"));
}
function bbbHaulAnyOn() {
  return [...bbbHaulPidSettings.values()].some(settings =>
    BBB_JOB_TYPES.some(({ key }) => settings[key].fields.includes("haul_time")));
}
const BBB_PID_COLUMNS = "id,pid,name,address,contact_person,contact_phone,notes,date_started,date_ended,active,job_status,job_settings";
// The PID list is grouped by status, in this order.
const BBB_PID_STATUSES = [
  { key: "not_set", label: "Not Set" },
  { key: "in_progress", label: "In Progress" },
  { key: "finished", label: "Finished" }
];
function bbbPidStatusLabel(key) {
  return BBB_PID_STATUSES.find(status => status.key === key)?.label || "Not Set";
}

let bbbLoadPidRows = [];
let bbbLoadPidTotals = new Map();
let bbbLoadPidEditingId = "";
let bbbLoadPidViewId = "";
let bbbLoadPidViewSaved = "";
let bbbLoadPidsSequence = 0;

function bbbJobLabel(key) {
  return BBB_JOB_TYPES.find(type => type.key === key)?.label || "";
}

// Fills in anything missing so older or partial settings still render safely.
function bbbNormalizeJobSettings(settings) {
  const known = new Set(BBB_PID_FIELDS.map(field => field.key));
  return Object.fromEntries(BBB_JOB_TYPES.map(({ key }) => {
    const entry = settings && typeof settings === "object" ? settings[key] : null;
    const fields = Array.isArray(entry?.fields) ? entry.fields.filter(field => known.has(field)) : [];
    return [key, { allowed: entry?.allowed === true, fields: BBB_PID_FIELDS.map(f => f.key).filter(f => fields.includes(f)) }];
  }));
}

function bbbPidLabel(row) {
  return row.name ? `${row.pid} — ${row.name}` : row.pid;
}

// Weights are entered and stored as whole pounds; 2,000 lbs = 1 ton.
function bbbFormatLbs(value) {
  const number = Number(value);
  if (value === null || value === undefined || value === "" || !Number.isFinite(number)) return "";
  return `${Math.round(number).toLocaleString()} lbs`;
}

// Haul time = drop-off time − pick-up time; a drop-off earlier than the pick-up is the next day.
function bbbHaulMinutes(row) {
  if (!bbbHaulOn(row)) return null;
  if (!row?.pickup_time || !row?.dropoff_time) return null;
  const minutes = text => { const [h, m] = String(text).split(":").map(Number); return h * 60 + m; };
  const diff = minutes(row.dropoff_time) - minutes(row.pickup_time);
  return diff < 0 ? diff + 1440 : diff;
}

// Minutes first, then the same time in hours and minutes: "85 min (1 hr 25 min)".
function bbbFormatDuration(minutes) {
  if (minutes === null || minutes === undefined || !Number.isFinite(Number(minutes))) return "";
  const total = Math.round(Number(minutes));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return hours ? `${total.toLocaleString()} min (${hours} hr${rest ? ` ${rest} min` : ""})` : `${total} min`;
}

function bbbFormatWeight(value) {
  const pounds = bbbFormatLbs(value);
  if (!pounds) return "";
  const tons = (Number(value) / 2000).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${pounds} (${tons} tons)`;
}

function bbbPidSettingsDirty() {
  return Boolean(bbbLoadPidViewId) && !$("bbbLoadPidView").classList.contains("hidden") &&
    JSON.stringify(bbbReadPidSettings($("bbbLoadPidJobSettings"))) !== bbbLoadPidViewSaved;
}

function closeBbbPidView() {
  bbbLoadPidViewId = "";
  bbbLoadPidViewSaved = "";
  $("bbbLoadPidView").classList.add("hidden");
  $("bbbLoadPidJobSettings").replaceChildren();
  $("bbbLoadPidViewDetails").replaceChildren();
  $("bbbLoadPidViewStatus").textContent = "";
  $("bbbPidHistory").replaceChildren();
  $("bbbPidHistory").classList.add("hidden");
  $("bbbPidReportPreview").replaceChildren();
  $("bbbPidReportPreview").classList.add("hidden");
  $("bbbPidReportStatus").textContent = "";
  bbbPidSetRange("all");
}

function closeBbbPidForm() {
  bbbLoadPidEditingId = "";
  $("bbbLoadPidForm").reset();
  $("bbbLoadPidFormJobs").replaceChildren();
  $("bbbLoadPidForm").classList.add("hidden");
  $("bbbLoadPidFormStatus").textContent = "";
}

function clearBbbLoadPids() {
  bbbLoadPidsSequence++;
  bbbLoadPidRows = [];
  bbbLoadPidTotals = new Map();
  closeBbbPidForm();
  closeBbbPidView();
  $("bbbLoadPidsList").replaceChildren();
  $("bbbLoadPidsStatus").textContent = "";
}

function bbbRenderPidList() {
  const date = value => value ? formatDisplayDate(value) : "";
  const table = rows => `<div class="lawn-table-wrap"><table class="bbb-pid-table">
    <thead><tr><th>PID</th><th>Name &amp; address</th><th>Contact</th><th>Dates</th><th>Job types</th><th>Weight moved / haul time</th><th><span class="sr-only">Actions</span></th></tr></thead>
    <tbody>${rows.map(row => {
      const settings = bbbNormalizeJobSettings(row.job_settings);
      const jobs = BBB_JOB_TYPES.filter(type => settings[type.key].allowed).map(type => type.label).join(", ") || "None";
      const total = bbbLoadPidTotals.get(row.pid);
      const dates = row.date_started || row.date_ended ? `${date(row.date_started) || "?"} – ${date(row.date_ended) || "now"}` : "—";
      const phone = row.contact_phone
        ? `<a href="tel:${escapeHtml(row.contact_phone.replace(/[^\d+]/g, ""))}">${escapeHtml(row.contact_phone)}</a>` : "";
      return `<tr class="${row.active === false ? "is-inactive" : ""}">
        <td data-label="PID"><div><strong>${escapeHtml(row.pid)}</strong>${row.active === false ? '<span class="bbb-inactive-tag">Inactive</span>' : ""}</div></td>
        <td data-label="Name"><div><span class="bbb-pid-name">${escapeHtml(row.name || "—")}</span>${row.address ? `<span class="bbb-pid-sub">${escapeHtml(row.address)}</span>` : ""}</div></td>
        <td data-label="Contact"><div>${row.contact_person || phone ? `<span class="bbb-pid-line">${escapeHtml(row.contact_person || "")}</span>${phone ? `<span class="bbb-pid-sub">${phone}</span>` : ""}` : "—"}</div></td>
        <td data-label="Dates">${escapeHtml(dates)}</td>
        <td data-label="Job types">${escapeHtml(jobs)}</td>
        <td data-label="Weight moved"><div><span class="bbb-pid-line">${escapeHtml(bbbFormatWeight(total?.weight_moved_lbs || 0))}</span>${
          Number(total?.timed_loads) ? `<span class="bbb-pid-sub">Haul time ${escapeHtml(bbbFormatDuration(total.haul_minutes))}</span>` : ""}</div></td>
        <td class="bbb-pid-actions"><span class="crew-edit-actions">
          <button class="button button-secondary" type="button" data-bbb-pid-view="${escapeHtml(row.id)}">View</button>
          <button class="button button-secondary" type="button" data-bbb-pid-edit="${escapeHtml(row.id)}">Edit</button>
          <button class="button button-secondary" type="button" data-bbb-pid-delete="${escapeHtml(row.id)}">Delete</button>
        </span></td></tr>`;
    }).join("")}</tbody></table></div>`;
  const groups = BBB_PID_STATUSES.map(status => ({ ...status,
    rows: bbbLoadPidRows.filter(row => (BBB_PID_STATUSES.some(s => s.key === row.job_status) ? row.job_status : "not_set") === status.key) }));
  $("bbbLoadPidsList").innerHTML = bbbLoadPidRows.length ? groups.map(group => `
    <section class="bbb-pid-group bbb-pid-group-${group.key}">
      <h4>${escapeHtml(group.label)} <span class="bbb-pid-group-count">${group.rows.length}</span></h4>
      ${group.rows.length ? table(group.rows) : '<p class="helper">None.</p>'}
    </section>`).join("") : '<p class="helper">No PIDs added yet.</p>';
}

async function refreshBbbLoadPids() {
  const client = bbbLoadActiveClient();
  if (!client || !bbbLoadCanManage() || !bbbLoadCompanyId) return;
  const companyId = bbbLoadCompanyId;
  const sequence = ++bbbLoadPidsSequence;
  const current = () => bbbLoadActiveClient() === client && bbbLoadCompanyId === companyId && sequence === bbbLoadPidsSequence;
  $("bbbLoadAddPid").disabled = true;
  $("bbbLoadPidsStatus").textContent = "Loading PIDs...";
  try {
    const rows = await bbbLoadResourceRows(client, "bbb_load_pids", BBB_PID_COLUMNS, companyId);
    // Totals are a bonus: the list still works if they can't be loaded.
    const totals = new Map();
    const { data: totalRows, error: totalsError } = await client.rpc("bbb_load_pid_totals", { p_company_id: companyId });
    if (totalsError) console.error("Could not load PID weight totals.", totalsError);
    for (const row of totalRows || []) totals.set(row.pid, row);
    if (!current()) return;
    bbbLoadPidRows = rows.sort((a, b) => a.pid.localeCompare(b.pid, undefined, { numeric: true }));
    bbbSetHaulPids(rows);
    bbbLoadPidTotals = totals;
    bbbRenderPidList();
    $("bbbLoadPidsStatus").textContent = `${rows.length} PID${rows.length === 1 ? "" : "s"}.`;
    if (bbbLoadPidViewId) {
      const viewed = rows.find(row => row.id === bbbLoadPidViewId);
      if (viewed) bbbRenderPidViewDetails(viewed); else closeBbbPidView();
    }
  } catch (error) {
    if (current()) {
      bbbLoadPidRows = [];
      $("bbbLoadPidsList").replaceChildren();
      $("bbbLoadPidsStatus").textContent = bbbLoadError(error, "load PIDs");
    } else console.error("Could not load PIDs.", error);
  } finally {
    if (current()) $("bbbLoadAddPid").disabled = false;
  }
}

function openBbbPidForm(row) {
  if (!canLeaveBbbLoadForm()) return;
  bbbLoadPidEditingId = row?.id || "";
  $("bbbLoadPidForm").reset();
  $("bbbLoadPidFormTitle").textContent = row ? `Edit PID ${row.pid}` : "Add PID";
  $("bbbLoadPidValue").value = row?.pid || "";
  $("bbbLoadPidName").value = row?.name || "";
  $("bbbLoadPidAddress").value = row?.address || "";
  $("bbbLoadPidContact").value = row?.contact_person || "";
  $("bbbLoadPidPhone").value = row?.contact_phone || "";
  $("bbbLoadPidNotes").value = row?.notes || "";
  $("bbbLoadPidStarted").value = row?.date_started || "";
  $("bbbLoadPidEnded").value = row?.date_ended || "";
  $("bbbLoadPidActive").checked = row ? row.active !== false : true;
  $("bbbLoadPidStatus").value = row?.job_status || "not_set";
  // Job types and form fields can be changed here as well as under View.
  bbbRenderPidJobBoxes($("bbbLoadPidFormJobs"), row?.job_settings);
  $("bbbLoadPidFormStatus").textContent = "";
  $("bbbLoadPidForm").classList.remove("hidden");
  $("bbbLoadPidValue").focus();
}

function bbbPidHaulOn(row) {
  const settings = bbbNormalizeJobSettings(row.job_settings);
  return BBB_JOB_TYPES.some(({ key }) => settings[key].fields.includes("haul_time"));
}

function bbbRenderPidViewDetails(row) {
  // The report's Haul time choice only shows for PIDs that track haul time.
  document.querySelector('[data-bbb-report-option="haul"]')?.closest("label")?.classList.toggle("hidden", !bbbPidHaulOn(row));
  const total = bbbLoadPidTotals.get(row.pid);
  $("bbbLoadPidViewTitle").textContent = `PID ${bbbPidLabel(row)}`;
  $("bbbLoadPidViewDetails").innerHTML = [
    ["Address", row.address], ["Contact person", row.contact_person], ["Contact phone", row.contact_phone],
    ["Status", bbbPidStatusLabel(row.job_status)],
    ["Drivers", row.active === false ? "Inactive (hidden from drivers)" : "Active"],
    ["Date started", row.date_started ? formatDisplayDate(row.date_started) : ""],
    ["Date ended", row.date_ended ? formatDisplayDate(row.date_ended) : ""],
    ["Notes for drivers", row.notes],
    ["Loads logged", total ? String(total.loads) : "0"],
    ["Weight moved (all drivers)", bbbFormatWeight(total?.weight_moved_lbs || 0)],
    ...(bbbPidHaulOn(row) ? [["Haul time (all drivers)", Number(total?.timed_loads)
      ? `${bbbFormatDuration(total.haul_minutes)} over ${total.timed_loads} timed load${Number(total.timed_loads) === 1 ? "" : "s"}` : "No timed loads yet"]] : [])
  ].map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value || "Not provided")}</dd></div>`).join("");
}

// The Backfill / Excavation / Haul checkboxes appear in both the PID View and the Add/Edit PID
// form, so every helper works inside the container it's given.
function bbbReadPidSettings(container) {
  return Object.fromEntries(BBB_JOB_TYPES.map(({ key }) => [key, {
    allowed: Boolean(container.querySelector(`[data-pid-job-allowed="${key}"]`)?.checked),
    fields: BBB_PID_FIELDS.map(field => field.key).filter(field =>
      container.querySelector(`[data-pid-job-field="${key}"][value="${field}"]`)?.checked)
  }]));
}

function bbbSyncPidJobBoxes(container, changed = null) {
  // Haul time is worked out from the two times: turning it on turns them on, and turning off
  // either time turns haul time off.
  const changedBox = changed?.closest?.("[data-pid-job]");
  if (changedBox && changed.matches("[data-pid-job-field]")) {
    if (changed.value === "haul_time" && changed.checked) {
      changedBox.querySelector('[value="pickup_time"]').checked = true;
      changedBox.querySelector('[value="dropoff_time"]').checked = true;
    } else if (["pickup_time", "dropoff_time"].includes(changed.value) && !changed.checked) {
      changedBox.querySelector('[value="haul_time"]').checked = false;
    }
  }
  for (const { key } of BBB_JOB_TYPES) {
    const allowed = Boolean(container.querySelector(`[data-pid-job-allowed="${key}"]`)?.checked);
    const box = container.querySelector(`[data-pid-job="${key}"]`);
    if (!box) continue;
    box.classList.toggle("is-off", !allowed);
    box.querySelectorAll("[data-pid-job-field]").forEach(input => { input.disabled = !allowed; });
    const weightIn = box.querySelector('[value="weight_in"]').checked;
    const weightOut = box.querySelector('[value="weight_out"]').checked;
    box.querySelector(".bbb-pid-job-note").textContent = allowed && weightIn !== weightOut
      ? "Check both Weight-In and Weight-Out to count weight moved for this PID." : "";
  }
}

function openBbbPidView(row) {
  if (!canLeaveBbbLoadForm()) return;
  bbbLoadPidViewId = row.id;
  bbbRenderPidViewDetails(row);
  bbbRenderPidJobBoxes($("bbbLoadPidJobSettings"), row.job_settings);
  bbbLoadPidViewSaved = JSON.stringify(bbbReadPidSettings($("bbbLoadPidJobSettings")));
  $("bbbLoadPidViewStatus").textContent = "";
  $("bbbLoadPidView").classList.remove("hidden");
  $("bbbLoadPidView").scrollIntoView({ behavior: "smooth", block: "start" });
}

function bbbRenderPidJobBoxes(container, jobSettings) {
  const settings = bbbNormalizeJobSettings(jobSettings);
  container.innerHTML = BBB_JOB_TYPES.map(({ key, label }) => `
    <fieldset class="bbb-pid-job bbb-job-${key}" data-pid-job="${key}">
      <legend><label class="check-row"><input type="checkbox" data-pid-job-allowed="${key}"${settings[key].allowed ? " checked" : ""}>
        <span>${escapeHtml(label)}</span></label></legend>
      <div class="bbb-pid-job-fields">${BBB_PID_FIELDS.map(field => `
        <label class="check-row"><input type="checkbox" data-pid-job-field="${key}" value="${field.key}"${settings[key].fields.includes(field.key) ? " checked" : ""}>
          <span>${escapeHtml(field.label)}</span></label>`).join("")}</div>
      <p class="helper bbb-pid-job-note" aria-live="polite"></p>
    </fieldset>`).join("");
  bbbSyncPidJobBoxes(container);
}

$("bbbLoadPidJobSettings").addEventListener("change", event => bbbSyncPidJobBoxes($("bbbLoadPidJobSettings"), event.target));
$("bbbLoadPidFormJobs").addEventListener("change", event => bbbSyncPidJobBoxes($("bbbLoadPidFormJobs"), event.target));
$("bbbLoadAddPid").addEventListener("click", () => openBbbPidForm(null));
$("bbbLoadCancelPid").addEventListener("click", () => {
  closeBbbPidForm();
  $("bbbLoadAddPid").focus();
});
$("bbbLoadPidViewClose").addEventListener("click", () => {
  if (bbbPidSettingsDirty() && !window.confirm("Discard the unsaved PID form settings?")) return;
  closeBbbPidView();
});
$("bbbLoadEditViewedPid").addEventListener("click", () => {
  const row = bbbLoadPidRows.find(entry => entry.id === bbbLoadPidViewId);
  if (row) openBbbPidForm(row);
});

$("bbbLoadPidsList").addEventListener("click", async event => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("[data-bbb-pid-view], [data-bbb-pid-edit], [data-bbb-pid-delete]");
  if (!button) return;
  const id = button.dataset.bbbPidView || button.dataset.bbbPidEdit || button.dataset.bbbPidDelete;
  const row = bbbLoadPidRows.find(entry => entry.id === id);
  if (!row) return;
  if (button.dataset.bbbPidView) return openBbbPidView(row);
  if (button.dataset.bbbPidEdit) return openBbbPidForm(row);
  const client = bbbLoadActiveClient();
  if (bbbLoadSaving || !client || !bbbLoadCanManage()) return;
  if (!window.confirm(`Delete PID "${bbbPidLabel(row)}"? Loads already recorded keep their saved details.`)) return;
  bbbLoadSaving = true;
  $("bbbLoadPidsStatus").textContent = "Deleting...";
  try {
    const { data, error } = await client.from("bbb_load_pids").delete()
      .eq("id", row.id).eq("company_id", bbbLoadCompanyId).select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("The PID was not deleted.");
    if (bbbLoadPidViewId === row.id) closeBbbPidView();
    if (bbbLoadPidEditingId === row.id) closeBbbPidForm();
  } catch (error) {
    $("bbbLoadPidsStatus").textContent = bbbLoadError(error, "delete the PID");
    return;
  } finally {
    bbbLoadSaving = false;
  }
  await refreshBbbLoadPids();
});

$("bbbLoadPidForm").addEventListener("submit", async event => {
  event.preventDefault();
  const client = bbbLoadActiveClient();
  if (bbbLoadSaving || !client || !bbbLoadCanManage() || !bbbLoadCompanyId) return;
  const details = {
    pid: $("bbbLoadPidValue").value.trim(),
    name: $("bbbLoadPidName").value.trim(),
    address: $("bbbLoadPidAddress").value.trim(),
    contact_person: $("bbbLoadPidContact").value.trim(),
    contact_phone: $("bbbLoadPidPhone").value.trim(),
    notes: $("bbbLoadPidNotes").value.trim(),
    date_started: $("bbbLoadPidStarted").value || null,
    date_ended: $("bbbLoadPidEnded").value || null,
    active: $("bbbLoadPidActive").checked,
    job_status: $("bbbLoadPidStatus").value,
    job_settings: bbbReadPidSettings($("bbbLoadPidFormJobs"))
  };
  if (!details.pid || !details.name) {
    $("bbbLoadPidFormStatus").textContent = "Enter a PID and a PID name.";
    return;
  }
  if (details.date_started && details.date_ended && details.date_ended < details.date_started) {
    $("bbbLoadPidFormStatus").textContent = "Date ended can't be before date started.";
    return;
  }
  if (!BBB_JOB_TYPES.some(type => details.job_settings[type.key].allowed) &&
      !window.confirm("No job types are checked, so drivers won't be able to log loads at this PID. Save anyway?")) return;
  bbbLoadSaving = true;
  $("bbbLoadSavePid").disabled = true;
  $("bbbLoadPidFormStatus").textContent = "Saving...";
  let savedId = "";
  try {
    const query = bbbLoadPidEditingId
      ? client.from("bbb_load_pids").update(details).eq("id", bbbLoadPidEditingId).eq("company_id", bbbLoadCompanyId)
      : client.from("bbb_load_pids").insert({ company_id: bbbLoadCompanyId, ...details });
    const { data, error } = await query.select("id").maybeSingle();
    if (error) {
      if (error.code === "23505") throw new Error("This PID has already been added for the company.");
      throw error;
    }
    if (!data) throw new Error("The PID was not saved.");
    savedId = data.id;
  } catch (error) {
    $("bbbLoadPidFormStatus").textContent = error.message?.includes("already been added")
      ? error.message : bbbLoadError(error, "save the PID");
    return;
  } finally {
    bbbLoadSaving = false;
    $("bbbLoadSavePid").disabled = false;
  }
  const isNew = !bbbLoadPidEditingId;
  closeBbbPidForm();
  await refreshBbbLoadPids();
  // Show the saved PID (with its new job types and fields) in the View panel.
  const saved = bbbLoadPidRows.find(row => row.id === savedId);
  if (saved && (isNew || bbbLoadPidViewId === saved.id)) {
    openBbbPidView(saved);
    $("bbbLoadPidViewStatus").textContent = isNew ? "PID added." : "PID saved.";
  }
});

$("bbbLoadPidView").addEventListener("submit", async event => {
  event.preventDefault();
  const client = bbbLoadActiveClient();
  if (bbbLoadSaving || !client || !bbbLoadCanManage() || !bbbLoadPidViewId) return;
  const settings = bbbReadPidSettings($("bbbLoadPidJobSettings"));
  if (!BBB_JOB_TYPES.some(type => settings[type.key].allowed) &&
      !window.confirm("No job types are checked, so drivers won't be able to log loads at this PID. Save anyway?")) return;
  bbbLoadSaving = true;
  $("bbbLoadSavePidSettings").disabled = true;
  $("bbbLoadPidViewStatus").textContent = "Saving...";
  try {
    const { data, error } = await client.from("bbb_load_pids").update({ job_settings: settings })
      .eq("id", bbbLoadPidViewId).eq("company_id", bbbLoadCompanyId).select(BBB_PID_COLUMNS).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("The settings were not saved.");
    bbbLoadPidRows = bbbLoadPidRows.map(row => row.id === data.id ? data : row);
    bbbSetHaulPids(bbbLoadPidRows);
    bbbRenderPidViewDetails(data);
    bbbLoadPidViewSaved = JSON.stringify(bbbReadPidSettings($("bbbLoadPidJobSettings")));
    bbbRenderPidList();
    $("bbbLoadPidViewStatus").textContent = "Form settings saved.";
  } catch (error) {
    $("bbbLoadPidViewStatus").textContent = bbbLoadError(error, "save the form settings");
  } finally {
    bbbLoadSaving = false;
    $("bbbLoadSavePidSettings").disabled = false;
  }
});

/* ---------- PID report (print / PDF) ---------- */
// Weight moved and load counts for one PID across all drivers. PID notes are left off on purpose.

async function bbbPidReportRows(client, companyId, pid, from, to) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    let query = client.from("bbb_load_records")
      .select("id,crew_id,driver_name,truck_number,pid,load_date,load_number,job_type,pickup_destination,dropoff_destination," +
        "pickup_time,dropoff_time,material,cell,weight_in_lbs,weight_out_lbs,weight_moved_lbs")
      .eq("company_id", companyId).eq("pid", pid);
    if (from) query = query.gte("load_date", from);
    if (to) query = query.lte("load_date", to);
    const { data, error } = await query.order("load_date").order("id").range(offset, offset + 499);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("Records were not returned.");
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

// Adds up loads and weights by any grouping (material, job type, driver, day).
function bbbPidReportGroups(rows, keyOf, labelOf = key => key) {
  const groups = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (!groups.has(key)) groups.set(key, { label: labelOf(key, row), first: row, loads: 0, weighed: 0, weightIn: 0, weightOut: 0, moved: 0, timed: 0, haul: 0 });
    const group = groups.get(key);
    group.loads++;
    const haul = bbbHaulMinutes(row);
    if (haul !== null) { group.timed++; group.haul += haul; }
    if (row.weight_moved_lbs !== null && row.weight_moved_lbs !== undefined) {
      group.weighed++;
      group.weightIn += Number(row.weight_in_lbs) || 0;
      group.weightOut += Number(row.weight_out_lbs) || 0;
      group.moved += Number(row.weight_moved_lbs) || 0;
    }
  }
  return [...groups.values()];
}

function bbbPidReportTable(title, firstColumn, groups, options) {
  if (!groups.length) return "";
  // Only the columns picked under "What to print".
  const columns = [
    ["Loads", group => String(group.loads), true],
    ["Weight-In", group => group.weighed ? bbbFormatLbs(group.weightIn) : "—", options.weightIn],
    ["Weight-Out", group => group.weighed ? bbbFormatLbs(group.weightOut) : "—", options.weightOut],
    ["Haul time", group => group.timed ? bbbFormatDuration(group.haul) : "—", options.haul],
    ["Weight moved", group => group.weighed ? bbbFormatWeight(group.moved) : "—", options.moved]
  ].filter(column => column[2]);
  return `<section class="bbb-pid-report-section"><h3>${escapeHtml(title)}</h3>
    <table class="bbb-pid-report-table"><thead><tr><th>${escapeHtml(firstColumn)}</th>${columns.map(([label]) => `<th>${escapeHtml(label)}</th>`).join("")}</tr></thead>
    <tbody>${groups.map(group => `<tr><td>${escapeHtml(group.label)}</td>${columns.map(([, value]) =>
      `<td>${escapeHtml(value(group))}</td>`).join("")}</tr>`).join("")}</tbody></table></section>`;
}

const BBB_REPORT_OPTION_DEFAULTS = { weightIn: true, weightOut: true, moved: true, haul: false, byMaterial: true, byJobType: true };

function bbbPidReportHtml({ company, row, rows, from, to, options = BBB_REPORT_OPTION_DEFAULTS }) {
  const settings = bbbNormalizeJobSettings(row.job_settings);
  const allowed = BBB_JOB_TYPES.filter(type => settings[type.key].allowed).map(type => type.label).join(", ") || "None";
  const [total] = bbbPidReportGroups(rows, () => "all");
  const range = from || to ? `${from ? formatDisplayDate(from) : "First load"} – ${to ? formatDisplayDate(to) : "Today"}` : "All loads";
  const byLabel = (a, b) => String(a.label).localeCompare(String(b.label), undefined, { numeric: true });
  const materials = bbbPidReportGroups(rows, entry => entry.material || "Not recorded").sort(byLabel);
  const jobs = bbbPidReportGroups(rows, entry => entry.job_type || "", key => bbbJobLabel(key) || "Not recorded")
    .sort((a, b) => b.loads - a.loads);
  const info = [["Status", bbbPidStatusLabel(row.job_status)], ["PID name", row.name], ["Address", row.address], ["Contact", row.contact_person], ["Phone", row.contact_phone],
    ["Date started", row.date_started ? formatDisplayDate(row.date_started) : ""],
    ["Date ended", row.date_ended ? formatDisplayDate(row.date_ended) : ""],
    ["Job types", allowed], ["Report covers", range]];
  const tiles = [["Loads", String(rows.length)],
    ...(options.weightIn ? [["Weight-In", total?.weighed ? bbbFormatLbs(total.weightIn) : "—"]] : []),
    ...(options.weightOut ? [["Weight-Out", total?.weighed ? bbbFormatLbs(total.weightOut) : "—"]] : []),
    ...(options.haul ? [["Haul time", total?.timed ? bbbFormatDuration(total.haul) : "—"]] : []),
    ...(options.moved ? [["Weight moved", total?.weighed ? bbbFormatWeight(total.moved) : "—"]] : [])];
  return `<article class="bbb-pid-report">
    <header class="bbb-pid-report-head"><div><h1>${escapeHtml(company)}</h1><p>PID Report</p></div>
      <div class="bbb-pid-report-pid">PID: ${escapeHtml(row.pid)}</div></header>
    <dl class="bbb-pid-report-info">${info.map(([label, value]) =>
      `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value || "—")}</dd></div>`).join("")}</dl>
    <div class="bbb-pid-report-tiles" style="--tiles: ${tiles.length}">${tiles.map(([label, value]) =>
      `<div><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join("")}</div>
    ${rows.length ? "" : '<p class="bbb-pid-report-empty">No loads were logged at this PID for these dates.</p>'}
    ${options.byMaterial ? bbbPidReportTable("Loads by material", "Material", materials, options) : ""}
    ${options.byJobType ? bbbPidReportTable("Loads by job type", "Job type", jobs, options) : ""}
    <footer class="bbb-pid-report-foot">Printed ${escapeHtml(formatDisplayDate(todayLocal()))}${options.moved ? " · Weight moved = Weight-In − Weight-Out · 2,000 lbs = 1 ton" : ""}${options.haul ? " · Haul time = drop-off − pick-up (loads with both times)" : ""}</footer>
  </article>`;
}

// On-screen load history for one PID (all drivers). Not part of the printed report.
$("bbbPidHistoryView").addEventListener("click", async () => {
  const client = bbbLoadActiveClient();
  const row = bbbLoadPidRows.find(entry => entry.id === bbbLoadPidViewId);
  if (!client || !row || !bbbLoadCanManage()) return;
  const from = $("bbbPidReportFrom").value;
  const to = $("bbbPidReportTo").value;
  if (from && to && from > to) {
    $("bbbPidReportStatus").textContent = "The From date must be on or before the To date.";
    return;
  }
  $("bbbPidHistoryView").disabled = true;
  $("bbbPidReportStatus").textContent = "Loading loads...";
  try {
    const rows = await bbbPidReportRows(client, bbbLoadCompanyId, row.pid, from, to);
    rows.sort((a, b) => b.load_date.localeCompare(a.load_date) || a.driver_name.localeCompare(b.driver_name) || a.load_number - b.load_number);
    $("bbbPidHistory").innerHTML = rows.length
      ? `<p class="helper">${rows.length} load${rows.length === 1 ? "" : "s"} at PID ${escapeHtml(row.pid)}, newest first.</p>${bbbHistoryTable(rows, rows, rows, { showType: true })}`
      : '<p class="helper">No loads at this PID for these dates.</p>';
    $("bbbPidHistory").classList.remove("hidden");
    $("bbbPidReportPreview").classList.add("hidden");
    $("bbbPidReportStatus").textContent = "";
    $("bbbPidHistory").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    console.error("Could not load the PID's history.", error);
    $("bbbPidReportStatus").textContent = bbbLoadError(error, "load this PID's history");
  } finally {
    $("bbbPidHistoryView").disabled = false;
  }
});

// Quick date ranges for the PID report and history.
function bbbPidSetRange(range) {
  const today = new Date();
  const local = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  let from = "", to = "";
  if (range === "month") { from = local(new Date(today.getFullYear(), today.getMonth(), 1)); to = local(today); }
  if (range === "last-month") {
    from = local(new Date(today.getFullYear(), today.getMonth() - 1, 1));
    to = local(new Date(today.getFullYear(), today.getMonth(), 0));
  }
  if (range === "year") { from = local(new Date(today.getFullYear(), 0, 1)); to = local(today); }
  $("bbbPidReportFrom").value = from;
  $("bbbPidReportTo").value = to;
  document.querySelectorAll("[data-bbb-pid-range]").forEach(button =>
    button.classList.toggle("is-selected", button.dataset.bbbPidRange === range));
}
document.querySelectorAll("[data-bbb-pid-range]").forEach(button => button.addEventListener("click", () => {
  bbbPidSetRange(button.dataset.bbbPidRange);
  $("bbbPidReportPreview").classList.add("hidden");
  $("bbbPidHistory").classList.add("hidden");
}));
for (const id of ["bbbPidReportFrom", "bbbPidReportTo"]) $(id).addEventListener("change", () =>
  document.querySelectorAll("[data-bbb-pid-range]").forEach(button => button.classList.remove("is-selected")));

// "What to print" choices, remembered on this device.
const BBB_REPORT_OPTIONS_KEY = "bbb-load-pid-report-options";
function bbbReportOptions() {
  // Hidden choices (Haul time on a PID that doesn't track it) are left off.
  return Object.fromEntries([...document.querySelectorAll("[data-bbb-report-option]")]
    .map(input => [input.dataset.bbbReportOption, input.checked && !input.closest("label")?.classList.contains("hidden")]));
}
(() => {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(BBB_REPORT_OPTIONS_KEY) || "null"); } catch { /* storage unavailable */ }
  document.querySelectorAll("[data-bbb-report-option]").forEach(input => {
    if (saved && typeof saved[input.dataset.bbbReportOption] === "boolean") input.checked = saved[input.dataset.bbbReportOption];
    input.addEventListener("change", () => {
      try { localStorage.setItem(BBB_REPORT_OPTIONS_KEY, JSON.stringify(bbbReportOptions())); } catch { /* storage unavailable */ }
      // Keep an open preview in step with the choices.
      if (!$("bbbPidReportPreview").classList.contains("hidden")) $("bbbPidReportView").click();
    });
  });
})();

// Builds the report for the chosen dates; used for both View Numbers and Print.
async function bbbBuildPidReport(button) {
  const client = bbbLoadActiveClient();
  const row = bbbLoadPidRows.find(entry => entry.id === bbbLoadPidViewId);
  if (!client || !row || !bbbLoadCanManage()) return null;
  const from = $("bbbPidReportFrom").value;
  const to = $("bbbPidReportTo").value;
  if (from && to && from > to) {
    $("bbbPidReportStatus").textContent = "The From date must be on or before the To date.";
    return null;
  }
  button.disabled = true;
  $("bbbPidReportStatus").textContent = "Adding up loads...";
  try {
    const rows = await bbbPidReportRows(client, bbbLoadCompanyId, row.pid, from, to);
    const company = $("bbbLoadCompanyViewTitle").textContent.trim() || "Load Log";
    $("bbbPidReportStatus").textContent = "";
    return { row, html: bbbPidReportHtml({ company, row, rows, from, to, options: bbbReportOptions() }) };
  } catch (error) {
    console.error("Could not build the PID report.", error);
    $("bbbPidReportStatus").textContent = bbbLoadError(error, "build the PID report");
    return null;
  } finally {
    button.disabled = false;
  }
}

$("bbbPidReportView").addEventListener("click", async () => {
  const report = await bbbBuildPidReport($("bbbPidReportView"));
  if (!report) return;
  $("bbbPidReportPreview").innerHTML = report.html;
  $("bbbPidReportPreview").classList.remove("hidden");
  $("bbbPidHistory").classList.add("hidden");
  $("bbbPidReportPreview").scrollIntoView({ behavior: "smooth", block: "start" });
});

let bbbPidReportPreviousTitle = "";
$("bbbPidReportPrint").addEventListener("click", async () => {
  const report = await bbbBuildPidReport($("bbbPidReportPrint"));
  if (!report) return;
  $("bbbPidReportSheet").innerHTML = report.html;
  document.body.classList.add("printing-bbb-pid-report");
  bbbPidReportPreviousTitle = document.title;
  document.title = `PID ${report.row.pid} Report`;
  window.print();
});
window.addEventListener("afterprint", () => {
  if (!document.body.classList.contains("printing-bbb-pid-report")) return;
  document.body.classList.remove("printing-bbb-pid-report");
  $("bbbPidReportSheet").replaceChildren();
  if (bbbPidReportPreviousTitle) document.title = bbbPidReportPreviousTitle;
  bbbPidReportPreviousTitle = "";
});
