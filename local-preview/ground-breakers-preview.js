(() => {
  if (location.protocol !== "http:" || location.hostname !== "127.0.0.1" || location.port !== "18742") return;
  const get = id => document.getElementById(id);
  get("groundInvoiceNotice").textContent = "LOCAL PREVIEW ONLY: use fictional invoice details. No lookup is performed and nothing is sent.";
  get("groundContactNotice").textContent = "LOCAL PREVIEW ONLY: use fictional information and images. Nothing is sent or saved; the inbox receives a fixed sample instead of your entries. Photo contents are not read or uploaded.";
  get("groundInboxNotice").textContent = "LOCAL PREVIEW ONLY: fictional sample requests, not a signed-in inbox. Samples disappear on reload.";
  const staffPreview = document.createElement("section");
  staffPreview.className = "ground-local-staff";
  staffPreview.setAttribute("aria-label", "Local fictional staff preview");
  const staffNotice = document.createElement("p");
  staffNotice.textContent = "LOCAL PREVIEW ONLY: fictional staff screens. You are not signed in.";
  staffPreview.append(staffNotice);
  for (const [role, screen] of [["Foreman", "groundBreakersForemanScreen"], ["Truck Driver", "groundBreakersCrewScreen"]]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button button-secondary";
    button.dataset.groundPreviewRole = role;
    button.textContent = `Preview ${role}`;
    button.addEventListener("click", () => showScreen(screen));
    staffPreview.append(button);
  }
  get("groundBreakersLoginScreen").querySelector(".ground-login-panel").append(staffPreview);

  const crewPosition = document.createElement("div");
  crewPosition.innerHTML = `<label for="groundBreakersCrewPosition">Position</label>
    <select id="groundBreakersCrewPosition" required>
      <option value="">Select a position</option>${groundPreviewPositions.map(position => `<option>${position}</option>`).join("")}
    </select>`;
  get("groundBreakersCrewForm").querySelector(".two-column").append(crewPosition);
  groundBreakersCrewFields.push("Position");
  const positionHeader = document.createElement("th");
  positionHeader.scope = "col";
  positionHeader.textContent = "Position";
  document.querySelector(".ground-breakers-crew-table thead tr").append(positionHeader);
  get("groundBreakersCrewRows").querySelector("td").colSpan = groundBreakersCrewFields.length;

  const driverScreen = get("groundBreakersCrewScreen");
  driverScreen.querySelector(".intro h2").textContent = "Ground Breakers Truck Driver";
  driverScreen.querySelector(".intro p").textContent = "LOCAL PREVIEW ONLY: no one is signed in, and load workflows are not set up.";
  const driverButtons = driverScreen.querySelectorAll("[data-ground-breakers-crew-section]");
  for (const [button, label] of [[driverButtons[0], "New Load"], [driverButtons[1], "Today's Loads"]]) {
    button.dataset.groundBreakersCrewSection = label;
    button.textContent = label;
  }
  driverButtons[2].remove();
  get("groundBreakersCrewSectionScreen").querySelector(".intro p").textContent =
    "LOCAL PREVIEW ONLY: this load workflow is not set up. No load data is available or saved.";
  get("backToGroundBreakersCrew").textContent = "Back to Truck Driver";

  const historyStyle = document.createElement("style");
  historyStyle.textContent = `
    #groundHistoryPreviewScreen .ground-history-group { margin-top: 20px; padding: 16px; border: 1px solid #80502c; border-radius: 9px; background: #26221f; }
    #groundHistoryPreviewScreen .ground-history-group h3, #groundHistoryPreviewScreen .ground-history-group h4 { color: #ffb360; }
    #groundHistoryPreviewScreen .ground-history-table { min-width: 640px; }
    #groundHistoryPreviewScreen .ground-history-table th { background: #382b21; color: #ffb360; }
    #groundHistoryPreviewScreen .ground-history-table td { color: #fff3e6; }
    @media screen and (max-width: 560px) {
      #groundHistoryPreviewScreen .ground-history-table, #groundHistoryPreviewScreen .ground-history-table tbody,
      #groundHistoryPreviewScreen .ground-history-table tr, #groundHistoryPreviewScreen .ground-history-table td { display: block; min-width: 0; }
      #groundHistoryPreviewScreen .ground-history-table thead { display: none; }
      #groundHistoryPreviewScreen .ground-history-table tr { margin-bottom: 10px; border: 1px solid #80502c; }
      #groundHistoryPreviewScreen .ground-history-table td { border: 0; padding: 5px 8px; overflow-wrap: anywhere; }
      #groundHistoryPreviewScreen .ground-history-table td::before { content: attr(data-label) ": "; color: #ffb360; font-weight: bold; }
    }
    @media print {
      body.printing-ground-history { background: white !important; }
      body.printing-ground-history > :not(.app-shell), body.printing-ground-history .app-shell > :not(#groundHistoryPreviewScreen),
      body.printing-ground-history #groundHistoryPreviewScreen > :not(#groundHistoryPrint) { display: none !important; }
      body.printing-ground-history::before, body.printing-ground-history::after { display: none !important; }
      body.printing-ground-history * { visibility: hidden !important; }
      body.printing-ground-history #groundHistoryPrint, body.printing-ground-history #groundHistoryPrint * { visibility: visible !important; }
      body.printing-ground-history #groundHistoryPrint { display: block !important; position: absolute; inset: 0 auto auto 0; width: 100%; background: white; color: black; }
      body.printing-ground-history #groundHistoryPrint .lawn-table-wrap { overflow: visible; }
      body.printing-ground-history #groundHistoryPrint table { width: 100%; min-width: 0; table-layout: fixed; border-collapse: collapse; background: white; color: black; }
      body.printing-ground-history #groundHistoryPrint th, body.printing-ground-history #groundHistoryPrint td { border: 1px solid #777; padding: 4px; font-size: 9px; overflow-wrap: anywhere; color: black; }
      body.printing-ground-history #groundHistoryPrint th { background: #ddd; }
      body.printing-ground-history #groundHistoryPrint thead { display: table-header-group; }
      body.printing-ground-history #groundHistoryPrint tr { break-inside: avoid; page-break-inside: avoid; }
    }`;
  document.head.append(historyStyle);
  const historyBubble = document.createElement("button");
  historyBubble.type = "button";
  historyBubble.className = "home-role-button company-role-bubble ground-breakers-centered ground-breakers-work";
  historyBubble.textContent = "Load History";
  get("groundBreakersForemanScreen").querySelector(".ground-breakers-menu").append(historyBubble);
  const historyScreen = document.createElement("section");
  historyScreen.id = "groundHistoryPreviewScreen";
  historyScreen.className = "screen ground-screen hidden";
  historyScreen.innerHTML = `<div class="section-heading"><h2>Load History</h2>
      <button id="groundHistoryBack" class="button button-secondary" type="button">Back to Foreman</button></div>
    <div class="panel">
      <p class="ground-notice">LOCAL PREVIEW ONLY: all drivers, PIDs and loads shown are fictional samples. No company data is connected or saved.</p>
      <label for="groundHistoryDate">Pickup date</label><input id="groundHistoryDate" type="date" required>
      <div class="crew-edit-actions"><button id="groundHistoryRefresh" class="button button-secondary" type="button">Refresh</button></div>
      <p class="helper">Groups include each load under its pickup and drop-off PID. Print / Save as PDF opens your browser's print dialog for one driver and PID.</p>
      <p id="groundHistoryStatus" class="ground-notice" role="status" aria-live="polite"></p>
      <div id="groundHistoryList"></div>
    </div><div id="groundHistoryPrint" class="hidden"></div>`;
  get("groundBreakersForemanScreen").after(historyScreen);
  screens.push("groundHistoryPreviewScreen");

  const previousDate = new Date();
  previousDate.setDate(previousDate.getDate() - 1);
  const localDate = date => {
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 10);
  };
  const sampleToday = todayLocal();
  const sampleYesterday = localDate(previousDate);
  const sampleLoads = [
    { day: sampleToday, driverId: "a", driver: "Sample Driver A", truck: "Sample 01", pickup: "000101", pickupTime: "08:00", dropoff: "000102", dropoffTime: "08:45", material: "Sample material A" },
    { day: sampleToday, driverId: "a", driver: "Sample Driver A", truck: "Sample 01", pickup: "000101", pickupTime: "10:00", dropoff: "000101", dropoffTime: "10:30", material: "Sample material B" },
    { day: sampleToday, driverId: "b", driver: "Sample Driver B", truck: "Sample 02", pickup: "000101", pickupTime: "09:00", dropoff: "000103", dropoffTime: "09:40", material: "Sample material C" },
    { day: sampleYesterday, driverId: "b", driver: "Sample Driver B", truck: "Sample 02", pickup: "000104", pickupTime: "11:00", dropoff: "000105", dropoffTime: "11:45", material: "Sample material D" }
  ];
  let historyDate = "";
  let historyGroups = [];
  function historyTable(rows) {
    return `<div class="lawn-table-wrap"><table class="report-table ground-history-table">
      <thead><tr><th scope="col">Truck</th><th scope="col">Pickup PID</th><th scope="col">Pickup time</th><th scope="col">Drop-off PID</th><th scope="col">Drop-off time</th><th scope="col">Material</th></tr></thead>
      <tbody>${rows.map(row => `<tr><td data-label="Truck">${escapeHtml(row.truck)}</td><td data-label="Pickup PID">${escapeHtml(row.pickup)}</td><td data-label="Pickup time">${escapeHtml(row.pickupTime)}</td><td data-label="Drop-off PID">${escapeHtml(row.dropoff)}</td><td data-label="Drop-off time">${escapeHtml(row.dropoffTime)}</td><td data-label="Material">${escapeHtml(row.material)}</td></tr>`).join("")}</tbody>
      </table></div>`;
  }
  function refreshHistory() {
    const dateInput = get("groundHistoryDate");
    const day = dateInput.value;
    const status = get("groundHistoryStatus");
    const list = get("groundHistoryList");
    historyDate = "";
    historyGroups = [];
    list.replaceChildren();
    if (!day || !dateInput.validity.valid) {
      status.textContent = "Select a valid pickup date, then refresh.";
      return;
    }
    const rows = sampleLoads.filter(load => load.day === day);
    const drivers = new Map();
    for (const row of rows) {
      if (!drivers.has(row.driverId)) drivers.set(row.driverId, { name: row.driver, pids: new Map() });
      const driver = drivers.get(row.driverId);
      for (const pid of new Set([row.pickup, row.dropoff])) {
        if (!driver.pids.has(pid)) driver.pids.set(pid, []);
        driver.pids.get(pid).push(row);
      }
    }
    historyGroups = [...drivers.values()].sort((a, b) => a.name.localeCompare(b.name)).flatMap(driver =>
      [...driver.pids.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([pid, groupRows]) =>
        ({ driver: driver.name, pid, rows: groupRows })));
    historyDate = day;
    status.textContent = rows.length
      ? `${rows.length} fictional load${rows.length === 1 ? "" : "s"} by ${drivers.size} sample driver${drivers.size === 1 ? "" : "s"} on ${formatDisplayDate(day)}.`
      : `No fictional sample loads for ${formatDisplayDate(day)}.`;
    list.innerHTML = historyGroups.map((group, index) => `<section class="ground-history-group">
      <div class="section-heading"><div><h3>${escapeHtml(group.driver)}</h3><h4>PID ${escapeHtml(group.pid)}</h4></div>
      <button type="button" class="button button-secondary" data-ground-history-print="${index}">Print / Save as PDF</button></div>
      ${historyTable(group.rows)}</section>`).join("");
  }
  historyBubble.addEventListener("click", () => {
    get("groundHistoryDate").value = todayLocal();
    showScreen("groundHistoryPreviewScreen");
    refreshHistory();
  });
  get("groundHistoryBack").addEventListener("click", () => showScreen("groundBreakersForemanScreen"));
  get("groundHistoryRefresh").addEventListener("click", refreshHistory);
  get("groundHistoryDate").addEventListener("change", () => {
    historyDate = "";
    historyGroups = [];
    get("groundHistoryList").replaceChildren();
    get("groundHistoryStatus").textContent = "Date changed. Select Refresh to show fictional samples for this date.";
  });
  const clearHistoryPrint = () => {
    document.body.classList.remove("printing-ground-history");
    get("groundHistoryPrint").replaceChildren();
  };
  get("groundHistoryList").addEventListener("click", event => {
    const button = event.target.closest("[data-ground-history-print]");
    if (!button || !historyDate || get("groundHistoryDate").value !== historyDate) return;
    const group = historyGroups[Number(button.dataset.groundHistoryPrint)];
    if (!group) return;
    get("groundHistoryPrint").innerHTML = `<h2>Ground Breakers - Fictional Load History</h2>
      <p>Sample driver: ${escapeHtml(group.driver)} · PID ${escapeHtml(group.pid)} · Pickup date ${escapeHtml(formatDisplayDate(historyDate))} · ${group.rows.length} fictional load${group.rows.length === 1 ? "" : "s"}</p>
      ${historyTable(group.rows)}`;
    document.body.classList.add("printing-ground-history");
    try {
      window.print();
    } catch (error) {
      clearHistoryPrint();
      console.error("Could not open sample load history print dialog.", error);
      get("groundHistoryStatus").textContent = "Could not open the print dialog. Check your browser and try again.";
    }
  });
  window.addEventListener("afterprint", clearHistoryPrint);

  let nextId = 1;
  let activeKind = "message";
  const entries = [];
  function addSample(kind, photoCount = 0) {
    entries.push({
      id: nextId++, kind, photoCount, isRead: false, createdAt: new Date(),
      name: kind === "quote" ? "Sample Quote Customer" : "Sample Message Customer",
      phone: "(000) 555-0100", email: "sample@example.invalid",
      address: kind === "quote" ? "Example address" : "",
      body: kind === "quote" ? "This is a fictional example quote request." : "This is a fictional example message."
    });
    updateAlerts();
  }
  function updateAlerts() {
    for (const [kind, label] of [["quote", "Quote"], ["message", "Message"]]) {
      const count = entries.filter(entry => entry.kind === kind && !entry.isRead).length;
      const badge = get(`ground${label}Count`);
      badge.textContent = String(count);
      badge.classList.toggle("hidden", count === 0);
      get(`ground${label}Shortcut`).setAttribute("aria-label", `${label === "Quote" ? "Quotes" : "Messages"}, ${count} unread sample${count === 1 ? "" : "s"}`);
    }
  }
  function renderInbox() {
    const list = get("groundInboxList");
    const matching = entries.filter(entry => entry.kind === activeKind)
      .sort((a, b) => a.name.localeCompare(b.name) || b.createdAt - a.createdAt);
    get("groundInboxTitle").textContent = activeKind === "quote" ? "Sample Quotes" : "Sample Messages";
    get("groundInboxStatus").textContent = `${matching.length} fictional ${activeKind === "quote" ? "quote request" : "message"}${matching.length === 1 ? "" : "s"}.`;
    list.replaceChildren();
    if (!matching.length) {
      const empty = document.createElement("p");
      empty.className = "ground-notice";
      empty.textContent = "No sample requests yet.";
      list.append(empty);
      return;
    }
    const table = document.createElement("table");
    table.className = "report-table ground-inbox-table";
    table.innerHTML = "<thead><tr><th scope=\"col\">Read</th><th scope=\"col\">Name</th><th scope=\"col\">Received</th><th scope=\"col\">Actions</th></tr></thead>";
    const body = document.createElement("tbody");
    matching.forEach(entry => {
      const row = document.createElement("tr");
      const readCell = document.createElement("td");
      readCell.dataset.label = "Read";
      const read = document.createElement("input");
      read.type = "checkbox";
      read.checked = entry.isRead;
      read.setAttribute("aria-label", `Mark ${entry.name} as read`);
      read.addEventListener("change", () => {
        entry.isRead = read.checked;
        updateAlerts();
      });
      readCell.append(read);
      const name = document.createElement("td");
      name.dataset.label = "Name";
      name.textContent = entry.name;
      const received = document.createElement("td");
      received.dataset.label = "Received";
      received.textContent = entry.createdAt.toLocaleString();
      const actions = document.createElement("td");
      actions.dataset.label = "Actions";
      const view = document.createElement("button");
      view.type = "button";
      view.className = "button button-secondary";
      view.textContent = "View";
      view.addEventListener("click", () => showDetail(entry));
      const create = document.createElement("button");
      create.type = "button";
      create.className = "button button-secondary";
      create.textContent = "Create Customer";
      create.disabled = true;
      create.title = "Customer creation is not connected";
      actions.append(view, document.createTextNode(" "), create);
      row.append(readCell, name, received, actions);
      body.append(row);
    });
    table.append(body);
    list.append(table);
  }
  function showDetail(entry) {
    const detail = get("groundInboxDetail");
    detail.replaceChildren();
    const card = document.createElement("article");
    card.className = "ground-inbox-detail";
    const name = document.createElement("h3");
    name.textContent = entry.name;
    const meta = document.createElement("p");
    meta.textContent = `Received: ${entry.createdAt.toLocaleString()}\nPhone: ${entry.phone}\nEmail: ${entry.email}${entry.address ? `\nAddress: ${entry.address}` : ""}`;
    const body = document.createElement("p");
    body.textContent = entry.body;
    card.append(name, meta, body);
    if (entry.photoCount) {
      const photos = document.createElement("p");
      photos.textContent = `${entry.photoCount} fictional photo placeholder${entry.photoCount === 1 ? "" : "s"}. No photo contents were retained.`;
      card.append(photos);
      const placeholders = document.createElement("div");
      placeholders.className = "ground-photo-list";
      for (let index = 0; index < entry.photoCount; index++) {
        const placeholder = document.createElement("div");
        placeholder.className = "ground-sample-photo";
        placeholder.setAttribute("role", "img");
        placeholder.setAttribute("aria-label", `Fictional photo placeholder ${index + 1}`);
        placeholder.innerHTML = '<svg viewBox="0 0 64 40" aria-hidden="true"><circle cx="47" cy="10" r="4"></circle><path d="M3 36 20 17l10 10 7-7 24 16Z"></path></svg>';
        const caption = document.createElement("span");
        caption.textContent = `Sample photo ${index + 1}`;
        placeholder.append(caption);
        placeholders.append(placeholder);
      }
      card.append(placeholders);
    }
    detail.append(card);
  }
  function openInbox(kind) {
    activeKind = kind;
    get("groundInboxDetail").replaceChildren();
    renderInbox();
    showScreen("groundBreakersInboxScreen");
  }
  get("groundQuoteShortcut").addEventListener("click", () => openInbox("quote"));
  get("groundMessageShortcut").addEventListener("click", () => openInbox("message"));
  get("groundInboxRefresh").addEventListener("click", () => {
    get("groundInboxDetail").replaceChildren();
    renderInbox();
  });
  get("backFromGroundInbox").addEventListener("click", () => showScreen("groundBreakersForemanScreen"));
  window.addEventListener("ground-breakers-sample-submission", event => {
    const { kind, photoCount } = event.detail || {};
    if (!["message", "quote"].includes(kind) || !Number.isInteger(photoCount) || photoCount < 0 || photoCount > 5 || (kind === "message" && photoCount !== 0)) return;
    addSample(kind, photoCount);
    event.detail.recorded = true;
  });
  addSample("message");
  addSample("quote", 2);
  get("groundContactFields").disabled = false;
  get("groundInvoiceFields").disabled = false;
  get("groundQuoteShortcut").disabled = false;
  get("groundMessageShortcut").disabled = false;
  document.documentElement.dataset.groundPreview = "true";
})();
