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
