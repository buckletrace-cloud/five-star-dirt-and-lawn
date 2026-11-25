const groundPreviewPositions = Object.freeze(["Foreman", "Admin", "Truck Driver", "Operator", "Laborer"]);

(() => {
  if (location.protocol !== "http:" || location.hostname !== "127.0.0.1" || location.port !== "18742") return;
  document.getElementById("bbbContactButton").classList.add("hidden");
  document.getElementById("bbbInboxNav").classList.add("hidden");
  const form = document.getElementById("bbbOwnerAuthForm");
  ["bbbOwnerEmail", "bbbOwnerPassword", "bbbOwnerAuthSubmit", "bbbOwnerForgotPassword"]
    .forEach(id => document.getElementById(id).disabled = true);
  const style = document.createElement("style");
  style.textContent = `
    .owner-preview-active button:disabled, #bbbOwnerAuthForm :disabled { opacity: .5; cursor: not-allowed; }
    .topbar { position: relative; padding-top: 68px; }
    .preview-contact-button { position: absolute; top: 12px; left: 16px; min-height: 44px; }
    .preview-nav { display: flex; justify-content: center; flex-wrap: wrap; gap: 10px; margin: 20px 0; }
    .preview-nav .button { min-height: 44px; }
    .preview-grid { width: 100%; border-collapse: collapse; }
    .preview-grid th, .preview-grid td { padding: 12px; text-align: left; border-bottom: 1px solid #42515f; overflow-wrap: anywhere; }
    .preview-grid th { color: #b7cde0; }
    .preview-grid .button { min-height: 44px; }
    .preview-detail { white-space: pre-wrap; overflow-wrap: anywhere; }
    .preview-alert { border: 1px solid #8cc9ff; background: #172b3b; padding: 14px; border-radius: 8px; margin: 0 0 20px; }
    .preview-badge { display: inline-block; margin-left: 5px; background: #b62929; color: white; border-radius: 999px; padding: 2px 7px; }
    .ground-owner-preview .panel { background: #26221f; border-color: #80502c; color: #fff3e6; }
    .ground-owner-preview .bbb-company-panel { grid-column: 1 / -1; }
    .ground-owner-preview .helper { color: #ded0c2; }
    .ground-owner-preview .button-primary { background: #ff8a24; color: #171615; }
    .ground-owner-preview .button-secondary { background: #4a382c; color: #fff3e6; }
    .ground-owner-preview .preview-grid { min-width: 0; }
    .ground-owner-preview .preview-grid th { background: #382b21; color: #ffb360; }
    .ground-owner-preview input, .ground-owner-preview select { background: #171615; color: #fff3e6; border-color: #80502c; }
    @media (max-width: 560px) {
      .preview-grid, .preview-grid tbody, .preview-grid tr, .preview-grid td { display: block; }
      .preview-grid thead { display: none; }
      .preview-grid tr { border: 1px solid #42515f; border-radius: 9px; margin-bottom: 10px; padding: 8px; }
      .preview-grid td { border: 0; padding: 5px; }
      .preview-grid td::before { content: attr(data-label) ": "; color: #b7cde0; font-weight: bold; }
      .preview-grid td:last-child::before { content: none; }
      .ground-owner-preview .preview-grid tr { border-color: #80502c; }
      .ground-owner-preview .preview-grid td::before { color: #ffb360; }
    }`;
  document.head.append(style);
  const notice = document.createElement("p");
  notice.className = "helper";
  notice.textContent = "Local test site: real sign-in and data connections are disabled.";
  const open = document.createElement("button");
  open.className = "button button-secondary";
  open.type = "button";
  open.textContent = "Preview owner area (sample data)";
  form.after(notice, open);

  const banner = document.createElement("div");
  banner.className = "connection-status";
  banner.setAttribute("role", "status");
  banner.textContent = "LOCAL PREVIEW ONLY — fictional sample data. Not signed in; changes cannot be saved.";
  banner.hidden = true;
  document.querySelector(".app-shell").prepend(banner);

  const exit = document.createElement("button");
  exit.type = "button";
  exit.className = "button button-secondary";
  exit.textContent = "Exit preview";
  exit.hidden = true;
  document.querySelector(".owner-controls").append(exit);
  let active = false;
  const ownerDescription = document.querySelector("#bbbOwnerScreen .intro p");
  const groundOwnerBubble = document.querySelector("#bbbOwnerScreen .company-ground-breakers");
  const originalGroundOwnerLabel = groundOwnerBubble.getAttribute("aria-label");
  const dashboardDescription = document.querySelector("#bbbCompanyDashboardScreen > .helper");
  const originalOwnerDescription = ownerDescription.textContent;
  const originalDashboardDescription = dashboardDescription.textContent;
  const shell = document.querySelector(".app-shell");
  const contactButton = document.createElement("button");
  contactButton.type = "button";
  contactButton.className = "button button-quiet preview-contact-button";
  contactButton.textContent = "Contact Us";
  document.querySelector(".topbar").append(contactButton);
  const confirmation = document.createElement("div");
  confirmation.className = "preview-alert";
  confirmation.setAttribute("role", "status");
  confirmation.hidden = true;
  shell.insertBefore(confirmation, shell.firstChild);
  const demo = document.createElement("div");
  demo.innerHTML = `
    <section id="previewContact" class="screen hidden">
      <div class="section-heading"><h2>Contact Us</h2><button type="button" class="button button-secondary" data-preview-action="home">Back</button></div>
      <form id="previewContactForm" class="panel">
        <label for="previewCompany">Company Name <span class="required-mark" aria-hidden="true">*</span></label><input id="previewCompany" required maxlength="200" value="Example Company">
        <label for="previewName">Name <span class="required-mark" aria-hidden="true">*</span></label><input id="previewName" required maxlength="200" value="Sample Person">
        <label for="previewPhone">Phone Number <span class="required-mark" aria-hidden="true">*</span></label><input id="previewPhone" type="tel" inputmode="numeric" autocomplete="off" required placeholder="(000) 555-0100">
        <label for="previewEmail">Email <span class="required-mark" aria-hidden="true">*</span></label><input id="previewEmail" type="email" required maxlength="254" value="sample@example.invalid">
        <label for="previewSubject">Subject <span class="required-mark" aria-hidden="true">*</span></label><input id="previewSubject" required maxlength="200" value="Sample inquiry">
        <label for="previewMessage">Message (250 words maximum) <span class="required-mark" aria-hidden="true">*</span></label>
        <textarea id="previewMessage" rows="7" required aria-describedby="previewWordCount">This is a fictional example message.</textarea>
        <p>Thank you for reaching out, I review my inbox several times a day and will be in touch with you as soon as I can.<br>-Trace B.</p>
        <p id="previewWordCount" class="helper" role="status">6 / 250 words</p>
        <p id="previewContactError" class="five-star-auth-error hidden" role="alert"></p>
        <button type="submit" class="button button-primary">Submit sample message</button>
        <p class="helper">Local demonstration only: use fictional information. Nothing is sent or saved. The inbox receives a fixed sample instead of your entries; everything disappears on reload.</p>
      </form>
    </section>
    <section id="previewInbox" class="screen hidden">
      <div class="section-heading"><h2>Messages</h2><button type="button" class="button button-secondary" data-preview-action="owner">Back to owner area</button></div>
      <p class="helper">Local sample inbox only. Messages are not delivered and disappear on reload.</p>
      <div class="panel"><div id="previewInboxList"></div></div>
    </section>
    <section id="previewMessageDetail" class="screen hidden">
      <div class="section-heading"><h2>Message detail</h2><button type="button" class="button button-secondary" data-preview-action="inbox">Back to messages</button></div>
      <div class="panel"><div id="previewDetailContent"></div>
        <div class="preview-nav"><button id="previewMarkRead" type="button" class="button button-secondary">Mark read</button>
          <button id="previewCreateFromMessage" type="button" class="button button-primary">Create Customer</button></div>
      </div>
    </section>
    <section id="previewCustomerFormScreen" class="screen hidden">
      <div class="section-heading"><h2>Create Customer</h2><button type="button" class="button button-secondary" data-preview-action="detail">Back to message</button></div>
      <form id="previewCustomerForm" class="panel">
        <p class="helper">Prefilled from the fictional message. This sample is local and is not saved or sent.</p>
        <label for="previewCustomerCompany">Company Name</label><input id="previewCustomerCompany" readonly>
        <label for="previewCustomerName">Name</label><input id="previewCustomerName" readonly>
        <label for="previewCustomerPhone">Phone Number</label><input id="previewCustomerPhone" readonly>
        <label for="previewCustomerEmail">Email</label><input id="previewCustomerEmail" readonly>
        <button type="submit" class="button button-primary">Create sample customer</button>
      </form>
    </section>`;
  while (demo.firstElementChild) shell.append(demo.firstElementChild);
  const nav = document.createElement("nav");
  nav.className = "preview-nav";
  nav.setAttribute("aria-label", "Owner preview");
  nav.innerHTML = '<button type="button" class="button button-secondary" data-preview-action="inbox">Messages <span id="previewUnreadCount" class="preview-badge" aria-live="polite"></span></button><button type="button" class="button button-secondary" data-preview-action="customers">Customers</button>';
  document.querySelector("#bbbOwnerScreen .intro").after(nav);
  const sample = { company: "Example Company", name: "Sample Person", phone: "(000) 555-0100",
    email: "sample@example.invalid", subject: "Sample inquiry", body: "This is a fictional example message." };
  const messages = [];
  const sampleAccounts = [
    { id: "sample-1", company_name: "Example Landscape", name: "Sample Owner", phone: "(000) 555-0101", email: "owner@example.invalid", status: "customer" },
    { id: "sample-2", company_name: "Fictional Supply", name: "Sample Contact", phone: "(000) 555-0102", email: "supply@example.invalid", status: "customer" },
    { id: "sample-3", company_name: "Example Construction", name: "Sample Prospect", phone: "(000) 555-0103", email: "prospect@example.invalid", status: "prospect" },
    { id: "sample-4", company_name: "Fictional Farms", name: "Sample Farmer", phone: "(000) 555-0104", email: "farms@example.invalid", status: "prospect" }
  ];
  const samplePosts = new Map();
  let nextAccountId = 5;
  const sampleAccountAdapter = {
    async list() { return sampleAccounts.map(record => ({ ...record })); },
    async save(record, id) {
      if (id) {
        const existing = sampleAccounts.find(item => item.id === id);
        if (!existing) throw new Error("Sample record not found.");
        existing.status = record.status;
        return { ...existing };
      }
      const sample = { id: `sample-${nextAccountId++}`, company_name: "New Example Company", name: "Sample Owner",
        phone: "(000) 555-0100", email: "sample@example.invalid", status: record.status };
      sampleAccounts.push(sample);
      return { ...sample };
    },
    async posts(id) { return [...(samplePosts.get(id) || [])]; },
    async post(id) {
      const post = { id: `sample-post-${Date.now()}`, body: "This is a fictional sample post.", created_at: new Date().toISOString() };
      samplePosts.set(id, [post, ...(samplePosts.get(id) || [])]);
      return post;
    }
  };
  let selectedMessage = null;
  let nextMessageId = 1;
  const show = id => {
    if (id !== "bbbCompanyDashboardScreen" && shell.classList.contains("ground-owner-preview")) {
      shell.classList.remove("ground-owner-preview");
      document.getElementById("bbbCompanyPanels").replaceChildren();
    }
    if (id !== "companyScreen") confirmation.hidden = true;
    shell.querySelectorAll(":scope > .screen").forEach(screen => screen.classList.toggle("hidden", screen.id !== id));
    document.getElementById("bbbOwnerSignIn").classList.add("hidden");
    ["bbbOwnerSignOut", "bbbManageCustomers", "bbbWorkflow"].forEach(button => {
      document.getElementById(button).classList.toggle("hidden", !active);
    });
    window.scrollTo(0, 0);
  };
  const openSampleAccounts = () => {
    document.querySelector(".app-shell").classList.remove("bbb-management-shell");
    openBbbCustomerPreview(sampleAccountAdapter, show, () => active);
  };
  const disable = id => {
    const element = document.getElementById(id);
    element.disabled = true;
    element.title = "Unavailable in the sample preview";
  };
  const dashboardControls = ["bbbDashboardReports", "bbbDashboardFinancials", "bbbDashboardMessages", "bbbRefreshCompany"];
  const escape = value => String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const $preview = id => document.getElementById(id);
  const updateUnread = () => {
    const count = messages.filter(message => !message.read).length;
    const badge = $preview("previewUnreadCount");
    badge.hidden = count === 0;
    badge.textContent = count ? `${count} unread` : "";
  };
  function renderInbox() {
    const list = $preview("previewInboxList");
    if (!messages.length) {
      list.textContent = "No sample messages yet.";
      return;
    }
    list.innerHTML = `<table class="preview-grid"><thead><tr><th>Company</th><th>Name</th><th>Subject</th><th>Action</th></tr></thead><tbody>${messages.map(message => `
      <tr><td data-label="Company">${escape(message.company)}</td><td data-label="Name">${escape(message.name)}</td>
      <td data-label="Subject">${escape(message.subject)}${message.read ? "" : " (Unread)"}</td>
      <td><button type="button" class="button button-secondary" data-preview-view="${message.id}">View<span class="helper-inline"> ${escape(message.subject)}</span></button></td></tr>`).join("")}</tbody></table>`;
  }
  function renderDetail() {
    if (!selectedMessage) return;
    $preview("previewDetailContent").innerHTML = `<p><strong>Company:</strong> ${escape(selectedMessage.company)}</p>
      <p><strong>Name:</strong> ${escape(selectedMessage.name)}</p><p><strong>Phone:</strong> ${escape(selectedMessage.phone)}</p>
      <p><strong>Email:</strong> ${escape(selectedMessage.email)}</p><p><strong>Subject:</strong> ${escape(selectedMessage.subject)}</p>
      <p><strong>Message:</strong></p><p class="preview-detail">${escape(selectedMessage.body)}</p>
      <p>${selectedMessage.read ? "Read" : "Unread"}</p>`;
    $preview("previewMarkRead").disabled = selectedMessage.read;
    $preview("previewMarkRead").textContent = selectedMessage.read ? "Marked read" : "Mark read";
    $preview("previewCreateFromMessage").disabled = selectedMessage.customerCreated;
    $preview("previewCreateFromMessage").textContent = selectedMessage.customerCreated ? "Customer created" : "Create Customer";
  }
  function publicHome() {
    $preview("previewContactForm").reset();
    resetContactValidity();
    $preview("previewContactError").classList.add("hidden");
    updateWordCount();
    if (active) exit.click();
    else {
      show("companyScreen");
      $preview("bbbOwnerSignIn").classList.remove("hidden");
    }
  }
  contactButton.addEventListener("click", () => {
    confirmation.hidden = true;
    $preview("previewContactForm").reset();
    resetContactValidity();
    $preview("previewContactError").classList.add("hidden");
    updateWordCount();
    show("previewContact");
    $preview("previewCompany").focus();
  });
  const phone = $preview("previewPhone");
  let previousPhoneDigits = phone.value.replace(/\D/g, "");
  function resetContactValidity() {
    $preview("previewContactForm").querySelectorAll("[required]").forEach(field => field.setCustomValidity(""));
    previousPhoneDigits = phone.value.replace(/\D/g, "");
  }
  $preview("previewContactForm").querySelectorAll("[required]:not(#previewPhone)").forEach(field => {
    field.addEventListener("input", () => field.setCustomValidity(field.value.trim() ? "" : "Please complete this field."));
  });
  phone.addEventListener("input", event => {
    const raw = phone.value;
    const caret = phone.selectionStart ?? raw.length;
    let beforeCaret = raw.slice(0, caret).replace(/\D/g, "").length;
    let digits = raw.replace(/\D/g, "").slice(0, 10);
    if (digits === previousPhoneDigits && event.inputType === "deleteContentBackward" && beforeCaret > 0) {
      digits = digits.slice(0, beforeCaret - 1) + digits.slice(beforeCaret);
      beforeCaret--;
    } else if (digits === previousPhoneDigits && event.inputType === "deleteContentForward" && beforeCaret < digits.length) {
      digits = digits.slice(0, beforeCaret) + digits.slice(beforeCaret + 1);
    }
    let formatted = digits ? `(${digits.slice(0, 3)}` : "";
    if (digits.length >= 3) formatted += ")";
    if (digits.length > 3) formatted += ` ${digits.slice(3, 6)}`;
    if (digits.length > 6) formatted += `-${digits.slice(6)}`;
    phone.value = formatted;
    phone.setCustomValidity(digits.length === 10 ? "" : "Enter a complete 10-digit phone number.");
    previousPhoneDigits = digits;
    let position = 0;
    let seen = 0;
    while (position < formatted.length && seen < beforeCaret) {
      if (/\d/.test(formatted[position])) seen++;
      position++;
    }
    if (beforeCaret >= digits.length) position = formatted.length;
    phone.setSelectionRange(position, position);
  });
  $preview("previewMessage").addEventListener("input", updateWordCount);
  function updateWordCount() {
    const message = $preview("previewMessage").value.trim();
    const count = message ? message.split(/\s+/).length : 0;
    $preview("previewWordCount").textContent = `${count} / 250 words`;
    return count;
  }
  $preview("previewContactForm").addEventListener("submit", event => {
    event.preventDefault();
    const error = $preview("previewContactError");
    if (updateWordCount() > 250) {
      error.textContent = "Please use 250 words or fewer.";
      error.classList.remove("hidden");
      return;
    }
    error.classList.add("hidden");
    messages.unshift({ ...sample, id: nextMessageId++, read: false, customerCreated: false });
    updateUnread();
    event.currentTarget.reset();
    resetContactValidity();
    updateWordCount();
    publicHome();
    confirmation.textContent = "Sample message submitted to the local preview inbox. Nothing was sent or saved; this sample disappears on reload.";
    confirmation.hidden = false;
    confirmation.scrollIntoView({ block: "nearest" });
  });
  shell.addEventListener("click", event => {
    const view = event.target.closest("[data-preview-view]");
    if (view) {
      selectedMessage = messages.find(message => message.id === Number(view.dataset.previewView));
      renderDetail();
      show("previewMessageDetail");
      return;
    }
    const action = event.target.closest("[data-preview-action]")?.dataset.previewAction;
    if (!action) return;
    if (action === "home") publicHome();
    if (action === "owner" && active) show("bbbOwnerScreen");
    if (action === "inbox" && active) { renderInbox(); show("previewInbox"); }
    if (action === "customers" && active) openSampleAccounts();
    if (action === "detail" && active) { renderDetail(); show("previewMessageDetail"); }
  });
  $preview("previewMarkRead").addEventListener("click", () => {
    if (!selectedMessage) return;
    selectedMessage.read = true;
    updateUnread();
    renderDetail();
  });
  $preview("previewCreateFromMessage").addEventListener("click", () => {
    if (!selectedMessage || selectedMessage.customerCreated) return;
    for (const [field, key] of [["Company", "company"], ["Name", "name"], ["Phone", "phone"], ["Email", "email"]]) {
      $preview(`previewCustomer${field}`).value = selectedMessage[key];
    }
    show("previewCustomerFormScreen");
  });
  $preview("previewCustomerForm").addEventListener("submit", event => {
    event.preventDefault();
    if (!selectedMessage || selectedMessage.customerCreated) return;
    sampleAccounts.push({ id: `sample-${nextAccountId++}`, company_name: selectedMessage.company, name: selectedMessage.name,
      phone: selectedMessage.phone, email: selectedMessage.email, status: "customer" });
    selectedMessage.customerCreated = true;
    openSampleAccounts();
  });
  updateUnread();
  function companyPreview(company) {
    shell.classList.remove("ground-owner-preview");
    dashboardDescription.textContent = "This is a read-only sample. Add, edit, reports and refresh are disabled.";
    document.getElementById("bbbCompanyDashboardTitle").textContent =
      company === "five-star" ? "Five Star Management" : "Dirtworks Management";
    const panels = bbbCompanyPanelDefinitions(company);
    const samples = {
      crew: "Sample crew member — Foreman",
      properties: "Sample property — PID 000001",
      trucks: "Sample truck — Truck 01",
      equipment: "Sample equipment",
      materials: "Sample material",
      loads: "Sample load — no actual trip",
      work: "Sample work order",
      financials: "Sample financial entry — no actual payment",
      invoices: "Sample invoice — not a real bill",
      requests: "Sample quote request"
    };
    document.getElementById("bbbCompanyPanels").innerHTML = panels.map(panel => `
      <section class="panel bbb-company-panel">
        <div class="section-heading"><h3>${escape(panel.title)}</h3>
          <div class="bbb-panel-actions">
            ${panel.add ? '<button class="button button-primary" type="button" disabled>Add</button>' : ""}
            ${!panel.unavailable ? '<button class="button button-secondary" type="button" disabled>View / Edit</button>' : ""}
          </div>
        </div>
        <p class="helper">${escape(panel.unavailable || samples[panel.key] || "Fictional sample")}</p>
        ${panel.note ? `<p class="helper bbb-panel-note">${escape(panel.note)}</p>` : ""}
      </section>`).join("");
    dashboardControls.forEach(disable);
    document.querySelector(".app-shell").classList.add("bbb-management-shell");
    show("bbbCompanyDashboardScreen");
  }
  let groundCrew = [];
  let nextGroundCrewId = 1;
  function resetGroundCrew() {
    groundCrew = [
      { id: 1, name: "Sample Foreman", position: "Foreman", username: "sample.foreman", enabled: true },
      { id: 2, name: "Sample Laborer", position: "Laborer", username: "sample.crew", enabled: true }
    ];
    nextGroundCrewId = 3;
  }
  function renderGroundCrew() {
    const list = $preview("groundOwnerPreviewList");
    list.innerHTML = `<table class="preview-grid"><thead><tr><th>Name</th><th>Position</th><th>Username</th><th>Login</th><th>Actions</th></tr></thead><tbody>${groundCrew.map(member => `
      <tr><td data-label="Name">${escape(member.name)}</td><td data-label="Position">${escape(member.position)}</td>
      <td data-label="Username">${escape(member.username)}</td><td data-label="Login">${member.enabled ? "Sample active" : "Sample suspended"}</td>
      <td><button class="button button-secondary" type="button" data-ground-owner-edit="${member.id}" aria-label="View or edit ${escape(member.name)}">View / Edit</button></td></tr>`).join("")}</tbody></table>`;
  }
  function groundOwnerEditor(member) {
    const editor = $preview("groundOwnerPreviewEditor");
    editor.innerHTML = `<form id="groundOwnerPreviewForm">
      <h4>${member ? "Edit sample crew member" : "Add sample crew member"}</h4>
      <p class="helper">Use fictional details only. Typed names and usernames are discarded and replaced with fixed examples. No password is entered, created, or changed.</p>
      <label for="groundOwnerSampleName">Name</label><input id="groundOwnerSampleName" maxlength="100" autocomplete="off" required>
      <label for="groundOwnerSamplePosition">Position</label><select id="groundOwnerSamplePosition" aria-describedby="groundOwnerPositionHelp" required>
        <option value="">Select a position</option>${groundPreviewPositions.map(position => `<option>${position}</option>`).join("")}</select>
      <p id="groundOwnerPositionHelp" class="helper" aria-live="polite"></p>
      <label for="groundOwnerSampleUsername">Username</label><input id="groundOwnerSampleUsername" maxlength="32" minlength="3" pattern="[A-Za-z0-9._\\-]{3,32}" autocomplete="off" aria-describedby="groundOwnerUsernameHelp" required>
      <p id="groundOwnerUsernameHelp" class="helper">Use 3-32 letters, numbers, dots, underscores or hyphens.</p>
      <label for="groundOwnerSampleAccess">Login status</label><select id="groundOwnerSampleAccess"><option value="enabled">Sample active</option><option value="suspended">Sample suspended</option></select>
      <div class="preview-nav"><button class="button button-primary" type="submit">Save sample</button>
        <button class="button button-secondary" type="button" data-ground-owner-cancel>Cancel</button>
        ${member ? '<button class="button button-secondary" type="button" data-ground-owner-reset>Simulate password reset</button>' : ""}</div>
      <p id="groundOwnerSampleStatus" class="helper" role="status"></p>
    </form>`;
    $preview("groundOwnerSampleName").value = member?.name || "";
    const positionSelect = $preview("groundOwnerSamplePosition");
    const positionHelp = $preview("groundOwnerPositionHelp");
    const positionDescriptions = {
      "Foreman": "Planned: owner-equivalent management access only within Ground Breakers, not BBB or other companies.",
      "Admin": "Planned: view and print everything in Ground Breakers; changes only to properties and crew.",
      "Truck Driver": "Planned: New Load and Today's Loads. Real workflows are not set up; local samples only.",
      "Operator": "Access for this position has not been specified or set up.",
      "Laborer": "Access for this position has not been specified or set up."
    };
    const updatePositionHelp = () => {
      positionHelp.textContent = positionDescriptions[positionSelect.value] || "Select a position. No access is granted in this preview.";
    };
    positionSelect.value = member?.position || "";
    positionSelect.addEventListener("change", updatePositionHelp);
    updatePositionHelp();
    $preview("groundOwnerSampleUsername").value = member?.username || "";
    $preview("groundOwnerSampleAccess").value = member?.enabled === false ? "suspended" : "enabled";
    $preview("groundOwnerPreviewForm").addEventListener("submit", event => {
      event.preventDefault();
      if (!active || !event.currentTarget.reportValidity()) return;
      const position = positionSelect.value;
      if (!groundPreviewPositions.includes(position)) return;
      const enabled = $preview("groundOwnerSampleAccess").value === "enabled";
      if (member) {
        if ($preview("groundOwnerSampleUsername").value.trim().toLowerCase() !== member.username) {
          member.username = `sample.updated${member.id}`;
        }
        member.position = position;
        member.enabled = enabled;
      } else {
        const id = nextGroundCrewId++;
        groundCrew.push({ id, name: `New Sample ${id}`, position, username: `sample.crew${id}`, enabled });
      }
      event.currentTarget.reset();
      editor.replaceChildren();
      renderGroundCrew();
      $preview("groundOwnerPreviewStatus").textContent = "Sample updated locally. No account or password was created or changed.";
    });
    $preview("groundOwnerSampleName").focus();
  }
  function groundOwnerPreview() {
    $preview("bbbCompanyDashboardTitle").textContent = "Ground Breakers Management";
    dashboardDescription.textContent = "LOCAL PREVIEW ONLY: fictional crew and login controls. No account is signed in, and no credentials or changes are saved.";
    $preview("bbbCompanyPanels").innerHTML = `<section class="panel bbb-company-panel">
      <div class="section-heading"><h3>Crew and Foremen</h3>
        <div class="bbb-panel-actions"><button class="button button-primary" type="button" data-ground-owner-add>Add</button></div></div>
      <p class="helper">Username/password setup is not connected. Do not enter real names, usernames, or passwords. Samples reset when you exit or reload.</p>
      <div id="groundOwnerPreviewList" class="bbb-grid-wrap"></div>
      <p id="groundOwnerPreviewStatus" class="helper" role="status"></p>
      <div id="groundOwnerPreviewEditor"></div>
    </section>`;
    dashboardControls.forEach(disable);
    shell.classList.add("bbb-management-shell", "ground-owner-preview");
    renderGroundCrew();
    show("bbbCompanyDashboardScreen");
  }
  $preview("bbbCompanyPanels").addEventListener("click", event => {
    if (!active || !shell.classList.contains("ground-owner-preview")) return;
    if (event.target.closest("[data-ground-owner-add]")) groundOwnerEditor(null);
    const edit = event.target.closest("[data-ground-owner-edit]");
    if (edit) {
      const member = groundCrew.find(item => item.id === Number(edit.dataset.groundOwnerEdit));
      if (member) groundOwnerEditor(member);
    }
    if (event.target.closest("[data-ground-owner-cancel]")) $preview("groundOwnerPreviewEditor").replaceChildren();
    if (event.target.closest("[data-ground-owner-reset]")) {
      $preview("groundOwnerSampleStatus").textContent = "Preview only: no password was reset or changed.";
    }
  });
  open.addEventListener("click", () => {
    active = true;
    resetGroundCrew();
    document.body.classList.add("owner-preview-active");
    banner.hidden = false;
    exit.hidden = false;
    ownerDescription.textContent = "Choose a company to inspect fictional samples. No account is signed in.";
    dashboardDescription.textContent = "This is a read-only sample. Add, edit, reports and refresh are disabled.";
    groundOwnerBubble.disabled = false;
    groundOwnerBubble.dataset.previewGroundOwner = "true";
    groundOwnerBubble.setAttribute("aria-label", "Preview Ground Breakers management");
    show("bbbOwnerScreen");
  });
  document.addEventListener("click", event => {
    if (!active) {
      if (event.target.closest("#homeButton") && !$preview("previewContact").classList.contains("hidden")) {
        event.stopImmediatePropagation();
        publicHome();
      }
      return;
    }
    const company = event.target.closest("[data-bbb-company]");
    const groundOwner = event.target.closest("[data-preview-ground-owner]");
    if (event.target.closest("#bbbManageCustomers")) {
      event.stopImmediatePropagation();
      openSampleAccounts();
    } else if (event.target.closest("#bbbOwnerSignOut")) {
      event.stopImmediatePropagation();
      exit.click();
    } else if (groundOwner) {
      event.stopImmediatePropagation();
      groundOwnerPreview();
    } else if (company) {
      event.stopImmediatePropagation();
      companyPreview(company.dataset.bbbCompany);
    } else if (event.target.closest("#bbbBackToCompanies, #homeButton")) {
      event.stopImmediatePropagation();
      document.querySelector(".app-shell").classList.remove("bbb-management-shell", "ground-owner-preview");
      $preview("bbbCompanyPanels").replaceChildren();
      show("bbbOwnerScreen");
    }
  }, true);
  exit.addEventListener("click", () => {
    active = false;
    document.body.classList.remove("owner-preview-active");
    banner.hidden = true;
    exit.hidden = true;
    ownerDescription.textContent = originalOwnerDescription;
    dashboardDescription.textContent = originalDashboardDescription;
    groundOwnerBubble.disabled = true;
    delete groundOwnerBubble.dataset.previewGroundOwner;
    groundOwnerBubble.setAttribute("aria-label", originalGroundOwnerLabel);
    groundCrew = [];
    dashboardControls.forEach(id => {
      const element = document.getElementById(id);
      element.disabled = false;
      element.removeAttribute("title");
    });
    document.querySelector(".app-shell").classList.remove("bbb-management-shell", "ground-owner-preview");
    document.getElementById("bbbCompanyPanels").replaceChildren();
    show("companyScreen");
    document.getElementById("bbbOwnerSignIn").classList.remove("hidden");
  });
})();
