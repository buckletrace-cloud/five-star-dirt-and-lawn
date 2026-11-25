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
  const sampleDriver = Object.freeze({ id: "sample-a", name: "Sample Driver A", truck: "Sample 01" });
  let previewDriver = null;
  for (const [role, screen] of [["Foreman", "groundBreakersForemanScreen"], ["Truck Driver", "groundBreakersCrewScreen"]]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button button-secondary";
    button.dataset.groundPreviewRole = role;
    button.textContent = `Preview ${role}`;
    button.addEventListener("click", () => {
      previewDriver = role === "Truck Driver" ? sampleDriver : null;
      showScreen(screen);
    });
    staffPreview.append(button);
  }
  get("groundBreakersLoginScreen").querySelector(".ground-login-panel").append(staffPreview);

  const foremanMenu = get("groundBreakersForemanScreen").querySelector(".ground-breakers-menu");
  const dashboardStyle = document.createElement("style");
  dashboardStyle.textContent = `
    #groundBreakersForemanScreen .ground-breakers-menu {
      width: min(100%, 440px, max(260px, calc(100vh - 500px)));
      width: min(100%, 440px, max(260px, calc(100dvh - 500px)));
    }
    #groundBreakersForemanScreen .ground-breakers-menu .ground-breakers-centered {
      grid-column: auto; justify-self: stretch; width: auto;
    }
    #groundDashboardPreviewScreen .ground-breakers-menu {
      width: min(100%, 440px, max(220px, calc(100vh - 440px)));
      width: min(100%, 440px, max(220px, calc(100dvh - 440px)));
    }`;
  document.head.append(dashboardStyle);
  const dashboardScreen = document.createElement("section");
  dashboardScreen.id = "groundDashboardPreviewScreen";
  dashboardScreen.className = "screen ground-screen hidden";
  dashboardScreen.innerHTML = `<div class="section-heading"><h2>Dashboard</h2>
      <button id="groundDashboardBack" class="button button-secondary" type="button">Back to Foreman</button></div>
    <p class="ground-notice">LOCAL PREVIEW ONLY: no one is signed in. These sections are not connected to company data.</p>
    <div class="home-role-grid ground-breakers-menu"></div>`;
  get("groundBreakersForemanScreen").after(dashboardScreen);
  screens.push("groundDashboardPreviewScreen");
  const dashboardMenu = dashboardScreen.querySelector(".ground-breakers-menu");
  let dashboardChildOpen = false;
  for (const name of ["Resources", "Work", "Financials", "Reports"]) {
    const button = foremanMenu.querySelector(`[data-ground-breakers-section="${name}"]`);
    button.classList.remove("ground-breakers-centered");
    dashboardMenu.append(button);
    button.addEventListener("click", () => {
      if (name === "Resources" || name === "Reports") return;
      dashboardChildOpen = true;
      get(name === "Work" ? "backFromGroundBreakersWork" : "backToGroundBreakersForeman").textContent = "Back to Dashboard";
    }, true);
  }
  foremanMenu.querySelector('[data-ground-breakers-section="Dashboard"]').addEventListener("click", event => {
    event.stopImmediatePropagation();
    showScreen("groundDashboardPreviewScreen");
  }, true);
  for (const id of ["backFromGroundBreakersWork", "backToGroundBreakersForeman"]) {
    get(id).addEventListener("click", event => {
      if (!dashboardChildOpen) return;
      event.stopImmediatePropagation();
      dashboardChildOpen = false;
      event.currentTarget.textContent = "Back to Foreman";
      showScreen("groundDashboardPreviewScreen");
    }, true);
  }
  get("groundDashboardBack").addEventListener("click", () => showScreen("groundBreakersForemanScreen"));

  const sampleMaterials = ["Sample material A", "Sample material B", "Sample material C"];
  const resourcesStyle = document.createElement("style");
  resourcesStyle.textContent = `
    #groundResourcesPreviewScreen .ground-material-box { max-width: 700px; margin: 0 auto; padding: 16px; border: 1px solid #80502c; border-radius: 9px; background: #26221f; }
    #groundResourcesPreviewScreen h3 { color: #ffb360; }
    #groundResourcesPreviewScreen input, #groundResourcesPreviewScreen button { box-sizing: border-box; max-width: 100%; min-width: 0; min-height: 48px; font-size: 16px; }
    #groundResourcesPreviewScreen input { width: 100%; background: #171615; border-color: #80502c; color: #fff3e6; }
    #groundResourcesPreviewScreen .ground-material-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr)); gap: 10px; padding: 0; list-style: none; }
    #groundResourcesPreviewScreen .ground-material-list li { padding: 12px; border: 1px solid #80502c; border-radius: 6px; overflow-wrap: anywhere; }`;
  document.head.append(resourcesStyle);
  const resourcesScreen = document.createElement("section");
  resourcesScreen.id = "groundResourcesPreviewScreen";
  resourcesScreen.className = "screen ground-screen hidden";
  resourcesScreen.innerHTML = `<div class="section-heading"><h2>Resources</h2>
      <button id="groundResourcesBack" class="button button-secondary" type="button">Back to Dashboard</button></div>
    <p class="ground-notice">LOCAL PREVIEW ONLY: use fictional material names. Samples stay in this tab until reload; nothing is sent or saved to a server.</p>
    <div class="ground-material-box"><h3>Material</h3>
      <form id="groundMaterialForm" novalidate>
        <label for="groundMaterialName">Fictional material name</label>
        <input id="groundMaterialName" type="text" maxlength="100" autocomplete="off" required aria-describedby="groundMaterialStatus">
        <button class="button button-primary" type="submit">Add</button>
      </form>
      <p id="groundMaterialStatus" class="ground-notice" role="status" aria-live="polite"></p>
      <ul id="groundMaterialList" class="ground-material-list" aria-label="Fictional materials"></ul>
    </div>`;
  dashboardScreen.after(resourcesScreen);
  screens.push("groundResourcesPreviewScreen");
  function renderSampleMaterials() {
    const list = get("groundMaterialList");
    list.replaceChildren();
    for (const material of sampleMaterials) {
      const item = document.createElement("li");
      item.textContent = material;
      list.append(item);
    }
    if (!sampleMaterials.length) {
      const item = document.createElement("li");
      item.textContent = "No fictional materials yet.";
      list.append(item);
    }
  }
  dashboardMenu.querySelector('[data-ground-breakers-section="Resources"]').addEventListener("click", event => {
    event.stopImmediatePropagation();
    renderSampleMaterials();
    showScreen("groundResourcesPreviewScreen");
  }, true);
  get("groundResourcesBack").addEventListener("click", () => showScreen("groundDashboardPreviewScreen"));
  get("groundMaterialForm").addEventListener("submit", event => {
    event.preventDefault();
    const input = get("groundMaterialName");
    const name = input.value.trim();
    const status = get("groundMaterialStatus");
    if (!name || name.length > 100 || /[\u0000-\u001f\u007f]/.test(name)) {
      status.textContent = "Enter a fictional material name of up to 100 characters without control characters.";
      return;
    }
    const key = name.normalize("NFC").toLowerCase();
    if (sampleMaterials.some(material => material.normalize("NFC").toLowerCase() === key)) {
      status.textContent = "That fictional material is already listed.";
      return;
    }
    sampleMaterials.push(name);
    input.value = "";
    renderSampleMaterials();
    status.textContent = "Fictional material added in this tab only.";
  });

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
  driverScreen.querySelector(".intro p").textContent = "LOCAL PREVIEW ONLY: no one is signed in. Sample loads stay in this tab until reload; real submission is not set up.";
  const driverNotice = document.createElement("p");
  driverNotice.className = "ground-notice";
  driverNotice.setAttribute("role", "status");
  driverScreen.querySelector(".intro").append(driverNotice);
  const driverButtons = driverScreen.querySelectorAll("[data-ground-breakers-crew-section]");
  for (const [button, label] of [[driverButtons[0], "New Load"], [driverButtons[1], "Today's Loads"]]) {
    button.dataset.groundBreakersCrewSection = label;
    button.textContent = label;
  }
  driverButtons[2].remove();
  get("groundBreakersCrewSectionScreen").querySelector(".intro p").textContent =
    "LOCAL PREVIEW ONLY: this load workflow is not set up. No load data is available or saved.";
  get("backToGroundBreakersCrew").textContent = "Back to Truck Driver";

  const propertyCategories = ["Haul", "Construction", "SOD", "EPA", "Space-Force"];
  const propertyStatuses = ["Active", "Inactive", "Not set"];
  const propertyStyle = document.createElement("style");
  propertyStyle.textContent = `
    #groundPropertiesPreviewScreen .ground-property-menu { width: min(100%, 400px, max(260px, calc(100vh - 500px))); }
    #groundPropertiesPreviewScreen .ground-property-menu { width: min(100%, 400px, max(260px, calc(100dvh - 500px))); }
    #groundPropertiesPreviewScreen .ground-property-category { margin: 20px 0; padding: 16px; border: 1px solid #80502c; border-radius: 9px; background: #26221f; }
    #groundPropertiesPreviewScreen .ground-property-category h3 { color: #ffb360; }
    #groundPropertiesPreviewScreen .ground-property-table { min-width: 640px; }
    #groundPropertiesPreviewScreen .ground-property-table th { background: #382b21; color: #ffb360; }
    #groundPropertiesPreviewScreen .ground-property-table td { color: #fff3e6; }
    #groundPropertiesPreviewScreen #groundPidAdd { width: auto; min-width: 90px; margin: 0 0 16px; background: #238636; color: white; }
    #groundPropertiesPreviewScreen select, #groundPropertyForm select { background: #171615; border-color: #80502c; color: #fff3e6; }
    @media (max-width: 560px) {
      #groundPropertiesPreviewScreen .ground-property-table, #groundPropertiesPreviewScreen .ground-property-table tbody,
      #groundPropertiesPreviewScreen .ground-property-table tr, #groundPropertiesPreviewScreen .ground-property-table td { display: block; min-width: 0; }
      #groundPropertiesPreviewScreen .ground-property-table thead { display: none; }
      #groundPropertiesPreviewScreen .ground-property-table tr { margin-bottom: 10px; border: 1px solid #80502c; }
      #groundPropertiesPreviewScreen .ground-property-table td { border: 0; padding: 5px 8px; overflow-wrap: anywhere; }
      #groundPropertiesPreviewScreen .ground-property-table td::before { content: attr(data-label) ": "; color: #ffb360; font-weight: bold; }
      #groundPropertiesPreviewScreen .ground-property-table td:last-child::before { content: none; }
    }`;
  document.head.append(propertyStyle);
  const propertyBubble = document.createElement("button");
  propertyBubble.type = "button";
  propertyBubble.className = "home-role-button company-role-bubble ground-breakers-centered ground-breakers-resources";
  propertyBubble.textContent = "Property Management";
  get("groundBreakersForemanScreen").querySelector(".ground-breakers-menu").append(propertyBubble);
  const propertyScreen = document.createElement("section");
  propertyScreen.id = "groundPropertiesPreviewScreen";
  propertyScreen.className = "screen ground-screen hidden";
  propertyScreen.innerHTML = `<div class="section-heading"><h2>Property Management</h2>
      <button id="groundPropertiesBack" class="button button-secondary" type="button">Back to Foreman</button></div>
    <p class="ground-notice">LOCAL PREVIEW ONLY: use fictional information. Properties stay in memory until reload and are not sent or saved. No one is signed in.</p>
    <div id="groundPropertyMenu" class="home-role-grid ground-breakers-menu ground-property-menu">
      <button id="groundPropertyPidBubble" class="home-role-button company-role-bubble ground-breakers-resources" type="button">PID</button>
      <button id="groundPropertyAdd" class="home-role-button company-role-bubble ground-breakers-resources" type="button">Add Property</button>
      <button id="groundPropertyView" class="home-role-button company-role-bubble ground-breakers-centered ground-breakers-resources" type="button">View Properties</button>
    </div>
    <div id="groundPropertyListPanel" class="panel hidden">
      <div class="section-heading"><h3>Properties</h3><button id="groundPropertiesRefresh" class="button button-secondary" type="button">Refresh</button></div>
      <p id="groundPropertiesStatus" class="ground-notice" role="status" aria-live="polite"></p>
      <div id="groundPropertiesList"></div>
      <label for="groundPropertyDestinations">Active destination preview</label>
      <select id="groundPropertyDestinations"></select>
      <p class="helper">Only active properties appear in this fictional preview. Real Ground Breakers load submission is not set up.</p>
    </div>
    <div id="groundPidListPanel" class="panel hidden">
      <button id="groundPidAdd" class="button button-primary" type="button">+ Add</button>
      <h3>Sample PIDs</h3>
      <p class="helper">Company details are fictional and stay only in this tab. Existing property PIDs without company details show Not set.</p>
      <div id="groundPidList"></div>
    </div>
    <form id="groundPidForm" class="panel hidden" autocomplete="off">
      <h3 id="groundPidFormTitle">Add sample PID</h3>
      <p class="helper">Use fictional information only. Nothing is sent or saved beyond this tab.</p>
      <label for="groundPidValue">PID</label><input id="groundPidValue" required aria-describedby="groundPidHelp">
      <p id="groundPidHelp" class="helper">Enter 1-10 characters. Letters, numbers and other characters are allowed; PIDs are compared exactly.</p>
      <label for="groundPidCompany">Company name</label><input id="groundPidCompany" required>
      <label for="groundPidContact">Contact name</label><input id="groundPidContact">
      <label for="groundPidPhone">Contact phone</label><input id="groundPidPhone" type="tel">
      <label for="groundPidEmail">Contact email</label><input id="groundPidEmail" type="email">
      <label for="groundPidComments">Comments</label><textarea id="groundPidComments" rows="3" aria-describedby="groundPidWords"></textarea>
      <p id="groundPidWords" class="helper" role="status">0 / 250 words</p>
      <p id="groundPidError" class="five-star-auth-error hidden" role="alert"></p>
      <p id="groundPidFeedback" class="ground-notice" role="status"></p>
      <div class="crew-edit-actions"><button class="button button-primary" type="submit">Save sample</button>
      <button id="groundPidCreateProperty" class="button button-secondary" type="button">Create Property</button>
      <button id="groundPidCancel" class="button button-secondary" type="button">Cancel</button></div>
    </form>
    <form id="groundPropertyForm" class="panel hidden" autocomplete="off">
      <h3 id="groundPropertyHeading">Add property</h3>
      <p class="helper">Use fictional details only. Changes are temporary and do not create a real property.</p>
      <p id="groundPropertyPidDraftNotice" class="helper hidden">The PID and contact fields came from the sample PID draft. Saving this property also saves that PID draft in this tab. To change its PID, return to the PID editor.</p>
      <label for="groundPropertyPid">PID</label><input id="groundPropertyPid" type="text" required aria-describedby="groundPropertyPidHelp">
      <p id="groundPropertyPidHelp" class="helper">Enter 1-10 characters. Letters, numbers and other characters are allowed; PIDs are compared exactly.</p>
      <label for="groundPropertyCategory">Property category</label>
      <select id="groundPropertyCategory" required><option value="">Select a category</option>${propertyCategories.map(category => `<option>${category}</option>`).join("")}</select>
      <label for="groundPropertyStatus">Property status</label>
      <select id="groundPropertyStatus">${propertyStatuses.map(status => `<option${status === "Not set" ? " selected" : ""}>${status}</option>`).join("")}</select>
      <div class="two-column"><div><label for="groundPropertyOwner">Name</label><input id="groundPropertyOwner" required></div>
      <div><label for="groundPropertyPhone">Phone number</label><input id="groundPropertyPhone" type="tel" required></div></div>
      <label for="groundPropertyEmail">Email (optional)</label><input id="groundPropertyEmail" type="email">
      <label for="groundPropertyAddress">Address</label><input id="groundPropertyAddress" required>
      <label for="groundPropertyNotes">Property notes (optional)</label><textarea id="groundPropertyNotes" rows="3"></textarea>
      <p id="groundPropertyError" class="five-star-auth-error hidden" role="alert"></p>
      <div class="crew-edit-actions"><button class="button button-primary" type="submit">Save sample</button>
      <button id="groundPropertyCancel" class="button button-secondary" type="button">Cancel</button></div>
    </form>`;
  get("groundBreakersForemanScreen").after(propertyScreen);
  screens.push("groundPropertiesPreviewScreen");
  const sampleProperties = [
    { id: 1, pid: "HAUL-00001", category: "Haul", status: "Active", owner: "Sample Owner A", phone: "(000) 555-0101", email: "", address: "Sample address A", notes: "" },
    { id: 2, pid: "BUILD-0001", category: "Construction", status: "Inactive", owner: "Sample Owner B", phone: "(000) 555-0102", email: "", address: "Sample address B", notes: "" },
    { id: 3, pid: "EPA-000001", category: "EPA", status: "Not set", owner: "Sample Owner C", phone: "(000) 555-0103", email: "", address: "Sample address C", notes: "" }
  ];
  const samplePids = sampleProperties.map(property => {
    property.pidRecordId = property.id;
    return { id: property.id, pid: property.pid, company: "", contact: "", phone: "", email: "", comments: "" };
  });
  let nextPidId = 4;
  const activeSampleProperties = () => sampleProperties.filter(property => property.status === "Active")
    .sort((a, b) => a.pid.localeCompare(b.pid));
  let nextPropertyId = 4;
  let editingPropertyId = null;
  let editingPidId = null;
  let propertyView = "menu";
  let propertyEditorOrigin = "menu";
  const propertyForm = get("groundPropertyForm");
  const propertyPid = get("groundPropertyPid");
  const pidForm = get("groundPidForm");
  const pidValue = get("groundPidValue");
  function showPropertyView(view) {
    propertyView = view;
    get("groundPropertyMenu").classList.toggle("hidden", view !== "menu");
    get("groundPropertyListPanel").classList.toggle("hidden", view !== "list");
    propertyForm.classList.toggle("hidden", view !== "editor");
    get("groundPidListPanel").classList.toggle("hidden", view !== "pidList");
    pidForm.classList.toggle("hidden", view !== "pidEditor");
    get("groundPropertiesBack").textContent = view === "menu" ? "Back to Foreman"
      : view === "editor" && propertyEditorOrigin === "list" ? "Back to Properties"
      : view === "editor" && propertyEditorOrigin === "pidEditor" ? "Back to PID Editor"
      : view === "pidEditor" ? "Back to PIDs" : "Back to Property Management";
  }
  const pidSegmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
  function validatePid(input) {
    const error = !pidSegmenter ? "This browser cannot validate PID length. Use a supported browser."
      : [...pidSegmenter.segment(input.value)].length > 10 ? "Enter no more than 10 characters." : "";
    input.setCustomValidity(error);
  }
  const validatePropertyPid = () => validatePid(propertyPid);
  propertyPid.addEventListener("input", validatePropertyPid);
  pidValue.addEventListener("input", () => validatePid(pidValue));
  function validatePidComments() {
    const comments = get("groundPidComments");
    const count = countWords(comments.value);
    get("groundPidWords").textContent = `${count} / 250 words`;
    comments.setCustomValidity(count > 250 ? "Enter no more than 250 words." : "");
  }
  get("groundPidComments").addEventListener("input", validatePidComments);
  function closePidEditor() {
    pidForm.reset();
    pidValue.setCustomValidity("");
    get("groundPidComments").setCustomValidity("");
    get("groundPidError").classList.add("hidden");
    get("groundPidFeedback").textContent = "";
    editingPidId = null;
  }
  function readPidDraft() {
    return { pid: pidValue.value, company: get("groundPidCompany").value.trim(), contact: get("groundPidContact").value.trim(),
      phone: get("groundPidPhone").value.trim(), email: get("groundPidEmail").value.trim(), comments: get("groundPidComments").value.trim() };
  }
  function pidDraftError(values) {
    if (!values.company) return "Enter a company name.";
    if (samplePids.some(record => record.id !== editingPidId && record.pid === values.pid)) return "That PID is already in use in this preview.";
    if (editingPidId !== null && !samplePids.some(record => record.id === editingPidId)) return "This sample PID is no longer available. Return to the list and try again.";
    return "";
  }
  function commitPidDraft(values) {
    if (editingPidId === null) {
      const record = { id: nextPidId++, ...values };
      samplePids.push(record);
      return record;
    }
    const record = samplePids.find(item => item.id === editingPidId);
    Object.assign(record, values);
    sampleProperties.filter(property => property.pidRecordId === record.id).forEach(property => { property.pid = values.pid; });
    return record;
  }
  function renderPidList() {
    const rows = [...samplePids].sort((a, b) => a.pid.localeCompare(b.pid));
    get("groundPidList").innerHTML = rows.length ? `<div class="lawn-table-wrap"><table class="report-table ground-property-table">
      <thead><tr><th scope="col">PID</th><th scope="col">Company name</th><th scope="col">Actions</th></tr></thead>
      <tbody>${rows.map(row => `<tr><td data-label="PID">${escapeHtml(row.pid)}</td><td data-label="Company name">${escapeHtml(row.company || "Not set")}</td>
        <td><button class="button button-secondary" type="button" data-ground-pid-edit="${row.id}" aria-label="View or edit sample PID ${escapeHtml(row.pid)}">View / Edit</button></td></tr>`).join("")}</tbody>
      </table></div>` : '<p class="helper">No sample PIDs yet.</p>';
  }
  function openPidEditor(record) {
    closePidEditor();
    editingPidId = record ? record.id : null;
    get("groundPidFormTitle").textContent = record ? "View / Edit sample PID" : "Add sample PID";
    for (const [id, key] of [["groundPidValue", "pid"], ["groundPidCompany", "company"], ["groundPidContact", "contact"],
      ["groundPidPhone", "phone"], ["groundPidEmail", "email"], ["groundPidComments", "comments"]]) {
      get(id).value = record ? record[key] : "";
    }
    validatePid(pidValue);
    validatePidComments();
    showPropertyView("pidEditor");
    pidValue.focus();
  }
  function closePropertyEditor() {
    propertyForm.reset();
    propertyPid.readOnly = false;
    propertyPid.setCustomValidity("");
    propertyForm.classList.add("hidden");
    get("groundPropertyError").classList.add("hidden");
    editingPropertyId = null;
  }
  function renderProperties() {
    const list = get("groundPropertiesList");
    list.innerHTML = propertyCategories.map(category => {
      const entries = sampleProperties.filter(property => property.category === category)
        .sort((a, b) => a.pid.localeCompare(b.pid));
      return `<section class="ground-property-category"><h3>${escapeHtml(category)}</h3>${entries.length
        ? `<div class="lawn-table-wrap"><table class="report-table ground-property-table">
          <thead><tr><th scope="col">PID</th><th scope="col">Address</th><th scope="col">Name</th><th scope="col">Phone</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
          <tbody>${entries.map(property => `<tr><td data-label="PID">${escapeHtml(property.pid)}</td><td data-label="Address">${escapeHtml(property.address)}</td>
          <td data-label="Name">${escapeHtml(property.owner)}</td><td data-label="Phone">${escapeHtml(property.phone)}</td>
          <td data-label="Status">${escapeHtml(property.status)}</td><td><button class="button button-secondary" type="button" data-ground-property-edit="${property.id}" aria-label="View or edit sample property ${escapeHtml(property.pid)}">View / Edit</button></td></tr>`).join("")}</tbody></table></div>`
        : '<p class="helper">No sample properties in this category.</p>'}</section>`;
    }).join("");
    const destinations = get("groundPropertyDestinations");
    const activeProperties = activeSampleProperties();
    destinations.replaceChildren(new Option(activeProperties.length ? "Select a fictional active destination" : "No fictional active destinations", ""));
    activeProperties.forEach(property => destinations.add(new Option(`${property.pid} - ${property.address} (${property.category})`, String(property.id))));
    destinations.disabled = activeProperties.length === 0;
    get("groundPropertiesStatus").textContent = `${sampleProperties.length} fictional propert${sampleProperties.length === 1 ? "y" : "ies"}. Changes are not saved.`;
  }
  function openPropertyEditor(property, origin = property ? "list" : "menu") {
    propertyEditorOrigin = origin;
    closePropertyEditor();
    editingPropertyId = property?.id ?? null;
    get("groundPropertyHeading").textContent = property ? "View / Edit sample property" : "Add sample property";
    for (const [id, key] of [["groundPropertyPid", "pid"], ["groundPropertyCategory", "category"], ["groundPropertyStatus", "status"],
      ["groundPropertyOwner", "owner"], ["groundPropertyPhone", "phone"], ["groundPropertyEmail", "email"],
      ["groundPropertyAddress", "address"], ["groundPropertyNotes", "notes"]]) {
      get(id).value = property ? property[key] : id === "groundPropertyStatus" ? "Not set" : "";
    }
    get("groundPropertyPidDraftNotice").classList.toggle("hidden", origin !== "pidEditor");
    if (origin === "pidEditor") {
      const draft = readPidDraft();
      propertyPid.value = draft.pid;
      propertyPid.readOnly = true;
      get("groundPropertyOwner").value = draft.contact;
      get("groundPropertyPhone").value = draft.phone;
      get("groundPropertyEmail").value = draft.email;
    }
    showPropertyView("editor");
    validatePropertyPid();
    propertyPid.focus();
  }
  propertyBubble.addEventListener("click", () => {
    closePropertyEditor();
    closePidEditor();
    renderProperties();
    showPropertyView("menu");
    showScreen("groundPropertiesPreviewScreen");
  });
  get("groundPropertiesBack").addEventListener("click", () => {
    if (propertyView === "editor") {
      if (!window.confirm("Discard the open sample property form?")) return;
      closePropertyEditor();
      showPropertyView(propertyEditorOrigin);
    } else if (propertyView === "pidEditor") {
      if (!window.confirm("Discard the open sample PID form?")) return;
      closePidEditor();
      showPropertyView("pidList");
    } else if (propertyView === "list" || propertyView === "pidList") showPropertyView("menu");
    else showScreen("groundBreakersForemanScreen");
  });
  get("groundPropertiesRefresh").addEventListener("click", renderProperties);
  get("groundPropertyAdd").addEventListener("click", () => openPropertyEditor(null));
  get("groundPropertyView").addEventListener("click", () => {
    renderProperties();
    showPropertyView("list");
  });
  get("groundPropertyPidBubble").addEventListener("click", () => {
    renderPidList();
    showPropertyView("pidList");
  });
  get("groundPidAdd").addEventListener("click", () => openPidEditor(null));
  get("groundPidCreateProperty").addEventListener("click", () => {
    validatePid(pidValue);
    validatePidComments();
    const error = get("groundPidError");
    error.classList.add("hidden");
    if (!pidForm.reportValidity()) {
      error.textContent = "Complete the PID and company name and correct any invalid fields before creating a sample property.";
      error.classList.remove("hidden");
      return;
    }
    const draft = readPidDraft();
    const problem = pidDraftError(draft);
    if (problem || (editingPidId !== null && sampleProperties.some(property => property.pidRecordId === editingPidId))) {
      error.textContent = problem || "A sample property already uses this PID. View or edit that property instead.";
      error.classList.remove("hidden");
      return;
    }
    get("groundPidFeedback").textContent = "";
    openPropertyEditor(null, "pidEditor");
  });
  get("groundPidCancel").addEventListener("click", () => {
    closePidEditor();
    showPropertyView("pidList");
  });
  get("groundPidList").addEventListener("click", event => {
    const button = event.target.closest("[data-ground-pid-edit]");
    if (!button) return;
    const record = samplePids.find(item => item.id === Number(button.dataset.groundPidEdit));
    if (record) openPidEditor(record);
  });
  pidForm.addEventListener("submit", event => {
    event.preventDefault();
    validatePid(pidValue);
    validatePidComments();
    if (!pidForm.reportValidity()) return;
    const values = readPidDraft();
    const error = get("groundPidError");
    const problem = pidDraftError(values);
    if (problem) {
      error.textContent = problem;
      error.classList.remove("hidden");
      return;
    }
    commitPidDraft(values);
    closePidEditor();
    renderPidList();
    renderProperties();
    showPropertyView("pidList");
  });
  get("groundPropertyCancel").addEventListener("click", () => {
    closePropertyEditor();
    showPropertyView(propertyEditorOrigin);
  });
  get("groundPropertiesList").addEventListener("click", event => {
    const button = event.target.closest("[data-ground-property-edit]");
    if (!button) return;
    const property = sampleProperties.find(item => item.id === Number(button.dataset.groundPropertyEdit));
    if (property) openPropertyEditor(property);
  });
  propertyForm.addEventListener("submit", event => {
    event.preventDefault();
    validatePropertyPid();
    if (!propertyForm.reportValidity()) return;
    const pid = propertyPid.value;
    const category = get("groundPropertyCategory").value;
    const status = get("groundPropertyStatus").value;
    const owner = get("groundPropertyOwner").value.trim();
    const phone = get("groundPropertyPhone").value.trim();
    const address = get("groundPropertyAddress").value.trim();
    const error = get("groundPropertyError");
    if (!propertyCategories.includes(category) || !propertyStatuses.includes(status) || !owner || !phone || !address) {
      error.textContent = "Enter a name, phone number and address, and select a valid category and status.";
      error.classList.remove("hidden");
      return;
    }
    if (sampleProperties.some(property => property.id !== editingPropertyId && property.pid === pid)) {
      error.textContent = "That PID is already in use in this preview.";
      error.classList.remove("hidden");
      return;
    }
    const values = { pid, category, status, owner, phone, address,
      email: get("groundPropertyEmail").value.trim(), notes: get("groundPropertyNotes").value.trim() };
    let property = null;
    if (editingPropertyId !== null) {
      property = sampleProperties.find(item => item.id === editingPropertyId);
      if (!property) {
        error.textContent = "This sample property is no longer available. Refresh and try again.";
        error.classList.remove("hidden");
        return;
      }
    }
    let pidRecord;
    if (propertyEditorOrigin === "pidEditor") {
      const draft = readPidDraft();
      const problem = pidDraftError(draft);
      if (!pidForm.checkValidity() || problem || pid !== draft.pid ||
        (editingPidId !== null && sampleProperties.some(item => item.pidRecordId === editingPidId))) {
        error.textContent = problem || "The PID draft is invalid, changed, or already linked to a property. Return to the PID editor.";
        error.classList.remove("hidden");
        return;
      }
      pidRecord = commitPidDraft(draft);
      editingPidId = pidRecord.id;
    } else pidRecord = samplePids.find(record => record.pid === pid);
    if (!pidRecord && property) {
      pidRecord = samplePids.find(record => record.id === property.pidRecordId);
      if (pidRecord) pidRecord.pid = pid;
    }
    if (!pidRecord) {
      pidRecord = { id: nextPidId++, pid, company: "", contact: "", phone: "", email: "", comments: "" };
      samplePids.push(pidRecord);
    }
    if (property) Object.assign(property, values, { pidRecordId: pidRecord.id });
    else sampleProperties.push({ id: nextPropertyId++, ...values, pidRecordId: pidRecord.id });
    closePropertyEditor();
    renderProperties();
    if (propertyEditorOrigin === "pidEditor") {
      get("groundPidFormTitle").textContent = "View / Edit sample PID";
      get("groundPidFeedback").textContent = "Sample PID and property saved in this tab only. Nothing was sent.";
      renderPidList();
      showPropertyView("pidEditor");
    } else showPropertyView("list");
  });

  const newLoadStyle = document.createElement("style");
  newLoadStyle.textContent = `
    #groundNewLoadPreviewScreen .panel { max-width: 700px; margin: 0 auto; }
    #groundNewLoadPreviewScreen input, #groundNewLoadPreviewScreen select, #groundNewLoadPreviewScreen button { box-sizing: border-box; max-width: 100%; min-width: 0; min-height: 48px; font-size: 16px; }
    #groundNewLoadPreviewScreen input, #groundNewLoadPreviewScreen select { width: 100%; background: #171615; border-color: #80502c; color: #fff3e6; }
    #groundNewLoadPreviewScreen .ground-load-stamp { display: flex; flex-direction: column; gap: 8px; }
    #groundNewLoadPreviewScreen .ground-load-stamp button { width: 100%; }
    #groundNewLoadPreviewScreen .ground-load-stamp + label { margin-top: 16px; }
  `;
  document.head.append(newLoadStyle);
  const newLoadScreen = document.createElement("section");
  newLoadScreen.id = "groundNewLoadPreviewScreen";
  newLoadScreen.className = "screen ground-screen hidden";
  newLoadScreen.innerHTML = `<div class="section-heading"><h2>New Load</h2>
      <button id="groundNewLoadBack" class="button button-secondary" type="button">Back to Truck Driver</button></div>
    <form id="groundNewLoadForm" class="panel" autocomplete="off">
      <p class="ground-notice">LOCAL PREVIEW ONLY: use fictional details. No one is signed in. Sample loads stay in this tab until reload; nothing is sent or saved to a server.</p>
      <label for="groundNewLoadDriver">Driver</label><input id="groundNewLoadDriver" readonly>
      <label for="groundNewLoadTruck">Truck number</label><input id="groundNewLoadTruck" readonly>
      <label for="groundNewLoadPid">Property PID</label><select id="groundNewLoadPid" required aria-describedby="groundNewLoadPidStatus"></select>
      <p id="groundNewLoadPidStatus" class="helper" role="status" aria-live="polite"></p>
      <label for="groundNewLoadDate">Load date</label>
      <div class="ground-load-stamp"><input id="groundNewLoadDate" type="date" required>
        <button id="groundNewLoadToday" class="button button-secondary" type="button">Set to Today</button></div>
      <label for="groundNewLoadPickup">Pickup date and time</label>
      <div class="ground-load-stamp"><input id="groundNewLoadPickup" type="datetime-local" required>
        <button id="groundNewLoadPickupNow" class="button button-secondary" type="button">Set pickup to Now</button></div>
      <label for="groundNewLoadDropoff">Drop-off date and time</label>
      <div class="ground-load-stamp"><input id="groundNewLoadDropoff" type="datetime-local" required>
        <button id="groundNewLoadDropoffNow" class="button button-secondary" type="button">Set drop-off to Now</button></div>
      <p class="helper">Pickup and drop-off timestamps are illustrative; how they relate to the load date has not been configured.</p>
      <label for="groundNewLoadMaterial">Material</label>
      <select id="groundNewLoadMaterial" required aria-describedby="groundNewLoadMaterialStatus"></select>
      <p id="groundNewLoadMaterialStatus" class="helper" role="status" aria-live="polite"></p>
      <button class="button button-primary" type="submit">Submit sample load</button>
      <p id="groundNewLoadStatus" class="ground-notice" role="status">Real load submission is not available.</p>
    </form>`;
  get("groundBreakersCrewScreen").after(newLoadScreen);
  screens.push("groundNewLoadPreviewScreen");
  const previewSubmittedLoads = [];
  function refreshNewLoadPids() {
    const select = get("groundNewLoadPid");
    const previous = select.value;
    const active = activeSampleProperties();
    select.replaceChildren(new Option(active.length ? "Select an active sample PID" : "No active sample properties available", ""));
    active.forEach(property => select.add(new Option(`${property.pid} - ${property.address} (${property.category})`, String(property.id))));
    select.disabled = active.length === 0;
    if (previous && active.some(property => String(property.id) === previous)) select.value = previous;
    get("groundNewLoadPidStatus").textContent = previous && !select.value
      ? "The previously selected sample property is no longer active. Select an active PID."
      : active.length ? "Only active fictional properties are shown." : "No active fictional properties are available.";
  }
  function refreshNewLoadMaterials() {
    const select = get("groundNewLoadMaterial");
    const previous = select.value;
    select.replaceChildren(new Option(sampleMaterials.length ? "Select a fictional sample material" : "No fictional materials available", ""));
    sampleMaterials.forEach(material => select.add(new Option(material, material)));
    select.disabled = sampleMaterials.length === 0;
    if (sampleMaterials.includes(previous)) select.value = previous;
    get("groundNewLoadMaterialStatus").textContent = sampleMaterials.length
      ? "Fictional choices are managed under Resources and disappear on reload."
      : "No fictional materials are available. Add one under Resources.";
  }
  driverButtons[0].addEventListener("click", event => {
    event.stopImmediatePropagation();
    if (!previewDriver) {
      get("groundBreakersLoginScreen").querySelector(".ground-login-notice").textContent =
        "Local sample driver context is unavailable. Select Preview Truck Driver; no real sign-in is configured.";
      showScreen("groundBreakersLoginScreen");
      return;
    }
    get("groundNewLoadDriver").value = previewDriver.name;
    get("groundNewLoadTruck").value = previewDriver.truck;
    driverNotice.textContent = "";
    refreshNewLoadPids();
    refreshNewLoadMaterials();
    showScreen("groundNewLoadPreviewScreen");
  }, true);
  get("groundNewLoadBack").addEventListener("click", () => showScreen("groundBreakersCrewScreen"));
  get("groundNewLoadToday").addEventListener("click", () => { get("groundNewLoadDate").value = todayLocal(); });
  const stampNow = id => {
    const now = new Date();
    get(id).value = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };
  get("groundNewLoadPickupNow").addEventListener("click", () => stampNow("groundNewLoadPickup"));
  get("groundNewLoadDropoffNow").addEventListener("click", () => stampNow("groundNewLoadDropoff"));
  get("groundNewLoadForm").addEventListener("submit", event => {
    event.preventDefault();
    refreshNewLoadPids();
    const form = get("groundNewLoadForm");
    const property = activeSampleProperties().find(item => String(item.id) === get("groundNewLoadPid").value);
    if (!previewDriver || !property) {
      get("groundNewLoadStatus").textContent = "No sample load added. Select an active sample PID and use the fictional driver preview.";
      return;
    }
    if (!sampleMaterials.includes(get("groundNewLoadMaterial").value)) {
      get("groundNewLoadStatus").textContent = "No sample load added. Select a current fictional material from Resources.";
      return;
    }
    if (!form.reportValidity()) {
      get("groundNewLoadStatus").textContent = "Complete all required sample fields before submitting.";
      return;
    }
    previewSubmittedLoads.push({
      driverId: previewDriver.id, driver: previewDriver.name, truck: previewDriver.truck,
      pid: property.pid, submittedDay: todayLocal(), date: get("groundNewLoadDate").value,
      pickup: get("groundNewLoadPickup").value, dropoff: get("groundNewLoadDropoff").value,
      material: get("groundNewLoadMaterial").value
    });
    form.reset();
    get("groundNewLoadStatus").textContent = "Real load submission is not available.";
    driverNotice.textContent = "Fictional sample load added to Today's Loads in this tab only. Nothing was sent.";
    showScreen("groundBreakersCrewScreen");
  });

  const todayLoadStyle = document.createElement("style");
  todayLoadStyle.textContent = `
    #groundTodayLoadsPreviewScreen .ground-today-group { margin: 20px 0; padding: 16px; border: 1px solid #80502c; border-radius: 9px; background: #26221f; }
    #groundTodayLoadsPreviewScreen .ground-today-group h3 { color: #ffb360; overflow-wrap: anywhere; }
    #groundTodayLoadsPreviewScreen .ground-today-table { min-width: 640px; }
    #groundTodayLoadsPreviewScreen .ground-today-table th { background: #382b21; color: #ffb360; }
    #groundTodayLoadsPreviewScreen .ground-today-table td { color: #fff3e6; }
    @media screen and (max-width: 560px) {
      #groundTodayLoadsPreviewScreen .ground-today-table, #groundTodayLoadsPreviewScreen .ground-today-table tbody,
      #groundTodayLoadsPreviewScreen .ground-today-table tr, #groundTodayLoadsPreviewScreen .ground-today-table td { display: block; min-width: 0; }
      #groundTodayLoadsPreviewScreen .ground-today-table thead { display: none; }
      #groundTodayLoadsPreviewScreen .ground-today-table tr { margin-bottom: 10px; border: 1px solid #80502c; }
      #groundTodayLoadsPreviewScreen .ground-today-table td { border: 0; padding: 5px 8px; overflow-wrap: anywhere; }
      #groundTodayLoadsPreviewScreen .ground-today-table td::before { content: attr(data-label) ": "; color: #ffb360; font-weight: bold; }
    }
    @media print {
      body.printing-ground-today { background: white !important; }
      body.printing-ground-today > :not(.app-shell), body.printing-ground-today .app-shell > :not(#groundTodayLoadsPreviewScreen),
      body.printing-ground-today #groundTodayLoadsPreviewScreen > :not(#groundTodayLoadsPrint) { display: none !important; }
      body.printing-ground-today::before, body.printing-ground-today::after { display: none !important; }
      body.printing-ground-today * { visibility: hidden !important; }
      body.printing-ground-today #groundTodayLoadsPrint, body.printing-ground-today #groundTodayLoadsPrint * { visibility: visible !important; }
      body.printing-ground-today #groundTodayLoadsPrint { display: block !important; position: absolute; inset: 0 auto auto 0; width: 100%; background: white; color: black; }
      body.printing-ground-today #groundTodayLoadsPrint .lawn-table-wrap { overflow: visible; }
      body.printing-ground-today #groundTodayLoadsPrint table { width: 100%; min-width: 0; table-layout: fixed; border-collapse: collapse; background: white; color: black; }
      body.printing-ground-today #groundTodayLoadsPrint th, body.printing-ground-today #groundTodayLoadsPrint td { border: 1px solid #777; padding: 4px; font-size: 9px; overflow-wrap: anywhere; color: black; }
      body.printing-ground-today #groundTodayLoadsPrint th { background: #ddd; }
      body.printing-ground-today #groundTodayLoadsPrint thead { display: table-header-group; }
      body.printing-ground-today #groundTodayLoadsPrint tr { break-inside: avoid; page-break-inside: avoid; }
    }`;
  document.head.append(todayLoadStyle);
  const todayLoadScreen = document.createElement("section");
  todayLoadScreen.id = "groundTodayLoadsPreviewScreen";
  todayLoadScreen.className = "screen ground-screen hidden";
  todayLoadScreen.innerHTML = `<div class="section-heading"><h2>Today's Loads</h2>
      <button id="groundTodayLoadsBack" class="button button-secondary" type="button">Back to Truck Driver</button></div>
    <div class="panel">
      <p class="ground-notice">LOCAL PREVIEW ONLY: fictional sample loads in this tab disappear on reload. No real loads are sent or saved.</p>
      <p class="helper">Shows this sample driver's loads submitted on the current local day, grouped by PID. The entered load date is shown in each row.</p>
      <button id="groundTodayLoadsRefresh" class="button button-secondary" type="button">Refresh</button>
      <p id="groundTodayLoadsStatus" class="ground-notice" role="status" aria-live="polite"></p>
      <div id="groundTodayLoadsList"></div>
    </div><div id="groundTodayLoadsPrint" class="hidden"></div>`;
  newLoadScreen.after(todayLoadScreen);
  screens.push("groundTodayLoadsPreviewScreen");
  let todayLoadsDate = "";
  let todayLoadsDriver = "";
  let todayLoadsGroups = [];
  function todayLoadsTable(rows) {
    return `<div class="lawn-table-wrap"><table class="report-table ground-today-table">
      <thead><tr><th scope="col">Truck</th><th scope="col">Load date</th><th scope="col">Pickup</th><th scope="col">Drop-off</th><th scope="col">Material</th></tr></thead>
      <tbody>${rows.map(row => `<tr><td data-label="Truck">${escapeHtml(row.truck)}</td><td data-label="Load date">${escapeHtml(formatDisplayDate(row.date))}</td>
        <td data-label="Pickup">${escapeHtml(row.pickup.replace("T", " "))}</td><td data-label="Drop-off">${escapeHtml(row.dropoff.replace("T", " "))}</td>
        <td data-label="Material">${escapeHtml(row.material)}</td></tr>`).join("")}</tbody></table></div>`;
  }
  function renderTodayLoads() {
    todayLoadsDate = todayLocal();
    todayLoadsDriver = previewDriver ? previewDriver.id : "";
    const rows = previewSubmittedLoads.filter(row => row.driverId === todayLoadsDriver && row.submittedDay === todayLoadsDate);
    const groups = new Map();
    for (const row of rows) {
      if (!groups.has(row.pid)) groups.set(row.pid, []);
      groups.get(row.pid).push(row);
    }
    todayLoadsGroups = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    get("groundTodayLoadsStatus").textContent = rows.length
      ? `${rows.length} fictional sample load${rows.length === 1 ? "" : "s"} submitted today by ${previewDriver.name}.`
      : "No fictional sample loads submitted today by this sample driver.";
    get("groundTodayLoadsList").innerHTML = todayLoadsGroups.map(([pid, groupRows], index) => `<section class="ground-today-group">
      <div class="section-heading"><h3>PID ${escapeHtml(pid)}</h3>
      <button type="button" class="button button-secondary" data-ground-today-print="${index}">Print / Save as PDF</button></div>
      ${todayLoadsTable(groupRows)}</section>`).join("");
  }
  driverButtons[1].addEventListener("click", event => {
    event.stopImmediatePropagation();
    if (!previewDriver) {
      get("groundBreakersLoginScreen").querySelector(".ground-login-notice").textContent =
        "Local sample driver context is unavailable. Select Preview Truck Driver; no real sign-in is configured.";
      showScreen("groundBreakersLoginScreen");
      return;
    }
    renderTodayLoads();
    showScreen("groundTodayLoadsPreviewScreen");
  }, true);
  get("groundTodayLoadsBack").addEventListener("click", () => showScreen("groundBreakersCrewScreen"));
  get("groundTodayLoadsRefresh").addEventListener("click", renderTodayLoads);
  const clearTodayLoadsPrint = () => {
    document.body.classList.remove("printing-ground-today");
    get("groundTodayLoadsPrint").replaceChildren();
  };
  get("groundTodayLoadsList").addEventListener("click", event => {
    const button = event.target.closest("[data-ground-today-print]");
    if (!button) return;
    if (!previewDriver || previewDriver.id !== todayLoadsDriver || todayLocal() !== todayLoadsDate) {
      renderTodayLoads();
      get("groundTodayLoadsStatus").textContent = "The day or sample driver changed. The list has been refreshed; choose a PID to print.";
      return;
    }
    const group = todayLoadsGroups[Number(button.dataset.groundTodayPrint)];
    if (!group) return;
    get("groundTodayLoadsPrint").innerHTML = `<h2>Ground Breakers - Fictional Today's Loads</h2>
      <p>Sample driver: ${escapeHtml(previewDriver.name)} · PID ${escapeHtml(group[0])} · Submitted on ${escapeHtml(formatDisplayDate(todayLoadsDate))} · Fictional samples only</p>
      ${todayLoadsTable(group[1])}`;
    document.body.classList.add("printing-ground-today");
    try {
      window.print();
    } catch (error) {
      clearTodayLoadsPrint();
      console.error("Could not open sample driver load print dialog.", error);
      get("groundTodayLoadsStatus").textContent = "Could not open the print dialog. Check your browser and try again.";
    }
  });
  window.addEventListener("afterprint", clearTodayLoadsPrint);

  const historyStyle = document.createElement("style");
  historyStyle.textContent = `
    #groundHistoryPreviewScreen .ground-history-group { margin-top: 20px; padding: 16px; border: 1px solid #80502c; border-radius: 9px; background: #26221f; }
    #groundHistoryPreviewScreen .ground-history-group h3, #groundHistoryPreviewScreen .ground-history-group h4 { color: #ffb360; }
    #groundHistoryPreviewScreen .ground-history-table { min-width: 640px; }
    #groundHistoryPreviewScreen .ground-history-table th { background: #382b21; color: #ffb360; }
    #groundHistoryPreviewScreen .ground-history-table td { color: #fff3e6; }
    #groundHistoryPreviewScreen .ground-history-selection { margin: 16px 0; padding: 12px; border: 1px solid #80502c; border-radius: 9px; }
    #groundHistoryPreviewScreen .ground-history-selection label { display: flex; align-items: center; gap: 10px; min-height: 44px; cursor: pointer; }
    #groundHistoryPreviewScreen .ground-history-selection input[type="checkbox"] { width: 20px; height: 20px; margin: 0; flex: none; }
    #groundHistoryPreviewScreen .ground-history-selection button { max-width: 100%; }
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
      <label for="groundHistoryDate">Report date</label><input id="groundHistoryDate" type="date" required>
      <div class="crew-edit-actions"><button id="groundHistoryRefresh" class="button button-secondary" type="button">Refresh</button></div>
      <p class="helper">Samples use pickup date for older examples and the entered load date for new submissions. Older examples appear under each pickup and drop-off PID; new submissions use their selected PID. Print / Save as PDF opens your browser's print dialog for one driver and PID.</p>
      <p id="groundHistoryStatus" class="ground-notice" role="status" aria-live="polite"></p>
      <fieldset class="ground-history-selection">
        <legend>Select sample drivers to print</legend>
        <label><input id="groundHistorySelectAll" type="checkbox" disabled> Select all drivers</label>
        <div id="groundHistoryDrivers"></div>
        <button id="groundHistoryPrintSelected" class="button button-secondary" type="button" disabled>Print Selected / Save as PDF</button>
        <p id="groundHistorySelectionStatus" class="helper" role="status" aria-live="polite">Refresh a date with samples to select drivers.</p>
      </fieldset>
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
    { day: sampleToday, driverId: "sample-a", driver: "Sample Driver A", truck: "Sample 01", pickup: "000101", pickupTime: "08:00", dropoff: "000102", dropoffTime: "08:45", material: "Sample material A" },
    { day: sampleToday, driverId: "sample-a", driver: "Sample Driver A", truck: "Sample 01", pickup: "000101", pickupTime: "10:00", dropoff: "000101", dropoffTime: "10:30", material: "Sample material B" },
    { day: sampleToday, driverId: "sample-b", driver: "Sample Driver B", truck: "Sample 02", pickup: "000101", pickupTime: "09:00", dropoff: "000103", dropoffTime: "09:40", material: "Sample material C" },
    { day: sampleYesterday, driverId: "sample-b", driver: "Sample Driver B", truck: "Sample 02", pickup: "000104", pickupTime: "11:00", dropoff: "000105", dropoffTime: "11:45", material: "Sample material D" }
  ];
  function allSampleLoads() {
    return [
      ...sampleLoads.map(load => ({ ...load, pids: [...new Set([load.pickup, load.dropoff])] })),
      ...previewSubmittedLoads.map(load => ({
        day: load.date, driverId: load.driverId, driver: load.driver, truck: load.truck,
        pids: [load.pid], pickup: "Not recorded", dropoff: "Not recorded",
        pickupTime: load.pickup.replace("T", " "), dropoffTime: load.dropoff.replace("T", " "), material: load.material
      }))
    ];
  }
  let historyDate = "";
  let historyGroups = [];
  let historyDrivers = [];
  const selectedHistoryDrivers = new Set();
  function updateHistorySelection() {
    const all = get("groundHistorySelectAll");
    const count = selectedHistoryDrivers.size;
    all.disabled = historyDrivers.length === 0;
    all.checked = count > 0 && count === historyDrivers.length;
    all.indeterminate = count > 0 && count < historyDrivers.length;
    get("groundHistoryPrintSelected").disabled = count === 0;
    get("groundHistorySelectionStatus").textContent = historyDrivers.length
      ? `${count} of ${historyDrivers.length} sample drivers selected.`
      : "Refresh a date with samples to select drivers.";
  }
  function clearHistorySelection() {
    historyDrivers = [];
    selectedHistoryDrivers.clear();
    get("groundHistoryDrivers").replaceChildren();
    updateHistorySelection();
  }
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
    clearHistorySelection();
    list.replaceChildren();
    if (!day || !dateInput.validity.valid) {
      status.textContent = "Select a valid report date, then refresh.";
      return;
    }
    const rows = allSampleLoads().filter(load => load.day === day);
    const drivers = new Map();
    for (const row of rows) {
      if (!drivers.has(row.driverId)) drivers.set(row.driverId, { name: row.driver, pids: new Map() });
      const driver = drivers.get(row.driverId);
      for (const pid of row.pids) {
        if (!driver.pids.has(pid)) driver.pids.set(pid, []);
        driver.pids.get(pid).push(row);
      }
    }
    historyDrivers = [...drivers.entries()].map(([id, driver]) => ({ id, name: driver.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
    historyGroups = historyDrivers.flatMap(({ id, name }) =>
      [...drivers.get(id).pids.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([pid, groupRows]) =>
        ({ driverId: id, driver: name, pid, rows: groupRows })));
    historyDate = day;
    get("groundHistoryDrivers").innerHTML = historyDrivers.map((driver, index) =>
      `<label><input type="checkbox" data-ground-history-driver="${index}"> ${escapeHtml(driver.name)}</label>`).join("");
    updateHistorySelection();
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
    clearHistorySelection();
    get("groundHistoryList").replaceChildren();
    get("groundHistoryStatus").textContent = "Date changed. Select Refresh to show fictional samples for this date.";
  });
  const clearHistoryPrint = () => {
    document.body.classList.remove("printing-ground-history");
    get("groundHistoryPrint").replaceChildren();
  };
  function printHistory(content) {
    get("groundHistoryPrint").innerHTML = `<h2>Ground Breakers - Fictional Load History</h2>
      <p>Report date ${escapeHtml(formatDisplayDate(historyDate))} · Fictional samples only</p>${content}`;
    document.body.classList.add("printing-ground-history");
    try {
      window.print();
    } catch (error) {
      clearHistoryPrint();
      console.error("Could not open sample load history print dialog.", error);
      get("groundHistoryStatus").textContent = "Could not open the print dialog. Check your browser and try again.";
    }
  }
  get("groundHistoryDrivers").addEventListener("change", event => {
    const checkbox = event.target.closest("[data-ground-history-driver]");
    if (!checkbox) return;
    const driver = historyDrivers[Number(checkbox.dataset.groundHistoryDriver)];
    if (!driver) return;
    if (checkbox.checked) selectedHistoryDrivers.add(driver.id);
    else selectedHistoryDrivers.delete(driver.id);
    updateHistorySelection();
  });
  get("groundHistorySelectAll").addEventListener("change", event => {
    selectedHistoryDrivers.clear();
    if (event.target.checked) historyDrivers.forEach(driver => selectedHistoryDrivers.add(driver.id));
    get("groundHistoryDrivers").querySelectorAll("[data-ground-history-driver]").forEach(checkbox => {
      checkbox.checked = event.target.checked;
    });
    updateHistorySelection();
  });
  get("groundHistoryPrintSelected").addEventListener("click", () => {
    if (!historyDate || get("groundHistoryDate").value !== historyDate || !selectedHistoryDrivers.size) return;
    const groups = historyGroups.filter(group => selectedHistoryDrivers.has(group.driverId));
    if (!groups.length) return;
    printHistory(groups.map(group => `<section>
      <h3>Sample driver: ${escapeHtml(group.driver)} · PID ${escapeHtml(group.pid)}</h3>
      ${historyTable(group.rows)}</section>`).join(""));
  });
  get("groundHistoryList").addEventListener("click", event => {
    const button = event.target.closest("[data-ground-history-print]");
    if (!button || !historyDate || get("groundHistoryDate").value !== historyDate) return;
    const group = historyGroups[Number(button.dataset.groundHistoryPrint)];
    if (!group) return;
    printHistory(`<p>Sample driver: ${escapeHtml(group.driver)} · PID ${escapeHtml(group.pid)} · ${group.rows.length} fictional load${group.rows.length === 1 ? "" : "s"}</p>
      ${historyTable(group.rows)}`);
  });
  window.addEventListener("afterprint", clearHistoryPrint);

  const reportStyle = document.createElement("style");
  reportStyle.textContent = `
    #groundPidLoadsScreen .ground-report-card { margin: 16px 0; padding: 16px; border: 1px solid #80502c; border-radius: 9px; background: #26221f; overflow-wrap: anywhere; }
    #groundPidLoadsScreen .ground-report-card h3, #groundPidLoadsScreen .ground-report-card h4 { color: #ffb360; }
    #groundPidLoadsScreen .ground-report-drivers { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 13px; max-width: 360px; margin: 16px auto; }
    #groundPidLoadsScreen .ground-report-drivers button { width: 100%; color: #ffab5d; border-color: #ff8a24; font-size: clamp(14px, 4vw, 19px); overflow-wrap: anywhere; }
    #groundPidLoadsScreen .ground-history-table { min-width: 640px; }
    @media screen and (max-width: 560px) {
      #groundPidLoadsScreen .ground-history-table, #groundPidLoadsScreen .ground-history-table tbody,
      #groundPidLoadsScreen .ground-history-table tr, #groundPidLoadsScreen .ground-history-table td { display: block; min-width: 0; }
      #groundPidLoadsScreen .ground-history-table thead { display: none; }
      #groundPidLoadsScreen .ground-history-table tr { margin-bottom: 10px; border: 1px solid #80502c; }
      #groundPidLoadsScreen .ground-history-table td { border: 0; padding: 5px 8px; overflow-wrap: anywhere; }
      #groundPidLoadsScreen .ground-history-table td::before { content: attr(data-label) ": "; color: #ffb360; font-weight: bold; }
    }
    @media print {
      body.printing-ground-report { background: white !important; }
      body.printing-ground-report > :not(.app-shell), body.printing-ground-report .app-shell > :not(#groundPidLoadsScreen),
      body.printing-ground-report #groundPidLoadsScreen > :not(#groundPidLoadsPrint) { display: none !important; }
      body.printing-ground-report::before, body.printing-ground-report::after { display: none !important; }
      body.printing-ground-report * { visibility: hidden !important; }
      body.printing-ground-report #groundPidLoadsPrint, body.printing-ground-report #groundPidLoadsPrint * { visibility: visible !important; }
      body.printing-ground-report #groundPidLoadsPrint { display: block !important; position: absolute; inset: 0 auto auto 0; width: 100%; background: white; color: black; }
      body.printing-ground-report #groundPidLoadsPrint .lawn-table-wrap { overflow: visible; }
      body.printing-ground-report #groundPidLoadsPrint table { width: 100%; min-width: 0; table-layout: fixed; border-collapse: collapse; background: white; color: black; }
      body.printing-ground-report #groundPidLoadsPrint th, body.printing-ground-report #groundPidLoadsPrint td { border: 1px solid #777; padding: 4px; font-size: 9px; overflow-wrap: anywhere; color: black; }
      body.printing-ground-report #groundPidLoadsPrint th { background: #ddd; }
      body.printing-ground-report #groundPidLoadsPrint thead { display: table-header-group; }
      body.printing-ground-report #groundPidLoadsPrint tr { break-inside: avoid; page-break-inside: avoid; }
    }`;
  document.head.append(reportStyle);
  const reportsScreen = document.createElement("section");
  reportsScreen.id = "groundReportsPreviewScreen";
  reportsScreen.className = "screen ground-screen hidden";
  reportsScreen.innerHTML = `<div class="section-heading"><h2>Reports</h2>
      <button id="groundReportsBack" class="button button-secondary" type="button">Back to Dashboard</button></div>
    <p class="ground-notice">LOCAL PREVIEW ONLY: fictional sample reports, not connected to company data.</p>
    <div class="home-role-grid ground-breakers-menu">
      <button id="groundPidLoadsBubble" class="home-role-button company-role-bubble ground-breakers-centered ground-breakers-reports" type="button">PID Loads</button>
    </div>`;
  dashboardScreen.after(reportsScreen);
  screens.push("groundReportsPreviewScreen");
  const pidLoadsScreen = document.createElement("section");
  pidLoadsScreen.id = "groundPidLoadsScreen";
  pidLoadsScreen.className = "screen ground-screen hidden";
  pidLoadsScreen.innerHTML = `<div class="section-heading"><h2>PID Loads</h2>
      <button id="groundPidLoadsBack" class="button button-secondary" type="button">Back to Reports</button></div>
    <div class="panel">
      <p class="ground-notice">LOCAL PREVIEW ONLY: fictional sample loads. Nothing is connected, sent or saved beyond this tab.</p>
      <p class="helper">All sample dates are included. Older examples use pickup date; new submissions use their entered load date. A load counts once per PID, including when both older PID fields match.</p>
      <p id="groundPidLoadsStatus" class="ground-notice" role="status" aria-live="polite"></p>
      <div id="groundPidLoadsContent"></div>
    </div><div id="groundPidLoadsPrint" class="hidden"></div>`;
  reportsScreen.after(pidLoadsScreen);
  screens.push("groundPidLoadsScreen");
  dashboardMenu.querySelector('[data-ground-breakers-section="Reports"]').addEventListener("click", event => {
    event.stopImmediatePropagation();
    dashboardChildOpen = false;
    showScreen("groundReportsPreviewScreen");
  }, true);
  get("groundReportsBack").addEventListener("click", () => showScreen("groundDashboardPreviewScreen"));
  let reportView = "list";
  let reportPid = "";
  let reportDriver = "";
  let reportGroups = [];
  let reportDrivers = [];
  let reportDates = [];
  function reportSummary(rows) {
    const materials = new Map();
    rows.forEach(row => materials.set(row.material, (materials.get(row.material) || 0) + 1));
    return `<p><strong>Total loads: ${rows.length}</strong></p><h4>Materials hauled</h4>
      <ul>${[...materials.entries()].sort((a, b) => a[0].localeCompare(b[0]))
        .map(([material, count]) => `<li>${escapeHtml(material)}: ${count}</li>`).join("")}</ul>`;
  }
  function refreshPidReport() {
    const groups = new Map();
    for (const load of allSampleLoads()) {
      for (const pid of new Set(load.pids)) {
        if (!groups.has(pid)) groups.set(pid, []);
        groups.get(pid).push(load);
      }
    }
    reportGroups = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const selected = reportGroups.find(([pid]) => pid === reportPid);
    const content = get("groundPidLoadsContent");
    const status = get("groundPidLoadsStatus");
    const back = get("groundPidLoadsBack");
    if (reportView === "list") {
      back.textContent = "Back to Reports";
      status.textContent = reportGroups.length ? `${reportGroups.length} fictional PIDs with sample loads.` : "No fictional sample loads yet.";
      content.innerHTML = reportGroups.map(([pid, rows], index) => `<section class="ground-report-card">
        <h3>PID ${escapeHtml(pid)}</h3>${reportSummary(rows)}
        <button class="button button-secondary" type="button" data-report-pid="${index}" aria-label="View sample PID ${escapeHtml(pid)}">View</button></section>`).join("");
      return;
    }
    if (!selected) {
      reportView = "list";
      refreshPidReport();
      return;
    }
    const [pid, rows] = selected;
    const drivers = new Map();
    for (const row of rows) {
      if (!drivers.has(row.driverId)) drivers.set(row.driverId, { name: row.driver, rows: [] });
      drivers.get(row.driverId).rows.push(row);
    }
    reportDrivers = [...drivers.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name));
    if (reportView === "pid") {
      back.textContent = "Back to PID Loads";
      status.textContent = `Fictional sample PID ${pid}.`;
      content.innerHTML = `<section class="ground-report-card"><h3>PID ${escapeHtml(pid)}</h3>${reportSummary(rows)}
        <button class="button button-secondary" type="button" data-report-print="pid">Print PID Summary / Save as PDF</button></section>
        <h3>Sample drivers</h3><div class="ground-report-drivers">${reportDrivers.map(([, driver], index) =>
          `<button class="home-role-button" type="button" data-report-driver="${index}">${escapeHtml(driver.name)}</button>`).join("")}</div>`;
      return;
    }
    const driver = drivers.get(reportDriver);
    if (!driver) {
      reportView = "pid";
      refreshPidReport();
      return;
    }
    const dates = new Map();
    for (const row of driver.rows) {
      if (!dates.has(row.day)) dates.set(row.day, []);
      dates.get(row.day).push(row);
    }
    reportDates = [...dates.entries()].sort((a, b) => b[0].localeCompare(a[0]));
    back.textContent = "Back to PID";
    status.textContent = `Fictional sample PID ${pid}, ${driver.name}.`;
    content.innerHTML = `<section class="ground-report-card"><h3>PID ${escapeHtml(pid)} · ${escapeHtml(driver.name)}</h3>
      ${reportSummary(driver.rows)}<button class="button button-secondary" type="button" data-report-print="driver">Print Driver / Save as PDF</button></section>
      ${reportDates.map(([day, dateRows], index) => `<section class="ground-report-card">
        <h4>Load date ${escapeHtml(formatDisplayDate(day))}</h4>
        <button class="button button-secondary" type="button" data-report-date-print="${index}">Print Date / Save as PDF</button>
        ${historyTable(dateRows)}</section>`).join("")}`;
  }
  get("groundPidLoadsBubble").addEventListener("click", () => {
    reportView = "list";
    reportPid = "";
    reportDriver = "";
    refreshPidReport();
    showScreen("groundPidLoadsScreen");
  });
  get("groundPidLoadsBack").addEventListener("click", () => {
    if (reportView === "list") showScreen("groundReportsPreviewScreen");
    else {
      reportView = reportView === "driver" ? "pid" : "list";
      refreshPidReport();
    }
  });
  function printPidReport(content) {
    get("groundPidLoadsPrint").innerHTML = `<h2>Ground Breakers - Fictional PID Loads</h2>
      <p>Fictional samples only. New submissions use entered load date; older examples use pickup date.</p>${content}`;
    document.body.classList.add("printing-ground-report");
    try { window.print(); }
    catch (error) {
      clearPidReportPrint();
      console.error("Could not open sample PID report print dialog.", error);
      get("groundPidLoadsStatus").textContent = "Could not open the print dialog. Check your browser and try again.";
    }
  }
  function clearPidReportPrint() {
    document.body.classList.remove("printing-ground-report");
    get("groundPidLoadsPrint").replaceChildren();
  }
  get("groundPidLoadsContent").addEventListener("click", event => {
    const pidButton = event.target.closest("[data-report-pid]");
    const driverButton = event.target.closest("[data-report-driver]");
    const printButton = event.target.closest("[data-report-print]");
    const dateButton = event.target.closest("[data-report-date-print]");
    if (pidButton && reportView === "list") {
      const group = reportGroups[Number(pidButton.dataset.reportPid)];
      if (!group) return;
      reportPid = group[0];
      reportView = "pid";
      refreshPidReport();
    } else if (driverButton && reportView === "pid") {
      const driver = reportDrivers[Number(driverButton.dataset.reportDriver)];
      if (!driver) return;
      reportDriver = driver[0];
      reportView = "driver";
      refreshPidReport();
    } else if (printButton || dateButton) {
      const group = reportGroups.find(([pid]) => pid === reportPid);
      if (!group) return;
      if (printButton && printButton.dataset.reportPrint === "pid" && reportView === "pid") {
        printPidReport(`<h3>PID ${escapeHtml(reportPid)}</h3>${reportSummary(group[1])}`);
      } else if (reportView === "driver") {
        const driver = reportDrivers.find(([id]) => id === reportDriver);
        if (!driver) return;
        const selectedDates = dateButton ? [reportDates[Number(dateButton.dataset.reportDatePrint)]] : reportDates;
        if (selectedDates.some(date => !date)) return;
        printPidReport(`<h3>PID ${escapeHtml(reportPid)} · ${escapeHtml(driver[1].name)}</h3>
          ${selectedDates.map(([day, rows]) => `<h4>Load date ${escapeHtml(formatDisplayDate(day))}</h4>${historyTable(rows)}`).join("")}`);
      }
    }
  });
  window.addEventListener("afterprint", clearPidReportPrint);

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
