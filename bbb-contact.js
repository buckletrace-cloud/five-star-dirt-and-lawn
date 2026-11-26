let bbbContactViewEpoch = 0;
let bbbUnreadSequence = 0;
let bbbInboxSequence = 0;
let bbbCustomersSequence = 0;
let bbbSelectedMessage = null;
let bbbMessageRows = [];
let bbbContactPreviousDigits = "";
let bbbCaptchaWidget = null;
let bbbCaptchaToken = "";
let bbbContactSubmitting = false;
let bbbInboxArchiveAuthorized = false;

if (window.BBB_CONTACT_INBOX_ENABLED === true) {
  document.body.classList.add("bbb-contact-enabled");
  $("bbbContactButton").classList.remove("hidden");
}
$("bbbInboxNav").classList.remove("hidden");
$("bbbOpenCustomers").classList.toggle("hidden", window.BBB_CONTACT_INBOX_ENABLED !== true);

function onBbbContactScreenChange(screenId) {
  bbbContactViewEpoch++;
  if (screenId !== "companyScreen" && screenId !== "bbbOwnerScreen") {
    $("bbbContactConfirmation").classList.add("hidden");
  }
  if (!bbbOwnerSignedIn) {
    bbbUnreadSequence++;
    bbbSelectedMessage = null;
    bbbMessageRows = [];
    bbbInboxArchiveAuthorized = false;
    $("bbbInboxArchiveMode").value = "active";
    $("bbbInboxArchiveFilter").classList.add("hidden");
    ["bbbInboxList", "bbbMessageContent", "bbbCustomersList"].forEach(id => $(id).replaceChildren());
    $("bbbCustomerForm").reset();
    $("bbbUnreadCount").classList.add("hidden");
    $("bbbUnreadStatus").textContent = "";
  } else if (screenId === "bbbOwnerScreen") {
    refreshBbbUnread();
  }
}

function bbbViewIsCurrent(epoch, screenId) {
  return bbbOwnerSignedIn && bbbContactViewEpoch === epoch && !$(screenId).classList.contains("hidden");
}

async function refreshBbbUnread() {
  if (!bbbOwnerSignedIn || !bbbOwnerClient) return;
  const sequence = ++bbbUnreadSequence;
  try {
    const tables = window.BBB_CONTACT_INBOX_ENABLED === true
      ? ["bbb_contact_messages", "bbb_owner_messages"] : ["bbb_owner_messages"];
    const counts = await Promise.all(tables.map(table => bbbOwnerClient.from(table)
      .select("id", { count: "exact", head: true }).eq("is_read", false).is("archived_at", null)));
    if (counts.some(result => result.error || result.count == null)) throw new Error("Unread count unavailable.");
    const count = counts.reduce((total, result) => total + result.count, 0);
    if (!bbbOwnerSignedIn || sequence !== bbbUnreadSequence) return;
    $("bbbUnreadCount").textContent = count ? `${count} unread` : "";
    $("bbbUnreadCount").classList.toggle("hidden", count === 0);
    $("bbbUnreadStatus").textContent = "";
  } catch (error) {
    console.error("Could not load BBB unread count.", error);
    if (bbbOwnerSignedIn && sequence === bbbUnreadSequence) {
      $("bbbUnreadStatus").textContent = "Could not check unread messages. Refresh the inbox to try again.";
    }
  }
}
setInterval(() => {
  if (!document.hidden) refreshBbbUnread();
}, 30000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refreshBbbUnread();
});

function updateBbbContactWordCount() {
  const input = $("bbbContactMessage");
  const words = countWords(input.value);
  $("bbbContactWordCount").textContent = `${words} / 250 words`;
  input.setCustomValidity(!input.value.trim() ? "Please complete this field." : words > 250 ? "Please use no more than 250 words." : "");
}

function updateBbbCaptchaButton() {
  $("bbbContactSubmit").disabled = bbbContactSubmitting || !bbbCaptchaToken;
}

function resetBbbCaptcha() {
  bbbCaptchaToken = "";
  updateBbbCaptchaButton();
  if (bbbCaptchaWidget) {
    $("bbbCaptchaStatus").textContent = "Checking verification...";
    $("bbbCaptchaRetry").classList.add("hidden");
    bbbCaptchaWidget.reset();
  }
}

async function prepareBbbCaptcha() {
  if (bbbCaptchaWidget) return bbbCaptchaWidget.prepare();
  bbbCaptchaToken = "";
  updateBbbCaptchaButton();
  const siteKey = window.BBB_TURNSTILE_SITE_KEY;
  if (typeof siteKey !== "string" || !siteKey.trim()) {
    $("bbbCaptchaStatus").textContent = "Contact verification is not configured.";
    return;
  }
  bbbCaptchaWidget = window.BBBTurnstile.create({
    element: $("bbbCaptchaWidget"), siteKey: siteKey.trim(), action: "bbb-contact",
    onChange(token, state) {
      bbbCaptchaToken = token;
      $("bbbCaptchaStatus").textContent = state === "complete" ? "Verification complete."
        : state === "loading" ? "Loading verification."
        : state === "checking" ? "Checking verification."
        : "Verification unavailable or expired. Please try again.";
      $("bbbCaptchaRetry").classList.toggle("hidden", state !== "error" && state !== "expired");
      updateBbbCaptchaButton();
    }
  });
  return bbbCaptchaWidget.prepare();
}
$("bbbCaptchaRetry").addEventListener("click", () => {
  $("bbbCaptchaRetry").classList.add("hidden");
  prepareBbbCaptcha();
});

for (const field of $("bbbContactForm").querySelectorAll("[required]:not(#bbbContactPhone):not(#bbbContactMessage)")) {
  field.addEventListener("input", () => field.setCustomValidity(field.value.trim() ? "" : "Please complete this field."));
}
$("bbbContactMessage").addEventListener("input", updateBbbContactWordCount);
$("bbbContactPhone").addEventListener("input", event => {
  const input = event.currentTarget;
  const raw = input.value;
  const caret = input.selectionStart ?? raw.length;
  let beforeCaret = raw.slice(0, caret).replace(/\D/g, "").length;
  let digits = raw.replace(/\D/g, "").slice(0, 10);
  if (digits === bbbContactPreviousDigits && event.inputType === "deleteContentBackward" && beforeCaret > 0) {
    digits = digits.slice(0, beforeCaret - 1) + digits.slice(beforeCaret);
    beforeCaret--;
  } else if (digits === bbbContactPreviousDigits && event.inputType === "deleteContentForward" && beforeCaret < digits.length) {
    digits = digits.slice(0, beforeCaret) + digits.slice(beforeCaret + 1);
  }
  let formatted = digits ? `(${digits.slice(0, 3)}` : "";
  if (digits.length >= 3) formatted += ")";
  if (digits.length > 3) formatted += ` ${digits.slice(3, 6)}`;
  if (digits.length > 6) formatted += `-${digits.slice(6)}`;
  input.value = formatted;
  input.setCustomValidity(digits.length === 10 ? "" : "Enter a complete 10-digit phone number.");
  bbbContactPreviousDigits = digits;
  let position = 0;
  let seen = 0;
  while (position < formatted.length && seen < beforeCaret) {
    if (/\d/.test(formatted[position])) seen++;
    position++;
  }
  if (beforeCaret >= digits.length) position = formatted.length;
  input.setSelectionRange(position, position);
});

function resetBbbContactForm() {
  $("bbbContactForm").reset();
  $("bbbContactForm").querySelectorAll("[required]").forEach(field => field.setCustomValidity(""));
  bbbContactPreviousDigits = "";
  $("bbbContactWordCount").textContent = "0 / 250 words";
  $("bbbContactError").classList.add("hidden");
}

$("bbbContactButton").addEventListener("click", async () => {
  if (!await returnToCompanyHome()) return;
  resetBbbContactForm();
  showScreen("bbbContactScreen");
  prepareBbbCaptcha();
  $("bbbContactCompany").focus();
});
$("bbbContactBack").addEventListener("click", returnToCompanyHome);
$("bbbContactForm").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  for (const field of form.querySelectorAll("[required]:not(#bbbContactPhone):not(#bbbContactMessage)")) {
    field.setCustomValidity(field.value.trim() ? "" : "Please complete this field.");
  }
  updateBbbContactWordCount();
  $("bbbContactPhone").setCustomValidity(/^\(\d{3}\) \d{3}-\d{4}$/.test($("bbbContactPhone").value) ? "" : "Enter a complete 10-digit phone number.");
  if (!form.reportValidity() || bbbContactSubmitting || !bbbCaptchaToken) return;
  const errorDisplay = $("bbbContactError");
  errorDisplay.classList.add("hidden");
  if (!fiveStarClient) {
    errorDisplay.textContent = "Contact Us is not configured. Your message was not sent.";
    errorDisplay.classList.remove("hidden");
    return;
  }
  const epoch = bbbContactViewEpoch;
  const entry = {
    company_name: $("bbbContactCompany").value.trim(),
    name: $("bbbContactName").value.trim(),
    phone: $("bbbContactPhone").value,
    email: $("bbbContactEmail").value.trim(),
    subject: $("bbbContactSubject").value.trim(),
    body: $("bbbContactMessage").value.trim()
  };
  const captchaResponse = bbbCaptchaToken;
  bbbCaptchaToken = "";
  bbbContactSubmitting = true;
  updateBbbCaptchaButton();
  try {
    const { data, error } = await fiveStarClient.functions.invoke("bbb-contact-submit", {
      body: { message: entry, captcha_response: captchaResponse }
    });
    if (error || data?.submitted !== true) throw error || new Error("Submission was not confirmed.");
    if (epoch !== bbbContactViewEpoch) {
      showToast("Your message was submitted.");
      return;
    }
    resetBbbContactForm();
    showScreen(bbbOwnerSignedIn ? "bbbOwnerScreen" : "companyScreen");
    $("bbbContactConfirmation").textContent = "Your message has been submitted. Thank you for reaching out.";
    $("bbbContactConfirmation").classList.remove("hidden");
  } catch (error) {
    console.error("Could not confirm BBB contact message submission.", error?.code || "request failed");
    if (epoch === bbbContactViewEpoch) {
      errorDisplay.textContent = error?.context?.status === 429
        ? "Contact submissions are temporarily limited. Please try again later."
        : "We could not confirm your message was submitted. Please check your connection before trying again.";
      errorDisplay.classList.remove("hidden");
    } else {
      showToast("We could not confirm your message was submitted.");
    }
  } finally {
    bbbContactSubmitting = false;
    resetBbbCaptcha();
  }
});

async function fetchBbbRows(table, columns, archiveMode = null) {
  const rows = [];
  let total;
  do {
    let query = bbbOwnerClient.from(table).select(columns, { count: "exact" });
    if (archiveMode === "active") query = query.is("archived_at", null);
    else if (archiveMode === "archived") query = query.not("archived_at", "is", null);
    const { data, error, count } = await query.order("created_at", { ascending: false }).order("id").range(rows.length, rows.length + 499);
    if (error) throw error;
    if (!Array.isArray(data) || count == null || (!data.length && rows.length < count)) throw new Error("The list could not be fully loaded.");
    total = count;
    rows.push(...data);
  } while (rows.length < total);
  return rows;
}

async function loadBbbInbox() {
  if (!bbbOwnerSignedIn || !bbbOwnerClient) return;
  const epoch = bbbContactViewEpoch;
  const sequence = ++bbbInboxSequence;
  const status = $("bbbInboxStatus");
  status.textContent = "Loading messages...";
  $("bbbInboxList").replaceChildren();
  try {
    const { data: authorized, error } = await bbbOwnerClient.rpc("bbb_load_is_archive_owner");
    if (error || typeof authorized !== "boolean") throw error || new Error("Archive permissions were not returned.");
    if (!bbbViewIsCurrent(epoch, "bbbInboxScreen") || sequence !== bbbInboxSequence) return;
    bbbInboxArchiveAuthorized = authorized;
    $("bbbInboxArchiveFilter").classList.toggle("hidden", !authorized);
    if (!authorized) $("bbbInboxArchiveMode").value = "active";
    const archiveMode = $("bbbInboxArchiveMode").value;
    const [contactRows, loadRows] = await Promise.all([
      window.BBB_CONTACT_INBOX_ENABLED === true
        ? fetchBbbRows("bbb_contact_messages", "id,company_name,name,phone,email,subject,body,created_at,is_read", archiveMode)
        : Promise.resolve([]),
      fetchBbbRows("bbb_owner_messages", "id,name,phone,email,body,created_at,is_read", archiveMode)
    ]);
    const rows = [
      ...contactRows.map(row => ({ ...row, source: "contact" })),
      ...loadRows.map(row => ({ ...row, source: "load", company_name: "", subject: "Load Log" }))
    ].sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (!bbbViewIsCurrent(epoch, "bbbInboxScreen") || sequence !== bbbInboxSequence) return;
    bbbMessageRows = rows;
    $("bbbInboxList").innerHTML = rows.length
      ? `<table class="bbb-inbox-grid"><thead><tr><th scope="col">Company</th><th scope="col">Name</th><th scope="col">Subject</th><th scope="col">Action</th></tr></thead><tbody>${rows.map(row => `<tr><td data-label="Company">${escapeHtml(row.company_name || "-")}</td><td data-label="Name">${escapeHtml(row.name)}</td><td data-label="Subject">${escapeHtml(row.subject)}${row.is_read ? "" : " (Unread)"}</td><td><button class="button button-secondary" type="button" data-bbb-message-id="${escapeHtml(row.id)}" data-bbb-message-source="${row.source}" aria-label="View ${escapeHtml(row.subject)}">View</button></td></tr>`).join("")}</tbody></table>`
      : "No messages yet.";
    status.textContent = "";
    refreshBbbUnread();
  } catch (error) {
    console.error("Could not load BBB messages.", error);
    if (bbbViewIsCurrent(epoch, "bbbInboxScreen") && sequence === bbbInboxSequence) status.textContent = "Could not load messages. Check the connection and try Refresh.";
  }
}

function showBbbInbox() {
  if (!bbbOwnerSignedIn) return;
  showScreen("bbbInboxScreen");
  loadBbbInbox();
}

function renderBbbMessage() {
  const message = bbbSelectedMessage;
  if (!message) return;
  $("bbbMessageContent").innerHTML = `<p><strong>Company:</strong> ${escapeHtml(message.company_name)}</p><p><strong>Name:</strong> ${escapeHtml(message.name)}</p><p><strong>Phone:</strong> ${escapeHtml(message.phone)}</p><p><strong>Email:</strong> ${escapeHtml(message.email)}</p><p><strong>Subject:</strong> ${escapeHtml(message.subject)}</p><p><strong>Message:</strong></p><p class="bbb-message-body">${escapeHtml(message.body)}</p><p>${message.is_read ? "Read" : "Unread"}</p>`;
  $("bbbMarkRead").disabled = message.is_read;
  $("bbbMarkRead").textContent = message.is_read ? "Marked read" : "Mark read";
  const archived = $("bbbInboxArchiveMode").value === "archived";
  $("bbbCreateCustomer").classList.toggle("hidden", message.source === "load" || archived);
  $("bbbMessageArchive").classList.toggle("hidden", !bbbInboxArchiveAuthorized);
  $("bbbMessageArchive").textContent = archived ? "Restore" : "Archive";
  $("bbbMessageStatus").textContent = "";
}

$("bbbOpenInbox").addEventListener("click", showBbbInbox);
$("bbbInboxRefresh").addEventListener("click", loadBbbInbox);
$("bbbInboxArchiveMode").addEventListener("change", loadBbbInbox);
$("bbbInboxBack").addEventListener("click", () => showScreen("bbbOwnerScreen"));
$("bbbMessageBack").addEventListener("click", showBbbInbox);
$("bbbInboxList").addEventListener("click", event => {
  const button = event.target.closest("[data-bbb-message-id]");
  if (!button || !bbbOwnerSignedIn) return;
  bbbSelectedMessage = bbbMessageRows.find(row => row.id === button.dataset.bbbMessageId && row.source === button.dataset.bbbMessageSource);
  if (!bbbSelectedMessage) return;
  renderBbbMessage();
  showScreen("bbbMessageScreen");
});
$("bbbMarkRead").addEventListener("click", async () => {
  if (!bbbOwnerSignedIn || !bbbOwnerClient || !bbbSelectedMessage || $("bbbMarkRead").disabled) return;
  const message = bbbSelectedMessage;
  const epoch = bbbContactViewEpoch;
  $("bbbMarkRead").disabled = true;
  try {
    const table = message.source === "load" ? "bbb_owner_messages" : "bbb_contact_messages";
    const { data, error } = await bbbOwnerClient.from(table).update({ is_read: true }).eq("id", message.id).select("id,is_read").maybeSingle();
    if (error || !data || !data.is_read) throw error || new Error("Read status was not saved.");
    if (!bbbViewIsCurrent(epoch, "bbbMessageScreen")) return;
    message.is_read = true;
    renderBbbMessage();
    refreshBbbUnread();
  } catch (error) {
    console.error("Could not mark BBB message read.", error);
    if (bbbViewIsCurrent(epoch, "bbbMessageScreen")) {
      $("bbbMessageStatus").textContent = "Could not mark this message read. Please try again.";
      $("bbbMarkRead").disabled = false;
    }
  }
});
$("bbbMessageArchive").addEventListener("click", async () => {
  if (!bbbOwnerSignedIn || !bbbOwnerClient || !bbbInboxArchiveAuthorized || !bbbSelectedMessage || $("bbbMessageArchive").disabled) return;
  const archived = $("bbbInboxArchiveMode").value === "archived";
  if (!window.confirm(archived ? "Restore this message to the inbox?" : "Move this message to the owner-only archive?")) return;
  const message = bbbSelectedMessage;
  const epoch = bbbContactViewEpoch;
  $("bbbMessageArchive").disabled = true;
  $("bbbMessageStatus").textContent = "";
  try {
    const { error } = await bbbOwnerClient.rpc("bbb_set_message_archived", {
      p_source: message.source, p_id: message.id, p_archived: !archived
    });
    if (error) throw error;
    if (bbbViewIsCurrent(epoch, "bbbMessageScreen")) showBbbInbox();
  } catch (error) {
    console.error("Could not update message archive.", error);
    if (bbbViewIsCurrent(epoch, "bbbMessageScreen")) $("bbbMessageStatus").textContent = "Could not update the archive. Check the connection and try again.";
  } finally {
    $("bbbMessageArchive").disabled = false;
  }
});

async function loadBbbCustomers() {
  if (!bbbOwnerSignedIn || !bbbOwnerClient) return;
  const epoch = bbbContactViewEpoch;
  const sequence = ++bbbCustomersSequence;
  const status = $("bbbCustomersStatus");
  status.textContent = "Loading customers...";
  $("bbbCustomersList").replaceChildren();
  try {
    const rows = await fetchBbbRows("bbb_customers", "id,company_name,name,phone,email,created_at");
    if (!bbbViewIsCurrent(epoch, "bbbCustomersScreen") || sequence !== bbbCustomersSequence) return;
    $("bbbCustomersList").innerHTML = rows.length
      ? `<table class="bbb-inbox-grid"><thead><tr><th scope="col">Company</th><th scope="col">Name</th><th scope="col">Phone</th><th scope="col">Email</th></tr></thead><tbody>${rows.map(row => `<tr><td data-label="Company">${escapeHtml(row.company_name)}</td><td data-label="Name">${escapeHtml(row.name)}</td><td data-label="Phone">${escapeHtml(row.phone)}</td><td data-label="Email">${escapeHtml(row.email)}</td></tr>`).join("")}</tbody></table>`
      : "No customers yet. Open a message to create one.";
    status.textContent = "";
  } catch (error) {
    console.error("Could not load BBB customers.", error);
    if (bbbViewIsCurrent(epoch, "bbbCustomersScreen") && sequence === bbbCustomersSequence) status.textContent = "Could not load customers. Check the connection and try Refresh.";
  }
}

function showBbbCustomers() {
  if (!bbbOwnerSignedIn) return;
  openBbbCustomerManager();
}
$("bbbOpenCustomers").addEventListener("click", showBbbCustomers);
$("bbbCustomersRefresh").addEventListener("click", loadBbbCustomers);
$("bbbCustomersBack").addEventListener("click", () => showScreen("bbbOwnerScreen"));
$("bbbCreateCustomer").addEventListener("click", () => {
  if (!bbbOwnerSignedIn || !bbbSelectedMessage) return;
  for (const [field, key] of [["Company", "company_name"], ["Name", "name"], ["Phone", "phone"], ["Email", "email"]]) {
    $(`bbbCustomer${field}`).value = bbbSelectedMessage[key];
  }
  $("bbbCustomerFormStatus").textContent = "";
  showScreen("bbbCustomerConfirmScreen");
});
$("bbbCustomerConfirmBack").addEventListener("click", () => {
  if (!bbbOwnerSignedIn || !bbbSelectedMessage) return;
  renderBbbMessage();
  showScreen("bbbMessageScreen");
});
$("bbbCustomerForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!bbbOwnerSignedIn || !bbbOwnerClient || !bbbSelectedMessage || $("bbbCustomerSubmit").disabled) return;
  const epoch = bbbContactViewEpoch;
  $("bbbCustomerSubmit").disabled = true;
  $("bbbCustomerFormStatus").textContent = "";
  try {
    const { data, error } = await bbbOwnerClient.rpc("bbb_create_customer_from_message", { p_message_id: bbbSelectedMessage.id });
    if (error || !data) throw error || new Error("Customer creation was not confirmed.");
    if (!bbbViewIsCurrent(epoch, "bbbCustomerConfirmScreen")) return;
    showBbbCustomers();
    showToast("Customer created.");
  } catch (error) {
    console.error("Could not create BBB customer.", error);
    if (bbbViewIsCurrent(epoch, "bbbCustomerConfirmScreen")) {
      $("bbbCustomerFormStatus").textContent = error?.code === "23505"
        ? "A customer has already been created from this message."
        : "Could not confirm customer creation. Check Customers before trying again.";
    }
  } finally {
    $("bbbCustomerSubmit").disabled = false;
  }
});
