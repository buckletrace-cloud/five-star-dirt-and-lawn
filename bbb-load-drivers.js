// Load Log → Drivers (admins and the BBB owner): loads, weight moved and haul time per driver.
// Haul time for a load = drop-off time − pick-up time (only loads with both times count, on PID forms
// that have Haul Time turned on).
let bbbDriversSequence = 0;
let bbbDriversRows = new Map();
// What the Driver History screen is showing, for printing: drivers with loads (and their totals),
// every load in the range, and which company/dates they came from.
let bbbDriversShown = { key: "", people: [], records: [] };

function bbbLocalDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function bbbDriversSetRange(range) {
  const today = new Date();
  let from = "";
  if (range === "today") from = bbbLocalDate(today);
  if (range === "week") {
    const monday = new Date(today);
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    from = bbbLocalDate(monday);
  }
  if (range === "month") from = bbbLocalDate(new Date(today.getFullYear(), today.getMonth(), 1));
  $("bbbDriversFrom").value = from;
  $("bbbDriversTo").value = range === "all" ? "" : bbbLocalDate(today);
  document.querySelectorAll("[data-bbb-driver-range]").forEach(button =>
    button.classList.toggle("is-selected", button.dataset.bbbDriverRange === range));
}

async function bbbDriversOpen() {
  const client = bbbLoadActiveClient();
  if (!client || !bbbLoadCanManage() || !canLeaveBbbLoadForm()) return;
  bbbDriversSequence++;
  $("bbbDriversList").replaceChildren();
  bbbDriversSetRange("week");
  $("bbbDriversStatus").textContent = "Loading companies...";
  showScreen("bbbLoadDriversScreen");
  const sequence = ++bbbDriversSequence;
  try {
    const companies = await bbbLoadFetchRows(client, "bbb_load_companies", "id,name");
    if (sequence !== bbbDriversSequence) return;
    $("bbbDriversCompany").innerHTML = bbbOptions(companies.sort((a, b) => a.name.localeCompare(b.name)), "Choose company");
    const member = Boolean(bbbLoadMembership);
    $("bbbDriversCompanyLabel").classList.toggle("hidden", member);
    $("bbbDriversCompany").classList.toggle("hidden", member);
    if (member) {
      $("bbbDriversCompany").value = bbbLoadMembership.company_id;
      await bbbDriversRefresh();
    } else $("bbbDriversStatus").textContent = companies.length ? "Choose a company." : "No companies yet.";
  } catch (error) {
    if (sequence === bbbDriversSequence) $("bbbDriversStatus").textContent = bbbLoadError(error, "load companies");
  }
}

async function bbbDriversRecords(client, companyId, from, to) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    let query = client.from("bbb_load_records")
      .select("id,crew_id,driver_name,truck_number,pid,load_date,load_number,job_type,pickup_destination,dropoff_destination," +
        "pickup_time,dropoff_time,material,cell,weight_in_lbs,weight_out_lbs,weight_moved_lbs")
      .eq("company_id", companyId);
    if (from) query = query.gte("load_date", from);
    if (to) query = query.lte("load_date", to);
    const { data, error } = await query.order("load_date").order("id").range(offset, offset + 499);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("Records were not returned.");
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

// Totals for a set of loads.
function bbbDriverStats(rows) {
  const hauls = rows.map(bbbHaulMinutes).filter(minutes => minutes !== null);
  const weighed = rows.filter(row => row.weight_moved_lbs !== null && row.weight_moved_lbs !== undefined);
  const haulTotal = hauls.reduce((sum, minutes) => sum + minutes, 0);
  return {
    loads: rows.length,
    days: new Set(rows.map(row => row.load_date)).size,
    moved: weighed.reduce((sum, row) => sum + Number(row.weight_moved_lbs), 0),
    weighed: weighed.length,
    timed: hauls.length,
    haulTotal,
    haulAverage: hauls.length ? haulTotal / hauls.length : null,
    haulLongest: hauls.length ? Math.max(...hauls) : null
  };
}

function bbbDriverStatGrid(stats) {
  const items = [
    ["Loads", String(stats.loads)],
    ["Days worked", String(stats.days)],
    ["Weight moved", stats.weighed ? bbbFormatWeight(stats.moved) : "—"],
    // Haul time only shows when at least one PID form has Haul Time turned on.
    ...(bbbHaulAnyOn() ? [
      ["Total haul time", stats.timed ? bbbFormatDuration(stats.haulTotal) : "—"],
      ["Average per load", stats.timed ? bbbFormatDuration(stats.haulAverage) : "—"],
      ["Longest load", stats.timed ? bbbFormatDuration(stats.haulLongest) : "—"]] : [])
  ];
  return `<dl class="bbb-driver-stats">${items.map(([label, value]) =>
    `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>`;
}

async function bbbDriversRefresh() {
  const client = bbbLoadActiveClient();
  const companyId = $("bbbDriversCompany").value;
  const from = $("bbbDriversFrom").value;
  const to = $("bbbDriversTo").value;
  if (!client || !bbbLoadCanManage()) return;
  if (!companyId) {
    $("bbbDriversStatus").textContent = "Choose a company.";
    return;
  }
  if (from && to && from > to) {
    $("bbbDriversStatus").textContent = "The From date must be on or before the To date.";
    return;
  }
  const sequence = ++bbbDriversSequence;
  $("bbbDriversRefresh").disabled = true;
  $("bbbDriversList").replaceChildren();
  $("bbbDriversStatus").textContent = "Adding up loads...";
  try {
    const [crew, records, pids] = await Promise.all([
      bbbLoadFetchRows(client, "bbb_load_crew", "id,first_name,last_name,truck_number,role", { company_id: companyId }),
      bbbDriversRecords(client, companyId, from, to),
      bbbLoadFetchRows(client, "bbb_load_pids", "id,pid,job_settings", { company_id: companyId })
    ]);
    if (sequence !== bbbDriversSequence) return;
    bbbSetHaulPids(pids);
    const byDriver = new Map();
    for (const row of records) {
      if (!byDriver.has(row.crew_id)) byDriver.set(row.crew_id, []);
      byDriver.get(row.crew_id).push(row);
    }
    bbbDriversRows = byDriver;
    const people = crew.map(person => ({ id: person.id, name: `${person.first_name} ${person.last_name}`, truck: person.truck_number, role: person.role }));
    // Loads from crew profiles that were later removed still count.
    for (const [id, rows] of byDriver) {
      if (!people.some(person => person.id === id)) people.push({ id, name: rows[0].driver_name, truck: rows[0].truck_number, role: "driver" });
    }
    const withLoads = people.filter(person => byDriver.has(person.id))
      .map(person => ({ ...person, stats: bbbDriverStats(byDriver.get(person.id)) }))
      .sort((a, b) => b.stats.loads - a.stats.loads || a.name.localeCompare(b.name));
    const idle = people.filter(person => !byDriver.has(person.id) && person.role !== "admin").sort((a, b) => a.name.localeCompare(b.name));
    const range = from || to ? `${from ? formatDisplayDate(from) : "First load"} – ${to ? formatDisplayDate(to) : "Today"}` : "All time";
    $("bbbDriversList").innerHTML = `
      <section class="panel bbb-driver-card bbb-driver-total">
        <div class="section-heading"><h3>All drivers</h3><span class="helper">${escapeHtml(range)}</span></div>
        ${bbbDriverStatGrid(bbbDriverStats(records))}
      </section>
      ${withLoads.map(person => `
      <section class="panel bbb-driver-card">
        <div class="section-heading"><div><h3>${escapeHtml(person.name)}</h3>
          <p class="helper">Truck #: ${escapeHtml(person.truck || "Not set")}</p></div>
          <button class="button button-secondary" type="button" data-bbb-driver-details="${escapeHtml(person.id)}" aria-expanded="false">Details</button></div>
        ${bbbDriverStatGrid(person.stats)}
        <div class="bbb-driver-details hidden" data-bbb-driver-table="${escapeHtml(person.id)}"></div>
      </section>`).join("")}
      ${idle.length ? `<section class="panel bbb-driver-idle"><h3>No loads in this range</h3>
        <p>${idle.map(person => escapeHtml(person.name)).join(" · ")}</p></section>` : ""}`;
    bbbDriversShown = { key: `${companyId}|${from}|${to}`, people: withLoads, records };
    bbbPrintDriverChoices();
    $("bbbDriversStatus").textContent = `${records.length} load${records.length === 1 ? "" : "s"} from ${withLoads.length} driver${withLoads.length === 1 ? "" : "s"}.`;
  } catch (error) {
    if (sequence === bbbDriversSequence) $("bbbDriversStatus").textContent = bbbLoadError(error, "load drivers");
  } finally {
    if (sequence === bbbDriversSequence) $("bbbDriversRefresh").disabled = false;
  }
}

$("openBbbLoadDrivers").addEventListener("click", bbbDriversOpen);
$("bbbDriversRefresh").addEventListener("click", bbbDriversRefresh);
document.querySelectorAll("[data-bbb-driver-range]").forEach(button => button.addEventListener("click", () => {
  bbbDriversSetRange(button.dataset.bbbDriverRange);
  bbbDriversRefresh();
}));
for (const id of ["bbbDriversFrom", "bbbDriversTo"]) $(id).addEventListener("change", () => {
  document.querySelectorAll("[data-bbb-driver-range]").forEach(button => button.classList.remove("is-selected"));
});
$("bbbDriversCompany").addEventListener("change", bbbDriversRefresh);
// Details: that driver's loads, newest first, with each load's haul time.
$("bbbDriversList").addEventListener("click", event => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("[data-bbb-driver-details]");
  if (!button) return;
  const id = button.dataset.bbbDriverDetails;
  const box = document.querySelector(`[data-bbb-driver-table="${CSS.escape(id)}"]`);
  if (!box) return;
  const open = box.classList.contains("hidden");
  if (open && !box.innerHTML) {
    const rows = [...(bbbDriversRows.get(id) || [])]
      .sort((a, b) => b.load_date.localeCompare(a.load_date) || b.load_number - a.load_number);
    box.innerHTML = bbbHistoryTable(rows, rows, rows, { showType: true });
  }
  box.classList.toggle("hidden", !open);
  button.setAttribute("aria-expanded", String(open));
  button.textContent = open ? "Hide Details" : "Details";
});
