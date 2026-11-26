let bbbDashboardSequence = 0;
let bbbDashboardPanels = [];
let bbbDashboardPanel = "";
let bbbDashboardRows = new Map();
let bbbDashboardBusy = false;
let bbbLoadEditing = null;
let bbbLoadSaveBusy = false;
let fiveStarLoadArchiveEnabled = false;
let fiveStarLoadArchivedView = false;
const bbbEditorAnchors = new Map();
const bbbEditorForms = ["fiveStarCrewForm", "lawnPropertyForm", "lawnWorkForm", "fiveStarResourceForm",
  "dirtworksPropertyForm", "dirtworksCrewForm", "dirtworksTruckForm", "dirtworksItemForm", "dirtworksMaterialForm"];

function canLeaveBbbDashboardEditor() {
  if (bbbDashboardBusy || bbbLoadSaveBusy || dirtworksSaveBusy ||
      (!$("fiveStarLawnScreen").classList.contains("hidden") && lawnSaveInProgress()) ||
      ["saveFiveStarCrew", "saveFiveStarResource"].some(id => !$(id).closest(".screen").classList.contains("hidden") && $(id).disabled)) {
    showToast("Wait for the current operation to finish.");
    return false;
  }
  const forms = [...document.querySelectorAll(".bbb-inline-editor form")]
    .filter(form => !form.closest(".hidden"))
    .filter(form => bbbEditorForms.includes(form.id) || ["bbbOwnerLoadForm", "bbbWorkPicker"].includes(form.id) ||
      [...form.querySelectorAll("input:not([type=checkbox]), textarea")].some(input => input.value.trim()));
  if (forms.length && !window.confirm("Discard the open editor and continue?")) return false;
  forms.forEach(form => { form.reset(); form.classList.add("hidden"); });
  return true;
}

function restoreBbbDashboardEditors() {
  for (const [id, anchor] of bbbEditorAnchors) { anchor.before($(id)); anchor.remove(); }
  bbbEditorAnchors.clear();
  bbbDashboardSequence++;
  bbbOwnerCompany = "";
  bbbDashboardPanel = "";
  bbbDashboardRows.clear();
  fiveStarLoadArchiveEnabled = false;
  fiveStarLoadArchivedView = false;
  $("bbbCompanyPanels").replaceChildren();
}

function prepareBbbDashboardScreen(screenId) {
  if (!bbbOwnerCompany) return screenId;
  if (["companyScreen", "bbbLoadMenuScreen", "bbbOwnerScreen", "bbbOwnerAuthScreen"].includes(screenId)) {
    restoreBbbDashboardEditors();
    return screenId;
  }
  if (["fiveStarAdminScreen", "fiveStarForemanScreen", "dirtworksForemanScreen"].includes(screenId)) {
    screenId = "bbbCompanyDashboardScreen";
    bbbDashboardPanel = "";
    refreshBbbCompanyPanels();
  }
  if (screenId !== "bbbCompanyDashboardScreen" && bbbDashboardPanel) {
    const section = $(screenId);
    if (!bbbEditorAnchors.has(screenId)) {
      const anchor = document.createComment(`BBB editor: ${screenId}`);
      section.before(anchor);
      bbbEditorAnchors.set(screenId, anchor);
    }
    $(`bbb-editor-${bbbDashboardPanel}`).appendChild(section);
  }
  for (const panel of bbbDashboardPanels) {
    const editing = panel.key === bbbDashboardPanel;
    $(`bbb-panel-${panel.key}`).classList.toggle("bbb-editing", editing);
    $(`bbb-summary-${panel.key}`).classList.toggle("hidden", editing);
    $(`bbb-editor-${panel.key}`).classList.toggle("hidden", !editing);
    $(`bbb-close-${panel.key}`).classList.toggle("hidden", !editing);
  }
  return screenId;
}

async function bbbDashboardQuery(client, table, columns = "*", order = "id") {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client.from(table).select(columns).order(order).range(offset, offset + 999);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("The record list was not returned.");
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

async function bbbDashboardLoads(client, archived = false) {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client.rpc(archived ? "five_star_archived_loads" : "bbb_owner_load_records")
      .range(offset, offset + 999);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("The load list was not returned.");
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

function bbbMoney(value) {
  if (value == null) return "Not set";
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0
    ? amount.toLocaleString("en-US", { style: "currency", currency: "USD" }) : "Invalid amount";
}

function bbbCompanyPanelDefinitions(company) {
  const fs = company === "five-star";
  const date = value => value ? formatDisplayTimestamp(value) : "Not set";
  const crew = fs ? "five_star_crew" : "dirtworks_crew";
  const properties = fs ? "five_star_lawn_properties" : "dirtworks_properties";
  const shared = [
    { key: "crew", title: "Crew and Foremen", table: crew, add: true,
      columns: [["Name", r => `${r.first_name} ${r.last_name}`], ["Position", r => r.position || r.category],
        ["Phone", "phone"], ["Sign-in", r => r.login_username || "Manage sign-in using View/Edit"]] },
    { key: "properties", title: "Properties and Customers", table: properties, add: true,
      columns: [["PID", "pid"], ["Customer / Owner", r => r.owner_name || r.owner], ["Property", r => r.name || r.property_type], ["Status", "status"],
        ["Phone", "phone"], ["Email", "email"], ["Address", "address"]] },
    { key: "trucks", title: "Trucks", table: fs ? "five_star_trucks" : "dirtworks_trucks", add: true,
      columns: [["Truck", "truck_number"], ["DOT", "dot_number"], ...(!fs ? [["Make", "make"], ["Model", "model"], ["Plate", "license_plate"]] : [])] },
    { key: "equipment", title: "Equipment", table: fs ? "five_star_equipment" : "dirtworks_equipment_items", add: true,
      columns: [["Equipment", "name"], ...(fs ? [["Number", "equipment_number"]] : [["Category", "category"], ["Brand", "brand"], ["Model", "model"], ["Serial", "serial_number"]])] },
    { key: "materials", title: "Materials", table: fs ? "five_star_load_resources" : "dirtworks_materials", order: fs ? "name" : "id", add: true,
      columns: [["Material", "name"]] },
    { key: "loads", title: fs ? "Loads and Load History" : "Loads and Operator Logs", add: true,
      note: "Owner additions and corrections are recorded with an edit reason. Original submission dates and crew identities are retained.",
      columns: [["Recorded", r => date(r.created_at)], ["Crew", r => r.driver_name || r.crew_name],
        ["Pickup PID", r => r.pickup_pid_snapshot ?? r.pickup_pid], ["Drop-off PID", r => r.dropoff_pid_snapshot ?? r.dropoff_pid],
        ["Pickup", r => date(r.pickup_at)], ["Drop-off", r => date(r.dropoff_at)],
        ["Material / Log", r => r.resource || r.material || r.details], ["Truck", "truck_number"]] },
  ];
  if (!fs) return [...shared,
    { key: "work", title: "Work Orders", unavailable: "Dirtworks work orders are not set up. Existing operator logs are shown above." },
    { key: "financials", title: "Financials and Invoices", unavailable: "Dirtworks financials and invoices are not set up. No financial data is being invented or stored here." }];
  return [...shared,
    { key: "work", title: "Work Orders", table: "five_star_lawn_work", add: true,
      columns: [["Customer", "customer"], ["Work", "description"], ["Scheduled", "scheduled_date"], ["Finished", "finished_date"],
        ["Payment status", r => r.payment_status || "Not set"], ["Amount", r => bbbMoney(r.amount_due)]] },
    { key: "financials", title: "Financials", table: "five_star_lawn_work",
      note: "Recorded payment information, not verified payments. Edit a row to correct its work order. Use Summary for the financial report and customer-portal QR.",
      summary: true, columns: [["Customer", "customer"], ["Work", "description"], ["Payment status", r => r.payment_status || "Not set"],
        ["Amount", r => bbbMoney(r.amount_due)]] },
    { key: "invoices", title: "Invoices", table: "five_star_invoices",
      note: "Invoice numbers are assigned automatically. Editing an invoice changes the associated work order's payment details.",
      columns: [["Invoice", r => String(r.invoice_number).padStart(4, "0")], ["Customer", "customer"], ["Payment status", r => r.payment_status || "Not set"],
        ["Amount", r => bbbMoney(r.amount_due)]] },
    { key: "requests", title: "Messages and Quote Requests", table: "five_star_customer_requests",
      columns: [["Received", r => date(r.created_at)], ["Type", "kind"], ["Name", "name"], ["Phone", "phone"], ["Email", "email"],
        ["Message", r => r.body?.slice(0, 180)], ["Read", r => r.is_read ? "Yes" : "No"]], view: true },
  ];
}

async function openBbbCompanyDashboard(company) {
  bbbOwnerCompany = company;
  fiveStarLoadArchiveEnabled = false;
  fiveStarLoadArchivedView = false;
  bbbDashboardPanel = "";
  bbbDashboardPanels = bbbCompanyPanelDefinitions(company);
  $("bbbCompanyDashboardTitle").textContent = company === "five-star" ? "Five Star Management" : "Dirtworks Management";
  $("bbbCompanyPanels").innerHTML = bbbDashboardPanels.map(panel => `<section id="bbb-panel-${panel.key}" class="panel bbb-company-panel">
    <div class="section-heading"><h3>${escapeHtml(panel.title)}</h3><div class="bbb-panel-actions">
      ${panel.add ? `<button class="button button-primary" type="button" data-bbb-action="add" data-bbb-panel="${panel.key}" disabled>Add</button>` : ""}
      ${!panel.unavailable ? `<button class="button button-secondary" type="button" data-bbb-action="manage" data-bbb-panel="${panel.key}" disabled>${panel.view ? "View" : "Edit"}</button>` : ""}
      ${panel.summary ? `<button class="button button-secondary" type="button" data-bbb-action="summary" data-bbb-panel="${panel.key}">Summary / QR</button>` : ""}
      ${company === "five-star" && panel.key === "loads" ? `<button id="fiveStarLoadArchiveToggle" class="button button-secondary hidden" type="button" data-bbb-action="load-archive-toggle" data-bbb-panel="loads">Show Archived</button>` : ""}
      <button id="bbb-close-${panel.key}" class="button button-secondary hidden" type="button" data-bbb-action="close" data-bbb-panel="${panel.key}">Close Editor</button>
    </div></div>
    ${panel.note ? `<p class="helper bbb-panel-note">${escapeHtml(panel.note)}</p>` : ""}
    <p id="bbb-status-${panel.key}" class="helper" role="status" aria-live="polite">${escapeHtml(panel.unavailable || "Loading...")}</p>
    <div id="bbb-summary-${panel.key}" class="bbb-grid-wrap"></div><div id="bbb-editor-${panel.key}" class="bbb-inline-editor hidden"></div>
  </section>`).join("");
  showScreen("bbbCompanyDashboardScreen");
  await refreshBbbCompanyPanels();
}

async function refreshBbbCompanyPanels() {
  if (!bbbOwnerCompany || !bbbOwnerSignedIn) return;
  const company = bbbOwnerCompany;
  const client = company === "five-star" ? fiveStarClient : dirtworksClient;
  const sequence = ++bbbDashboardSequence;
  const current = () => bbbOwnerCompany === company && bbbOwnerSignedIn && sequence === bbbDashboardSequence;
  const cache = new Map();
  const source = (table, order = "id") => {
    if (!cache.has(table)) cache.set(table, bbbDashboardQuery(client, table,
      table === "five_star_customer_requests" ? "id,kind,name,phone,email,address,body,is_read,created_at" : "*", order));
    return cache.get(table);
  };
  const propsTable = company === "five-star" ? "five_star_lawn_properties" : "dirtworks_properties";
  const crewTable = company === "five-star" ? "five_star_crew" : "dirtworks_crew";
  if (company === "five-star") {
    fiveStarLoadArchiveEnabled = false;
    $("fiveStarLoadArchiveToggle").classList.add("hidden");
  }
  await Promise.all(bbbDashboardPanels.filter(panel => !panel.unavailable).map(async panel => {
    $(`bbb-status-${panel.key}`).textContent = "Loading...";
    document.querySelectorAll(`[data-bbb-panel="${panel.key}"][data-bbb-action="add"], [data-bbb-panel="${panel.key}"][data-bbb-action="manage"]`)
      .forEach(button => button.disabled = true);
    try {
      let archiveStatus = "";
      if (panel.key === "loads" && company === "five-star") {
        if (window.FIVE_STAR_LOAD_ARCHIVE_CONFIG?.enabled === true) {
          try {
            const { data, error } = await client.rpc("five_star_history_archive_owner");
            if (error) throw error;
            if (!current()) return;
            fiveStarLoadArchiveEnabled = data === true;
          } catch (error) {
            console.error("Could not check Five Star load archive access.", error);
            if (!current()) return;
            archiveStatus = " Archive access is unavailable; check access and setup.";
          }
        }
        if (!fiveStarLoadArchiveEnabled) fiveStarLoadArchivedView = false;
      }
      let rows = panel.key === "loads" ? await bbbDashboardLoads(client, company === "five-star" && fiveStarLoadArchivedView) : await source(panel.table, panel.order);
      if (panel.key === "loads") {
        const crew = await source(crewTable);
        const names = new Map(crew.map(member => [member.id, `${member.first_name} ${member.last_name}`]));
        rows = rows.map(row => ({ ...row, crew_name: names.get(row.crew_id) || "Unavailable crew member" }));
      }
      if (["work", "financials", "invoices"].includes(panel.key)) {
        const properties = await source(propsTable);
        const names = new Map(properties.map(property => [property.id, property.owner_name]));
        if (panel.key === "invoices") {
          const works = await source("five_star_lawn_work");
          const workById = new Map(works.map(work => [work.id, work]));
          rows = rows.map(invoice => {
            const work = workById.get(invoice.work_id);
            if (!work) throw new Error("An invoice's work order is unavailable.");
            return { ...invoice, payment_status: work.payment_status, amount_due: work.amount_due, customer: names.get(work.property_id) || "Unavailable customer" };
          });
        } else rows = rows.map(work => ({ ...work, customer: names.get(work.property_id) || "Unavailable customer" }));
      }
      if (!current()) return;
      bbbDashboardRows.set(panel.key, rows);
      if (panel.key === "loads" && company === "five-star") {
        $("fiveStarLoadArchiveToggle").classList.toggle("hidden", !fiveStarLoadArchiveEnabled);
        $("fiveStarLoadArchiveToggle").textContent = fiveStarLoadArchivedView ? "Show Active" : "Show Archived";
      }
      $(`bbb-summary-${panel.key}`).innerHTML = rows.length ? `<table class="report-table"><thead><tr>
        ${panel.columns.map(([label]) => `<th scope="col">${escapeHtml(label)}</th>`).join("")}<th scope="col">Actions</th></tr></thead><tbody>
        ${rows.map((row, index) => `<tr>${panel.columns.map(([, field]) => `<td>${escapeHtml((typeof field === "function" ? field(row) : row[field]) ?? "Not set")}</td>`).join("")}
          <td>${panel.key === "loads" && company === "five-star" && fiveStarLoadArchivedView ? "" : `<button class="button button-secondary" type="button" data-bbb-action="row" data-bbb-panel="${panel.key}" data-bbb-row="${index}">${panel.view ? "View" : "Edit"}</button>`}
          ${panel.key === "loads" && company === "five-star" && fiveStarLoadArchiveEnabled ? `<button class="button button-secondary" type="button" data-bbb-action="load-archive" data-bbb-panel="loads" data-bbb-row="${index}">${fiveStarLoadArchivedView ? "Restore" : "Archive"}</button>` : ""}</td></tr>`).join("")}</tbody></table>`
        : '<p class="helper">No records yet.</p>';
      $(`bbb-status-${panel.key}`).textContent = `${rows.length} ${panel.key === "loads" && company === "five-star" && fiveStarLoadArchivedView ? "archived " : ""}record${rows.length === 1 ? "" : "s"}.${archiveStatus}`;
      document.querySelectorAll(`[data-bbb-panel="${panel.key}"][data-bbb-action="add"], [data-bbb-panel="${panel.key}"][data-bbb-action="manage"]`)
        .forEach(button => button.disabled = false);
    } catch (error) {
      console.error(`Could not load BBB ${panel.title}.`, error);
      if (!current()) return;
      bbbDashboardRows.delete(panel.key);
      $(`bbb-summary-${panel.key}`).replaceChildren();
      $(`bbb-status-${panel.key}`).textContent = `Could not load ${panel.title.toLowerCase()}. Check access, database setup and connection, then use Refresh All.`;
    }
  }));
}

async function openBbbNativeEditor(panelKey, row, add = false, summary = false, inboxType = "quote") {
  if (!canLeaveBbbDashboardEditor()) return;
  bbbDashboardPanel = panelKey;
  bbbDashboardBusy = true;
  try {
    const fs = bbbOwnerCompany === "five-star";
    if (panelKey === "loads") return await openBbbLoadEditor(row);
    if (fs && ["properties", "work", "invoices", "financials"].includes(panelKey) && !summary) {
      fiveStarLawnReturnToForeman = true;
      $("fiveStarLawnTitle").textContent = "Properties and Work Orders";
      showScreen("fiveStarLawnScreen");
      await refreshLawnProperties();
      if (!lawnLoaded) throw new Error("The property editor could not load.");
      if (row && panelKey === "properties") {
        const button = [...document.querySelectorAll("[data-lawn-view]")].find(button => button.dataset.lawnView === row.id);
        if (!button) throw new Error("This property is no longer available.");
        button.click();
      } else if (row) {
        const workId = panelKey === "invoices" ? row.work_id : row.id;
        const work = lawnWork.find(item => item.id === workId);
        if (!work) throw new Error("This work order is no longer available.");
        openLawnWorkForm(work.property_id, work.id);
      } else if (add && panelKey === "properties") openLawnPropertyForm();
      else if (add) showBbbWorkPicker();
    } else if (fs && panelKey === "crew") {
      showScreen("fiveStarCrewScreen");
      await refreshFiveStarCrew();
      if (!fiveStarCrewLoaded) throw new Error("The crew editor could not load.");
      if (row || add) openFiveStarCrewForm(row ? fiveStarCrew.find(member => member.id === row.id) : null);
    } else if (fs && ["trucks", "equipment", "materials"].includes(panelKey)) {
      showScreen("fiveStarResourcesScreen");
      await refreshFiveStarResources();
      if ($("addFiveStarTruck").disabled) throw new Error("The resource editor could not load.");
      if (row || add) openFiveStarResourceForm(panelKey === "trucks" ? "truck" : panelKey === "equipment" ? "equipment" : "material", row?.id || row?.name || "");
    } else if (fs && summary) {
      showScreen("fiveStarFinancialScreen");
      await refreshFiveStarFinancials();
    } else if (fs && panelKey === "requests") {
      fiveStarInboxType = row?.kind || inboxType;
      fiveStarInboxArchivedView = false;
      $("fiveStarInboxTitle").textContent = fiveStarInboxType === "message" ? "Messages" : "Quote Requests";
      showScreen("fiveStarInboxScreen");
      await refreshFiveStarInbox();
      if (row) {
        const { data, error } = await fiveStarClient.from("five_star_customer_requests").select("*").eq("id", row.id).maybeSingle();
        if (error || !data) throw new Error("This request could not be loaded.");
        showFiveStarInboxDetail(data);
      }
    } else if (!fs && panelKey === "properties") {
      showScreen("dirtworksPropertiesScreen");
      await refreshDirtworksProperties();
      if ($("addDirtworksProperty").disabled) throw new Error("The property editor could not load.");
      if (row || add) openDirtworksPropertyForm(row ? dirtworksPropertyRows.find(item => item.id === row.id) : null);
    } else if (!fs && panelKey === "crew") {
      showScreen("dirtworksCrewScreen");
      await refreshDirtworksData("crew");
      if ($("addDirtworksCrew").disabled) throw new Error("The crew editor could not load.");
      if (row) {
        const button = [...document.querySelectorAll("[data-dirtworks-crew-view]")].find(button => button.dataset.dirtworksCrewView === row.id);
        if (!button) throw new Error("This crew profile is no longer available.");
        button.click();
        const member = dirtworksCrewRows.find(item => item.id === row.id);
        openDirtworksCrewForm(member);
        $("dirtworksCrewView").classList.remove("hidden");
      } else if (add) openDirtworksCrewForm();
    } else if (!fs && panelKey === "equipment") {
      showScreen("dirtworksEquipmentScreen");
      await refreshDirtworksEquipment();
      if ($("addDirtworksEquipmentItem").disabled) throw new Error("The equipment editor could not load.");
      if (row || add) openDirtworksItemForm(row?.category || "Equipment", row ? dirtworksEquipmentRows.find(item => item.id === row.id) : null);
    } else if (!fs && panelKey === "trucks") {
      dirtworksTruckReturn = "equipment";
      $("dirtworksResourcesTrucks").classList.remove("hidden");
      $("dirtworksMaterialsSection").classList.add("hidden");
      showScreen("dirtworksResourcesScreen");
      await refreshDirtworksData("trucks");
      if ($("addDirtworksTruck").disabled) throw new Error("The truck editor could not load.");
      if (row || add) openDirtworksTruckForm(row ? dirtworksTruckRows.find(item => item.id === row.id) : null);
    } else if (!fs && panelKey === "materials") {
      dirtworksTruckReturn = "foreman";
      $("dirtworksResourcesTrucks").classList.add("hidden");
      $("dirtworksMaterialsSection").classList.remove("hidden");
      showScreen("dirtworksResourcesScreen");
      await refreshDirtworksMaterials();
      if ($("addDirtworksMaterial").disabled) throw new Error("The material editor could not load.");
      if (row || add) openDirtworksMaterialForm(row ? dirtworksMaterialRows.find(item => item.id === row.id) : null);
    }
  } catch (error) {
    console.error("Could not open the BBB inline editor.", error);
    showToast(error.message || "Could not open the editor. Refresh before trying again.");
  } finally {
    bbbDashboardBusy = false;
  }
}

function showBbbWorkPicker() {
  const slot = $("bbb-editor-work");
  $("bbbWorkPicker")?.remove();
  const picker = document.createElement("form");
  picker.id = "bbbWorkPicker";
  picker.className = "panel";
  picker.innerHTML = `<label for="bbbWorkCustomer">Customer for the new work order</label><select id="bbbWorkCustomer" required>
    <option value="">Choose a customer</option>${lawnProperties.map(property => `<option value="${escapeHtml(property.id)}">${escapeHtml(property.owner_name)} · ${escapeHtml(property.pid)}</option>`).join("")}
    </select><button class="button button-primary" type="submit">Add Work Order</button>`;
  slot.prepend(picker);
  picker.addEventListener("submit", event => {
    event.preventDefault();
    const id = $("bbbWorkCustomer").value;
    picker.remove();
    openLawnWorkForm(id);
  });
}

async function openBbbLoadEditor(row) {
  showScreen("bbbCompanyDashboardScreen");
  const fs = bbbOwnerCompany === "five-star";
  const client = fs ? fiveStarClient : dirtworksClient;
  const [crew, properties] = await Promise.all([
    bbbDashboardQuery(client, fs ? "five_star_crew" : "dirtworks_crew"),
    bbbDashboardQuery(client, fs ? "five_star_lawn_properties" : "dirtworks_properties"),
  ]);
  bbbLoadEditing = { id: row?.id || makeId(), version: row?.edit_version || null, company: bbbOwnerCompany,
    pickupAt: row?.pickup_at, dropoffAt: row?.dropoff_at };
  $("bbbOwnerLoadForm")?.remove();
  const form = document.createElement("form");
  form.id = "bbbOwnerLoadForm";
  form.className = "panel";
  const options = properties.filter(property => !fs || property.property_type === "Haul" ||
    [row?.pickup_property_id, row?.property_id].includes(property.id))
    .map(property => `<option value="${escapeHtml(property.id)}">${escapeHtml(property.pid)} · ${escapeHtml(property.owner_name || property.name)} · ${escapeHtml(property.address)}</option>`).join("");
  form.innerHTML = `<h3>${row ? "Edit" : "Add"} ${fs ? "load" : "log"}</h3>
    <label for="bbbLoadCrew">Crew member</label><select id="bbbLoadCrew" required ${row ? "disabled" : ""}>
      <option value="">Choose a crew member</option>${crew.map(member => `<option value="${escapeHtml(member.id)}">${escapeHtml(`${member.first_name} ${member.last_name}`)}</option>`).join("")}</select>
    ${!fs ? `<label for="bbbLoadKind">Log type</label><select id="bbbLoadKind" ${row ? "disabled" : ""}><option>Log Load</option><option>Operator</option></select>
      <label for="bbbLoadDetails">Details</label><textarea id="bbbLoadDetails" maxlength="2000" required></textarea>` : ""}
    <fieldset id="bbbLoadFields">
      <div class="two-column"><div><label for="bbbLoadPickup">Pickup property</label><select id="bbbLoadPickup" required><option value="">Choose pickup</option>${options}</select></div>
      <div><label for="bbbLoadDropoff">Drop-off property</label><select id="bbbLoadDropoff" required><option value="">Choose drop-off</option>${options}</select></div></div>
      <div class="two-column"><div><label for="bbbLoadPickupAt">Pickup time</label><input id="bbbLoadPickupAt" type="datetime-local" required></div>
      <div><label for="bbbLoadDropoffAt">Drop-off time</label><input id="bbbLoadDropoffAt" type="datetime-local" required></div></div>
      <label for="bbbLoadMaterial">Material</label><input id="bbbLoadMaterial" maxlength="100" required>
      <label for="bbbLoadTruck">Truck number</label><input id="bbbLoadTruck" maxlength="60" required>
      ${fs ? '<label for="bbbLoadDot">DOT number</label><input id="bbbLoadDot" maxlength="60" required>' : ""}
    </fieldset>
    <label for="bbbLoadReason">Reason for this addition or correction</label><textarea id="bbbLoadReason" maxlength="1000" required></textarea>
    <p id="bbbLoadError" class="five-star-auth-error hidden" role="alert"></p>
    <button id="bbbLoadSave" class="button button-primary" type="submit">Save</button>`;
  $("bbb-editor-loads").appendChild(form);
  $("bbbLoadCrew").value = row?.crew_id || "";
  if (!fs) {
    $("bbbLoadKind").value = row?.kind || "Log Load";
    $("bbbLoadDetails").value = row?.details || "Load logged";
    const toggle = () => {
      const operator = $("bbbLoadKind").value === "Operator";
      $("bbbLoadFields").disabled = operator;
      $("bbbLoadFields").classList.toggle("hidden", operator);
    };
    $("bbbLoadKind").addEventListener("change", toggle);
    toggle();
  }
  $("bbbLoadPickup").value = row?.pickup_property_id || "";
  $("bbbLoadDropoff").value = (fs ? row?.property_id : row?.dropoff_property_id) || "";
  const localInput = value => value ? new Date(new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
  $("bbbLoadPickupAt").value = localInput(row?.pickup_at);
  $("bbbLoadDropoffAt").value = localInput(row?.dropoff_at);
  bbbLoadEditing.pickupInput = $("bbbLoadPickupAt").value;
  bbbLoadEditing.dropoffInput = $("bbbLoadDropoffAt").value;
  $("bbbLoadMaterial").value = row?.resource || row?.material || "";
  $("bbbLoadTruck").value = row?.truck_number || "";
  if (fs) $("bbbLoadDot").value = row?.dot_number || "";
  form.addEventListener("submit", saveBbbOwnerLoad);
  form.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function saveBbbOwnerLoad(event) {
  event.preventDefault();
  if (bbbLoadSaveBusy || !bbbLoadEditing || bbbLoadEditing.company !== bbbOwnerCompany) return;
  const fs = bbbOwnerCompany === "five-star";
  const values = { crew_id: $("bbbLoadCrew").value };
  if (!fs) Object.assign(values, { kind: $("bbbLoadKind").value, details: $("bbbLoadDetails").value.trim() });
  if (fs || values.kind === "Log Load") {
    Object.assign(values, { pickup_property_id: $("bbbLoadPickup").value,
      [fs ? "property_id" : "dropoff_property_id"]: $("bbbLoadDropoff").value,
      pickup_at: bbbLoadEditing.pickupAt && $("bbbLoadPickupAt").value === bbbLoadEditing.pickupInput
        ? bbbLoadEditing.pickupAt : new Date($("bbbLoadPickupAt").value).toISOString(),
      dropoff_at: bbbLoadEditing.dropoffAt && $("bbbLoadDropoffAt").value === bbbLoadEditing.dropoffInput
        ? bbbLoadEditing.dropoffAt : new Date($("bbbLoadDropoffAt").value).toISOString(),
      [fs ? "resource" : "material"]: $("bbbLoadMaterial").value.trim(), truck_number: $("bbbLoadTruck").value.trim() });
    if (fs) values.dot_number = $("bbbLoadDot").value.trim();
  }
  bbbLoadSaveBusy = true;
  $("bbbLoadSave").disabled = true;
  $("bbbLoadError").classList.add("hidden");
  try {
    const { data, error } = await (fs ? fiveStarClient : dirtworksClient).rpc("bbb_owner_save_load", {
      p_id: bbbLoadEditing.id, p_version: bbbLoadEditing.version, p_values: values, p_reason: $("bbbLoadReason").value.trim()
    });
    if (error || data !== bbbLoadEditing.id) throw error || new Error("The saved record was not returned.");
    $("bbbOwnerLoadForm").remove();
    bbbDashboardPanel = "";
    showScreen("bbbCompanyDashboardScreen");
    await refreshBbbCompanyPanels();
    showToast("Record saved. The original and corrected details are retained in the edit history.");
  } catch (error) {
    console.error("Could not save BBB owner load details.", error);
    $("bbbLoadError").textContent = error.message || "Could not confirm the save. Refresh and check this record before retrying.";
    $("bbbLoadError").classList.remove("hidden");
  } finally {
    bbbLoadSaveBusy = false;
    if ($("bbbLoadSave")) $("bbbLoadSave").disabled = false;
  }
}

$("bbbCompanyPanels").addEventListener("click", async event => {
  const button = event.target.closest("[data-bbb-action]");
  if (!button || bbbDashboardBusy || !bbbOwnerCompany) return;
  const panelKey = button.dataset.bbbPanel;
  if (button.dataset.bbbAction === "load-archive-toggle") {
    if (bbbOwnerCompany !== "five-star" || !fiveStarLoadArchiveEnabled || !canLeaveBbbDashboardEditor()) return;
    fiveStarLoadArchivedView = !fiveStarLoadArchivedView;
    bbbDashboardPanel = "";
    showScreen("bbbCompanyDashboardScreen");
    await refreshBbbCompanyPanels();
    return;
  }
  if (button.dataset.bbbAction === "load-archive") {
    if (bbbOwnerCompany !== "five-star" || !fiveStarLoadArchiveEnabled || !canLeaveBbbDashboardEditor()) return;
    const row = bbbDashboardRows.get("loads")?.[Number(button.dataset.bbbRow)];
    if (!row?.id || !row.edit_version) return showToast("Refresh the load list before continuing.");
    const archived = !fiveStarLoadArchivedView;
    if (!window.confirm(`${archived ? "Archive" : "Restore"} this load?`)) return;
    bbbDashboardBusy = true;
    button.disabled = true;
    try {
      const { error } = await fiveStarClient.rpc("five_star_set_load_archived", {
        p_id: row.id, p_version: row.edit_version, p_archived: archived
      });
      if (error) throw error;
      if (bbbOwnerCompany === "five-star" && bbbOwnerSignedIn) {
        await refreshBbbCompanyPanels();
        showToast(archived ? "Load archived." : "Load restored.");
      }
    } catch (error) {
      console.error("Could not change Five Star load archive status.", error);
      showToast("Could not confirm the archive change. Refresh All before retrying.");
      button.disabled = false;
    } finally {
      bbbDashboardBusy = false;
    }
    return;
  }
  if (button.dataset.bbbAction === "close") {
    if (!canLeaveBbbDashboardEditor()) return;
    bbbDashboardPanel = "";
    showScreen("bbbCompanyDashboardScreen");
    await refreshBbbCompanyPanels();
    return;
  }
  const row = button.dataset.bbbRow == null ? null : bbbDashboardRows.get(panelKey)?.[Number(button.dataset.bbbRow)];
  if (button.dataset.bbbRow != null && !row) return showToast("This record is no longer available. Refresh All before editing.");
  await openBbbNativeEditor(panelKey, row, button.dataset.bbbAction === "add", button.dataset.bbbAction === "summary");
});
$("bbbBackToCompanies").addEventListener("click", returnToCompanyHome);
$("bbbDashboardReports").addEventListener("click", () => {
  if (!bbbOwnerCompany || bbbOwnerBusy || bbbDashboardBusy) return;
  showToast("Reports are not set up for this company yet.");
});
$("bbbDashboardFinancials").addEventListener("click", () => {
  if (!bbbOwnerCompany || bbbOwnerBusy || bbbDashboardBusy) return;
  if (bbbOwnerCompany === "five-star") openBbbNativeEditor("financials", null, false, true);
  else {
    showToast("Dirtworks financials are not set up yet.");
    $("bbb-panel-financials").scrollIntoView({ behavior: "smooth", block: "start" });
  }
});
$("bbbDashboardMessages").addEventListener("click", () => {
  if (!bbbOwnerCompany || bbbOwnerBusy || bbbDashboardBusy) return;
  if (bbbOwnerCompany === "five-star") openBbbNativeEditor("requests", null, false, false, "message");
  else showToast("Dirtworks messages are not set up yet.");
});
$("bbbRefreshCompany").addEventListener("click", () => {
  if (!canLeaveBbbDashboardEditor()) return;
  bbbDashboardPanel = "";
  showScreen("bbbCompanyDashboardScreen");
  refreshBbbCompanyPanels();
});
const bbbFormObserver = new MutationObserver(records => {
  if (bbbOwnerCompany && records.some(record => record.target.classList.contains("hidden"))) refreshBbbCompanyPanels();
});
bbbEditorForms.map($).forEach(form => bbbFormObserver.observe(form, { attributes: true, attributeFilter: ["class"] }));
