const fiveStarConfig = window.FIVE_STAR_SUPABASE_CONFIG || {};
const fiveStarConfigured = Boolean(
  /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(fiveStarConfig.url || "") &&
  fiveStarConfig.anonKey &&
  window.supabase?.createClient
);
let fiveStarClient = fiveStarConfigured
  ? window.supabase.createClient(fiveStarConfig.url, fiveStarConfig.anonKey, {
    auth: { storageKey: "five-star-auth", persistSession: false, autoRefreshToken: true, detectSessionInUrl: false }
  })
  : null;
const bbbOwnerClient = fiveStarConfigured
  ? window.supabase.createClient(fiveStarConfig.url, fiveStarConfig.anonKey, {
    auth: { storageKey: "bbb-owner-auth", persistSession: false, autoRefreshToken: true, detectSessionInUrl: false }
  })
  : null;
let bbbOwnerSignedIn = false;
let bbbOwnerCompany = "";
let bbbOwnerBusy = false;
let bbbOwnerCleanupFailed = false;
let bbbOwnerAuthEpoch = 0;
let bbbOwnerRecoveryReady = false;
const dirtworksConfig = window.DIRTWORKS_SUPABASE_CONFIG || {};
const dirtworksUrl = String(dirtworksConfig.url || "").replace(/\/+$/, "").toLowerCase();
const dirtworksSharesProject = Boolean(dirtworksUrl && [fiveStarConfig.url]
  .some(url => String(url || "").replace(/\/+$/, "").toLowerCase() === dirtworksUrl));
const dirtworksConfigured = Boolean(
  /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(dirtworksUrl) &&
  dirtworksConfig.anonKey && window.supabase?.createClient && !dirtworksSharesProject
);
const dirtworksClient = dirtworksConfigured
  ? window.supabase.createClient(dirtworksUrl, dirtworksConfig.anonKey, {
    auth: { storageKey: "dirtworks-auth", persistSession: false, autoRefreshToken: true, detectSessionInUrl: false }
  })
  : null;
let fiveStarSignedIn = false;
let dirtworksSignedIn = false;
let dirtworksCrewSignedIn = false;
let dirtworksSignInRole = "Foreman";
let dirtworksCrewAccount = null;
let dirtworksCrewUserId = "";
let dirtworksCrewLogKind = "";
let dirtworksCrewProfileSequence = 0;
let dirtworksPreviewMode = false;
let dirtworksAuthEpoch = 0;
let dirtworksAuthBusy = false;
let dirtworksAuthCleanupFailed = false;
let dirtworksDataEpoch = 0;
let dirtworksSaveBusy = false;
let dirtworksPendingLoad = null;
let dirtworksMaterialsSequence = 0;
let dirtworksMaterialRows = [];
let dirtworksMaterialEditing = "";
let dirtworksMaterialArchiveEnabled = false;
let dirtworksLoadHistorySequence = 0;
let dirtworksLoadHistoryRows = [];
let dirtworksLoadHistoryDate = "";
let dirtworksCrewRows = [];
let dirtworksTruckRows = [];
let dirtworksCrewEditing = "";
let dirtworksTruckEditing = "";
let dirtworksCrewViewing = "";
let dirtworksTruckReturn = "foreman";
let dirtworksEquipmentRows = [];
let dirtworksPropertyRows = [];
let dirtworksPropertyAdmin = false;
let dirtworksPropertyEditing = "";
let dirtworksPropertyViewing = "";
let dirtworksPropertyCommentsEpoch = 0;
let dirtworksPropertyFormCommentsEpoch = 0;
let dirtworksItemCategory = "";
let dirtworksItemEditing = "";
let dirtworksItemViewing = "";
let dirtworksItemCommentsEpoch = 0;
let dirtworksTruckViewing = "";
let dirtworksTruckCommentsEpoch = 0;
let fiveStarWorkerSignedIn = false;
let fiveStarWorkerSections = [];
let fiveStarTodoSequence = 0;
let fiveStarFinancialRows = [];
let fiveStarFinancialLoaded = false;
let fiveStarFinancialEpoch = 0;
let fiveStarFinancialSequence = 0;
let fiveStarAuthEpoch = 0;
let fiveStarWorkerAuthEpoch = 0;
let fiveStarInvoiceEpoch = 0;
let fiveStarInvoiceClient = null;
let fiveStarInvoicePending = null;
let fiveStarInvoiceListSequence = 0;
let fiveStarLoadPropertySequence = 0;
let fiveStarLoadTrucks = [];
let fiveStarResourcesSequence = 0;
let fiveStarTrucks = [];
let fiveStarEquipment = [];
let fiveStarMaterials = [];
let fiveStarResourceEditing = null;
let fiveStarLoadsSequence = 0;
let fiveStarPendingLoad = null;
let fiveStarTodayLoadsSequence = 0;
let fiveStarTodayLoads = [];
let fiveStarLoadHistorySequence = 0;
let fiveStarLoadHistoryRows = [];
let fiveStarLoadHistoryDate = "";
let fiveStarTodayLoadsDate = "";
let lawnProperties = [];
let lawnWork = [];
let lawnInvoices = [];
let lawnInvoicesLoaded = false;
let lawnWorkComments = [];
let lawnPropertyCommentsSequence = 0;
let lawnPropertyCommentsLoaded = false;
let lawnPropertyCommentSaving = false;
let lawnPendingPropertyComment = null;
let lawnCrewChoices = [];
let lawnSelectedPropertyId = "";
let lawnEditingPropertyId = "";
let lawnPropertyOriginalValues = "";
let lawnEditingWorkId = "";
let lawnLoaded = false;
let lawnViewEpoch = 0;
let lawnLoadSequence = 0;
let fiveStarCrew = [];
let fiveStarCrewEditingId = "";
let fiveStarCrewLoaded = false;
let fiveStarCrewViewEpoch = 0;
let fiveStarCrewLoadSequence = 0;

const $ = (id) => document.getElementById(id);
const screens = ["companyScreen", "bbbOwnerAuthScreen", "bbbOwnerResetScreen", "bbbOwnerScreen", "bbbAccountsScreen", "bbbAccountDetailScreen", "bbbContactScreen", "bbbInboxScreen", "bbbMessageScreen", "bbbCustomersScreen", "bbbCustomerConfirmScreen", "bbbCompanyDashboardScreen", "groundBreakersScreen", "groundBreakersContactScreen", "groundBreakersInboxScreen", "groundBreakersLoginScreen", "groundBreakersCrewScreen", "groundBreakersCrewSectionScreen", "groundBreakersForemanScreen", "groundBreakersCrewManagementScreen", "groundBreakersWorkScreen", "groundBreakersSectionScreen", "dirtworksScreen", "dirtworksSignInScreen", "dirtworksCrewHomeScreen", "dirtworksCrewLogScreen", "dirtworksForemanScreen", "dirtworksForemanSectionScreen", "dirtworksLoadHistoryScreen", "dirtworksPropertiesScreen", "dirtworksEquipmentScreen", "dirtworksCrewScreen", "dirtworksResourcesScreen", "fiveStarScreen", "fiveStarContactScreen", "fiveStarInvoiceScreen", "fiveStarLoginScreen", "fiveStarAdminAuthScreen", "fiveStarCrewAuthScreen", "fiveStarAdminScreen", "fiveStarForemanScreen", "fiveStarResourcesScreen", "fiveStarInvoiceListScreen", "fiveStarInboxScreen", "fiveStarCrewScreen", "fiveStarLawnScreen", "fiveStarLoadScreen", "fiveStarLoadHistoryScreen", "fiveStarAddLoadScreen", "fiveStarTodayLoadsScreen", "fiveStarFinancialScreen"];
const bbbLoadPortalScreens = new Set(["portalHomeScreen", "bbbLoadAuthScreen",
  "bbbLoadMenuScreen", "bbbLoadEntryScreen", "bbbLoadHistoryScreen", "bbbLoadCompaniesScreen", "bbbLoadCompanyViewScreen"]);
screens.push(...bbbLoadPortalScreens);

for (const imageId of ["portalHeroLogo"]) {
  const image = $(imageId);
  const bubble = image.parentElement;
  const showImage = () => bubble.classList.add("has-logo");
  if (image.complete && image.naturalWidth) showImage();
  else {
    image.addEventListener("load", showImage, { once: true });
    image.addEventListener("error", () => image.remove(), { once: true });
  }
}

function makeId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function showScreen(screenId) {
  if (typeof prepareBbbDashboardScreen === "function") screenId = prepareBbbDashboardScreen(screenId);
  const groundStaffScreens = ["groundBreakersForemanScreen", "groundBreakersInboxScreen", "groundBreakersCrewManagementScreen",
    "groundBreakersWorkScreen", "groundBreakersSectionScreen", "groundBreakersCrewScreen", "groundBreakersCrewSectionScreen"];
  const groundLocalPreview = location.protocol === "http:" && location.hostname === "127.0.0.1" &&
    location.port === "18742" && document.documentElement.dataset.groundPreview === "true";
  if (groundStaffScreens.includes(screenId) && !groundLocalPreview) screenId = "groundBreakersLoginScreen";
  if (typeof onBbbContactScreenChange === "function") onBbbContactScreenChange(screenId);
  if (typeof onBbbAccountsScreenChange === "function") onBbbAccountsScreenChange(screenId);
  if (screenId !== "bbbOwnerAuthScreen") bbbOwnerAuthEpoch++;
  const page = screenId === "portalHomeScreen" ? "load-log"
    : screenId === "bbbLoadAuthScreen" ? "load-sign-in"
    : screenId === "groundBreakersScreen" ? "ground-breakers"
    : screenId === "groundBreakersLoginScreen" ? "ground-breakers-login"
    : screenId === "fiveStarScreen" ? "five-star"
    : screenId === "fiveStarCrewAuthScreen" ? "five-star-crew"
    : screenId === "dirtworksSignInScreen" ? `dirtworks-${dirtworksSignInRole.toLowerCase()}`
    : screenId === "bbbOwnerAuthScreen" ? "bbb-owner"
    : screenId === "bbbOwnerResetScreen" ? "bbb-reset"
    : "";
  const url = new URL(window.location.href);
  if (page) url.searchParams.set("page", page);
  else url.searchParams.delete("page");
  history.replaceState(history.state, "", url);
  dirtworksDataEpoch++;
  if (screenId !== "dirtworksLoadHistoryScreen") {
    dirtworksLoadHistorySequence++;
    dirtworksLoadHistoryRows = [];
    dirtworksLoadHistoryDate = "";
    $("dirtworksLoadHistoryList").replaceChildren();
    $("dirtworksLoadPrint").replaceChildren();
  }
  if (screenId !== "dirtworksSignInScreen") dirtworksAuthEpoch++;
  if (screenId !== "fiveStarResourcesScreen") fiveStarResourcesSequence++;
  if (screenId !== "fiveStarInvoiceScreen") fiveStarInvoiceEpoch++;
  if (screenId !== "fiveStarAddLoadScreen") {
    fiveStarLoadPropertySequence++;
    $("fiveStarLoadProperty").replaceChildren();
    $("fiveStarLoadProperty").disabled = true;
  }
  if (screenId !== "fiveStarLoadScreen") {
    fiveStarLoadsSequence++;
    $("fiveStarLoadsList").replaceChildren();
  }
  if (screenId !== "fiveStarTodayLoadsScreen") {
    fiveStarTodayLoadsSequence++;
    fiveStarTodayLoads = [];
    fiveStarTodayLoadsDate = "";
    $("fiveStarTodayLoadsReport").replaceChildren();
    $("printFiveStarTodayLoads").disabled = true;
  }
  if (screenId !== "fiveStarLoadHistoryScreen") clearFiveStarLoadHistory();
  if (screenId !== "fiveStarInvoiceListScreen") {
    fiveStarInvoiceListSequence++;
    $("fiveStarInvoiceList").innerHTML = "";
  }
  if (screenId !== "fiveStarAdminAuthScreen") fiveStarAuthEpoch++;
  if (screenId !== "fiveStarCrewAuthScreen") fiveStarWorkerAuthEpoch++;
  if (screenId !== "fiveStarLawnScreen" || $("fiveStarLawnScreen").classList.contains("hidden")) {
    lawnViewEpoch++;
    lawnLoadSequence++;
  }
  if (screenId !== "fiveStarCrewScreen" || $("fiveStarCrewScreen").classList.contains("hidden")) {
    fiveStarCrewViewEpoch++;
    fiveStarCrewLoadSequence++;
  }
  if (screenId !== "fiveStarFinancialScreen" || $("fiveStarFinancialScreen").classList.contains("hidden")) {
    fiveStarFinancialEpoch++;
    fiveStarFinancialSequence++;
  }
  screens.forEach(id => $(id).classList.toggle("hidden", id !== screenId));
  if (bbbOwnerCompany) $("bbbCompanyDashboardScreen").classList.remove("hidden");
  const shell = document.querySelector(".app-shell");
  const inLoadPortal = bbbLoadPortalScreens.has(screenId);
  shell.classList.toggle("bbb-management-shell", Boolean(bbbOwnerCompany));
  document.body.classList.toggle("bbb-load-portal-active", inLoadPortal);
  $("bbbPortalToolbar").classList.toggle("hidden", !inLoadPortal);
  $("bbbPortalSignIn").classList.toggle("hidden", screenId !== "portalHomeScreen" || bbbOwnerSignedIn ||
    (typeof bbbLoadMembership !== "undefined" && Boolean(bbbLoadMembership)));
  $("bbbPortalOwnerSignOut").classList.toggle("hidden", !bbbOwnerSignedIn);
  $("bbbOwnerSignIn").classList.toggle("hidden", screenId !== "companyScreen" || bbbOwnerSignedIn);
  $("bbbOwnerSignOut").classList.toggle("hidden", !bbbOwnerSignedIn);
  $("bbbManageCustomers").classList.toggle("hidden", !bbbOwnerSignedIn);
  $("bbbWorkflow").classList.toggle("hidden", !bbbOwnerSignedIn);
  $("fiveStarSignIn").classList.toggle("hidden", screenId !== "fiveStarScreen");
  $("groundBreakersSignIn").classList.toggle("hidden", screenId !== "groundBreakersScreen");
  $("fiveStarAlerts").classList.toggle("hidden", !fiveStarSignedIn ||
    !["fiveStarAdminScreen", "fiveStarForemanScreen", "fiveStarInboxScreen", "fiveStarResourcesScreen",
      "fiveStarInvoiceListScreen", "fiveStarCrewScreen", "fiveStarLawnScreen", "fiveStarLoadScreen", "fiveStarLoadHistoryScreen",
      "fiveStarFinancialScreen"].includes(screenId));
  if (bbbOwnerCompany && screenId !== "bbbCompanyDashboardScreen") $(screenId).scrollIntoView({ behavior: "smooth", block: "start" });
  else window.scrollTo({ top: 0, behavior: "smooth" });
}

function todayLocal() {
  const d = new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function formatDisplayDate(value) {
  const text = String(value || "");
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  return match ? `${match[2]}/${match[3]}/${match[1]}` : text;
}

function formatDisplayTimestamp(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return `${formatDisplayDate(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`)} ${date.toLocaleTimeString("en-US")}`;
}

function currentTime() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2600);
}

let connectionMessageTimer = null;
function showConnectionStatus(online) {
  clearTimeout(connectionMessageTimer);
  const status = $("connectionStatus");
  status.classList.toggle("online", online);
  status.classList.remove("hidden");
  status.textContent = online
    ? "Connection restored. Review and submit any unsaved entries; they are not sent automatically."
    : "Connection lost. Your entry stays here while this page remains loaded. Reconnect before saving.";
  if (online) connectionMessageTimer = setTimeout(() => status.classList.add("hidden"), 10000);
}
window.addEventListener("offline", () => showConnectionStatus(false));
window.addEventListener("online", () => showConnectionStatus(true));
document.addEventListener("submit", event => {
  if (navigator.onLine || event.target.id === "groundBreakersCrewForm") return;
  event.preventDefault();
  event.stopImmediatePropagation();
  showConnectionStatus(false);
}, true);
if (!navigator.onLine) showConnectionStatus(false);

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
}

function lawnViewIsCurrent(epoch) {
  return fiveStarCanAccess("Lawn-Care") && epoch === lawnViewEpoch && !$("fiveStarLawnScreen").classList.contains("hidden");
}

function fiveStarCanAccess(section) {
  if (section === "Foreman" || section === "Messages" || section === "Quotes" || section === "Invoices" || section === "Load Log" || section === "Load History" || section === "Resources") return fiveStarSignedIn;
  if (section === "Add Load" || section === "Today's Loads") return fiveStarWorkerSignedIn && fiveStarWorkerSections.includes("Load Log");
  return fiveStarSignedIn || (fiveStarWorkerSignedIn && fiveStarWorkerSections.includes(section));
}

let fiveStarContactType = "message";
let fiveStarContactSequence = 0;
let fiveStarQuotePhotos = [];
let fiveStarInboxType = "message";
let fiveStarInboxSequence = 0;
let fiveStarInboxEntries = [];
let fiveStarInboxReturnToForeman = false;
let fiveStarInboxArchiveEnabled = false;
let fiveStarInboxArchivedView = false;
let fiveStarInboxArchiveBusy = false;
let fiveStarAlertSequence = 0;
let fiveStarAlertTimer = null;

async function refreshFiveStarAlerts() {
  if (!fiveStarSignedIn || !fiveStarClient) return;
  const sequence = ++fiveStarAlertSequence;
  try {
    const [admin, ...results] = await Promise.all([
      fiveStarClient.from("five_star_admins").select("user_id", { count: "exact", head: true }),
      ...["quote", "message"].map(kind => fiveStarClient
        .from("five_star_customer_requests").select("id", { count: "exact", head: true })
        .eq("kind", kind).eq("is_read", false))
    ]);
    if (!fiveStarSignedIn || sequence !== fiveStarAlertSequence) return;
    if (admin.error || admin.count !== 1) throw admin.error || new Error("Five Star Admin access could not be verified.");
    for (const result of results) {
      if (result.error || !Number.isInteger(result.count)) throw result.error || new Error("Unread count unavailable.");
    }
    for (const [index, kind] of ["Quote", "Message"].entries()) {
      const count = results[index].count;
      const badge = $(`fiveStar${kind}Count`);
      badge.textContent = String(count);
      badge.classList.toggle("hidden", count === 0);
      $(`fiveStar${kind}Shortcut`).setAttribute("aria-label", `${kind === "Quote" ? "Quotes" : "Messages"}, ${count} unread`);
    }
    $("fiveStarAlertsStatus").textContent = "";
  } catch (error) {
    console.error("Could not refresh Five Star unread counts.", error);
    if (fiveStarSignedIn && sequence === fiveStarAlertSequence) {
      $("fiveStarAlertsStatus").textContent = "Could not refresh unread alerts. Check your connection.";
    }
  }
}

function startFiveStarAlerts() {
  if (fiveStarAlertTimer !== null) return;
  refreshFiveStarAlerts();
  fiveStarAlertTimer = setInterval(refreshFiveStarAlerts, 30000);
}

function stopFiveStarAlerts() {
  fiveStarAlertSequence++;
  clearInterval(fiveStarAlertTimer);
  fiveStarAlertTimer = null;
  for (const kind of ["Quote", "Message"]) {
    $(`fiveStar${kind}Count`).textContent = "";
    $(`fiveStar${kind}Count`).classList.add("hidden");
    $(`fiveStar${kind}Shortcut`).removeAttribute("aria-label");
  }
  $("fiveStarAlertsStatus").textContent = "";
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && fiveStarSignedIn) refreshFiveStarAlerts();
});

function clearFiveStarQuotePhotos() {
  fiveStarQuotePhotos.forEach(photo => URL.revokeObjectURL(photo.url));
  fiveStarQuotePhotos = [];
  $("fiveStarPhotoPreview").replaceChildren();
  $("fiveStarPhotoStatus").textContent = "";
  $("fiveStarPhotoPicker").value = "";
  $("fiveStarPhotoCamera").value = "";
}

function renderFiveStarQuotePhotos() {
  const preview = $("fiveStarPhotoPreview");
  preview.replaceChildren();
  fiveStarQuotePhotos.forEach((photo, index) => {
    const container = document.createElement("div");
    container.className = "five-star-photo";
    const image = document.createElement("img");
    image.src = photo.url;
    image.alt = `Selected photo ${index + 1}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "button button-secondary";
    remove.textContent = `Remove photo ${index + 1}`;
    remove.addEventListener("click", () => {
      URL.revokeObjectURL(photo.url);
      fiveStarQuotePhotos = fiveStarQuotePhotos.filter(item => item !== photo);
      $("fiveStarPhotoStatus").textContent = "";
      renderFiveStarQuotePhotos();
    });
    container.append(image, remove);
    preview.append(container);
  });
}

function addFiveStarQuotePhotos(input) {
  const files = Array.from(input.files);
  input.value = "";
  if (!files.length) return;
  if (fiveStarQuotePhotos.length + files.length > 3) {
    $("fiveStarPhotoStatus").textContent = "Please choose no more than 3 photos.";
    return;
  }
  if (files.some(file => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size === 0 || file.size > 2 * 1024 * 1024)) {
    $("fiveStarPhotoStatus").textContent = "Each photo must be a JPEG, PNG or WebP image no larger than 2 MB.";
    return;
  }
  fiveStarQuotePhotos.push(...files.map(file => ({ file, url: URL.createObjectURL(file) })));
  $("fiveStarPhotoStatus").textContent = `${fiveStarQuotePhotos.length} of 3 photos selected.`;
  renderFiveStarQuotePhotos();
}

function readFiveStarQuotePhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read the selected photo."));
    reader.onabort = () => reject(new Error("Photo reading was interrupted."));
    reader.readAsDataURL(file);
  });
}

function countWords(value) {
  return value.trim() ? value.trim().split(/\s+/).length : 0;
}

function updateFiveStarContactWordCount() {
  const count = countWords($("fiveStarContactMessage").value);
  $("fiveStarContactWordCount").textContent = `${count} / 250 words`;
  $("fiveStarContactMessage").setCustomValidity(count > 250 ? "Please use no more than 250 words." : "");
}

function openFiveStarContact(type) {
  fiveStarContactSequence++;
  fiveStarContactType = type;
  const quote = type === "quote";
  $("fiveStarContactForm").reset();
  clearFiveStarQuotePhotos();
  $("fiveStarContactAddressGroup").classList.toggle("hidden", !quote);
  $("fiveStarQuotePhotos").classList.toggle("hidden", !quote);
  $("fiveStarContactAddress").required = quote;
  $("fiveStarContactTitle").textContent = quote ? "Request a Quote" : "Message Mark";
  $("fiveStarContactMessageLabel").textContent = quote ? "Describe your project" : "Message";
  $("fiveStarContactSubmit").textContent = quote ? "Send quote request" : "Send message";
  $("fiveStarContactStatus").textContent = "";
  updateFiveStarContactWordCount();
  showScreen("fiveStarContactScreen");
  $("fiveStarContactName").focus();
}

function renderFiveStarInbox() {
  const entries = fiveStarInboxEntries;
  $("fiveStarInboxList").innerHTML = entries.length ? `<table class="report-table five-star-inbox-table">
    <thead><tr><th scope="col">Read</th><th scope="col">Name</th><th scope="col">Received</th><th scope="col">Actions</th></tr></thead>
    <tbody>${entries.map(entry => `<tr>
      <td>${fiveStarInboxArchivedView ? (entry.is_read ? "Yes" : "No") : `<input type="checkbox" data-five-star-read="${escapeHtml(entry.id)}" aria-label="Mark ${escapeHtml(entry.name)} request as read" ${entry.is_read ? "checked" : ""}>`}</td>
      <td>${escapeHtml(entry.name)}</td>
      <td>${escapeHtml(new Date(entry.created_at).toLocaleString())}</td>
      <td><div class="lawn-profile-actions"><button class="button button-secondary" type="button" data-five-star-view-request="${escapeHtml(entry.id)}">View</button>
      ${fiveStarInboxArchivedView ? "" : `<button class="button button-secondary" type="button" data-five-star-create-customer="${escapeHtml(entry.id)}">Create Customer</button>`}
      ${fiveStarInboxArchiveEnabled ? `<button class="button button-secondary" type="button" data-five-star-archive-request="${escapeHtml(entry.id)}">${fiveStarInboxArchivedView ? "Restore" : "Archive"}</button>` : ""}</div></td>
    </tr>`).join("")}</tbody>
  </table>` : `<div class="empty-state">${fiveStarInboxArchivedView ? "No archived requests." : "No requests yet."}</div>`;
}

function showFiveStarInboxDetail(entry) {
  const photos = Array.isArray(entry.photos) ? entry.photos.filter(photo => typeof photo === "string" && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(photo)) : [];
  $("fiveStarInboxDetail").innerHTML = `<article class="record-card five-star-inbox-detail">
    <div class="record-top"><span class="record-title">${escapeHtml(entry.name)}</span><span class="record-meta">${escapeHtml(new Date(entry.created_at).toLocaleString())}</span></div>
    <div class="record-meta">Phone: ${escapeHtml(entry.phone)}<br>Email: ${escapeHtml(entry.email)}${entry.address ? `<br>Address: ${escapeHtml(entry.address)}` : ""}</div>
    <p class="five-star-contact-body">${escapeHtml(entry.body)}</p>
    ${photos.length ? `<div class="five-star-photo-list">${photos.map((photo, index) => `<div class="five-star-photo five-star-inbox-photo"><img src="${escapeHtml(photo)}" alt="Quote photo ${index + 1}" loading="lazy"></div>`).join("")}</div>` : ""}
  </article>`;
  if (window.FiveStarPrivatePhotos) window.FiveStarPrivatePhotos.show(entry.id, $("fiveStarInboxDetail"));
}

async function refreshFiveStarInbox() {
  if (!fiveStarSignedIn || !fiveStarClient) return;
  const type = fiveStarInboxType;
  const sequence = ++fiveStarInboxSequence;
  $("fiveStarInboxStatus").textContent = "Loading...";
  $("fiveStarInboxList").innerHTML = "";
  $("fiveStarInboxDetail").innerHTML = "";
  fiveStarInboxEntries = [];
  fiveStarInboxArchiveEnabled = false;
  $("fiveStarInboxArchiveToggle").classList.add("hidden");
  try {
    let archiveStatus = "";
    if (window.FIVE_STAR_REQUEST_ARCHIVE_CONFIG?.enabled === true) {
      try {
        const { data: available, error } = await fiveStarClient.rpc("five_star_history_archive_owner");
        if (error) throw error;
        if (!fiveStarSignedIn || sequence !== fiveStarInboxSequence || $("fiveStarInboxScreen").classList.contains("hidden")) return;
        fiveStarInboxArchiveEnabled = available === true;
        if (!fiveStarInboxArchiveEnabled) fiveStarInboxArchivedView = false;
      } catch (error) {
        console.error("Could not check Five Star request archive access.", error);
        if (!fiveStarSignedIn || sequence !== fiveStarInboxSequence || $("fiveStarInboxScreen").classList.contains("hidden")) return;
        archiveStatus = " Archive access is unavailable; check the connection and database setup.";
        fiveStarInboxArchivedView = false;
      }
    } else {
      fiveStarInboxArchivedView = false;
    }
    const entries = [];
    for (let offset = 0; ; offset += 1000) {
      const query = fiveStarInboxArchivedView
        ? fiveStarClient.rpc("five_star_archived_requests", { p_kind: type })
        : fiveStarClient.from("five_star_customer_requests")
          .select("id,name,phone,email,address,body,photos,is_read,created_at").eq("kind", type);
      const { data: page, error } = await query.order("created_at", { ascending: false })
        .order("id").range(offset, offset + 999);
      if (error) throw error;
      if (!Array.isArray(page)) throw new Error("The request list was not returned.");
      entries.push(...page);
      if (!fiveStarSignedIn || sequence !== fiveStarInboxSequence || $("fiveStarInboxScreen").classList.contains("hidden")) return;
      if (page.length < 1000) break;
    }
    if (!fiveStarSignedIn || sequence !== fiveStarInboxSequence || $("fiveStarInboxScreen").classList.contains("hidden")) return;
    fiveStarInboxEntries = entries.sort((a, b) => a.name.localeCompare(b.name) || String(b.created_at).localeCompare(String(a.created_at)));
    $("fiveStarInboxArchiveToggle").classList.toggle("hidden", !fiveStarInboxArchiveEnabled);
    $("fiveStarInboxArchiveToggle").textContent = fiveStarInboxArchivedView ? "Show Active" : "Show Archived";
    $("fiveStarInboxStatus").textContent = `${entries.length} ${fiveStarInboxArchivedView ? "archived " : ""}${type === "quote" ? "quote request" : "message"}${entries.length === 1 ? "" : "s"}.${archiveStatus}`;
    renderFiveStarInbox();
  } catch (error) {
    console.error("Could not load Five Star customer requests.", error);
    if (fiveStarSignedIn && sequence === fiveStarInboxSequence && !$("fiveStarInboxScreen").classList.contains("hidden")) {
      $("fiveStarInboxStatus").textContent = ["42703", "PGRST204"].includes(error.code)
        ? "Requests need an update. Run supabase\\five_star_customer_requests.sql in the Five Star SQL Editor, then select Refresh."
        : "Could not load requests. Check the Five Star database setup and connection, then select Refresh.";
    }
  }
}

function openFiveStarInbox(type) {
  if (!fiveStarSignedIn || !fiveStarClient) return;
  if (!$("fiveStarLawnScreen").classList.contains("hidden")) {
    if (lawnSaveInProgress()) return showToast("Wait for the current save to finish.");
    if ((lawnFormIsOpen("lawnPropertyForm") || lawnFormIsOpen("lawnWorkForm")) &&
        !window.confirm("Discard the open form and open the inbox?")) return;
  }
  if (!$("fiveStarCrewScreen").classList.contains("hidden")) {
    if ($("saveFiveStarCrew").disabled) return showToast("Wait for the current save to finish.");
    if (!$("fiveStarCrewForm").classList.contains("hidden") &&
        !window.confirm("Discard the open crew profile and open the inbox?")) return;
  }
  if (!$("fiveStarResourcesScreen").classList.contains("hidden")) {
    if ($("saveFiveStarResource").disabled) return showToast("Wait for the current save to finish.");
    if (!$("fiveStarResourceForm").classList.contains("hidden") &&
        !window.confirm("Discard the open resource form and open the inbox?")) return;
  }
  if (!$("fiveStarForemanScreen").classList.contains("hidden")) fiveStarInboxReturnToForeman = true;
  else if (!$("fiveStarAdminScreen").classList.contains("hidden")) fiveStarInboxReturnToForeman = false;
  else if (!$("fiveStarLawnScreen").classList.contains("hidden")) fiveStarInboxReturnToForeman = fiveStarLawnReturnToForeman;
  else if (!$("fiveStarResourcesScreen").classList.contains("hidden") ||
           !$("fiveStarInvoiceListScreen").classList.contains("hidden") ||
           !$("fiveStarFinancialScreen").classList.contains("hidden")) fiveStarInboxReturnToForeman = true;
  else if ($("fiveStarInboxScreen").classList.contains("hidden")) fiveStarInboxReturnToForeman = false;
  fiveStarInboxType = type;
  fiveStarInboxArchivedView = false;
  $("fiveStarInboxTitle").textContent = type === "quote" ? "Quotes" : "Messages for Mark";
  showScreen("fiveStarInboxScreen");
  refreshFiveStarInbox();
}

function showFiveStarForeman() {
  if (!fiveStarSignedIn) {
    showToast("Sign in as the Five Star Admin first.");
    return;
  }
  showScreen("fiveStarForemanScreen");
}

async function refreshFiveStarInvoiceList() {
  if (!fiveStarSignedIn || !fiveStarClient) return;
  const sequence = ++fiveStarInvoiceListSequence;
  $("fiveStarInvoiceListStatus").textContent = "Loading invoices...";
  $("fiveStarInvoiceList").innerHTML = "";
  try {
    const [invoices, works, properties] = await Promise.all([
      fetchFiveStarRows("five_star_invoices", "id,work_id,invoice_number,created_at"),
      fetchFiveStarRows("five_star_lawn_work", "id,property_id,payment_status,amount_due,created_at"),
      fetchFiveStarRows("five_star_lawn_properties", "id,owner_name,created_at")
    ]);
    if (!fiveStarSignedIn || sequence !== fiveStarInvoiceListSequence || $("fiveStarInvoiceListScreen").classList.contains("hidden")) return;
    const workById = new Map(works.map(work => [work.id, work]));
    const propertyById = new Map(properties.map(property => [property.id, property]));
    invoices.sort((a, b) => b.invoice_number - a.invoice_number);
    $("fiveStarInvoiceListStatus").textContent = `${invoices.length} invoice${invoices.length === 1 ? "" : "s"}.`;
    $("fiveStarInvoiceList").innerHTML = invoices.length ? `<table class="report-table five-star-invoice-table">
      <thead><tr><th scope="col">Invoice</th><th scope="col">Payment status</th><th scope="col">Customer</th><th scope="col">Amount due</th></tr></thead>
      <tbody>${invoices.map(invoice => {
        const work = workById.get(invoice.work_id);
        const property = work && propertyById.get(work.property_id);
        const amount = !work ? "Unavailable" : work.amount_due == null ? "Not set" :
          Number.isFinite(Number(work.amount_due)) && Number(work.amount_due) >= 0
            ? Number(work.amount_due).toLocaleString("en-US", { style: "currency", currency: "USD" }) : "Invalid amount";
        return `<tr><td>${escapeHtml(String(invoice.invoice_number).padStart(4, "0"))}</td>
          <td>${work ? lawnPaymentBadge(work.payment_status) : "Unavailable"}</td>
          <td>${escapeHtml(property ? property.owner_name : "Unavailable")}</td><td>${escapeHtml(amount)}</td></tr>`;
      }).join("")}</tbody>
    </table>` : '<div class="empty-state">No invoices yet.</div>';
  } catch (error) {
    console.error("Could not load Five Star invoices.", error);
    if (fiveStarSignedIn && sequence === fiveStarInvoiceListSequence && !$("fiveStarInvoiceListScreen").classList.contains("hidden")) {
      $("fiveStarInvoiceListStatus").textContent = ["PGRST205", "42P01", "42703", "PGRST204"].includes(error.code)
        ? "Invoices need database setup. Run supabase\\five_star_invoices.sql in the Five Star SQL Editor, then select Refresh."
        : "Could not load invoices. Check your connection and select Refresh.";
    }
  }
}

function openFiveStarInvoiceList() {
  if (!fiveStarSignedIn || !fiveStarClient) {
    showToast("Sign in as the Five Star Admin first.");
    return;
  }
  showScreen("fiveStarInvoiceListScreen");
  refreshFiveStarInvoiceList();
}

function showFiveStarMenu() {
  document.querySelectorAll("[data-five-star-admin-action]").forEach(button => {
    button.classList.toggle("hidden", !fiveStarCanAccess(button.dataset.fiveStarAdminAction) ||
      (button.hasAttribute("data-five-star-crew-menu") && !fiveStarWorkerSignedIn));
  });
  $("fiveStarAdminMenuStatus").textContent = fiveStarSignedIn || fiveStarWorkerSections.length
    ? ""
    : "No sections are assigned. Ask the Admin for access.";
  $("fiveStarTodoPanel").classList.toggle("hidden", !fiveStarWorkerSignedIn);
  $("fiveStarCrewBookmark").classList.toggle("hidden", !fiveStarWorkerSignedIn);
  showScreen("fiveStarAdminScreen");
  if (fiveStarSignedIn) startFiveStarAlerts();
  if (fiveStarWorkerSignedIn) refreshFiveStarTodos();
}

async function refreshFiveStarTodos() {
  if (!fiveStarWorkerSignedIn || !fiveStarClient) return;
  const sequence = ++fiveStarTodoSequence;
  $("fiveStarTodoStatus").textContent = "Loading today's work...";
  $("fiveStarTodoList").innerHTML = "";
  try {
    const { data, error } = await fiveStarClient.rpc("five_star_my_todos", { p_date: todayLocal() });
    if (error || !Array.isArray(data)) throw error || new Error("Invalid to-do list.");
    if (sequence !== fiveStarTodoSequence || !fiveStarWorkerSignedIn) return;
    $("fiveStarTodoStatus").textContent = `${data.length} work order${data.length === 1 ? "" : "s"} scheduled for today.`;
    $("fiveStarTodoList").innerHTML = data.length ? `<div class="lawn-table-wrap"><table class="report-table lawn-work-table">
      <thead><tr><th>Customer</th><th>Address</th><th>Work to be done</th></tr></thead>
      <tbody>${data.map(item => `<tr><td>${escapeHtml(item.owner_name)}</td><td>${escapeHtml(item.address)}</td><td>${escapeHtml(item.description)}</td></tr>`).join("")}</tbody>
      </table></div>` : '<div class="empty-state">No unfinished work assigned for today.</div>';
  } catch (error) {
    console.error("Could not load Five Star to-dos.", error);
    if (sequence === fiveStarTodoSequence && fiveStarWorkerSignedIn) {
      $("fiveStarTodoStatus").textContent = "Could not load today's work. Check the Five Star setup and select Refresh.";
    }
  }
}
$("refreshFiveStarTodos").addEventListener("click", refreshFiveStarTodos);

function updateLawnWordCount(inputId, countId) {
  const input = $(inputId);
  const count = input.value.trim().split(/\s+/).filter(Boolean).length;
  const invalid = count > 50;
  input.setCustomValidity(invalid ? "Use no more than 50 words." : "");
  $(countId).textContent = `${count} / 50 words`;
  $(countId).classList.toggle("word-count-over", invalid);
}

async function fetchFiveStarRows(table, columns) {
  const rows = [];
  let total;
  do {
    const { data: page, error, count } = await fiveStarClient.from(table)
      .select(columns, { count: "exact" })
      .order("created_at").order("id").range(rows.length, rows.length + 499);
    if (error) throw error;
    if (!Array.isArray(page) || count == null) throw new Error("The list could not be fully loaded.");
    total = count;
    if (!page.length && rows.length < total) throw new Error("The list ended before all records were loaded.");
    rows.push(...page);
  } while (rows.length < total);
  return rows;
}

function lawnPaymentStatuses(works) {
  const paymentStatuses = new Map();
  for (const work of works) {
    const status = work.payment_status === "paid" ? "paid" : work.payment_status === "unpaid" ? "unpaid" : "";
    const previous = paymentStatuses.get(work.property_id);
    if (!paymentStatuses.has(work.property_id) || status === "unpaid" || (status === "" && previous === "paid")) {
      paymentStatuses.set(work.property_id, status);
    }
  }
  return paymentStatuses;
}

function formatFiveStarPid(pid) {
  if (pid == null) return "Not recorded";
  const value = String(pid);
  return /^\d{1,6}$/.test(value) ? value.padStart(6, "0") : value;
}

function renderLawnProperties() {
  if (!lawnLoaded) return;
  const properties = lawnProperties.filter(property => fiveStarLawnReturnToForeman || property.property_type === "Lawn Care")
    .sort((a, b) => a.pid - b.pid);
  const paymentStatuses = lawnPaymentStatuses(lawnWork);
  const list = $("lawnPropertyList");
  if (!properties.length) {
    list.innerHTML = `<div class="empty-state">${fiveStarLawnReturnToForeman ? "No properties added yet." : "No Lawn Care properties added yet."}</div>`;
  } else {
    const categories = fiveStarLawnReturnToForeman
      ? [["Lawn Care", "Lawn Care"], ["Haul", "Haul"], [null, "Not categorized"]]
      : [["Lawn Care", "Lawn Care"]];
    list.innerHTML = categories.map(([category, heading]) => {
      const entries = properties.filter(property => (property.property_type || null) === category);
      if (category === null && !entries.length) return "";
      return `<h3>${heading}</h3>${entries.length ? `<table class="report-table lawn-property-table">
    <thead><tr><th scope="col">PID #</th><th scope="col">Address</th><th scope="col">Owner</th><th scope="col">Phone number</th><th scope="col">Payment status</th><th scope="col">Actions</th></tr></thead>
    <tbody>${entries.map(property => `<tr>
        <td>${escapeHtml(formatFiveStarPid(property.pid))}</td><td>${escapeHtml(property.address)}</td>
        <td>${escapeHtml(property.owner_name)}</td><td>${escapeHtml(property.phone)}</td>
        <td>${lawnPaymentBadge(paymentStatuses.get(property.id))}</td>
        <td><div class="lawn-profile-actions">
          <button class="button button-secondary" type="button" data-lawn-view="${escapeHtml(property.id)}">View/Edit</button>
          <button class="button lawn-add-work" type="button" data-lawn-add-work="${escapeHtml(property.id)}">Add Work</button>
        </div></td>
      </tr>`).join("")}</tbody>
    </table>` : '<div class="empty-state">No properties in this category.</div>'}`;
    }).join("");
  }
  renderLawnWorkHistory();
}

function lawnPaymentBadge(paymentStatus) {
  const status = paymentStatus === "paid" ? "paid" : paymentStatus === "unpaid" ? "unpaid" : "";
  const label = status === "paid" ? "Paid" : status === "unpaid" ? "Unpaid" : "Not set";
  return `<span class="lawn-payment-badge ${status ? `lawn-payment-${status}` : ""}">${label}</span>`;
}

function fiveStarFinancialViewIsCurrent(epoch) {
  return fiveStarCanAccess("Financials") && epoch === fiveStarFinancialEpoch &&
    !$("fiveStarFinancialScreen").classList.contains("hidden");
}

function renderFiveStarFinancials() {
  const report = $("fiveStarFinancialReport");
  $("printFiveStarFinancials").disabled = true;
  report.innerHTML = "";
  if (!fiveStarFinancialLoaded) return;
  const from = $("financialDateFrom").value;
  const to = $("financialDateTo").value;
  if (from && to && from > to) {
    $("financialStatus").textContent = "The start date must be on or before the end date.";
    return;
  }
  try {
    const works = fiveStarFinancialRows.filter(work => (!from || work.scheduled_date >= from) && (!to || work.scheduled_date <= to));
    const statuses = lawnPaymentStatuses(works);
    const customers = new Map();
    const totals = { paid: 0, unpaid: 0 };
    const missing = { paid: 0, unpaid: 0 };
    for (const work of works) {
      if (!customers.has(work.property_id)) {
        customers.set(work.property_id, { name: work.owner_name, address: work.address, paid: 0, unpaid: 0, missingPaid: 0, missingUnpaid: 0 });
      }
      if (work.payment_status !== "paid" && work.payment_status !== "unpaid") continue;
      const customer = customers.get(work.property_id);
      if (work.amount_due == null) {
        missing[work.payment_status]++;
        customer[work.payment_status === "paid" ? "missingPaid" : "missingUnpaid"]++;
        continue;
      }
      const cents = Math.round(Number(work.amount_due) * 100);
      if (!Number.isSafeInteger(cents) || cents < 0 ||
          !Number.isSafeInteger(totals[work.payment_status] + cents) ||
          !Number.isSafeInteger(customer[work.payment_status] + cents)) throw new Error("Recorded amounts are invalid or too large to total safely.");
      totals[work.payment_status] += cents;
      customer[work.payment_status] += cents;
    }
    const money = cents => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
    const sorted = [...customers.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name, undefined, { sensitivity: "base" }));
    const list = status => {
      const entries = sorted.filter(([id]) => statuses.get(id) === status);
      return entries.length ? `<div class="lawn-table-wrap"><table class="report-table">
        <thead><tr><th scope="col">Customer</th><th scope="col">Address</th><th scope="col">Recorded amount</th></tr></thead>
        <tbody>${entries.map(([, customer]) => {
          const missingCount = customer[status === "paid" ? "missingPaid" : "missingUnpaid"];
          return `<tr><td>${escapeHtml(customer.name)}</td><td>${escapeHtml(customer.address)}</td>
            <td>${money(customer[status])}${missingCount ? `<br><small>${missingCount} amount${missingCount === 1 ? "" : "s"} not set</small>` : ""}</td></tr>`;
        }).join("")}</tbody></table></div>` : `<div class="empty-state">No ${status} customers.</div>`;
    };
    const period = from || to ? `${from ? formatDisplayDate(from) : "Any date"} to ${to ? formatDisplayDate(to) : "Any date"}` : "All scheduled dates";
    report.innerHTML = `<h2>Five Star financial summary</h2>
      <p class="helper">Scheduled dates: ${escapeHtml(period)} · Generated ${escapeHtml(new Date().toLocaleString())}</p>
      <p class="helper">Totals use work-order amounts marked Paid or Unpaid, not verified payments. Amounts with no status are excluded.</p>
      <div class="financial-summary">
        <section class="panel"><h3>Money paid (recorded)</h3><p class="financial-total financial-total-paid">${money(totals.paid)}</p><p class="helper">${missing.paid} paid work order${missing.paid === 1 ? "" : "s"} with no amount set</p></section>
        <section class="panel"><h3>Money owed (recorded)</h3><p class="financial-total financial-total-unpaid">${money(totals.unpaid)}</p><p class="helper">${missing.unpaid} unpaid work order${missing.unpaid === 1 ? "" : "s"} with no amount set</p></section>
      </div>
      <p class="helper">Customer lists use the combined status of work in this period. Any unpaid work makes a customer Unpaid; customers with Not set status are excluded. Totals include all paid and unpaid work orders in the period.</p>
      <div class="financial-lists">
        <section class="panel financial-list"><h3>Paid customers</h3>${list("paid")}</section>
        <section class="panel financial-list"><h3>Unpaid customers</h3>${list("unpaid")}</section>
      </div>
      <p class="helper">This summary is not an invoice, tax form, or payment ledger.</p>`;
    $("financialStatus").textContent = "Financial summary ready.";
    $("printFiveStarFinancials").disabled = false;
  } catch (error) {
    console.error("Could not calculate Five Star financials.", error);
    $("financialStatus").textContent = "Could not calculate totals. Check the recorded amounts.";
  }
}

async function refreshFiveStarFinancials() {
  if (!fiveStarCanAccess("Financials") || !fiveStarClient) return;
  const epoch = fiveStarFinancialEpoch;
  const sequence = ++fiveStarFinancialSequence;
  fiveStarFinancialLoaded = false;
  fiveStarFinancialRows = [];
  $("financialStatus").textContent = "Loading financials...";
  $("fiveStarFinancialReport").innerHTML = "";
  $("printFiveStarFinancials").disabled = true;
  $("refreshFiveStarFinancials").disabled = true;
  try {
    const rows = [];
    let total;
    do {
      const { data: page, error, count } = await fiveStarClient.rpc("five_star_financial_rows", {}, { count: "exact" })
        .order("work_id").range(rows.length, rows.length + 499);
      if (error) throw error;
      if (!Array.isArray(page) || count == null || (!page.length && rows.length < count)) throw new Error("Financial records could not be fully loaded.");
      total = count;
      rows.push(...page);
    } while (rows.length < total);
    if (!fiveStarFinancialViewIsCurrent(epoch) || sequence !== fiveStarFinancialSequence) return;
    fiveStarFinancialRows = rows;
    fiveStarFinancialLoaded = true;
    renderFiveStarFinancials();
  } catch (error) {
    console.error("Could not load Five Star financials.", error);
    if (fiveStarFinancialViewIsCurrent(epoch) && sequence === fiveStarFinancialSequence) {
      $("financialStatus").textContent = ["PGRST202", "42883"].includes(error.code)
        ? "Financials needs database setup. Run supabase\\five_star_financials.sql in the Five Star project."
        : "Could not load financials. Check your access and connection, then select Refresh.";
    }
  } finally {
    if (fiveStarFinancialViewIsCurrent(epoch) && sequence === fiveStarFinancialSequence) $("refreshFiveStarFinancials").disabled = false;
  }
}

function openFiveStarFinancials() {
  if (!fiveStarCanAccess("Financials") || !fiveStarClient) {
    showToast("Financials access is required.");
    return;
  }
  $("financialDateFrom").value = "";
  $("financialDateTo").value = "";
  showScreen("fiveStarFinancialScreen");
  refreshFiveStarFinancials();
}

function renderLawnWorkHistory() {
  const history = $("lawnWorkHistory");
  const property = lawnProperties.find(item => item.id === lawnEditingPropertyId);
  if (!lawnLoaded || !lawnFormIsOpen("lawnPropertyForm") || !property) {
    history.classList.add("hidden");
    return;
  }
  const works = lawnWork.filter(work => work.property_id === property.id).slice().sort((a, b) =>
    String(b.scheduled_date).localeCompare(String(a.scheduled_date)) ||
    String(b.created_at).localeCompare(String(a.created_at)));
  history.innerHTML = `<h3>Work history for ${escapeHtml(property.owner_name)}</h3>
    ${works.length ? `<div class="lawn-table-wrap"><table class="report-table lawn-work-table">
      <thead><tr><th scope="col">Invoice</th><th scope="col">Work to be done</th><th scope="col">Scheduled</th><th scope="col">Finished</th><th scope="col">Assigned crew</th><th scope="col">Payment status</th><th scope="col">Amount Due</th><th scope="col">Comments</th><th scope="col">Action</th></tr></thead>
      <tbody>${works.map(work => {
        const amount = work.amount_due == null ? "—" : Number(work.amount_due).toLocaleString("en-US", { style: "currency", currency: "USD" });
        const names = (work.assigned_crew_ids || []).map(id => {
          const member = lawnCrewChoices.find(item => item.id === id);
          return member ? `${member.first_name} ${member.last_name}` : "Unavailable crew member";
        });
        const comments = lawnWorkComments.filter(comment => comment.work_id === work.id);
        const commentHtml = comments.length ? comments.map(comment => {
          const date = comment.created_at ? new Date(comment.created_at).toLocaleString() : "Earlier comment";
          return `<div><strong>${escapeHtml(comment.author_name)} · ${escapeHtml(date)}</strong><br>${escapeHtml(comment.body)}</div>`;
        }).join("<br>") : "—";
        return `<tr><td>${escapeHtml(lawnWorkInvoiceLabel(work.id))}</td><td>${escapeHtml(work.description)}</td><td>${escapeHtml(formatDisplayDate(work.scheduled_date))}</td>
          <td>${escapeHtml(formatDisplayDate(work.finished_date) || "Not finished")}</td>
          <td>${escapeHtml(names.join(", ") || "Not assigned")}</td>
          <td>${lawnPaymentBadge(work.payment_status)}</td>
          <td>${escapeHtml(amount)}</td><td>${commentHtml}</td>
          <td><button class="button button-secondary" type="button" data-lawn-edit-work="${escapeHtml(work.id)}">Edit</button></td></tr>`;
      }).join("")}</tbody>
    </table></div>` : '<div class="empty-state">No work details yet.</div>'}`;
  history.classList.remove("hidden");
}

async function refreshLawnPropertyComments() {
  const propertyId = lawnEditingPropertyId;
  if (!propertyId || !fiveStarCanAccess("Lawn-Care") || !fiveStarClient) return;
  const epoch = lawnViewEpoch;
  const sequence = ++lawnPropertyCommentsSequence;
  const current = () => lawnViewIsCurrent(epoch) && lawnEditingPropertyId === propertyId &&
    lawnFormIsOpen("lawnPropertyForm") && sequence === lawnPropertyCommentsSequence;
  lawnPropertyCommentsLoaded = false;
  $("postLawnPropertyComment").disabled = true;
  $("lawnPropertyCommentStatus").textContent = "Loading comments...";
  try {
    const comments = [];
    let total;
    do {
      const { data: page, error, count } = await fiveStarClient.from("five_star_property_comments")
        .select("id,body,author_name,created_at", { count: "exact" })
        .eq("property_id", propertyId).order("created_at").order("id").range(comments.length, comments.length + 499);
      if (error || !Array.isArray(page) || count == null || (!page.length && comments.length < count)) {
        throw error || new Error("Could not load all property comments.");
      }
      total = count;
      comments.push(...page);
    } while (comments.length < total);
    if (!current()) return;
    $("lawnPropertyCommentList").innerHTML = comments.length
      ? comments.map(comment => `<div class="five-star-property-comment"><strong>${escapeHtml(comment.author_name)} · ${escapeHtml(formatDisplayTimestamp(comment.created_at))}</strong><p>${escapeHtml(comment.body)}</p></div>`).join("")
      : '<div class="empty-state">No property comments yet.</div>';
    lawnPropertyCommentsLoaded = true;
    $("lawnPropertyCommentStatus").textContent = "";
    $("postLawnPropertyComment").disabled = lawnPropertyCommentSaving;
  } catch (error) {
    console.error("Could not load Five Star property comments.", error);
    if (current()) {
      $("lawnPropertyCommentList").replaceChildren();
      $("lawnPropertyCommentStatus").textContent = "Could not load comments. Check the connection and property comments database setup, then refresh comments.";
    }
  }
}

function lawnWorkInvoiceLabel(workId) {
  if (!lawnInvoicesLoaded) return "Unavailable";
  const invoice = lawnInvoices.find(item => item.work_id === workId);
  return invoice ? String(invoice.invoice_number).padStart(4, "0") : "Not assigned";
}

function updateLawnPaymentStatusColor() {
  const select = $("lawnWorkPaymentStatus");
  select.classList.toggle("lawn-payment-paid", select.value === "paid");
  select.classList.toggle("lawn-payment-unpaid", select.value === "unpaid");
}

async function refreshLawnProperties() {
  if (!fiveStarCanAccess("Lawn-Care") || !fiveStarClient) {
    showToast("Sign in as the Five Star Admin first.");
    return;
  }
  const epoch = lawnViewEpoch;
  const sequence = ++lawnLoadSequence;
  lawnLoaded = false;
  $("showLawnPropertyForm").disabled = true;
  $("refreshLawnProperties").disabled = true;
  $("lawnPropertiesStatus").textContent = "Loading properties...";
  $("lawnPropertyList").innerHTML = "";
  $("lawnWorkHistory").classList.add("hidden");
  lawnInvoices = [];
  lawnInvoicesLoaded = false;
  try {
    const [properties, works, comments, crewResult, pidSetup] = await Promise.all([
      fetchFiveStarRows("five_star_lawn_properties", "id,pid,property_type,owner_name,phone,email,address,property_notes,created_at"),
      fetchFiveStarRows("five_star_lawn_work", "id,property_id,description,scheduled_date,finished_date,assigned_crew_ids,payment_status,amount_due,created_at"),
      fetchFiveStarRows("five_star_lawn_work_comments", "id,work_id,body,author_name,created_at"),
      fiveStarClient.rpc("five_star_lawn_crew_choices"),
      fiveStarClient.rpc("five_star_editable_pid_ready")
    ]);
    if (crewResult.error || !Array.isArray(crewResult.data)) throw crewResult.error || new Error("Could not load crew choices.");
    if (pidSetup.error || pidSetup.data !== true) throw pidSetup.error || new Error("Editable PID setup is unavailable.");
    let invoices = [];
    let invoiceError = null;
    try {
      invoices = await fetchFiveStarRows("five_star_invoices", "id,work_id,invoice_number,created_at");
    } catch (error) {
      console.error("Could not load Five Star invoice numbers.", error);
      invoiceError = error;
    }
    if (!lawnViewIsCurrent(epoch) || sequence !== lawnLoadSequence) return;
    lawnProperties = properties;
    lawnWork = works;
    lawnWorkComments = comments;
    lawnCrewChoices = crewResult.data;
    lawnInvoices = invoices;
    lawnInvoicesLoaded = !invoiceError;
    lawnLoaded = true;
    const visibleCount = fiveStarLawnReturnToForeman ? properties.length : properties.filter(property => property.property_type === "Lawn Care").length;
    $("lawnPropertiesStatus").textContent = `${visibleCount} propert${visibleCount === 1 ? "y" : "ies"} loaded.` +
      (invoiceError ? " Invoice numbers could not be loaded. Check the connection and apply supabase\\five_star_invoices.sql in the Five Star project." : "");
    if ($("lawnPropertyFormError").textContent.startsWith("Properties must load successfully")) {
      $("lawnPropertyFormError").classList.add("hidden");
    }
    renderLawnProperties();
  } catch (error) {
    console.error("Could not load Five Star lawn-care properties.", error);
    if (!lawnViewIsCurrent(epoch) || sequence !== lawnLoadSequence) return;
    $("lawnPropertiesStatus").textContent = ["PGRST202", "42883", "PGRST205", "42P01", "42703", "PGRST204"].includes(error.code)
      ? "Properties need database setup. Run the Five Star property PID, property category and editable PID scripts, then select Refresh."
      : "Could not load properties. Check the Five Star database setup and connection, then try Refresh.";
  } finally {
    if (lawnViewIsCurrent(epoch) && sequence === lawnLoadSequence) {
      $("showLawnPropertyForm").disabled = false;
      $("refreshLawnProperties").disabled = false;
    }
  }
}

let fiveStarLawnReturnToForeman = false;
function openFiveStarLawnCare(returnToForeman = false) {
  if (!fiveStarCanAccess("Lawn-Care") || !fiveStarClient) {
    showToast("Sign in as the Five Star Admin first.");
    return;
  }
  fiveStarLawnReturnToForeman = returnToForeman;
  $("fiveStarLawnTitle").textContent = returnToForeman ? "Manage Properties" : "Lawn-Care Properties";
  $("backFromFiveStarLawn").textContent = returnToForeman ? "Back to Foreman" : "Back to Admin";
  lawnProperties = [];
  lawnWork = [];
  lawnInvoices = [];
  lawnInvoicesLoaded = false;
  lawnWorkComments = [];
  lawnCrewChoices = [];
  lawnSelectedPropertyId = "";
  lawnEditingPropertyId = "";
  lawnEditingWorkId = "";
  $("lawnPropertyForm").classList.add("hidden");
  $("lawnWorkForm").classList.add("hidden");
  $("lawnWorkHistory").classList.add("hidden");
  showScreen("fiveStarLawnScreen");
  refreshLawnProperties();
}

function renderFiveStarResources() {
  for (const [kind, items, listId] of [["truck", fiveStarTrucks, "fiveStarTruckList"], ["equipment", fiveStarEquipment, "fiveStarEquipmentList"]]) {
    const first = kind === "truck" ? "Truck #" : "Equipment";
    const second = kind === "truck" ? "DOT #" : "Equipment #";
    $(listId).innerHTML = items.length ? `<table class="report-table five-star-fleet-table">
      <thead><tr><th scope="col">${first}</th><th scope="col">${second}</th><th scope="col">Actions</th></tr></thead>
      <tbody>${items.map(item => `<tr><td>${escapeHtml(kind === "truck" ? item.truck_number : item.name)}</td>
        <td>${escapeHtml((kind === "truck" ? item.dot_number : item.equipment_number) || "Not set")}</td>
        <td><button class="button button-secondary" type="button" data-five-star-fleet-kind="${kind}" data-five-star-fleet-id="${escapeHtml(item.id)}" data-five-star-fleet-action="view">View</button>
        <button class="button button-secondary" type="button" data-five-star-fleet-kind="${kind}" data-five-star-fleet-id="${escapeHtml(item.id)}" data-five-star-fleet-action="edit">Edit</button></td></tr>`).join("")}</tbody></table>`
      : `<div class="empty-state">No ${kind === "truck" ? "trucks" : "equipment"} added yet.</div>`;
  }
  $("fiveStarMaterialList").innerHTML = fiveStarMaterials.length ? `<table class="report-table five-star-fleet-table">
    <thead><tr><th scope="col">Material</th><th scope="col">Actions</th></tr></thead>
    <tbody>${fiveStarMaterials.map(item => `<tr><td>${escapeHtml(item.name)}</td><td>
      <button class="button button-secondary" type="button" data-five-star-fleet-kind="material" data-five-star-fleet-id="${escapeHtml(item.name)}" data-five-star-fleet-action="view">View</button>
      <button class="button button-secondary" type="button" data-five-star-fleet-kind="material" data-five-star-fleet-id="${escapeHtml(item.name)}" data-five-star-fleet-action="edit">Edit</button></td></tr>`).join("")}</tbody></table>`
    : '<div class="empty-state">No materials added yet.</div>';
}

async function fetchFiveStarMaterials() {
  const rows = [];
  let total;
  do {
    const { data: page, error, count } = await fiveStarClient.from("five_star_load_resources")
      .select("name", { count: "exact" }).order("name").range(rows.length, rows.length + 499);
    if (error) throw error;
    if (!Array.isArray(page) || count == null) throw new Error("The material list could not be fully loaded.");
    total = count;
    if (!page.length && rows.length < total) throw new Error("The material list ended early.");
    rows.push(...page);
  } while (rows.length < total);
  return rows;
}

async function refreshFiveStarResources() {
  if (!fiveStarSignedIn || !fiveStarClient || $("fiveStarResourcesScreen").classList.contains("hidden")) return;
  const sequence = ++fiveStarResourcesSequence;
  $("addFiveStarTruck").disabled = true;
  $("addFiveStarEquipment").disabled = true;
  $("addFiveStarMaterial").disabled = true;
  $("fiveStarResourcesStatus").textContent = "Loading resources...";
  try {
    const [trucks, equipment, materials] = await Promise.all([
      fetchFiveStarRows("five_star_trucks", "id,truck_number,dot_number,created_at"),
      fetchFiveStarRows("five_star_equipment", "id,name,equipment_number,created_at"),
      fetchFiveStarMaterials()
    ]);
    if (sequence !== fiveStarResourcesSequence || !fiveStarSignedIn || $("fiveStarResourcesScreen").classList.contains("hidden")) return;
    fiveStarTrucks = trucks.sort((a, b) => a.truck_number.localeCompare(b.truck_number, undefined, { numeric: true }));
    fiveStarEquipment = equipment.sort((a, b) => a.name.localeCompare(b.name));
    fiveStarMaterials = materials;
    renderFiveStarResources();
    $("addFiveStarTruck").disabled = false;
    $("addFiveStarEquipment").disabled = false;
    $("addFiveStarMaterial").disabled = false;
    $("fiveStarResourcesStatus").textContent = `${trucks.length} trucks, ${equipment.length} equipment items and ${materials.length} materials.`;
  } catch (error) {
    console.error("Could not load Five Star resources.", error);
    if (sequence !== fiveStarResourcesSequence || !fiveStarSignedIn || $("fiveStarResourcesScreen").classList.contains("hidden")) return;
    $("fiveStarTruckList").replaceChildren();
    $("fiveStarEquipmentList").replaceChildren();
    $("fiveStarMaterialList").replaceChildren();
    $("fiveStarResourcesStatus").textContent = ["PGRST205", "42P01", "42703", "PGRST204", "42501"].includes(error.code)
      ? "Check access and run the Five Star fleet and materials scripts, then refresh."
      : "Could not load trucks, equipment and materials. Check your connection and refresh.";
  }
}

function openFiveStarResourceForm(kind, id = "", view = false) {
  if ($("saveFiveStarResource").disabled) return;
  if (!$("fiveStarResourceForm").classList.contains("hidden")) {
    showToast("Finish or cancel the open resource form first.");
    return;
  }
  const items = kind === "truck" ? fiveStarTrucks : kind === "equipment" ? fiveStarEquipment : fiveStarMaterials;
  const item = id ? items.find(row => (kind === "material" ? row.name : row.id) === id) : null;
  if (id && !item) {
    showToast("That resource is no longer available. Refresh the list.");
    return;
  }
  fiveStarResourceEditing = { kind, id, view };
  $("fiveStarResourceForm").reset();
  $("fiveStarResourceFormError").classList.add("hidden");
  $("fiveStarResourceFormHeading").textContent = `${view ? "View" : item ? "Edit" : "Add"} ${kind}`;
  $("fiveStarResourceNameLabel").textContent = kind === "truck" ? "Truck #" : kind === "equipment" ? "Equipment name" : "Material name";
  $("fiveStarResourceNumberField").classList.toggle("hidden", kind === "material");
  $("fiveStarResourceNumberLabel").textContent = kind === "truck" ? "DOT #" : "Equipment # (optional)";
  $("fiveStarResourceName").maxLength = kind === "truck" ? 60 : 100;
  $("fiveStarResourceNumber").required = kind === "truck";
  $("fiveStarResourceName").value = item ? (kind === "truck" ? item.truck_number : item.name) : "";
  $("fiveStarResourceNumber").value = item && kind !== "material" ? (kind === "truck" ? item.dot_number : item.equipment_number) : "";
  $("fiveStarResourceName").readOnly = view;
  $("fiveStarResourceNumber").readOnly = view;
  $("saveFiveStarResource").classList.toggle("hidden", view);
  $("cancelFiveStarResource").textContent = view ? "Close" : "Cancel";
  $("fiveStarResourceForm").classList.remove("hidden");
  $("fiveStarResourceForm").scrollIntoView({ behavior: "smooth", block: "start" });
}

function updateFiveStarLoadTruck() {
  const truck = fiveStarLoadTrucks.find(item => item.id === $("fiveStarLoadTruck").value);
  $("fiveStarLoadDot").value = truck?.dot_number || "";
}

function restoreLoadChoice(select, value, label) {
  if (!value) {
    select.value = "";
    select.setCustomValidity("");
    return;
  }
  if (![...select.options].some(option => option.value === value)) {
    const option = new Option(`${label || value} (no longer available)`, value);
    option.dataset.unavailable = "true";
    select.add(option);
  }
  select.value = value;
  select.setCustomValidity(select.selectedOptions[0]?.dataset.unavailable ? "This choice is no longer available. Select another." : "");
}

async function refreshFiveStarLoadProperties() {
  if (!fiveStarCanAccess("Add Load") || !fiveStarClient) {
    showToast("Load Log access is required.");
    return;
  }
  const sequence = ++fiveStarLoadPropertySequence;
  const pickup = $("fiveStarLoadPickup");
  const dropoff = $("fiveStarLoadProperty");
  const resource = $("fiveStarLoadResource");
  const truckSelect = $("fiveStarLoadTruck");
  const pickupValue = pickup.value;
  const dropoffValue = dropoff.value;
  const resourceValue = resource.value;
  const truckValue = truckSelect.value;
  const previousDot = $("fiveStarLoadDot").value;
  const labels = [pickup, dropoff, resource, truckSelect].map(select => select.selectedOptions[0]?.textContent || "");
  const wasFieldsDisabled = $("fiveStarLoadFields").disabled;
  const wasSaveDisabled = $("saveFiveStarLoad").disabled;
  const wasTruckDisabled = truckSelect.disabled;
  $("fiveStarLoadFields").disabled = true;
  $("saveFiveStarLoad").disabled = true;
  truckSelect.disabled = true;
  $("fiveStarLoadDriverStatus").textContent = "Loading your crew profile...";
  $("fiveStarLoadPropertyStatus").textContent = "Loading destinations and materials...";
  let driverLoaded = false;
  try {
    const { data: drivers, error: driverError } = await fiveStarClient.rpc("five_star_load_driver");
    if (driverError) throw driverError;
    if (!Array.isArray(drivers) || drivers.length !== 1) throw new Error("Crew profile unavailable.");
    if (sequence !== fiveStarLoadPropertySequence || !fiveStarCanAccess("Add Load") || $("fiveStarAddLoadScreen").classList.contains("hidden")) return;
    const driver = drivers[0];
    $("fiveStarLoadDriver").value = `${driver.first_name} ${driver.last_name}`;
    $("fiveStarLoadDriverStatus").textContent = "";
    driverLoaded = true;
    const properties = [];
    let total;
    do {
      const { data: page, error, count } = await fiveStarClient
        .rpc("five_star_haul_property_choices", {}, { count: "exact" })
        .order("pid").order("id").range(properties.length, properties.length + 499);
      if (error) throw error;
      if (!Array.isArray(page) || count == null) throw new Error("The property list could not be fully loaded.");
      total = count;
      if (!page.length && properties.length < total) throw new Error("The property list ended early.");
      properties.push(...page);
    } while (properties.length < total);
    const resources = [];
    do {
      const { data: page, error, count } = await fiveStarClient
        .rpc("five_star_load_resource_choices", {}, { count: "exact" })
        .order("name").range(resources.length, resources.length + 499);
      if (error) throw error;
      if (!Array.isArray(page) || count == null) throw new Error("The material list could not be fully loaded.");
      total = count;
      if (!page.length && resources.length < total) throw new Error("The material list ended early.");
      resources.push(...page);
    } while (resources.length < total);
    const trucks = [];
    do {
      const { data: page, error, count } = await fiveStarClient
        .rpc("five_star_load_truck_choices", {}, { count: "exact" })
        .order("truck_number").order("id").range(trucks.length, trucks.length + 499);
      if (error) throw error;
      if (!Array.isArray(page) || count == null) throw new Error("The truck list could not be fully loaded.");
      total = count;
      if (!page.length && trucks.length < total) throw new Error("The truck list ended early.");
      trucks.push(...page);
    } while (trucks.length < total);
    if (sequence !== fiveStarLoadPropertySequence || !fiveStarCanAccess("Add Load") || $("fiveStarAddLoadScreen").classList.contains("hidden")) return;
    for (const select of [pickup, dropoff]) {
      select.replaceChildren(new Option(properties.length ? "Select a Haul property" : "No Haul properties available", ""));
      properties.forEach(property => select.add(new Option(`${formatFiveStarPid(property.pid)} - ${property.address}`, property.id)));
      select.disabled = false;
    }
    if (fiveStarPendingLoad) {
      for (const [select, id, label] of [
        [pickup, fiveStarPendingLoad.values.pickup, fiveStarPendingLoad.values.pickupLabel],
        [dropoff, fiveStarPendingLoad.values.dropoff, fiveStarPendingLoad.values.dropoffLabel]
      ]) {
        if (!properties.some(property => property.id === id)) select.add(new Option(label, id));
      }
    }
    restoreLoadChoice(pickup, fiveStarPendingLoad?.values.pickup || pickupValue, labels[0]);
    restoreLoadChoice(dropoff, fiveStarPendingLoad?.values.dropoff || dropoffValue, labels[1]);
    resource.replaceChildren(new Option(resources.length ? "Select a material" : "No Five Star materials configured", ""));
    resources.forEach(item => resource.add(new Option(item.name, item.name)));
    if (fiveStarPendingLoad && !resources.some(item => item.name === fiveStarPendingLoad.values.resource)) {
      resource.add(new Option(fiveStarPendingLoad.values.resource, fiveStarPendingLoad.values.resource));
    }
    restoreLoadChoice(resource, fiveStarPendingLoad?.values.resource || resourceValue, labels[2]);
    fiveStarLoadTrucks = trucks;
    truckSelect.replaceChildren(new Option(trucks.length ? "Select a truck" : "No trucks available", ""));
    trucks.forEach(truck => truckSelect.add(new Option(truck.truck_number, truck.id)));
    if (fiveStarPendingLoad && !trucks.some(truck => truck.id === fiveStarPendingLoad.values.truck)) {
      const values = fiveStarPendingLoad.values;
      fiveStarLoadTrucks.push({ id: values.truck, truck_number: values.truckNumber, dot_number: values.dotNumber });
      truckSelect.add(new Option(values.truckNumber, values.truck));
    }
    restoreLoadChoice(truckSelect, fiveStarPendingLoad?.values.truck || truckValue, labels[3]);
    updateFiveStarLoadTruck();
    if (truckSelect.selectedOptions[0]?.dataset.unavailable) $("fiveStarLoadDot").value = previousDot;
    truckSelect.disabled = Boolean(fiveStarPendingLoad) || !trucks.length;
    if (fiveStarPendingLoad) {
      if (truckSelect.selectedOptions[0]) truckSelect.selectedOptions[0].textContent = fiveStarPendingLoad.values.truckNumber;
      $("fiveStarLoadDot").value = fiveStarPendingLoad.values.dotNumber;
      $("fiveStarPickupTime").value = fiveStarPendingLoad.values.pickupTime;
      $("fiveStarDropoffTime").value = fiveStarPendingLoad.values.dropoffTime;
    }
    const ready = Boolean(fiveStarPendingLoad) || (properties.length > 0 && resources.length > 0 && trucks.length > 0);
    const retryReady = !fiveStarPendingLoad || (pickup.value && dropoff.value && truckSelect.value);
    $("fiveStarLoadFields").disabled = Boolean(fiveStarPendingLoad);
    $("saveFiveStarLoad").disabled = !ready || !retryReady;
    $("fiveStarLoadPropertyStatus").textContent = fiveStarPendingLoad
      ? "The previous save was not confirmed. Retry it, or check the Load Log before starting another load."
      : !properties.length
        ? "No Haul properties available. Ask the Admin to categorize or add a Haul property."
        : !trucks.length
          ? "No trucks available. Ask the Admin to add a truck under Resources."
        : !resources.length
          ? "No Five Star materials available. Ask the Admin to add materials under Resources."
          : `${properties.length} propert${properties.length === 1 ? "y" : "ies"} available.`;
  } catch (error) {
    console.error("Could not load Five Star load details.", error);
    if (sequence !== fiveStarLoadPropertySequence || !fiveStarCanAccess("Add Load") || $("fiveStarAddLoadScreen").classList.contains("hidden")) return;
    $("fiveStarLoadFields").disabled = wasFieldsDisabled;
    $("saveFiveStarLoad").disabled = wasSaveDisabled;
    truckSelect.disabled = wasTruckDisabled;
    if (!driverLoaded) $("fiveStarLoadDriverStatus").textContent = "Could not load your crew profile. Check your access and connection, then refresh.";
    $("fiveStarLoadPropertyStatus").textContent = ["PGRST202", "42883", "42703"].includes(error.code)
      ? "Load details need database setup. Run the Five Star property PID, load detail, fleet and property category scripts, then refresh."
      : "Could not load destinations, trucks, materials or your crew profile. Check your access and connection, then refresh.";
  }
}

function openFiveStarLoadLog() {
  if (!fiveStarSignedIn || !fiveStarClient) {
    showToast("Five Star Admin sign-in is required.");
    return;
  }
  showScreen("fiveStarLoadScreen");
  refreshFiveStarLoads();
}

function openFiveStarAddLoad() {
  if (!fiveStarCanAccess("Add Load") || !fiveStarClient) {
    showToast("Crew sign-in with Load Log access is required.");
    return;
  }
  showScreen("fiveStarAddLoadScreen");
  refreshFiveStarLoadProperties();
}

async function refreshFiveStarLoads() {
  if (!fiveStarSignedIn || !fiveStarClient) return;
  const sequence = ++fiveStarLoadsSequence;
  $("fiveStarLoadsStatus").textContent = "Loading loads...";
  $("fiveStarLoadsList").replaceChildren();
  try {
    const loads = [];
    let total;
    do {
      const { data: page, error, count } = await fiveStarClient
        .rpc("five_star_list_detailed_loads", {}, { count: "exact" })
        .order("created_at", { ascending: false }).order("id", { ascending: false })
        .range(loads.length, loads.length + 499);
      if (error) throw error;
      if (!Array.isArray(page) || count == null) throw new Error("The load list could not be fully loaded.");
      total = count;
      if (!page.length && loads.length < total) throw new Error("The load list ended early.");
      loads.push(...page);
    } while (loads.length < total);
    if (sequence !== fiveStarLoadsSequence || !fiveStarSignedIn || $("fiveStarLoadScreen").classList.contains("hidden")) return;
    $("fiveStarLoadsStatus").textContent = `${loads.length} load${loads.length === 1 ? "" : "s"}.`;
    $("fiveStarLoadsList").innerHTML = loads.length ? `<table class="report-table five-star-load-table">
      <thead><tr><th scope="col">Submitted</th><th scope="col">Crew</th><th scope="col">Truck #</th><th scope="col">DOT #</th><th scope="col">Pickup PID / address</th><th scope="col">Pickup time</th><th scope="col">Drop-off PID / address</th><th scope="col">Drop-off time</th><th scope="col">Material</th></tr></thead>
      <tbody>${loads.map(load => `<tr><td>${escapeHtml(new Date(load.created_at).toLocaleString())}</td>
        <td>${escapeHtml(`${load.last_name}, ${load.first_name}`)}</td><td>${escapeHtml(load.truck_number || "Not recorded")}</td><td>${escapeHtml(load.dot_number || "Not recorded")}</td>
        <td>${load.pickup_pid == null ? "Not recorded" : `${escapeHtml(formatFiveStarPid(load.pickup_pid))} · ${escapeHtml(load.pickup_address)}`}</td>
        <td>${escapeHtml(formatDisplayTimestamp(load.pickup_at) || "Not recorded")}</td>
        <td>${escapeHtml(formatFiveStarPid(load.pid))} · ${escapeHtml(load.address)}</td>
        <td>${escapeHtml(formatDisplayTimestamp(load.dropoff_at) || "Not recorded")}</td><td>${escapeHtml(load.resource || "Not recorded")}</td></tr>`).join("")}</tbody>
      </table>` : '<div class="empty-state">No loads submitted yet.</div>';
  } catch (error) {
    console.error("Could not load Five Star loads.", error);
    if (sequence !== fiveStarLoadsSequence || !fiveStarSignedIn || $("fiveStarLoadScreen").classList.contains("hidden")) return;
    $("fiveStarLoadsStatus").textContent = ["PGRST202", "42883", "42P01"].includes(error.code)
      ? "Load Log needs database setup. Run supabase\\five_star_load_details.sql in the Five Star project, then refresh."
      : "Could not load the Load Log. Check your access and connection, then refresh.";
  }
}

function renderFiveStarTodayLoads() {
  const pid = $("fiveStarTodayPid").value;
  const rows = fiveStarTodayLoads.filter(load => !pid || String(load.pickup_pid) === pid || String(load.dropoff_pid) === pid);
  const report = $("fiveStarTodayLoadsReport");
  $("printFiveStarTodayLoads").disabled = !rows.length || fiveStarTodayLoadsDate !== todayLocal();
  report.innerHTML = `<h3>Loads submitted ${escapeHtml(formatDisplayDate(fiveStarTodayLoadsDate))}${pid ? ` · PID ${escapeHtml(formatFiveStarPid(pid))}` : " · All PIDs"}</h3>` +
    (rows.length ? `<p>Driver: ${escapeHtml(`${rows[0].first_name} ${rows[0].last_name}`)}</p>` : "") +
    (rows.length ? `<div class="lawn-table-wrap"><table class="report-table five-star-today-load-table">
      <thead><tr><th scope="col">Submitted</th><th scope="col">Truck #</th><th scope="col">DOT #</th><th scope="col">Pickup PID / address</th><th scope="col">Pickup time</th><th scope="col">Drop-off PID / address</th><th scope="col">Drop-off time</th><th scope="col">Material</th></tr></thead>
      <tbody>${rows.map(load => `<tr><td>${escapeHtml(formatDisplayTimestamp(load.created_at))}</td>
        <td>${escapeHtml(load.truck_number || "Not recorded")}</td><td>${escapeHtml(load.dot_number || "Not recorded")}</td>
        <td>${load.pickup_pid == null ? "Not recorded" : `${escapeHtml(formatFiveStarPid(load.pickup_pid))} · ${escapeHtml(load.pickup_address)}`}</td>
        <td>${escapeHtml(formatDisplayTimestamp(load.pickup_at) || "Not recorded")}</td>
        <td>${escapeHtml(formatFiveStarPid(load.dropoff_pid))} · ${escapeHtml(load.dropoff_address)}</td>
        <td>${escapeHtml(formatDisplayTimestamp(load.dropoff_at) || "Not recorded")}</td><td>${escapeHtml(load.resource || "Not recorded")}</td></tr>`).join("")}</tbody>
      </table></div>` : '<div class="empty-state">No loads match this PID today.</div>');
}

async function refreshFiveStarTodayLoads() {
  if (!fiveStarCanAccess("Today's Loads") || !fiveStarClient) return;
  const sequence = ++fiveStarTodayLoadsSequence;
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const day = todayLocal();
  fiveStarTodayLoads = [];
  fiveStarTodayLoadsDate = "";
  $("fiveStarTodayLoadsReport").replaceChildren();
  $("fiveStarTodayPid").replaceChildren(new Option("All PIDs", ""));
  $("printFiveStarTodayLoads").disabled = true;
  $("fiveStarTodayLoadsStatus").textContent = "Loading today's loads...";
  try {
    const loads = [];
    let total;
    do {
      const { data: page, error, count } = await fiveStarClient
        .rpc("five_star_my_loads", { p_start: start.toISOString(), p_end: end.toISOString() }, { count: "exact" })
        .order("created_at", { ascending: false }).order("id", { ascending: false })
        .range(loads.length, loads.length + 499);
      if (error) throw error;
      if (!Array.isArray(page) || count == null) throw new Error("The daily load list could not be fully loaded.");
      total = count;
      if (!page.length && loads.length < total) throw new Error("The daily load list ended early.");
      loads.push(...page);
    } while (loads.length < total);
    if (sequence !== fiveStarTodayLoadsSequence || !fiveStarCanAccess("Today's Loads") || $("fiveStarTodayLoadsScreen").classList.contains("hidden")) return;
    if (day !== todayLocal()) { $("fiveStarTodayLoadsStatus").textContent = "The day changed. Select Refresh."; return; }
    fiveStarTodayLoads = loads;
    fiveStarTodayLoadsDate = day;
    const pids = [...new Set(loads.flatMap(load => [load.pickup_pid, load.dropoff_pid]).filter(pid => pid != null))].sort((a, b) => a - b);
    pids.forEach(pid => $("fiveStarTodayPid").add(new Option(formatFiveStarPid(pid), String(pid))));
    $("fiveStarTodayLoadsStatus").textContent = `${loads.length} load${loads.length === 1 ? "" : "s"} submitted today.`;
    renderFiveStarTodayLoads();
  } catch (error) {
    console.error("Could not load today's Five Star loads.", error);
    if (sequence !== fiveStarTodayLoadsSequence || !fiveStarCanAccess("Today's Loads") || $("fiveStarTodayLoadsScreen").classList.contains("hidden")) return;
    $("fiveStarTodayLoadsStatus").textContent = ["PGRST202", "42883", "42P01", "42703"].includes(error.code)
      ? "Today's Loads needs database setup. Run supabase\\five_star_load_details.sql in the Five Star project, then refresh."
      : "Could not load today's loads. Check your access and connection, then refresh.";
  }
}

$("backFromFiveStarTodayLoads").addEventListener("click", showFiveStarMenu);
$("refreshFiveStarTodayLoads").addEventListener("click", refreshFiveStarTodayLoads);
$("fiveStarTodayPid").addEventListener("change", renderFiveStarTodayLoads);
$("printFiveStarTodayLoads").addEventListener("click", () => {
  if (!fiveStarCanAccess("Today's Loads") || !fiveStarTodayLoadsDate || fiveStarTodayLoadsDate !== todayLocal()) {
    showToast("Refresh today's loads before printing.");
    return;
  }
  renderFiveStarTodayLoads();
  if ($("printFiveStarTodayLoads").disabled) return;
  document.body.classList.add("printing-five-star-today-loads");
  window.print();
});
window.addEventListener("afterprint", () => document.body.classList.remove("printing-five-star-today-loads"));

function clearFiveStarLoadHistory() {
  fiveStarLoadHistorySequence++;
  fiveStarLoadHistoryRows = [];
  fiveStarLoadHistoryDate = "";
  $("fiveStarLoadHistoryList").replaceChildren();
  $("fiveStarLoadHistoryPrint").replaceChildren();
}

function fiveStarLoadHistoryGroups() {
  const drivers = new Map();
  for (const load of fiveStarLoadHistoryRows) {
    if (!drivers.has(load.crew_id)) {
      drivers.set(load.crew_id, { name: [load.first_name, load.last_name].filter(Boolean).join(" ") || "Unknown driver", pids: new Map() });
    }
    const driver = drivers.get(load.crew_id);
    const pids = new Set([load.pickup_pid, load.dropoff_pid].filter(pid => pid != null).map(String));
    if (!pids.size) pids.add("");
    for (const pid of pids) {
      if (!driver.pids.has(pid)) driver.pids.set(pid, []);
      driver.pids.get(pid).push(load);
    }
  }
  return [...drivers.entries()]
    .sort((a, b) => a[1].name.localeCompare(b[1].name, undefined, { sensitivity: "base" }) || String(a[0]).localeCompare(String(b[0])))
    .map(([crewId, driver]) => ({
      crewId, name: driver.name,
      pids: [...driver.pids.entries()].sort((a, b) => (a[0] === "") - (b[0] === "") || Number(a[0]) - Number(b[0]))
    }));
}

function fiveStarLoadHistoryPidLabel(pid) {
  return pid === "" ? "PID not recorded" : `PID ${formatFiveStarPid(pid)}`;
}

function fiveStarLoadHistoryTable(rows) {
  const place = (pid, address) => pid == null ? "Not recorded" : [formatFiveStarPid(pid), address].filter(Boolean).join(" · ");
  return `<div class="lawn-table-wrap"><table class="report-table five-star-load-history-table">
    <thead><tr><th scope="col">Truck #</th><th scope="col">DOT #</th><th scope="col">Pickup PID / address</th><th scope="col">Pickup time</th><th scope="col">Drop-off PID / address</th><th scope="col">Drop-off time</th><th scope="col">Material</th></tr></thead>
    <tbody>${rows.map(load => `<tr><td>${escapeHtml(load.truck_number || "Not recorded")}</td><td>${escapeHtml(load.dot_number || "Not recorded")}</td>
      <td>${escapeHtml(place(load.pickup_pid, load.pickup_address))}</td><td>${escapeHtml(formatDisplayTimestamp(load.pickup_at) || "Not recorded")}</td>
      <td>${escapeHtml(place(load.dropoff_pid, load.dropoff_address))}</td><td>${escapeHtml(formatDisplayTimestamp(load.dropoff_at) || "Not recorded")}</td>
      <td>${escapeHtml(load.resource || "Not recorded")}</td></tr>`).join("")}</tbody></table></div>`;
}

function renderFiveStarLoadHistory() {
  const groups = fiveStarLoadHistoryGroups();
  $("fiveStarLoadHistoryList").innerHTML = groups.length ? groups.map((driver, driverIndex) => {
    const loadCount = new Set(driver.pids.flatMap(([, rows]) => rows.map(load => load.id))).size;
    return `<section class="panel five-star-history-driver">
      <div class="section-heading"><div><h3>${escapeHtml(driver.name)}</h3><p class="helper">${loadCount} load${loadCount === 1 ? "" : "s"} · ${driver.pids.length} PID${driver.pids.length === 1 ? "" : "s"}</p></div>
        <button type="button" class="button button-secondary" data-five-star-history-print="${driverIndex}">Print / Save driver as PDF</button></div>
      ${driver.pids.map(([pid, rows], pidIndex) => `<section class="five-star-history-pid">
        <div class="section-heading"><h4>${escapeHtml(fiveStarLoadHistoryPidLabel(pid))} <span class="helper">(${rows.length})</span></h4>
          <button type="button" class="button button-secondary" data-five-star-history-print="${driverIndex}" data-five-star-history-pid="${pidIndex}">Print / Save PID as PDF</button></div>
        ${fiveStarLoadHistoryTable(rows)}</section>`).join("")}
    </section>`;
  }).join("") : '<div class="empty-state">No loads for this pickup date.</div>';
}

async function refreshFiveStarLoadHistory() {
  clearFiveStarLoadHistory();
  const sequence = fiveStarLoadHistorySequence;
  const day = $("fiveStarLoadHistoryDate").value;
  const current = () => sequence === fiveStarLoadHistorySequence && fiveStarCanAccess("Load History") &&
    !$("fiveStarLoadHistoryScreen").classList.contains("hidden") && $("fiveStarLoadHistoryDate").value === day;
  if (!fiveStarCanAccess("Load History") || !fiveStarClient) {
    $("fiveStarLoadHistoryStatus").textContent = "Sign in as the Five Star Admin to view load history.";
    return;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const start = match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
  if (!start || start.getFullYear() !== Number(match[1]) || start.getMonth() !== Number(match[2]) - 1 || start.getDate() !== Number(match[3])) {
    $("fiveStarLoadHistoryStatus").textContent = "Select a valid pickup date.";
    return;
  }
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
  $("fiveStarLoadHistoryStatus").textContent = "Loading load history...";
  try {
    const rows = [];
    let total;
    do {
      const { data: page, error, count } = await fiveStarClient
        .rpc("five_star_load_history", { p_start: start.toISOString(), p_end: end.toISOString() }, { count: "exact" })
        .order("pickup_at", { ascending: true, nullsFirst: false }).order("created_at").order("id")
        .range(rows.length, rows.length + 499);
      if (error) throw error;
      if (!Array.isArray(page) || count == null || (!page.length && rows.length < count)) throw new Error("Could not load the complete history.");
      total = count;
      rows.push(...page);
    } while (rows.length < total);
    if (!current()) return;
    fiveStarLoadHistoryRows = rows;
    fiveStarLoadHistoryDate = day;
    const drivers = new Set(rows.map(load => load.crew_id)).size;
    $("fiveStarLoadHistoryStatus").textContent = `${rows.length} load${rows.length === 1 ? "" : "s"} by ${drivers} driver${drivers === 1 ? "" : "s"} on ${formatDisplayDate(day)}.`;
    renderFiveStarLoadHistory();
  } catch (error) {
    console.error("Could not load Five Star load history.", error);
    if (!current()) return;
    $("fiveStarLoadHistoryStatus").textContent = ["PGRST202", "42883"].includes(error.code)
      ? "Load History needs database setup. Run supabase\\five_star_load_history.sql in the Five Star project, then refresh."
      : error.code === "42501" ? "Only the Five Star Admin can view load history."
      : "Could not load history. Check access and connection, then refresh.";
  }
}

$("backFromFiveStarLoadHistory").addEventListener("click", showFiveStarMenu);
$("refreshFiveStarLoadHistory").addEventListener("click", refreshFiveStarLoadHistory);
$("fiveStarLoadHistoryDate").addEventListener("change", refreshFiveStarLoadHistory);
$("fiveStarLoadHistoryList").addEventListener("click", event => {
  const button = event.target.closest("[data-five-star-history-print]");
  if (!button || !fiveStarCanAccess("Load History") || !fiveStarLoadHistoryDate || $("fiveStarLoadHistoryDate").value !== fiveStarLoadHistoryDate) return;
  const driver = fiveStarLoadHistoryGroups()[Number(button.dataset.fiveStarHistoryPrint)];
  if (!driver) return;
  const pids = button.dataset.fiveStarHistoryPid == null ? driver.pids : [driver.pids[Number(button.dataset.fiveStarHistoryPid)]].filter(Boolean);
  if (!pids.length) return;
  $("fiveStarLoadHistoryPrint").innerHTML = pids.map(([pid, rows]) => `<section class="five-star-history-print-page">
    <h2>Five Star Lawn Care · Load History</h2>
    <p>Driver: ${escapeHtml(driver.name)} · ${escapeHtml(fiveStarLoadHistoryPidLabel(pid))} · Pickup date ${escapeHtml(formatDisplayDate(fiveStarLoadHistoryDate))} · ${rows.length} load${rows.length === 1 ? "" : "s"}</p>
    ${fiveStarLoadHistoryTable(rows)}</section>`).join("");
  document.body.classList.add("printing-five-star-load-history");
  window.print();
});
window.addEventListener("afterprint", () => {
  document.body.classList.remove("printing-five-star-load-history");
  $("fiveStarLoadHistoryPrint").replaceChildren();
});

function lawnFormIsOpen(id) {
  return !$(id).classList.contains("hidden");
}

function lawnSaveInProgress() {
  return $("saveLawnProperty").disabled || $("saveLawnWork").disabled || lawnPropertyCommentSaving;
}

function showFiveStarFormError(id, message) {
  $(id).textContent = message;
  $(id).classList.remove("hidden");
}

function lawnProfileValuesSnapshot() {
  return JSON.stringify(["lawnPropertyPid", "lawnPropertyType", "lawnOwner", "lawnPhone", "lawnEmail", "lawnAddress", "lawnPropertyNotes"].map(id => $(id).value));
}

function openLawnWorkForm(propertyId, workId = "") {
  if (!lawnLoaded || lawnFormIsOpen("lawnPropertyForm") || lawnFormIsOpen("lawnWorkForm")) {
    showToast("Finish or cancel the open form first.");
    return;
  }
  const property = lawnProperties.find(item => item.id === propertyId);
  const work = workId ? lawnWork.find(item => item.id === workId && item.property_id === propertyId) : null;
  if (!property || (workId && !work)) {
    showToast("That work detail is no longer available. Refresh the list.");
    return;
  }
  lawnSelectedPropertyId = propertyId;
  lawnEditingWorkId = workId;
  renderLawnProperties();
  $("lawnWorkForm").reset();
  $("lawnWorkFormError").classList.add("hidden");
  if (!lawnCrewChoices.length) {
    showFiveStarFormError("lawnWorkFormError", "Add a crew profile before assigning a work order.");
  }
  $("lawnWorkFormHeading").textContent = `${work ? "Edit" : "Add"} work detail · ${property.owner_name}`;
  $("lawnWorkInvoiceNumber").value = work ? lawnWorkInvoiceLabel(work.id) : (lawnInvoicesLoaded ? "Assigned when saved" : "Unavailable until invoice setup is complete");
  $("lawnWorkDescription").value = work?.description || "";
  $("lawnWorkScheduled").value = work?.scheduled_date || "";
  $("lawnWorkFinished").value = work?.finished_date || "";
  $("lawnWorkComment").value = "";
  for (let i = 1; i <= 3; i++) {
    const select = $(`lawnWorkCrew${i}`);
    select.innerHTML = '<option value="">Select a crew member</option>' +
      lawnCrewChoices.map(member => `<option value="${escapeHtml(member.id)}">${escapeHtml(`${member.first_name} ${member.last_name}`)}</option>`).join("");
    const assigned = work?.assigned_crew_ids?.[i - 1] || "";
    if (assigned && !lawnCrewChoices.some(member => member.id === assigned)) {
      select.insertAdjacentHTML("beforeend", `<option value="${escapeHtml(assigned)}">Unavailable crew member</option>`);
    }
    select.value = assigned;
  }
  $("lawnWorkPaymentStatus").value = work?.payment_status || "";
  $("lawnWorkAmountDue").value = work?.amount_due ?? "";
  updateLawnPaymentStatusColor();
  updateLawnWordCount("lawnWorkDescription", "lawnWorkWordCount");
  $("lawnWorkForm").classList.remove("hidden");
  $("lawnWorkForm").scrollIntoView({ behavior: "smooth", block: "start" });
  $("lawnWorkDescription").focus();
}

function fiveStarCrewViewIsCurrent(epoch) {
  return fiveStarCanAccess("Crew") && epoch === fiveStarCrewViewEpoch && !$("fiveStarCrewScreen").classList.contains("hidden");
}

function renderFiveStarCrew() {
  const list = $("fiveStarCrewList");
  if (!fiveStarCrew.length) {
    list.innerHTML = '<div class="empty-state">No crew profiles added yet.</div>';
    return;
  }
  const members = fiveStarCrew.slice().sort((a, b) =>
    a.last_name.localeCompare(b.last_name, undefined, { sensitivity: "base" }) ||
    a.first_name.localeCompare(b.first_name, undefined, { sensitivity: "base" }));
  list.innerHTML = `<table class="report-table five-star-crew-table">
    <thead><tr><th scope="col">Last Name</th><th scope="col">First Name</th><th scope="col">Position</th><th scope="col">Action</th></tr></thead>
    <tbody>${members.map(member => `<tr><td>${escapeHtml(member.last_name)}</td><td>${escapeHtml(member.first_name)}</td>
      <td>${escapeHtml(member.position)}</td><td><button class="button button-secondary" type="button" data-five-star-crew-edit="${escapeHtml(member.id)}">Edit</button></td></tr>`).join("")}</tbody>
  </table>`;
}

async function refreshFiveStarCrew() {
  if (!fiveStarCanAccess("Crew") || !fiveStarClient) {
    showToast("Sign in as the Five Star Admin first.");
    return;
  }
  const epoch = fiveStarCrewViewEpoch;
  const sequence = ++fiveStarCrewLoadSequence;
  fiveStarCrewLoaded = false;
  $("addFiveStarCrew").disabled = true;
  $("refreshFiveStarCrew").disabled = true;
  $("fiveStarCrewStatus").textContent = "Loading crew profiles...";
  $("fiveStarCrewList").innerHTML = "";
  try {
    const members = await fetchFiveStarRows("five_star_crew", "id,last_name,first_name,phone,email,address,truck_number,dot_number,position,admin_privileges_requested,comment,login_username,allowed_sections,created_at");
    if (!fiveStarCrewViewIsCurrent(epoch) || sequence !== fiveStarCrewLoadSequence) return;
    fiveStarCrew = members;
    fiveStarCrewLoaded = true;
    $("fiveStarCrewStatus").textContent = `${members.length} crew profile${members.length === 1 ? "" : "s"} loaded.`;
    if ($("fiveStarCrewFormError").textContent.startsWith("Crew profiles must load successfully")) {
      $("fiveStarCrewFormError").classList.add("hidden");
    }
    renderFiveStarCrew();
  } catch (error) {
    console.error("Could not load Five Star crew profiles.", error);
    if (!fiveStarCrewViewIsCurrent(epoch) || sequence !== fiveStarCrewLoadSequence) return;
    $("fiveStarCrewStatus").textContent = ["PGRST205", "42P01", "42703", "PGRST204"].includes(error.code)
      ? "Crew needs database setup. Run the Five Star crew and load detail setup scripts, then select Refresh."
      : "Could not load crew profiles. Check the Five Star database setup and connection, then try Refresh.";
  } finally {
    if (fiveStarCrewViewIsCurrent(epoch) && sequence === fiveStarCrewLoadSequence) {
      $("addFiveStarCrew").disabled = false;
      $("refreshFiveStarCrew").disabled = false;
    }
  }
}

function openFiveStarCrew() {
  if (!fiveStarCanAccess("Crew") || !fiveStarClient) {
    showToast("Sign in as the Five Star Admin first.");
    return;
  }
  fiveStarCrew = [];
  fiveStarCrewEditingId = "";
  $("fiveStarCrewForm").classList.add("hidden");
  showScreen("fiveStarCrewScreen");
  refreshFiveStarCrew();
}

function openFiveStarCrewForm(member = null) {
  if (!$("fiveStarCrewForm").classList.contains("hidden")) {
    showToast("Finish or cancel the open crew profile first.");
    return;
  }
  fiveStarCrewEditingId = member?.id || "";
  $("fiveStarCrewForm").reset();
  $("fiveStarCrewFormHeading").textContent = member ? "View/Edit crew profile" : "Add crew profile";
  $("fiveStarCrewFormError").classList.add("hidden");
  if (!fiveStarCrewLoaded) {
    showFiveStarFormError("fiveStarCrewFormError", "Crew profiles must load successfully before you can save. Check the message above, then select Refresh.");
  }
  $("fiveStarCrewLastName").value = member?.last_name || "";
  $("fiveStarCrewFirstName").value = member?.first_name || "";
  $("fiveStarCrewPhone").value = member?.phone || "";
  $("fiveStarCrewEmail").value = member?.email || "";
  $("fiveStarCrewAddress").value = member?.address || "";
  $("fiveStarCrewTruck").value = member?.truck_number || "";
  $("fiveStarCrewDot").value = member?.dot_number || "";
  $("fiveStarCrewPosition").value = member?.position || "";
  $("fiveStarCrewAccessSettings").classList.toggle("hidden", !fiveStarSignedIn);
  $("fiveStarCrewAdminRequested").checked = member?.admin_privileges_requested === true;
  const sections = member?.allowed_sections ?? ["Lawn-Care"];
  document.querySelectorAll("[data-five-star-section]").forEach(input => {
    input.checked = sections.includes(input.dataset.fiveStarSection);
  });
  $("fiveStarCrewComment").value = member?.comment || "";
  $("fiveStarCrewCommentSection").classList.toggle("hidden", !member);
  $("fiveStarCrewUsername").value = member?.login_username || "";
  $("fiveStarCrewPin").value = "";
  $("fiveStarCrewForm").classList.remove("hidden");
  $("fiveStarCrewForm").scrollIntoView({ behavior: "smooth", block: "start" });
  $("fiveStarCrewLastName").focus();
}

async function callFiveStarCrewAuth(body) {
  if (!fiveStarClient) throw new Error("Five Star Supabase is not configured.");
  const { data: result, error } = await fiveStarClient.functions.invoke("five-star-crew-auth", { body });
  if (error) {
    if (error.context instanceof Response) {
      try {
        const detail = await error.context.json();
        if (typeof detail?.error === "string") throw new Error(detail.error);
      } catch (detailError) {
        if (!(detailError instanceof SyntaxError)) throw detailError;
        console.error("Could not read the crew authentication error response.", detailError);
      }
    }
    throw new Error("Could not reach crew sign-in. Check the Five Star setup and connection.");
  }
  if (result?.error) throw new Error(result.error);
  return result;
}

function setBbbOwnerBusy(busy) {
  bbbOwnerBusy = busy;
  ["homeButton", "bbbOwnerSignOut", "bbbOwnerAuthSubmit", "backFromBbbOwnerAuth", "bbbOwnerForgotPassword", "bbbOwnerResetBack", "bbbLoadAuthBack", "bbbLoadOwnerRecovery"].forEach(id => $(id).disabled = busy);
  document.querySelectorAll("[data-bbb-company]").forEach(button => button.disabled = busy);
}

async function verifyBbbOwner() {
  const { data: sessionData, error: sessionError } = await bbbOwnerClient.auth.getSession();
  if (sessionError || !sessionData.session) throw new Error("BBB owner sign-in has expired. Sign out and sign in again.");
  const { data: identity, error: identityError } = await bbbOwnerClient.auth.getUser();
  if (identityError || !identity.user) throw new Error("Could not verify the BBB owner account.");
  const { data: owner, error: ownerError } = await bbbOwnerClient.from("bbb_owners")
    .select("user_id").eq("user_id", identity.user.id).maybeSingle();
  if (ownerError) {
    console.error("Could not verify BBB owner permissions.", ownerError);
    throw new Error("Could not verify owner access. Check the BBB account setup and connection.");
  }
  if (!owner) throw new Error("This account does not have BBB owner access.");
  return sessionData.session;
}

let bbbOwnerAuthFromLoad = false;
$("openBbbLoadPortal").addEventListener("click", () => {
  if (bbbOwnerSignedIn || bbbLoadMembership) {
    updateBbbLoadMenu();
    showScreen("bbbLoadMenuScreen");
  } else showScreen("portalHomeScreen");
});
$("bbbPortalHome").addEventListener("click", () => $("homeButton").click());
$("bbbPortalOwnerSignOut").addEventListener("click", () => $("bbbOwnerSignOut").click());
$("bbbPortalSignIn").addEventListener("click", () => {
  $("bbbLoadAuthForm").reset();
  $("bbbLoadAuthStatus").textContent = "";
  showScreen("bbbLoadAuthScreen");
  $("bbbLoadUsername").focus();
});
$("bbbOwnerSignIn").addEventListener("click", () => {
  bbbOwnerAuthFromLoad = false;
  $("bbbOwnerAuthForm").reset();
  $("bbbOwnerAuthError").classList.add("hidden");
  $("bbbOwnerResetStatus").textContent = "";
  showScreen("bbbOwnerAuthScreen");
  $("bbbOwnerEmail").focus();
});
$("bbbLoadOwnerRecovery").addEventListener("click", () => {
  bbbOwnerAuthFromLoad = true;
  const identifier = $("bbbLoadUsername").value.trim();
  $("bbbOwnerAuthForm").reset();
  $("bbbOwnerEmail").value = identifier.includes("@") ? identifier : "";
  $("bbbOwnerAuthError").classList.add("hidden");
  $("bbbOwnerResetStatus").textContent = "";
  $("bbbLoadPassword").value = "";
  showScreen("bbbOwnerAuthScreen");
  $("bbbOwnerEmail").focus();
});
$("portalContactForm").addEventListener("submit", async event => {
  event.preventDefault();
  const status = $("portalContactStatus");
  const submit = $("portalContactSubmit");
  status.textContent = "";
  submit.disabled = true;
  status.textContent = "Sending your message...";
  try {
    if (!fiveStarClient) throw new Error("Contact messages are not connected.");
    const { error } = await fiveStarClient.from("bbb_owner_messages").insert({
      name: $("portalContactName").value.trim(),
      email: $("portalContactEmail").value.trim(),
      phone: $("portalContactPhone").value.trim(),
      body: $("portalContactBody").value.trim()
    });
    if (error) throw error;
    $("portalContactForm").reset();
    status.textContent = "Your message was sent to the BBB admin inbox.";
  } catch (error) {
    console.error("Could not send a BBB contact message.", error);
    status.textContent = ["42P01", "PGRST205"].includes(error.code)
      ? "Contact messages need database setup. Apply supabase/bbb_owner_messages.sql to the Five Star project, then try again."
      : "Could not send your message. Check the connection and try again.";
  } finally {
    submit.disabled = false;
  }
});
$("bbbOwnerForgotPassword").addEventListener("click", async () => {
  if (bbbOwnerBusy || bbbOwnerCleanupFailed) return;
  if (!$("bbbOwnerEmail").reportValidity()) return;
  setBbbOwnerBusy(true);
  $("bbbOwnerAuthError").classList.add("hidden");
  $("bbbOwnerResetStatus").textContent = "";
  try {
    if (!bbbOwnerClient) throw new Error("BBB owner sign-in is not configured.");
    const redirect = new URL(window.location.href);
    redirect.search = "?page=bbb-reset";
    redirect.hash = "";
    const { error } = await bbbOwnerClient.auth.resetPasswordForEmail($("bbbOwnerEmail").value.trim(), {
      redirectTo: redirect.href
    });
    if (error) throw error;
    $("bbbOwnerResetStatus").textContent = "If this email has an eligible account, a password-reset link has been requested. Check your inbox and spam folder.";
  } catch (error) {
    console.error("Could not request BBB owner password recovery.", error);
    $("bbbOwnerAuthError").textContent = "Could not request a reset email. Check your connection or email delivery setup and try again.";
    $("bbbOwnerAuthError").classList.remove("hidden");
  } finally {
    setBbbOwnerBusy(false);
  }
});

async function openBbbOwnerRecovery() {
  bbbOwnerRecoveryReady = false;
  ["bbbOwnerNewPassword", "bbbOwnerConfirmPassword", "bbbOwnerResetSubmit"].forEach(id => $(id).disabled = true);
  const recovery = new URLSearchParams(window.location.hash.slice(1));
  const cleanUrl = new URL(window.location.href);
  cleanUrl.hash = "";
  history.replaceState(history.state, "", cleanUrl);
  showScreen("bbbOwnerResetScreen");
  $("bbbOwnerRecoveryStatus").textContent = "Checking your password-reset link...";
  $("bbbOwnerRecoveryError").classList.add("hidden");
  setBbbOwnerBusy(true);
  let hasSession = false;
  try {
    if (!bbbOwnerClient || recovery.get("type") !== "recovery" ||
        !recovery.get("access_token") || !recovery.get("refresh_token")) {
      throw new Error("This reset link is missing or expired. Return to Sign In and request a new one.");
    }
    const { data, error } = await bbbOwnerClient.auth.setSession({
      access_token: recovery.get("access_token"), refresh_token: recovery.get("refresh_token")
    });
    if (error || !data.user) throw new Error("This reset link is invalid or expired. Request a new link.");
    hasSession = true;
    await verifyBbbOwner();
    bbbOwnerRecoveryReady = true;
    $("bbbOwnerRecoveryStatus").textContent = "Link verified. Enter and confirm your new password.";
    ["bbbOwnerNewPassword", "bbbOwnerConfirmPassword", "bbbOwnerResetSubmit"].forEach(id => $(id).disabled = false);
    $("bbbOwnerNewPassword").focus();
  } catch (error) {
    console.error("BBB owner password-recovery verification failed.", error);
    $("bbbOwnerRecoveryStatus").textContent = "";
    $("bbbOwnerRecoveryError").textContent = error.message || "Could not verify this reset link.";
    $("bbbOwnerRecoveryError").classList.remove("hidden");
    if (hasSession) {
      const { error: cleanupError } = await bbbOwnerClient.auth.signOut({ scope: "local" });
      if (cleanupError) {
        console.error("Could not clear an invalid recovery session.", cleanupError);
        bbbOwnerCleanupFailed = true;
      }
    }
  } finally {
    setBbbOwnerBusy(false);
  }
}
$("bbbOwnerResetBack").addEventListener("click", async () => {
  if (bbbOwnerBusy) return;
  if (bbbOwnerRecoveryReady) {
    const { error } = await bbbOwnerClient.auth.signOut({ scope: "local" });
    if (error) {
      console.error("Could not clear BBB owner password recovery.", error);
      showToast("Could not end password recovery. Reload before signing in.");
      return;
    }
  }
  bbbOwnerRecoveryReady = false;
  $("bbbOwnerResetForm").reset();
  showScreen("bbbOwnerAuthScreen");
});
$("bbbOwnerResetForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (bbbOwnerBusy || !bbbOwnerRecoveryReady) return;
  $("bbbOwnerRecoveryError").classList.add("hidden");
  const password = $("bbbOwnerNewPassword").value;
  if (password.length < 12 || password !== $("bbbOwnerConfirmPassword").value) {
    $("bbbOwnerRecoveryError").textContent = "Use at least 12 characters and enter the same password in both boxes.";
    $("bbbOwnerRecoveryError").classList.remove("hidden");
    return;
  }
  setBbbOwnerBusy(true);
  $("bbbOwnerResetSubmit").disabled = true;
  let passwordSaved = false;
  try {
    await verifyBbbOwner();
    const { error } = await bbbOwnerClient.auth.updateUser({ password });
    if (error) throw error;
    passwordSaved = true;
    const { error: signOutError } = await bbbOwnerClient.auth.signOut({ scope: "local" });
    if (signOutError) throw signOutError;
    bbbOwnerRecoveryReady = false;
    $("bbbOwnerResetForm").reset();
    showScreen("bbbOwnerAuthScreen");
    $("bbbOwnerResetStatus").textContent = "Password updated. Sign in using your owner email and new password.";
  } catch (error) {
    console.error("BBB owner password update failed.", error);
    $("bbbOwnerRecoveryError").textContent = passwordSaved
      ? "Your password was updated, but the recovery session could not be closed. Reload and sign in with your new password."
      : error.message || "Could not update the password. Check your connection and try again.";
    $("bbbOwnerRecoveryError").classList.remove("hidden");
    if (passwordSaved) {
      bbbOwnerRecoveryReady = false;
      $("bbbOwnerResetForm").reset();
    }
  } finally {
    setBbbOwnerBusy(false);
    $("bbbOwnerResetSubmit").disabled = !bbbOwnerRecoveryReady;
  }
});
$("backFromBbbOwnerAuth").addEventListener("click", () => {
  if (bbbOwnerBusy) return;
  $("bbbOwnerPassword").value = "";
  showScreen(bbbOwnerAuthFromLoad ? "portalHomeScreen" : "companyScreen");
});
async function signInBbbOwner(email, password, reportError) {
  if (bbbOwnerBusy || bbbOwnerCleanupFailed) {
    reportError("Owner sign-in is unavailable. Reload the page before trying again.");
    return false;
  }
  const epoch = bbbOwnerAuthEpoch;
  const fromLoad = bbbOwnerAuthFromLoad || !$("bbbLoadAuthScreen").classList.contains("hidden");
  let hasSession = false;
  let signedIn = false;
  setBbbOwnerBusy(true);
  try {
    if (!bbbOwnerClient) throw new Error("BBB owner sign-in is not configured.");
    const { data, error } = await bbbOwnerClient.auth.signInWithPassword({
      email, password
    });
    if (error || !data.session) throw new Error("Sign-in failed. Check your email, password, and connection.");
    hasSession = true;
    await verifyBbbOwner();
    if (epoch !== bbbOwnerAuthEpoch) return;
    bbbOwnerSignedIn = true;
    signedIn = true;
    $("bbbOwnerStatus").textContent = "";
    updateBbbLoadMenu();
    showScreen(fromLoad ? "bbbLoadMenuScreen" : "bbbOwnerScreen");
    bbbOwnerAuthFromLoad = false;
  } catch (error) {
    console.error("BBB owner sign-in failed.", error);
    if (epoch === bbbOwnerAuthEpoch) {
      reportError(error.message || "BBB owner sign-in failed.");
    }
  } finally {
    $("bbbOwnerPassword").value = "";
    if (hasSession && !bbbOwnerSignedIn) {
      const { error } = await bbbOwnerClient.auth.signOut({ scope: "local" });
      if (error) {
        console.error("Could not clear the BBB owner session.", error);
        bbbOwnerCleanupFailed = true;
        showToast("Could not clear the BBB sign-in. Reload before trying again.");
      }
    }
    setBbbOwnerBusy(false);
    $("bbbOwnerAuthSubmit").disabled = bbbOwnerCleanupFailed;
  }
  return signedIn;
}
$("bbbOwnerAuthForm").addEventListener("submit", async event => {
  event.preventDefault();
  $("bbbOwnerAuthError").classList.add("hidden");
  await signInBbbOwner($("bbbOwnerEmail").value.trim(), $("bbbOwnerPassword").value, message => {
    $("bbbOwnerAuthError").textContent = message;
    $("bbbOwnerAuthError").classList.remove("hidden");
  });
});
document.querySelectorAll("[data-bbb-company]").forEach(button => {
  button.addEventListener("click", async () => {
    if (!bbbOwnerSignedIn || bbbOwnerBusy) return;
    setBbbOwnerBusy(true);
    $("bbbOwnerStatus").textContent = "Opening company management...";
    let companySession = false;
    let groundConfig = null;
    try {
      const ownerSession = await verifyBbbOwner();
      const fiveStar = button.dataset.bbbCompany === "five-star";
      const groundBreakers = button.dataset.bbbCompany === "ground-breakers";
      if (groundBreakers) {
        groundConfig = window.GROUND_BREAKERS_LIVE_CONFIG;
        if (!groundConfig || groundConfig.ownerAccess !== true || groundConfig.login !== true || groundConfig.staff !== true ||
            typeof groundConfig.projectUrl !== "string" || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(groundConfig.projectUrl) ||
            typeof groundConfig.anonKey !== "string" || !groundConfig.anonKey.trim() ||
            typeof groundConfig.setSession !== "function" || typeof groundConfig.clearSession !== "function" ||
            typeof window.groundBreakersLiveStaff?.start !== "function") {
          const missing = !groundConfig ? ["settings"] : [
            ["ownerAccess", groundConfig.ownerAccess === true], ["login", groundConfig.login === true],
            ["staff", groundConfig.staff === true],
            ["projectUrl", /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(groundConfig.projectUrl || "")],
            ["anonKey", typeof groundConfig.anonKey === "string" && !!groundConfig.anonKey.trim()],
            ["session hooks", typeof groundConfig.setSession === "function" && typeof groundConfig.clearSession === "function"],
            ["staff screens", typeof window.groundBreakersLiveStaff?.start === "function"]
          ].filter(([, ok]) => !ok).map(([name]) => name);
          throw new Error(`Ground Breakers owner access is not configured (missing: ${missing.join(", ")}).`);
        }
        const response = await fetch(`${groundConfig.projectUrl.replace(/\/+$/, "")}/functions/v1/ground-breakers-owner-access`, {
          method: "POST", cache: "no-store",
          headers: { Authorization: `Bearer ${ownerSession.access_token}`, apikey: groundConfig.anonKey,
            "Content-Type": "application/json" },
          body: "{}"
        });
        const result = await response.json();
        if (!response.ok) throw new Error(`${result.error || "Could not open Ground Breakers management."} [function HTTP ${response.status}]`);
        if (typeof result.access_token !== "string" || !result.access_token ||
            !Number.isSafeInteger(result.expires_at) || result.expires_at * 1000 <= Date.now()) {
          throw new Error("Ground Breakers owner access returned an incomplete session.");
        }
        await groundConfig.setSession(result.access_token, result.expires_at);
        companySession = true;
        groundConfig.ownerMode = true;
        await window.groundBreakersLiveStaff.start();
        window.groundBreakersLiveStaff.open();
      } else {
        const companyClient = fiveStar ? fiveStarClient : dirtworksClient;
        const config = fiveStar ? fiveStarConfig : dirtworksConfig;
        if (!companyClient) throw new Error("This company is not connected.");
        const response = await fetch(`${config.url.replace(/\/+$/, "")}/functions/v1/bbb-owner-access`, {
          method: "POST",
          headers: { Authorization: `Bearer ${ownerSession.access_token}`, apikey: config.anonKey, "Content-Type": "application/json" },
          body: "{}"
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not open company owner management.");
        if (!result.session?.access_token || !result.session?.refresh_token) throw new Error("Company owner access returned an incomplete session.");
        if (fiveStar) {
          const { data, error } = await fiveStarClient.auth.setSession({
            access_token: result.session.access_token, refresh_token: result.session.refresh_token
          });
          if (error || !data.user) throw new Error("Could not establish Five Star owner access.");
          companySession = true;
          const { data: role, error: roleError } = await fiveStarClient.from("five_star_admins")
            .select("user_id").eq("user_id", data.user.id).maybeSingle();
          if (roleError || !role) throw new Error("Five Star owner management has not been authorized.");
          fiveStarSignedIn = true;
          await openBbbCompanyDashboard("five-star");
        } else {
          const { data, error } = await dirtworksClient.auth.setSession(result.session);
          if (error || !data.user) throw new Error("Could not establish Dirtworks owner access.");
          companySession = true;
          const { data: role, error: roleError } = await dirtworksClient.from("dirtworks_foremen")
            .select("user_id").eq("user_id", data.user.id).maybeSingle();
          if (roleError || !role) throw new Error("Dirtworks owner management has not been authorized.");
          dirtworksSignedIn = true;
          dirtworksPreviewMode = false;
          await openBbbCompanyDashboard("dirtworks");
        }
      }
      $("bbbOwnerStatus").textContent = "";
    } catch (error) {
      console.error("Could not open BBB company management.", error);
      $("bbbOwnerStatus").textContent = error.message || "Could not open company management.";
      if (companySession) {
        try {
          if (groundConfig) {
            groundConfig.ownerMode = false;
            window.groundBreakersLiveStaff?.stop();
            await groundConfig.clearSession();
          } else if (button.dataset.bbbCompany === "five-star") await signOutFiveStar();
          else {
            const { error: signOutError } = await dirtworksClient.auth.signOut({ scope: "local" });
            if (signOutError) throw signOutError;
          }
        } catch (cleanupError) {
          console.error("Could not clear company owner access.", cleanupError);
          showToast("Could not clear company access. Reload before trying again.");
        }
      }
    } finally {
      setBbbOwnerBusy(false);
    }
  });
});
$("bbbOwnerSignOut").addEventListener("click", async () => {
  const fromLoad = document.body.classList.contains("bbb-load-portal-active");
  if (bbbOwnerBusy || !await returnToCompanyHome()) return;
  setBbbOwnerBusy(true);
  try {
    const { error } = await bbbOwnerClient.auth.signOut({ scope: "local" });
    if (error) throw error;
    bbbOwnerSignedIn = false;
    clearBbbLoadData();
    showScreen(fromLoad ? "portalHomeScreen" : "companyScreen");
  } catch (error) {
    console.error("Could not sign out of BBB Logistics.", error);
    showToast("Could not sign out of BBB Logistics. Check your connection and try again.");
  } finally {
    setBbbOwnerBusy(false);
  }
});

document.querySelectorAll("[data-company]").forEach(button => {
  button.addEventListener("click", () => {
    const fiveStarBubble = document.querySelector(".company-five-star-logo");
    const isFiveStar = button.dataset.company === "Five Star Lawn Care";
    fiveStarBubble.classList.toggle("is-selected", isFiveStar);
    if (isFiveStar) fiveStarBubble.setAttribute("aria-description", "Last visited company");
    else fiveStarBubble.removeAttribute("aria-description");
    if (button.dataset.company === "Ground Breakers Construction LLC") {
      showScreen("groundBreakersScreen");
      return;
    }
    if (button.dataset.company === "Dirtworks") {
      showScreen("dirtworksScreen");
      return;
    }
    if (button.dataset.company === "Five Star Lawn Care") {
      $("fiveStarActionStatus").textContent = "";
      showScreen("fiveStarScreen");
      return;
    }
  });
});
$("backFromGroundBreakers").addEventListener("click", () => showScreen("companyScreen"));
$("groundBreakersSignIn").addEventListener("click", () => showScreen("groundBreakersLoginScreen"));
$("backFromGroundBreakersLogin").addEventListener("click", () => showScreen("groundBreakersScreen"));
$("backToGroundBreakers").addEventListener("click", () => showScreen("groundBreakersScreen"));
document.querySelectorAll("[data-ground-breakers-crew-section]").forEach(button => {
  button.addEventListener("click", () => {
    $("groundBreakersCrewSectionTitle").textContent = button.dataset.groundBreakersCrewSection;
    showScreen("groundBreakersCrewSectionScreen");
  });
});
$("backToGroundBreakersCrew").addEventListener("click", () => showScreen("groundBreakersCrewScreen"));
$("backFromGroundBreakersForeman").addEventListener("click", () => showScreen("groundBreakersScreen"));
const groundBreakersCrewPreview = [];
const groundBreakersCrewFields = ["Last", "First", "Truck", "Dot", "Phone", "Company"];
function renderGroundBreakersCrewPreview() {
  const rows = $("groundBreakersCrewRows");
  rows.replaceChildren();
  const members = groundBreakersCrewPreview.slice().sort((a, b) =>
    a[0].localeCompare(b[0], undefined, { sensitivity: "base" }) ||
    a[1].localeCompare(b[1], undefined, { sensitivity: "base" })
  );
  if (!members.length) {
    const row = rows.insertRow();
    const cell = row.insertCell();
    cell.colSpan = 6;
    cell.textContent = "No crew members added to this preview.";
    return;
  }
  members.forEach(member => {
    const row = rows.insertRow();
    member.forEach(value => { row.insertCell().textContent = value; });
  });
}
$("backFromGroundBreakersCrewManagement").addEventListener("click", () => showScreen("groundBreakersForemanScreen"));
$("backFromGroundBreakersWork").addEventListener("click", () => showScreen("groundBreakersForemanScreen"));
$("addGroundBreakersCrew").addEventListener("click", () => {
  $("groundBreakersCrewForm").classList.remove("hidden");
  $("groundBreakersCrewLast").focus();
});
$("cancelGroundBreakersCrew").addEventListener("click", () => {
  $("groundBreakersCrewForm").reset();
  $("groundBreakersCrewForm").classList.add("hidden");
  $("groundBreakersCrewFormError").classList.add("hidden");
  $("addGroundBreakersCrew").focus();
});
$("groundBreakersCrewForm").addEventListener("submit", event => {
  event.preventDefault();
  const values = groundBreakersCrewFields.map(field => $(`groundBreakersCrew${field}`).value.trim());
  if (!values[0] || !values[1]) {
    $("groundBreakersCrewFormError").textContent = "Enter a first and last name.";
    $("groundBreakersCrewFormError").classList.remove("hidden");
    return;
  }
  groundBreakersCrewPreview.push(values);
  renderGroundBreakersCrewPreview();
  $("groundBreakersCrewForm").reset();
  $("groundBreakersCrewForm").classList.add("hidden");
  $("groundBreakersCrewFormError").classList.add("hidden");
  $("addGroundBreakersCrew").focus();
});
document.querySelectorAll("[data-ground-breakers-section]").forEach(button => {
  button.addEventListener("click", () => {
    if (button.dataset.groundBreakersSection === "Crew Management") {
      showScreen("groundBreakersCrewManagementScreen");
      return;
    }
    if (button.dataset.groundBreakersSection === "Work") {
      showScreen("groundBreakersWorkScreen");
      return;
    }
    $("groundBreakersSectionTitle").textContent = button.dataset.groundBreakersSection;
    showScreen("groundBreakersSectionScreen");
  });
});
$("backToGroundBreakersForeman").addEventListener("click", () => showScreen("groundBreakersForemanScreen"));
$("backFromDirtworks").addEventListener("click", () => showScreen("companyScreen"));
function updateDirtworksSignInFields() {
  const emailLogin = dirtworksSignInRole === "Foreman" || $("dirtworksLegacyLogin").checked;
  $("dirtworksEmailLogin").classList.toggle("hidden", !emailLogin);
  $("dirtworksPinLogin").classList.toggle("hidden", emailLogin);
  $("dirtworksLegacyLoginLabel").classList.toggle("hidden", dirtworksSignInRole !== "Crew");
  $("dirtworksForemanEmail").disabled = !dirtworksConfigured || !emailLogin;
  $("dirtworksForemanPassword").disabled = !dirtworksConfigured || !emailLogin;
  $("dirtworksLoginUsername").disabled = !dirtworksConfigured || emailLogin;
  $("dirtworksLoginPin").disabled = !dirtworksConfigured || emailLogin;
  $("dirtworksForemanPassword").value = "";
  $("dirtworksLoginPin").value = "";
}
$("dirtworksLegacyLogin").addEventListener("change", updateDirtworksSignInFields);
async function callDirtworksCrewAuth(body) {
  const { data: result, error } = await dirtworksClient.functions.invoke("dirtworks-crew-auth", { body });
  if (error) {
    if (error.context instanceof Response) {
      try {
        const detail = await error.context.json();
        if (typeof detail?.error === "string") throw new Error(detail.error);
      } catch (detailError) {
        if (!(detailError instanceof SyntaxError)) throw detailError;
        console.error("Could not read Dirtworks authentication error.", detailError);
      }
    }
    throw new Error("Could not reach crew sign-in. Check the Dirtworks setup and connection.");
  }
  if (result?.error) throw new Error(result.error);
  return result;
}
document.querySelectorAll("[data-dirtworks-role]").forEach(button => {
  button.addEventListener("click", () => {
    const foreman = button.dataset.dirtworksRole === "Foreman";
    dirtworksSignInRole = foreman ? "Foreman" : "Crew";
    $("dirtworksSignInTitle").textContent = `Dirtworks ${button.dataset.dirtworksRole} Sign In`;
    $("dirtworksForemanAuthForm").reset();
    $("dirtworksForemanAuthError").classList.add("hidden");
    $("dirtworksForemanAuthForm").classList.remove("hidden");
    $("previewDirtworksForeman").classList.toggle("hidden", !foreman);
    $("dirtworksSignInStatus").textContent = dirtworksSharesProject
        ? "Dirtworks needs its own separate Supabase project; it cannot use another company's project."
        : dirtworksConfigured
          ? `Sign in with your Dirtworks ${foreman ? "foreman" : "crew"} account.`
          : "Dirtworks sign-in needs its own Supabase setup.";
    updateDirtworksSignInFields();
    $("dirtworksForemanSubmit").disabled = !dirtworksConfigured || dirtworksAuthBusy || dirtworksAuthCleanupFailed;
    showScreen("dirtworksSignInScreen");
  });
});
$("backToDirtworks").addEventListener("click", () => {
  $("dirtworksForemanPassword").value = "";
  $("dirtworksLoginPin").value = "";
  showScreen("dirtworksScreen");
});
function showDirtworksForeman() {
  if (!dirtworksSignedIn && !dirtworksPreviewMode) return;
  $("dirtworksForemanStatus").textContent = dirtworksPreviewMode
    ? "Preview only: not signed in. Company data is unavailable."
    : "";
  $("exitDirtworksForeman").textContent = dirtworksPreviewMode ? "Exit Preview" : "Sign Out";
  showScreen("dirtworksForemanScreen");
}
$("previewDirtworksForeman").addEventListener("click", () => {
  $("dirtworksForemanPassword").value = "";
  dirtworksPreviewMode = true;
  showDirtworksForeman();
});
$("dirtworksForemanAuthForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!dirtworksClient || dirtworksAuthBusy || dirtworksAuthCleanupFailed || $("dirtworksForemanSubmit").disabled) return;
  const epoch = dirtworksAuthEpoch;
  const role = dirtworksSignInRole;
  let hasSession = false;
  dirtworksAuthBusy = true;
  $("dirtworksForemanSubmit").disabled = true;
  $("dirtworksForemanAuthError").classList.add("hidden");
  try {
    let result;
    if (role === "Crew" && !$("dirtworksLegacyLogin").checked) {
      const login = await callDirtworksCrewAuth({
        action: "sign-in", username: $("dirtworksLoginUsername").value.trim(), pin: $("dirtworksLoginPin").value
      });
      if (!login?.session?.access_token || !login?.session?.refresh_token) throw new Error("Crew sign-in returned an incomplete session.");
      if (epoch !== dirtworksAuthEpoch) return;
      const { data, error } = await dirtworksClient.auth.setSession(login.session);
      if (error) throw error;
      result = data;
    } else {
      const { data, error } = await dirtworksClient.auth.signInWithPassword({
        email: $("dirtworksForemanEmail").value.trim(),
        password: $("dirtworksForemanPassword").value
      });
      if (error) throw new Error("Sign-in failed. Check your email, password, and connection.");
      result = data;
    }
    hasSession = Boolean(result?.session);
    if (!result?.user || !hasSession) throw new Error("Sign-in did not return a complete session. Please try again.");
    if (epoch !== dirtworksAuthEpoch) return;
    const { data: access, error: accessError } = role === "Foreman"
      ? await dirtworksClient.from("dirtworks_foremen").select("user_id").eq("user_id", result.user.id).maybeSingle()
      : await dirtworksClient.rpc("dirtworks_current_crew");
    if (accessError) {
      console.error("Could not verify Dirtworks access.", accessError);
      throw new Error("Could not verify access. Check the Dirtworks database setup and connection.");
    }
    const crew = role === "Crew" ? access?.[0] : null;
    if (role === "Foreman" ? !access : !crew) throw new Error(`This account does not have Dirtworks ${role.toLowerCase()} access.`);
    if (epoch !== dirtworksAuthEpoch) return;
    dirtworksPreviewMode = false;
    $("dirtworksForemanPassword").value = "";
    const { data: foreman, error: foremanError } = await dirtworksClient.from("dirtworks_foremen")
      .select("user_id").eq("user_id", result.user.id).maybeSingle();
    if (foremanError) throw new Error("Could not verify Dirtworks foreman permissions.");
    if (role === "Foreman" || foreman) {
      dirtworksSignedIn = true;
      showDirtworksForeman();
    } else {
      dirtworksCrewSignedIn = true;
      dirtworksCrewAccount = crew;
      dirtworksCrewUserId = result.user.id;
      showDirtworksCrewHome();
    }
  } catch (error) {
    if (epoch === dirtworksAuthEpoch) {
      $("dirtworksForemanAuthError").textContent = error.message || "Dirtworks sign-in failed. Please try again.";
      $("dirtworksForemanAuthError").classList.remove("hidden");
    }
  } finally {
    if (epoch === dirtworksAuthEpoch) $("dirtworksForemanPassword").value = "";
    $("dirtworksLoginPin").value = "";
    if (hasSession && !dirtworksSignedIn && !dirtworksCrewSignedIn) {
      try {
        const { error } = await dirtworksClient.auth.signOut({ scope: "local" });
        if (error) throw error;
      } catch (error) {
        dirtworksAuthCleanupFailed = true;
        console.error("Could not clear the Dirtworks session.", error);
        showToast("Could not clear the Dirtworks sign-in. Reload the page before trying again.");
      }
    }
    dirtworksAuthBusy = false;
    $("dirtworksForemanSubmit").disabled = !dirtworksConfigured || dirtworksAuthCleanupFailed;
  }
});
async function signOutDirtworks() {
  if (dirtworksSignedIn || dirtworksCrewSignedIn) {
    try {
      const { error } = await dirtworksClient.auth.signOut({ scope: "local" });
      if (error) throw error;
    } catch (error) {
      console.error("Could not sign out of Dirtworks.", error);
      showToast("Could not sign out of Dirtworks. Check your connection and try again.");
      return false;
    }
  }
  dirtworksSignedIn = false;
  dirtworksCrewSignedIn = false;
  dirtworksCrewAccount = null;
  dirtworksCrewUserId = "";
  dirtworksCrewLogKind = "";
  dirtworksPendingLoad = null;
  dirtworksLoadHistorySequence++;
  dirtworksLoadHistoryRows = [];
  dirtworksLoadHistoryDate = "";
  $("dirtworksLoadHistoryList").replaceChildren();
  $("dirtworksLoadPrint").replaceChildren();
  dirtworksMaterialsSequence++;
  dirtworksMaterialRows = [];
  dirtworksMaterialEditing = "";
  dirtworksMaterialArchiveEnabled = false;
  $("dirtworksMaterialsList").replaceChildren();
  $("dirtworksMaterialForm").reset();
  $("dirtworksMaterialForm").classList.add("hidden");
  dirtworksCrewProfileSequence++;
  $("dirtworksCrewWelcome").textContent = "";
  $("dirtworksCrewLogForm").reset();
  $("dirtworksLoadForm").reset();
  $("dirtworksCrewLogList").replaceChildren();
  $("dirtworksCrewProfileLogs").replaceChildren();
  $("dirtworksCrewPinForm").reset();
  $("dirtworksCrewAdminPanel").classList.add("hidden");
  dirtworksPreviewMode = false;
  dirtworksCrewRows = [];
  dirtworksTruckRows = [];
  dirtworksEquipmentRows = [];
  dirtworksPropertyRows = [];
  dirtworksPropertyAdmin = false;
  dirtworksPropertyEditing = "";
  dirtworksPropertyViewing = "";
  dirtworksPropertyCommentsEpoch++;
  dirtworksPropertyFormCommentsEpoch++;
  $("dirtworksPropertiesList").replaceChildren();
  $("dirtworksPropertyForm").reset();
  $("dirtworksPropertyForm").classList.add("hidden");
  $("dirtworksPropertyView").classList.add("hidden");
  $("dirtworksPropertyViewDetails").replaceChildren();
  $("dirtworksPropertyComments").replaceChildren();
  $("dirtworksPropertyFormComments").replaceChildren();
  $("dirtworksPropertyCommentForm").reset();
  $("dirtworksCrewList").replaceChildren();
  $("dirtworksTruckList").replaceChildren();
  $("dirtworksGroupTruckList").replaceChildren();
  $("dirtworksEquipmentList").replaceChildren();
  $("dirtworksMiscList").replaceChildren();
  $("dirtworksItemForm").reset();
  $("dirtworksItemForm").classList.add("hidden");
  $("dirtworksItemViewDetails").replaceChildren();
  $("dirtworksItemComments").replaceChildren();
  $("dirtworksItemCommentForm").reset();
  dirtworksItemViewing = "";
  dirtworksItemCommentsEpoch++;
  $("dirtworksItemView").classList.add("hidden");
  $("dirtworksCrewView").classList.add("hidden");
  $("dirtworksTruckView").classList.add("hidden");
  $("dirtworksCrewViewName").textContent = "";
  $("dirtworksCrewViewDetails").replaceChildren();
  $("dirtworksCrewProfileLogsStatus").textContent = "";
  $("dirtworksTruckViewDetails").replaceChildren();
  $("dirtworksTruckComments").replaceChildren();
  $("dirtworksTruckCommentForm").reset();
  dirtworksTruckViewing = "";
  dirtworksTruckCommentsEpoch++;
  $("dirtworksCrewForm").reset();
  $("dirtworksTruckForm").reset();
  $("dirtworksCrewComment").value = "";
  return true;
}
$("exitDirtworksForeman").addEventListener("click", async () => {
  if (await signOutDirtworks()) showScreen(bbbOwnerSignedIn ? "bbbOwnerScreen" : "dirtworksScreen");
});

function showDirtworksCrewHome() {
  if (!dirtworksCrewSignedIn || !dirtworksCrewAccount) return;
  $("dirtworksCrewWelcome").textContent = `Welcome, ${dirtworksCrewAccount.first_name} ${dirtworksCrewAccount.last_name}. Choose either role for your work today.`;
  showScreen("dirtworksCrewHomeScreen");
}

$("exitDirtworksCrew").addEventListener("click", async () => {
  if (dirtworksSaveBusy) return showToast("Wait for the Dirtworks save to finish.");
  if (await signOutDirtworks()) showScreen("dirtworksScreen");
});
$("backFromDirtworksCrewLog").addEventListener("click", () => {
  if (dirtworksSaveBusy) return showToast("Wait for the Dirtworks save to finish.");
  showDirtworksCrewHome();
});
document.querySelectorAll("[data-dirtworks-crew-kind]").forEach(button => {
  button.addEventListener("click", () => {
    if (!dirtworksCrewSignedIn || dirtworksSaveBusy) return;
    dirtworksCrewLogKind = button.dataset.dirtworksCrewKind;
    $("dirtworksCrewLogTitle").textContent = dirtworksCrewLogKind;
    $("dirtworksCrewLogForm").reset();
    if (!dirtworksPendingLoad) $("dirtworksLoadForm").reset();
    $("dirtworksCrewLogForm").classList.toggle("hidden", dirtworksCrewLogKind === "Log Load");
    $("dirtworksLoadForm").classList.toggle("hidden", dirtworksCrewLogKind !== "Log Load");
    $("dirtworksCrewLogError").classList.add("hidden");
    $("dirtworksLoadError").classList.add("hidden");
    showScreen("dirtworksCrewLogScreen");
    refreshDirtworksCrewLogs();
  });
});

function renderDirtworksCrewLogs(logs) {
  return logs.map(log => {
    const loadDetails = log.pickup_at && log.dropoff_at
      ? `<p>Driver: ${escapeHtml(log.driver_name)}<br>Pickup: ${escapeHtml([log.pickup_pid, log.pickup_name, log.pickup_address].filter(Boolean).join(" · "))}<br>Picked up: ${escapeHtml(formatDisplayTimestamp(log.pickup_at))}<br>Drop-off: ${escapeHtml([log.dropoff_pid, log.dropoff_name, log.dropoff_address].filter(Boolean).join(" · "))}<br>Dropped off: ${escapeHtml(formatDisplayTimestamp(log.dropoff_at))}<br>Material: ${escapeHtml(log.material)}</p>`
      : `<p>${escapeHtml(log.details)}</p>`;
    return `<div class="dirtworks-truck-comment"><strong>${escapeHtml(log.kind)} · ${escapeHtml(formatDisplayTimestamp(log.created_at))}</strong><div class="helper">${escapeHtml(dirtworksAssignmentText(log))}</div>${loadDetails}</div>`;
  }).join("");
}

function dirtworksAssignmentText(item) {
  const equipment = [item.equipment_type, item.equipment_brand, item.equipment_model,
    item.equipment_serial ? `Serial: ${item.equipment_serial}` : ""].filter(Boolean).join(" · ");
  return `Truck: ${item.truck_number || "Not assigned"} | Equipment: ${equipment || "Not assigned"}`;
}

async function fetchDirtworksCrewLogs(column, value, kind = "") {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    let query = dirtworksClient.from("dirtworks_crew_logs").select("id,kind,details,created_at,truck_number,equipment_type,equipment_brand,equipment_model,equipment_serial,driver_name,pickup_pid,pickup_name,pickup_address,pickup_at,dropoff_pid,dropoff_name,dropoff_address,dropoff_at,material").eq(column, value);
    if (kind) query = query.eq("kind", kind);
    const { data: page, error } = await query.order("created_at", { ascending: false }).order("id").range(offset, offset + 999);
    if (error) throw error;
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

async function fetchDirtworksLoadChoices(rpcName, orderFields) {
  const rows = [];
  let total;
  do {
    let query = dirtworksClient.rpc(rpcName, {}, { count: "exact" });
    orderFields.forEach(field => { query = query.order(field); });
    const { data: page, error, count } = await query.range(rows.length, rows.length + 499);
    if (error) throw error;
    if (!Array.isArray(page) || count == null || (!page.length && rows.length < count)) throw new Error("Could not load the complete choices list.");
    total = count;
    rows.push(...page);
  } while (rows.length < total);
  return rows;
}

async function refreshDirtworksCrewLogs() {
  const epoch = ++dirtworksDataEpoch;
  const kind = dirtworksCrewLogKind;
  const userId = dirtworksCrewUserId;
  const choiceIds = ["dirtworksLoadPickup", "dirtworksLoadPickupDestination", "dirtworksLoadDropoff", "dirtworksLoadDropoffDestination", "dirtworksLoadMaterial"];
  const choices = choiceIds.map(id => ({ value: $(id).value, label: $(id).selectedOptions[0]?.textContent || "" }));
  const previous = {
    operatorDisabled: $("saveDirtworksCrewLog").disabled,
    loadDisabled: $("saveDirtworksLoad").disabled,
    fieldsDisabled: $("dirtworksLoadFields").disabled
  };
  const current = () => dirtworksCrewSignedIn && dirtworksDataEpoch === epoch &&
    dirtworksCrewLogKind === kind && dirtworksCrewUserId === userId && !$("dirtworksCrewLogScreen").classList.contains("hidden");
  $("saveDirtworksCrewLog").disabled = true;
  $("saveDirtworksLoad").disabled = true;
  $("dirtworksLoadFields").disabled = true;
  $("dirtworksCrewLogList").replaceChildren();
  $("dirtworksCrewLogAssignment").textContent = "Loading assigned resources...";
  $("dirtworksLoadStatus").textContent = "Loading properties...";
  $("dirtworksCrewLogStatus").textContent = "Loading logs...";
  try {
    const [logs, { data: assignments, error }, properties, materials] = await Promise.all([
      fetchDirtworksCrewLogs("user_id", userId, kind),
      dirtworksClient.rpc("dirtworks_current_crew_assignment"),
      kind === "Log Load" && !dirtworksPendingLoad ? fetchDirtworksLoadChoices("dirtworks_load_property_choices", ["pid", "id"]) : Promise.resolve([]),
      kind === "Log Load" && !dirtworksPendingLoad ? fetchDirtworksLoadChoices("dirtworks_load_material_choices", ["name"]) : Promise.resolve([])
    ]);
    if (error) throw error;
    if (!assignments?.[0]) throw new Error("The linked crew assignment was not found.");
    if (!current()) return;
    $("dirtworksCrewLogAssignment").textContent = dirtworksAssignmentText(assignments[0]);
    $("dirtworksCrewLogList").innerHTML = renderDirtworksCrewLogs(logs);
    $("dirtworksCrewLogStatus").textContent = logs.length ? "" : "No logs yet.";
    if (kind === "Log Load") {
      $("dirtworksLoadDriver").value = dirtworksPendingLoad?.driver || `${dirtworksCrewAccount.first_name} ${dirtworksCrewAccount.last_name}`;
      $("dirtworksLoadTruck").value = dirtworksPendingLoad?.truck || assignments[0].truck_number || "Not assigned";
      for (const [index, [id, key, destination]] of [
        ["dirtworksLoadPickup", "pickup", false], ["dirtworksLoadPickupDestination", "pickup", true],
        ["dirtworksLoadDropoff", "dropoff", false], ["dirtworksLoadDropoffDestination", "dropoff", true]
      ].entries()) {
        const select = $(id);
        select.replaceChildren(new Option(properties.length ? destination ? "Select a destination" : "Select a PID" : "No active properties available", ""));
        properties.forEach(property => select.add(new Option(destination ? [property.name, property.address].filter(Boolean).join(" · ") : property.pid, property.id)));
        if (dirtworksPendingLoad) {
          select.add(new Option(dirtworksPendingLoad[`${key}${destination ? "DestinationLabel" : "Label"}`], dirtworksPendingLoad.args[`p_${key}_id`]));
          select.value = dirtworksPendingLoad.args[`p_${key}_id`];
          select.setCustomValidity("");
        } else {
          restoreLoadChoice(select, choices[index].value, choices[index].label);
        }
      }
      const materialSelect = $("dirtworksLoadMaterial");
      materialSelect.replaceChildren(new Option(materials.length ? "Select a material" : "No materials available", ""));
      materials.forEach(material => materialSelect.add(new Option(material.name, material.name)));
      if (dirtworksPendingLoad) {
        materialSelect.add(new Option(dirtworksPendingLoad.args.p_material, dirtworksPendingLoad.args.p_material));
        materialSelect.value = dirtworksPendingLoad.args.p_material;
        materialSelect.setCustomValidity("");
      } else {
        restoreLoadChoice(materialSelect, choices[4].value, choices[4].label);
      }
      const ready = properties.length && materials.length;
      $("dirtworksLoadFields").disabled = Boolean(dirtworksPendingLoad) || !ready;
      $("saveDirtworksLoad").disabled = !dirtworksPendingLoad && !ready;
      $("dirtworksLoadStatus").textContent = dirtworksPendingLoad
        ? "The previous save was not confirmed. Retry it to avoid a duplicate."
        : !properties.length ? "No active properties available. Ask an admin to add or activate a property."
        : !materials.length ? "No materials available. Ask a foreman to add materials under Resources." : "";
    } else {
      $("saveDirtworksCrewLog").disabled = false;
    }
  } catch (error) {
    console.error("Could not load Dirtworks crew logs.", error);
    if (current()) {
      $("saveDirtworksCrewLog").disabled = previous.operatorDisabled;
      $("saveDirtworksLoad").disabled = previous.loadDisabled;
      $("dirtworksLoadFields").disabled = previous.fieldsDisabled;
      $("dirtworksCrewLogAssignment").textContent = "Could not load assigned resources.";
      $("dirtworksLoadStatus").textContent = "Could not refresh properties, materials or crew information. Your entry has been kept; reconnect and select Refresh destinations.";
      $("dirtworksCrewLogStatus").textContent = "Could not refresh logs. Your entry has been kept; reconnect and select Refresh connection.";
    }
  }
}

$("refreshDirtworksOperator").addEventListener("click", () => {
  if (!dirtworksSaveBusy) refreshDirtworksCrewLogs();
});
$("refreshDirtworksLoad").addEventListener("click", () => {
  if (!dirtworksSaveBusy) refreshDirtworksCrewLogs();
});
$("dirtworksLoadForm").addEventListener("change", event => {
  if (event.target.tagName === "SELECT") {
    const select = event.target;
    select.setCustomValidity(select.selectedOptions[0]?.dataset.unavailable ? "This choice is no longer available. Select another." : "");
  }
});
$("fiveStarAddLoadForm").addEventListener("change", event => {
  if (event.target.tagName === "SELECT") {
    const select = event.target;
    select.setCustomValidity(select.selectedOptions[0]?.dataset.unavailable ? "This choice is no longer available. Select another." : "");
  }
});
$("dirtworksCrewLogForm").addEventListener("submit", async event => {
  event.preventDefault();
  const details = $("dirtworksCrewLogDetails").value.trim();
  if (!dirtworksCrewSignedIn || dirtworksSaveBusy || $("saveDirtworksCrewLog").disabled) return;
  if (!details || details.length > 2000) return dirtworksFormError("dirtworksCrewLogError", "Enter log details of up to 2,000 characters.");
  dirtworksSaveBusy = true;
  $("saveDirtworksCrewLog").disabled = true;
  $("dirtworksCrewLogError").classList.add("hidden");
  try {
    const { data: id, error } = await dirtworksClient.rpc("dirtworks_add_crew_log", { p_kind: dirtworksCrewLogKind, p_details: details });
    if (error || !id) throw error || new Error("The saved log was not returned.");
    $("dirtworksCrewLogForm").reset();
    await refreshDirtworksCrewLogs();
    showToast("Log saved.");
  } catch (error) {
    console.error("Could not confirm Dirtworks crew log save.", error);
    dirtworksFormError("dirtworksCrewLogError", "Could not confirm the save. Go back and reopen this role to check your logs before retrying.");
  } finally {
    dirtworksSaveBusy = false;
  }
});
$("dirtworksStampPickup").addEventListener("click", () => { $("dirtworksLoadPickupTime").value = `${todayLocal()}T${currentTime()}`; });
$("dirtworksStampDropoff").addEventListener("click", () => { $("dirtworksLoadDropoffTime").value = `${todayLocal()}T${currentTime()}`; });
for (const [pidId, destinationId] of [["dirtworksLoadPickup", "dirtworksLoadPickupDestination"], ["dirtworksLoadDropoff", "dirtworksLoadDropoffDestination"]]) {
  $(pidId).addEventListener("change", () => { $(destinationId).value = $(pidId).value; $(destinationId).setCustomValidity(""); });
  $(destinationId).addEventListener("change", () => { $(pidId).value = $(destinationId).value; $(pidId).setCustomValidity(""); });
}
$("dirtworksLoadForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!dirtworksCrewSignedIn || dirtworksCrewLogKind !== "Log Load" || dirtworksSaveBusy || $("saveDirtworksLoad").disabled) return;
  let pending = dirtworksPendingLoad;
  if (!pending) {
    if (!event.target.reportValidity()) return;
    const pickup = new Date($("dirtworksLoadPickupTime").value);
    const dropoff = new Date($("dirtworksLoadDropoffTime").value);
    const material = $("dirtworksLoadMaterial").value;
    if (!material || Number.isNaN(pickup.getTime()) || Number.isNaN(dropoff.getTime()) || dropoff < pickup) {
      return dirtworksFormError("dirtworksLoadError", "Enter a material and a drop-off time on or after pickup.");
    }
    pending = {
      driver: $("dirtworksLoadDriver").value, truck: $("dirtworksLoadTruck").value,
      pickupLabel: $("dirtworksLoadPickup").selectedOptions[0].textContent,
      pickupDestinationLabel: $("dirtworksLoadPickupDestination").selectedOptions[0].textContent,
      dropoffLabel: $("dirtworksLoadDropoff").selectedOptions[0].textContent,
      dropoffDestinationLabel: $("dirtworksLoadDropoffDestination").selectedOptions[0].textContent,
      args: { p_pickup_id: $("dirtworksLoadPickup").value, p_pickup_at: pickup.toISOString(),
        p_dropoff_id: $("dirtworksLoadDropoff").value, p_dropoff_at: dropoff.toISOString(),
        p_material: material, p_request_id: makeId() }
    };
  }
  dirtworksPendingLoad = pending;
  dirtworksSaveBusy = true;
  $("dirtworksLoadFields").disabled = true;
  $("saveDirtworksLoad").disabled = true;
  $("dirtworksLoadError").classList.add("hidden");
  $("dirtworksLoadStatus").textContent = "Saving load...";
  try {
    const { data, error } = await dirtworksClient.rpc("dirtworks_add_load_log", pending.args);
    if (error || !data) throw error || new Error("The load was not confirmed.");
    dirtworksPendingLoad = null;
    $("dirtworksLoadForm").reset();
    await refreshDirtworksCrewLogs();
    showToast("Load saved.");
  } catch (error) {
    console.error("Could not confirm Dirtworks load save.", error);
    if (error.code === "22023") {
      dirtworksPendingLoad = null;
      await refreshDirtworksCrewLogs();
      dirtworksFormError("dirtworksLoadError", error.message || "Check the load details and try again.");
    } else {
      $("dirtworksLoadStatus").textContent = "Could not confirm the save. Retry this load to avoid a duplicate.";
      $("saveDirtworksLoad").disabled = false;
    }
  } finally {
    dirtworksSaveBusy = false;
  }
});

function dirtworksLoadHistoryTable(rows) {
  const place = (pid, name, address) => [pid, name, address].filter(Boolean).join(" · ");
  return `<div class="lawn-table-wrap"><table class="report-table dirtworks-load-history-table">
    <thead><tr><th scope="col">Driver</th><th scope="col">Truck</th><th scope="col">Pickup PID / destination</th><th scope="col">Pickup date / time</th><th scope="col">Drop-off PID / destination</th><th scope="col">Drop-off date / time</th><th scope="col">Material</th></tr></thead>
    <tbody>${rows.map(load => `<tr><td>${escapeHtml(load.driver_name || "Not recorded")}</td><td>${escapeHtml(load.truck_number || "Not assigned")}</td><td>${escapeHtml(place(load.pickup_pid, load.pickup_name, load.pickup_address))}</td><td>${escapeHtml(formatDisplayTimestamp(load.pickup_at))}</td><td>${escapeHtml(place(load.dropoff_pid, load.dropoff_name, load.dropoff_address))}</td><td>${escapeHtml(formatDisplayTimestamp(load.dropoff_at))}</td><td>${escapeHtml(load.material || "Not recorded")}</td></tr>`).join("")}</tbody></table></div>`;
}

function renderDirtworksLoadHistory() {
  const drivers = new Map();
  for (const load of dirtworksLoadHistoryRows) {
    if (!drivers.has(load.crew_id)) drivers.set(load.crew_id, { name: load.driver_name || "Unknown driver", pids: new Map() });
    const driver = drivers.get(load.crew_id);
    for (const pid of new Set([load.pickup_pid, load.dropoff_pid].filter(Boolean))) {
      if (!driver.pids.has(pid)) driver.pids.set(pid, []);
      driver.pids.get(pid).push(load);
    }
  }
  const groups = [...drivers.entries()].sort((a, b) => a[1].name.localeCompare(b[1].name, undefined, { sensitivity: "base" }) || a[0].localeCompare(b[0]));
  $("dirtworksLoadHistoryList").innerHTML = groups.length ? groups.map(([crewId, driver]) =>
    `<section class="dirtworks-history-driver"><h3>${escapeHtml(driver.name)}</h3>${[...driver.pids.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([pid, rows]) =>
      `<section class="dirtworks-history-pid"><div class="section-heading"><h4>PID ${escapeHtml(pid)}</h4><button type="button" class="button button-secondary" data-dirtworks-print-crew="${escapeHtml(crewId)}" data-dirtworks-print-pid="${escapeHtml(pid)}">Print / Save PID as PDF</button></div>${dirtworksLoadHistoryTable(rows)}</section>`
    ).join("")}</section>`
  ).join("") : '<div class="empty-state">No detailed loads for this pickup date.</div>';
}

async function refreshDirtworksLoadHistory() {
  const sequence = ++dirtworksLoadHistorySequence;
  const day = $("dirtworksLoadHistoryDate").value;
  const current = () => sequence === dirtworksLoadHistorySequence && dirtworksSignedIn &&
    !$("dirtworksLoadHistoryScreen").classList.contains("hidden") && $("dirtworksLoadHistoryDate").value === day;
  dirtworksLoadHistoryRows = [];
  dirtworksLoadHistoryDate = "";
  $("dirtworksLoadHistoryList").replaceChildren();
  $("dirtworksLoadPrint").replaceChildren();
  if (!dirtworksSignedIn) {
    $("dirtworksLoadHistoryStatus").textContent = "Sign in as a Dirtworks admin to view load history.";
    return;
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) {
    $("dirtworksLoadHistoryStatus").textContent = "Select a valid pickup date.";
    return;
  }
  const year = Number(match[1]), month = Number(match[2]) - 1, date = Number(match[3]);
  const start = new Date(year, month, date);
  const end = new Date(year, month, date + 1);
  if (start.getFullYear() !== year || start.getMonth() !== month || start.getDate() !== date) {
    $("dirtworksLoadHistoryStatus").textContent = "Select a valid pickup date.";
    return;
  }
  $("dirtworksLoadHistoryStatus").textContent = "Loading load history...";
  try {
    const admins = await fetchDirtworksRows("dirtworks_property_admins", "user_id", ["user_id"]);
    if (!current()) return;
    if (!admins.length) {
      $("dirtworksLoadHistoryStatus").textContent = "Only Dirtworks admins can view all crew load history.";
      return;
    }
    const rows = [];
    let total;
    do {
      const { data: page, error, count } = await dirtworksClient.from("dirtworks_crew_logs")
        .select("id,crew_id,driver_name,truck_number,pickup_pid,pickup_name,pickup_address,pickup_at,dropoff_pid,dropoff_name,dropoff_address,dropoff_at,material", { count: "exact" })
        .eq("kind", "Log Load").gte("pickup_at", start.toISOString()).lt("pickup_at", end.toISOString())
        .order("pickup_at").order("id").range(rows.length, rows.length + 499);
      if (error) throw error;
      if (!Array.isArray(page) || count == null || (!page.length && rows.length < count)) throw new Error("Could not load the complete history.");
      total = count;
      rows.push(...page);
    } while (rows.length < total);
    if (!current()) return;
    dirtworksLoadHistoryRows = rows;
    dirtworksLoadHistoryDate = day;
    $("dirtworksLoadHistoryStatus").textContent = `${rows.length} load${rows.length === 1 ? "" : "s"} picked up ${formatDisplayDate(day)}.`;
    renderDirtworksLoadHistory();
  } catch (error) {
    console.error("Could not load Dirtworks load history.", error);
    if (current()) $("dirtworksLoadHistoryStatus").textContent = "Could not load history. Check access and connection, then refresh.";
  }
}

$("backFromDirtworksLoadHistory").addEventListener("click", showDirtworksForeman);
$("refreshDirtworksLoadHistory").addEventListener("click", refreshDirtworksLoadHistory);
$("dirtworksLoadHistoryDate").addEventListener("change", refreshDirtworksLoadHistory);
$("dirtworksLoadHistoryList").addEventListener("click", async event => {
  const button = event.target.closest("[data-dirtworks-print-crew]");
  if (!button || !dirtworksSignedIn || !dirtworksLoadHistoryDate || $("dirtworksLoadHistoryDate").value !== dirtworksLoadHistoryDate) return;
  const sequence = dirtworksLoadHistorySequence;
  const crewId = button.dataset.dirtworksPrintCrew, pid = button.dataset.dirtworksPrintPid;
  try {
    const admins = await fetchDirtworksRows("dirtworks_property_admins", "user_id", ["user_id"]);
    if (sequence !== dirtworksLoadHistorySequence || !dirtworksSignedIn ||
      $("dirtworksLoadHistoryDate").value !== dirtworksLoadHistoryDate || $("dirtworksLoadHistoryScreen").classList.contains("hidden")) return;
    if (!admins.length) {
      dirtworksLoadHistoryRows = [];
      dirtworksLoadHistoryDate = "";
      $("dirtworksLoadHistoryList").replaceChildren();
      $("dirtworksLoadHistoryStatus").textContent = "Only Dirtworks admins can print crew load history.";
      return;
    }
    const rows = dirtworksLoadHistoryRows.filter(load => load.crew_id === crewId && (load.pickup_pid === pid || load.dropoff_pid === pid));
    if (!rows.length) return;
    $("dirtworksLoadPrint").innerHTML = `<h2>Dirtworks Load History</h2><p>Driver: ${escapeHtml(rows[0].driver_name || "Unknown driver")} · PID ${escapeHtml(pid)} · Pickup date ${escapeHtml(formatDisplayDate(dirtworksLoadHistoryDate))}</p>${dirtworksLoadHistoryTable(rows)}`;
    document.body.classList.add("printing-dirtworks-load-history");
    window.print();
  } catch (error) {
    document.body.classList.remove("printing-dirtworks-load-history");
    $("dirtworksLoadPrint").replaceChildren();
    console.error("Could not verify Dirtworks admin access for printing.", error);
    $("dirtworksLoadHistoryStatus").textContent = "Could not verify admin access. Check the connection and try again.";
  }
});
window.addEventListener("afterprint", () => {
  document.body.classList.remove("printing-dirtworks-load-history");
  $("dirtworksLoadPrint").replaceChildren();
});

document.querySelectorAll("[data-dirtworks-section]").forEach(button => {
  button.addEventListener("click", () => {
    if (!dirtworksSignedIn && !dirtworksPreviewMode) return;
    if (button.dataset.dirtworksSection === "Crew Management") {
      openDirtworksData("crew");
      return;
    }
    if (button.dataset.dirtworksSection === "Load History") {
      showScreen("dirtworksLoadHistoryScreen");
      $("dirtworksLoadHistoryDate").value = todayLocal();
      refreshDirtworksLoadHistory();
      return;
    }
    if (button.dataset.dirtworksSection === "Resources") {
      openDirtworksData("trucks");
      return;
    }
    if (button.dataset.dirtworksSection === "Equipment Management") {
      showDirtworksEquipment();
      return;
    }
    if (button.dataset.dirtworksSection === "Property Management") {
      openDirtworksProperties();
      return;
    }
    $("dirtworksForemanSectionTitle").textContent = button.dataset.dirtworksSection;
    $("dirtworksSectionStatus").textContent = dirtworksPreviewMode
      ? "Preview only: not signed in. This Dirtworks section is not set up yet."
      : "This Dirtworks section is not set up yet.";
    showScreen("dirtworksForemanSectionScreen");
  });
});
$("backToDirtworksForeman").addEventListener("click", showDirtworksForeman);
function showDirtworksEquipment() {
  if (!dirtworksSignedIn && !dirtworksPreviewMode) return;
  $("dirtworksItemForm").classList.add("hidden");
  $("dirtworksItemView").classList.add("hidden");
  showScreen("dirtworksEquipmentScreen");
  refreshDirtworksEquipment();
}
$("backFromDirtworksEquipment").addEventListener("click", () => {
  if (dirtworksSaveBusy) return showToast("Wait for the Dirtworks save to finish.");
  showDirtworksForeman();
});
$("backFromFiveStar").addEventListener("click", () => showScreen("companyScreen"));
$("fiveStarSignIn").addEventListener("click", () => showScreen("fiveStarLoginScreen"));
$("backToFiveStar").addEventListener("click", () => showScreen("fiveStarScreen"));
$("fiveStarOpenAdmin").addEventListener("click", () => {
  $("fiveStarAdminAuthForm").reset();
  $("fiveStarAdminAuthError").classList.add("hidden");
  showScreen("fiveStarAdminAuthScreen");
  $("fiveStarAdminEmail").focus();
});
$("fiveStarOpenCrewLogin").addEventListener("click", () => {
  $("fiveStarCrewAuthForm").reset();
  $("fiveStarCrewAuthError").classList.add("hidden");
  showScreen("fiveStarCrewAuthScreen");
  $("fiveStarCrewLoginUsername").focus();
});
$("backFromFiveStarCrewAuth").addEventListener("click", () => {
  $("fiveStarCrewLoginPin").value = "";
  showScreen("fiveStarLoginScreen");
});
$("backFromFiveStarAdminAuth").addEventListener("click", () => {
  $("fiveStarAdminPassword").value = "";
  showScreen("fiveStarLoginScreen");
});
async function signOutFiveStar() {
  if (!fiveStarClient) return true;
  const { error } = await fiveStarClient.auth.signOut({ scope: "local" });
  if (error) {
    console.error("Could not sign out of Five Star.", error);
    showToast("Could not sign out of Five Star. Check your connection and try again.");
    return false;
  }
  fiveStarSignedIn = false;
  stopFiveStarAlerts();
  lawnPropertyCommentsSequence++;
  lawnPropertyCommentsLoaded = false;
  lawnPendingPropertyComment = null;
  fiveStarInboxSequence++;
  $("fiveStarInboxList").innerHTML = "";
  $("fiveStarInboxDetail").innerHTML = "";
  fiveStarInboxEntries = [];
  fiveStarWorkerSignedIn = false;
  fiveStarPendingLoad = null;
  fiveStarWorkerSections = [];
  fiveStarTodoSequence++;
  $("fiveStarTodoList").innerHTML = "";
  fiveStarFinancialRows = [];
  fiveStarFinancialLoaded = false;
  $("fiveStarFinancialReport").innerHTML = "";
  clearFiveStarLoadHistory();
  lawnProperties = [];
  lawnWork = [];
  lawnInvoices = [];
  lawnInvoicesLoaded = false;
  lawnWorkComments = [];
  lawnCrewChoices = [];
  lawnSelectedPropertyId = "";
  lawnEditingPropertyId = "";
  lawnEditingWorkId = "";
  lawnLoaded = false;
  fiveStarCrew = [];
  fiveStarCrewEditingId = "";
  fiveStarCrewLoaded = false;
  $("fiveStarCrewList").innerHTML = "";
  $("fiveStarCrewForm").reset();
  $("lawnPropertyList").innerHTML = "";
  $("lawnPropertyForm").reset();
  $("lawnWorkForm").reset();
  return true;
}
$("fiveStarAdminAuthForm").addEventListener("submit", async event => {
  event.preventDefault();
  const errorDisplay = $("fiveStarAdminAuthError");
  const submit = $("fiveStarAdminSubmit");
  const epoch = fiveStarAuthEpoch;
  let hasSession = false;
  errorDisplay.classList.add("hidden");
  if (!fiveStarClient) {
    errorDisplay.textContent = "Supabase is not configured. Set it up before signing in.";
    errorDisplay.classList.remove("hidden");
    return;
  }
  submit.disabled = true;
  try {
    const { data: result, error: loginError } = await fiveStarClient.auth.signInWithPassword({
      email: $("fiveStarAdminEmail").value.trim(),
      password: $("fiveStarAdminPassword").value
    });
    if (loginError) throw new Error("Sign-in failed. Check your email, password, and connection.");
    if (!result.user) throw new Error("Sign-in did not return an account. Please try again.");
    hasSession = true;
    if (epoch !== fiveStarAuthEpoch) return;
    const { data: admin, error: accessError } = await fiveStarClient.from("five_star_admins")
      .select("user_id").eq("user_id", result.user.id).maybeSingle();
    if (accessError) {
      console.error("Could not verify Five Star Admin access.", accessError);
      throw new Error("Could not verify Admin access. Check the Five Star database setup and connection.");
    }
    if (!admin) throw new Error("This account does not have Five Star Admin access.");
    if (epoch !== fiveStarAuthEpoch) return;
    fiveStarSignedIn = true;
    showFiveStarMenu();
  } catch (error) {
    if (epoch === fiveStarAuthEpoch) {
      errorDisplay.textContent = error.message || "Five Star sign-in failed. Please try again.";
      errorDisplay.classList.remove("hidden");
    }
  } finally {
    $("fiveStarAdminPassword").value = "";
    if (hasSession && !fiveStarSignedIn) {
      try {
        await signOutFiveStar();
      } catch (error) {
        console.error("Could not clear the Five Star session.", error);
        showToast("Could not sign out of Five Star. Check your connection.");
      }
    }
    submit.disabled = false;
  }
});
$("fiveStarCrewAuthForm").addEventListener("submit", async event => {
  event.preventDefault();
  const submit = $("fiveStarCrewAuthSubmit");
  const errorDisplay = $("fiveStarCrewAuthError");
  const epoch = fiveStarWorkerAuthEpoch;
  let hasSession = false;
  errorDisplay.classList.add("hidden");
  submit.disabled = true;
  try {
    const result = await callFiveStarCrewAuth({
      action: "sign-in", username: $("fiveStarCrewLoginUsername").value.trim(),
      pin: $("fiveStarCrewLoginPin").value
    });
    if (!result?.session?.access_token || !result?.session?.refresh_token) throw new Error("Crew sign-in returned an incomplete session.");
    if (epoch !== fiveStarWorkerAuthEpoch) return;
    const { data: login, error } = await fiveStarClient.auth.setSession(result.session);
    if (error || !login.user) throw error || new Error("Crew sign-in did not return an account.");
    hasSession = true;
    if (epoch !== fiveStarWorkerAuthEpoch) return;
    const { data: sections, error: sectionsError } = await fiveStarClient.rpc("five_star_my_sections");
    if (sectionsError || !Array.isArray(sections)) throw new Error("Could not load crew section permissions. Check the Five Star setup.");
    if (epoch !== fiveStarWorkerAuthEpoch) return;
    const { data: manager, error: managerError } = await fiveStarClient.from("five_star_admins")
      .select("user_id").eq("user_id", login.user.id).maybeSingle();
    if (managerError) throw new Error("Could not verify Five Star foreman permissions.");
    if (epoch !== fiveStarWorkerAuthEpoch) return;
    fiveStarWorkerSections = sections;
    fiveStarWorkerSignedIn = true;
    fiveStarSignedIn = Boolean(manager);
    showFiveStarMenu();
  } catch (error) {
    console.error("Five Star crew sign-in failed.", error);
    if (epoch === fiveStarWorkerAuthEpoch) {
      errorDisplay.textContent = error.message || "Crew sign-in failed. Please try again.";
      errorDisplay.classList.remove("hidden");
    }
  } finally {
    $("fiveStarCrewLoginPin").value = "";
    if (hasSession && !fiveStarWorkerSignedIn && !fiveStarSignedIn) {
      try {
        await signOutFiveStar();
      } catch (error) {
        console.error("Could not clear the Five Star crew session.", error);
        showToast("Could not sign out of Five Star. Check your connection.");
      }
    }
    submit.disabled = false;
  }
});
$("fiveStarAdminSignOut").addEventListener("click", async () => {
  try {
    if (await signOutFiveStar()) showScreen(bbbOwnerSignedIn ? "bbbOwnerScreen" : "fiveStarScreen");
  } catch (error) {
    console.error("Could not sign out of Five Star.", error);
    showToast("Could not sign out of Five Star. Check your connection and try again.");
  }
});

function openFiveStarInvoice() {
  fiveStarInvoiceEpoch++;
  fiveStarInvoicePending = null;
  fiveStarInvoiceClient = fiveStarConfigured
    ? window.supabase.createClient(fiveStarConfig.url, fiveStarConfig.anonKey, {
      auth: { storageKey: "five-star-invoice-auth", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    })
    : null;
  $("fiveStarInvoiceSearchForm").reset();
  $("fiveStarInvoiceVerifyForm").reset();
  $("fiveStarInvoiceVerifyForm").classList.add("hidden");
  $("fiveStarInvoiceStatus").textContent = "";
  $("fiveStarInvoiceResult").innerHTML = "";
  showScreen("fiveStarInvoiceScreen");
  $("fiveStarInvoiceNumber").focus();
}

$("backFromFiveStarInvoice").addEventListener("click", () => {
  fiveStarInvoicePending = null;
  showScreen("fiveStarScreen");
});
["fiveStarInvoiceNumber", "fiveStarInvoiceEmail"].forEach(id => {
  $(id).addEventListener("input", () => {
    fiveStarInvoiceEpoch++;
    fiveStarInvoicePending = null;
    $("fiveStarInvoiceVerifyForm").classList.add("hidden");
    $("fiveStarInvoiceResult").innerHTML = "";
    $("fiveStarInvoiceStatus").textContent = "";
  });
});
$("fiveStarInvoiceSearchForm").addEventListener("submit", async event => {
  event.preventDefault();
  const number = $("fiveStarInvoiceNumber").value;
  const email = $("fiveStarInvoiceEmail").value.trim();
  if (!event.currentTarget.reportValidity()) return;
  if (number === "0000") {
    $("fiveStarInvoiceStatus").textContent = "Enter an invoice number from 0001 to 9999.";
    return;
  }
  if (!fiveStarInvoiceClient) {
    $("fiveStarInvoiceStatus").textContent = "Invoice lookup is unavailable. Please contact Five Star.";
    return;
  }
  const epoch = ++fiveStarInvoiceEpoch;
  const client = fiveStarInvoiceClient;
  fiveStarInvoicePending = null;
  $("fiveStarInvoiceVerifyForm").classList.add("hidden");
  $("fiveStarInvoiceResult").innerHTML = "";
  $("fiveStarInvoiceStatus").textContent = "Sending verification code...";
  $("fiveStarInvoiceSendCode").disabled = true;
  try {
    const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    if (error) throw error;
    if (epoch !== fiveStarInvoiceEpoch) return;
    fiveStarInvoicePending = { number, email };
    $("fiveStarInvoiceCode").value = "";
    $("fiveStarInvoiceVerifyForm").classList.remove("hidden");
    $("fiveStarInvoiceStatus").textContent = "Check your email for the verification code.";
    $("fiveStarInvoiceCode").focus();
  } catch (error) {
    console.error("Could not send invoice verification code.", error);
    if (epoch === fiveStarInvoiceEpoch) $("fiveStarInvoiceStatus").textContent = "Could not send a verification code. Please check the email and try again later.";
  } finally {
    $("fiveStarInvoiceSendCode").disabled = false;
  }
});
$("fiveStarInvoiceVerifyForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!event.currentTarget.reportValidity()) return;
  const pending = fiveStarInvoicePending;
  if (!pending || pending.number !== $("fiveStarInvoiceNumber").value || pending.email !== $("fiveStarInvoiceEmail").value.trim()) {
    $("fiveStarInvoiceStatus").textContent = "Invoice details changed. Send a new verification code.";
    return;
  }
  const client = fiveStarInvoiceClient;
  const epoch = fiveStarInvoiceEpoch;
  let hasSession = false;
  $("fiveStarInvoiceVerify").disabled = true;
  $("fiveStarInvoiceStatus").textContent = "Checking invoice...";
  try {
    const { data: auth, error: verifyError } = await client.auth.verifyOtp({
      email: pending.email, token: $("fiveStarInvoiceCode").value.trim(), type: "email"
    });
    if (verifyError || !auth?.session) throw verifyError || new Error("No verified session was returned.");
    hasSession = true;
    if (epoch !== fiveStarInvoiceEpoch) return;
    fiveStarInvoicePending = null;
    $("fiveStarInvoiceVerifyForm").classList.add("hidden");
    const { data: invoice, error } = await client.rpc("five_star_find_invoice", { p_invoice_number: Number(pending.number) });
    if (error) throw error;
    if (epoch !== fiveStarInvoiceEpoch) return;
    if (!invoice) {
      $("fiveStarInvoiceStatus").textContent = "No invoice was found for that number and verified email. Contact Five Star if you need help.";
      return;
    }
    if (Number(invoice.invoice_number) !== Number(pending.number) ||
        (invoice.amount_due != null && (!Number.isFinite(Number(invoice.amount_due)) || Number(invoice.amount_due) < 0))) {
      throw new Error("Invalid invoice data.");
    }
    const amount = invoice.amount_due == null ? "Not set" : Number(invoice.amount_due).toLocaleString("en-US", { style: "currency", currency: "USD" });
    const status = invoice.payment_status === "paid" ? "Paid" : invoice.payment_status === "unpaid" ? "Unpaid" : "Not set";
    $("fiveStarInvoiceResult").innerHTML = `<section class="panel">
      <h3>Invoice ${escapeHtml(pending.number)}</h3>
      <p><strong>Customer:</strong> ${escapeHtml(invoice.customer_name)}</p>
      <p><strong>Work:</strong> ${escapeHtml(invoice.description)}</p>
      <p><strong>Scheduled:</strong> ${escapeHtml(formatDisplayDate(invoice.scheduled_date))}</p>
      <p><strong>Amount:</strong> ${escapeHtml(amount)}</p>
      <p><strong>Recorded status:</strong> ${escapeHtml(status)}</p>
      <p class="helper">Online payment is not available yet. Contact Five Star for payment arrangements.</p>
    </section>`;
    $("fiveStarInvoiceStatus").textContent = "Invoice found.";
  } catch (error) {
    console.error("Could not verify or find invoice.", error);
    if (epoch === fiveStarInvoiceEpoch) $("fiveStarInvoiceStatus").textContent = hasSession
      ? "Could not load the invoice. Send a new code and try again, or contact Five Star."
      : "Verification failed. Check the code or send a new one.";
  } finally {
    if (epoch === fiveStarInvoiceEpoch) $("fiveStarInvoiceCode").value = "";
    if (hasSession) {
      try {
        const { error } = await client.auth.signOut({ scope: "local" });
        if (error) throw error;
      } catch (error) {
        console.error("Could not clear the invoice verification session.", error);
      }
    }
    $("fiveStarInvoiceVerify").disabled = false;
  }
});
document.querySelectorAll("[data-five-star-action]").forEach(button => {
  button.addEventListener("click", () => {
    if (button.dataset.fiveStarAction === "Pay Invoice") {
      openFiveStarInvoice();
      return;
    }
    if (button.dataset.fiveStarAction === "Message Mark" || button.dataset.fiveStarAction === "Get Quote") {
      openFiveStarContact(button.dataset.fiveStarAction === "Get Quote" ? "quote" : "message");
      return;
    }
    if (button.dataset.fiveStarAction === "Services We Offer") {
      const expanded = !$("fiveStarServices").classList.toggle("hidden");
      button.setAttribute("aria-expanded", String(expanded));
      return;
    }
    $("fiveStarActionStatus").textContent = `${button.dataset.fiveStarAction} is not set up yet.`;
  });
});
$("backFromFiveStarContact").addEventListener("click", () => {
  fiveStarContactSequence++;
  clearFiveStarQuotePhotos();
  showScreen("fiveStarScreen");
});
$("fiveStarContactMessage").addEventListener("input", updateFiveStarContactWordCount);
$("fiveStarPhotoPicker").addEventListener("change", event => addFiveStarQuotePhotos(event.target));
$("fiveStarPhotoCamera").addEventListener("change", event => addFiveStarQuotePhotos(event.target));
$("fiveStarContactForm").addEventListener("submit", async event => {
  event.preventDefault();
  updateFiveStarContactWordCount();
  if (!event.currentTarget.reportValidity()) return;
  const fields = ["fiveStarContactName", "fiveStarContactPhone", "fiveStarContactEmail", "fiveStarContactMessage"];
  if (fiveStarContactType === "quote") fields.push("fiveStarContactAddress");
  if (fields.some(id => !$(id).value.trim())) {
    $("fiveStarContactStatus").textContent = "Please complete all fields.";
    return;
  }
  if (!fiveStarClient) {
    $("fiveStarContactStatus").textContent = "Messages are not available right now. Please try again later.";
    return;
  }
  const type = fiveStarContactType;
  const sequence = fiveStarContactSequence;
  const photoFiles = type === "quote" ? fiveStarQuotePhotos.map(photo => photo.file) : [];
  const request = {
    kind: type,
    name: $("fiveStarContactName").value.trim(),
    phone: $("fiveStarContactPhone").value.trim(),
    email: $("fiveStarContactEmail").value.trim(),
    address: type === "quote" ? $("fiveStarContactAddress").value.trim() : "",
    body: $("fiveStarContactMessage").value.trim()
  };
  if (window.FiveStarProtectedContact) {
    await window.FiveStarProtectedContact.submit(request, photoFiles, sequence);
    return;
  }
  const submit = $("fiveStarContactSubmit");
  submit.disabled = true;
  $("fiveStarContactStatus").textContent = "Sending...";
  try {
    const photos = await Promise.all(photoFiles.map(readFiveStarQuotePhoto));
    if (fiveStarContactSequence !== sequence || $("fiveStarContactScreen").classList.contains("hidden")) return;
    const { error } = await fiveStarClient.from("five_star_customer_requests").insert({ ...request, photos });
    if (error) throw error;
    if (fiveStarContactSequence === sequence && !$("fiveStarContactScreen").classList.contains("hidden")) {
      event.target.reset();
      clearFiveStarQuotePhotos();
      updateFiveStarContactWordCount();
      $("fiveStarContactStatus").textContent = type === "quote" ? "Your quote request was sent." : "Your message was sent to Mark.";
    }
  } catch (error) {
    console.error("Could not send Five Star customer request.", error);
    if (fiveStarContactSequence === sequence && !$("fiveStarContactScreen").classList.contains("hidden")) {
      $("fiveStarContactStatus").textContent = "Could not send your request. Please check your connection and try again.";
    }
  } finally {
    submit.disabled = false;
  }
});
$("backFromFiveStarForeman").addEventListener("click", showFiveStarMenu);
$("backFromFiveStarInvoiceList").addEventListener("click", showFiveStarForeman);
$("refreshFiveStarInvoiceList").addEventListener("click", refreshFiveStarInvoiceList);
$("backFromFiveStarInbox").addEventListener("click", () => {
  fiveStarInboxSequence++;
  fiveStarInboxEntries = [];
  $("fiveStarInboxList").innerHTML = "";
  $("fiveStarInboxDetail").innerHTML = "";
  if (fiveStarInboxReturnToForeman) showFiveStarForeman();
  else showFiveStarMenu();
});
$("refreshFiveStarInbox").addEventListener("click", refreshFiveStarInbox);
$("fiveStarInboxArchiveToggle").addEventListener("click", () => {
  if (!fiveStarInboxArchiveEnabled || fiveStarInboxArchiveBusy) return;
  fiveStarInboxArchivedView = !fiveStarInboxArchivedView;
  refreshFiveStarInbox();
});
$("fiveStarInboxList").addEventListener("change", async event => {
  const checkbox = event.target.closest("[data-five-star-read]");
  if (!checkbox || !fiveStarSignedIn || !fiveStarClient) return;
  const entry = fiveStarInboxEntries.find(item => item.id === checkbox.dataset.fiveStarRead);
  if (!entry) return;
  const previous = entry.is_read;
  const desired = checkbox.checked;
  const sequence = fiveStarInboxSequence;
  checkbox.disabled = true;
  try {
    const { data: saved, error } = await fiveStarClient.from("five_star_customer_requests")
      .update({ is_read: desired }).eq("id", entry.id).select("id,is_read").maybeSingle();
    if (error || !saved) throw error || new Error("Read status was not returned.");
    if (fiveStarSignedIn) refreshFiveStarAlerts();
    if (fiveStarSignedIn && sequence === fiveStarInboxSequence) {
      entry.is_read = saved.is_read;
      checkbox.checked = saved.is_read;
    }
  } catch (error) {
    console.error("Could not save request read status.", error);
    if (fiveStarSignedIn && sequence === fiveStarInboxSequence) {
      checkbox.checked = previous;
      $("fiveStarInboxStatus").textContent = "Could not save read status. Check the connection and database setup, then try again.";
    }
  } finally {
    checkbox.disabled = false;
  }
});
$("fiveStarInboxList").addEventListener("click", async event => {
  if (!fiveStarSignedIn || fiveStarInboxArchiveBusy) return;
  const archive = event.target.closest("[data-five-star-archive-request]");
  if (archive) {
    const entry = fiveStarInboxEntries.find(item => item.id === archive.dataset.fiveStarArchiveRequest);
    if (!fiveStarInboxArchiveEnabled || !entry) return;
    const archived = !fiveStarInboxArchivedView;
    if (!window.confirm(`${archived ? "Archive" : "Restore"} this ${fiveStarInboxType === "quote" ? "quote request" : "message"}?`)) return;
    fiveStarInboxArchiveBusy = true;
    archive.disabled = true;
    try {
      const { error } = await fiveStarClient.rpc("five_star_set_request_archived", { p_id: entry.id, p_archived: archived });
      if (error) throw error;
      await refreshFiveStarInbox();
      refreshFiveStarAlerts();
      showToast(archived ? "Request archived." : "Request restored.");
    } catch (error) {
      console.error("Could not change Five Star request archive status.", error);
      showToast("Could not confirm the archive change. Refresh the inbox before retrying.");
      archive.disabled = false;
    } finally {
      fiveStarInboxArchiveBusy = false;
    }
    return;
  }
  const view = event.target.closest("[data-five-star-view-request]");
  const create = event.target.closest("[data-five-star-create-customer]");
  const id = view?.dataset.fiveStarViewRequest || create?.dataset.fiveStarCreateCustomer;
  if (!id) return;
  const entry = fiveStarInboxEntries.find(item => item.id === id);
  if (!entry) {
    showToast("That request is no longer available. Refresh the list.");
    return;
  }
  if (view) {
    showFiveStarInboxDetail(entry);
    return;
  }
  openFiveStarLawnCare();
  openLawnPropertyForm();
  $("lawnOwner").value = entry.name;
  $("lawnPhone").value = entry.phone;
  $("lawnEmail").value = entry.email;
  $("lawnAddress").value = entry.address || "";
});
document.querySelectorAll("[data-five-star-admin-action]").forEach(button => {
  button.addEventListener("click", () => {
    if (!fiveStarCanAccess(button.dataset.fiveStarAdminAction)) {
      showToast("This section is not assigned to your account.");
      return;
    }
    if (button.dataset.fiveStarAdminAction === "Crew") {
      openFiveStarCrew();
      return;
    }
    if (button.dataset.fiveStarAdminAction === "Lawn-Care") {
      openFiveStarLawnCare(button.id === "fiveStarForemanProperties");
      return;
    }
    if (button.dataset.fiveStarAdminAction === "Load Log") {
      openFiveStarLoadLog();
      return;
    }
    if (button.dataset.fiveStarAdminAction === "Load History") {
      showScreen("fiveStarLoadHistoryScreen");
      $("fiveStarLoadHistoryDate").value = todayLocal();
      refreshFiveStarLoadHistory();
      return;
    }
    if (button.dataset.fiveStarAdminAction === "Add Load") {
      openFiveStarAddLoad();
      return;
    }
    if (button.dataset.fiveStarAdminAction === "Today's Loads") {
      showScreen("fiveStarTodayLoadsScreen");
      refreshFiveStarTodayLoads();
      return;
    }
    if (button.dataset.fiveStarAdminAction === "Financials") {
      openFiveStarFinancials();
      return;
    }
    if (button.dataset.fiveStarAdminAction === "Foreman") {
      showFiveStarForeman();
      return;
    }
    if (button.dataset.fiveStarAdminAction === "Resources") {
      $("fiveStarResourceForm").classList.add("hidden");
      showScreen("fiveStarResourcesScreen");
      refreshFiveStarResources();
      return;
    }
    if (button.dataset.fiveStarAdminAction === "Invoices") {
      openFiveStarInvoiceList();
      return;
    }
    if (button.dataset.fiveStarAdminAction === "Messages" || button.dataset.fiveStarAdminAction === "Quotes") {
      openFiveStarInbox(button.dataset.fiveStarAdminAction === "Quotes" ? "quote" : "message");
      return;
    }
    const status = $("fiveStarForemanScreen").classList.contains("hidden") ? "fiveStarAdminMenuStatus" : "fiveStarForemanMenuStatus";
    $(status).textContent = `${button.dataset.fiveStarAdminAction} is not set up yet.`;
  });
});
$("backFromFiveStarFinancials").addEventListener("click", () => fiveStarSignedIn ? showFiveStarForeman() : showFiveStarMenu());
$("backFromFiveStarLoad").addEventListener("click", showFiveStarMenu);
$("backFromFiveStarResources").addEventListener("click", showFiveStarForeman);
$("refreshFiveStarResources").addEventListener("click", () => {
  if ($("saveFiveStarResource").disabled || !$("fiveStarResourceForm").classList.contains("hidden")) {
    showToast("Finish or cancel the open resource form first.");
    return;
  }
  refreshFiveStarResources();
});
$("addFiveStarTruck").addEventListener("click", () => openFiveStarResourceForm("truck"));
$("addFiveStarEquipment").addEventListener("click", () => openFiveStarResourceForm("equipment"));
$("addFiveStarMaterial").addEventListener("click", () => openFiveStarResourceForm("material"));
for (const listId of ["fiveStarTruckList", "fiveStarEquipmentList", "fiveStarMaterialList"]) {
  $(listId).addEventListener("click", event => {
    const button = event.target.closest("[data-five-star-fleet-id]");
    if (button && fiveStarSignedIn) openFiveStarResourceForm(button.dataset.fiveStarFleetKind, button.dataset.fiveStarFleetId, button.dataset.fiveStarFleetAction === "view");
  });
}
$("cancelFiveStarResource").addEventListener("click", () => $("fiveStarResourceForm").classList.add("hidden"));
$("fiveStarResourceForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!fiveStarSignedIn || !fiveStarClient || !fiveStarResourceEditing || fiveStarResourceEditing.view || $("saveFiveStarResource").disabled) return;
  const { kind, id } = fiveStarResourceEditing;
  const name = $("fiveStarResourceName").value.trim();
  const number = $("fiveStarResourceNumber").value.trim();
  if (!name || (kind === "truck" && !number)) {
    showFiveStarFormError("fiveStarResourceFormError", "Enter the required details.");
    return;
  }
  const table = kind === "truck" ? "five_star_trucks" : kind === "equipment" ? "five_star_equipment" : "five_star_load_resources";
  const values = kind === "truck" ? { truck_number: name, dot_number: number } : kind === "equipment" ? { name, equipment_number: number } : { name };
  const sequence = fiveStarResourcesSequence;
  $("saveFiveStarResource").disabled = true;
  $("cancelFiveStarResource").disabled = true;
  try {
    const key = kind === "material" ? "name" : "id";
    const query = id ? fiveStarClient.from(table).update(values).eq(key, id) : fiveStarClient.from(table).insert(values);
    const { data: saved, error } = await query.select(key).single();
    if (error || !saved) throw error || new Error("Resource save was not confirmed.");
    if (sequence !== fiveStarResourcesSequence || !fiveStarSignedIn || $("fiveStarResourcesScreen").classList.contains("hidden")) return;
    $("fiveStarResourceForm").classList.add("hidden");
    await refreshFiveStarResources();
    if (fiveStarSignedIn && !$("fiveStarResourcesScreen").classList.contains("hidden")) showToast("Resource saved.");
  } catch (error) {
    console.error("Could not save Five Star resource.", error);
    if (sequence !== fiveStarResourcesSequence || !fiveStarSignedIn || $("fiveStarResourcesScreen").classList.contains("hidden")) return;
    showFiveStarFormError("fiveStarResourceFormError", error.code === "23505"
      ? kind === "material" ? "That material already exists." : "That truck number already exists."
      : "Could not confirm the save. Refresh the list before trying again.");
  } finally {
    $("saveFiveStarResource").disabled = false;
    $("cancelFiveStarResource").disabled = false;
  }
});
$("refreshFiveStarLoads").addEventListener("click", refreshFiveStarLoads);
$("backFromFiveStarAddLoad").addEventListener("click", showFiveStarMenu);
$("refreshFiveStarLoadProperties").addEventListener("click", refreshFiveStarLoadProperties);
$("fiveStarLoadTruck").addEventListener("change", updateFiveStarLoadTruck);
$("fiveStarStampPickup").addEventListener("click", () => { $("fiveStarPickupTime").value = `${todayLocal()}T${currentTime()}`; });
$("fiveStarStampDropoff").addEventListener("click", () => { $("fiveStarDropoffTime").value = `${todayLocal()}T${currentTime()}`; });
$("fiveStarAddLoadForm").addEventListener("submit", async event => {
  event.preventDefault();
  if ($("saveFiveStarLoad").disabled || !fiveStarCanAccess("Add Load") || !fiveStarClient) return;
  if (!fiveStarPendingLoad && !event.target.reportValidity()) return;
  let pending = fiveStarPendingLoad;
  if (!pending) {
    const values = {
      pickup: $("fiveStarLoadPickup").value, pickupTime: $("fiveStarPickupTime").value,
      dropoff: $("fiveStarLoadProperty").value, dropoffTime: $("fiveStarDropoffTime").value,
      pickupLabel: $("fiveStarLoadPickup").selectedOptions[0].textContent,
      dropoffLabel: $("fiveStarLoadProperty").selectedOptions[0].textContent,
      resource: $("fiveStarLoadResource").value, truck: $("fiveStarLoadTruck").value,
      truckNumber: fiveStarLoadTrucks.find(item => item.id === $("fiveStarLoadTruck").value)?.truck_number,
      dotNumber: $("fiveStarLoadDot").value
    };
    const pickupTime = new Date(values.pickupTime);
    const dropoffTime = new Date(values.dropoffTime);
    if (Number.isNaN(pickupTime.getTime()) || Number.isNaN(dropoffTime.getTime()) || dropoffTime < pickupTime) {
      $("fiveStarLoadPropertyStatus").textContent = "Drop-off time must be on or after pickup time.";
      return;
    }
    pending = {
      values,
      args: { p_pickup_id: values.pickup, p_pickup_at: pickupTime.toISOString(),
        p_dropoff_id: values.dropoff, p_dropoff_at: dropoffTime.toISOString(),
        p_resource: values.resource, p_request_id: makeId(), p_truck_id: values.truck,
        p_truck_number: values.truckNumber, p_dot_number: values.dotNumber }
    };
  }
  fiveStarPendingLoad = pending;
  $("fiveStarLoadFields").disabled = true;
  $("fiveStarLoadTruck").disabled = true;
  $("saveFiveStarLoad").disabled = true;
  $("refreshFiveStarLoadProperties").disabled = true;
  $("fiveStarLoadPropertyStatus").textContent = "Saving load...";
  try {
    const { data, error } = await fiveStarClient.rpc("five_star_add_truck_load", pending.args);
    if (error || !data) throw error || new Error("The load was not confirmed.");
    if (fiveStarPendingLoad !== pending) return;
    fiveStarPendingLoad = null;
    $("fiveStarLoadProperty").value = "";
    $("fiveStarLoadPickup").value = "";
    $("fiveStarPickupTime").value = "";
    $("fiveStarDropoffTime").value = "";
    $("fiveStarLoadResource").value = "";
    $("fiveStarLoadTruck").value = "";
    $("fiveStarLoadDot").value = "";
    if (!$("fiveStarAddLoadScreen").classList.contains("hidden")) {
      refreshFiveStarLoadProperties();
    }
    showToast("Load saved.");
  } catch (error) {
    console.error("Could not confirm Five Star load save.", error);
    if (fiveStarPendingLoad !== pending) return;
    if (error.code === "P0001" && [
      "Truck details changed. Refresh and select the truck again.",
      "Pickup and drop-off must be Haul properties. Refresh destinations.",
      "Select an available Five Star resource"
    ].includes(error.message)) {
      fiveStarPendingLoad = null;
      if (!$("fiveStarAddLoadScreen").classList.contains("hidden")) refreshFiveStarLoadProperties();
      showToast(error.message);
      return;
    }
    const message = error.code === "P0002" && error.message === "Load unavailable. Ask a manager before retrying."
      ? "This load is unavailable. Ask a manager to check it before retrying or starting another load."
      : ["PGRST202", "42883", "42P01"].includes(error.code)
      ? "Load saving needs database setup. Run supabase\\five_star_fleet.sql in the Five Star project, then retry."
      : "Could not confirm the save. Retry this load, or check the Load Log before starting another load.";
    if (!$("fiveStarAddLoadScreen").classList.contains("hidden")) {
      $("fiveStarLoadPropertyStatus").textContent = message;
      $("saveFiveStarLoad").disabled = !$("fiveStarLoadProperty").value;
    } else {
      showToast(message);
    }
  } finally {
    $("refreshFiveStarLoadProperties").disabled = false;
  }
});
$("refreshFiveStarFinancials").addEventListener("click", refreshFiveStarFinancials);
$("financialDateFrom").addEventListener("change", renderFiveStarFinancials);
$("financialDateTo").addEventListener("change", renderFiveStarFinancials);
$("printFiveStarFinancials").addEventListener("click", () => {
  if (!fiveStarFinancialLoaded || !fiveStarCanAccess("Financials")) return;
  renderFiveStarFinancials();
  if ($("printFiveStarFinancials").disabled) return;
  document.body.classList.add("printing-five-star-financials");
  window.print();
});
window.addEventListener("afterprint", () => document.body.classList.remove("printing-five-star-financials"));
$("backFromFiveStarCrew").addEventListener("click", () => {
  if ($("saveFiveStarCrew").disabled) {
    showToast("Wait for the current save to finish.");
    return;
  }
  if (!$("fiveStarCrewForm").classList.contains("hidden") &&
      !window.confirm("Discard the open crew profile and return to Admin?")) return;
  showFiveStarMenu();
});
$("refreshFiveStarCrew").addEventListener("click", refreshFiveStarCrew);
$("addFiveStarCrew").addEventListener("click", () => openFiveStarCrewForm());
$("cancelFiveStarCrew").addEventListener("click", () => {
  $("fiveStarCrewForm").classList.add("hidden");
  fiveStarCrewEditingId = "";
});
$("fiveStarCrewList").addEventListener("click", event => {
  const edit = event.target.closest("[data-five-star-crew-edit]");
  if (!edit) return;
  if (!fiveStarCrewLoaded) {
    showToast("Refresh crew profiles before continuing.");
    return;
  }
  const member = fiveStarCrew.find(item => item.id === edit.dataset.fiveStarCrewEdit);
  if (!member) {
    showToast("That crew profile is no longer available. Refresh the list.");
    return;
  }
  openFiveStarCrewForm(member);
});
$("fiveStarCrewForm").addEventListener("submit", async event => {
  event.preventDefault();
  if ($("saveFiveStarCrew").disabled) return;
  if (!fiveStarCrewLoaded || !fiveStarCanAccess("Crew") || !fiveStarClient) {
    showFiveStarFormError("fiveStarCrewFormError", "Crew profiles must load successfully before you can save. Check the message above, then select Refresh.");
    return;
  }
  if (!event.target.reportValidity()) return;
  const values = {
    last_name: $("fiveStarCrewLastName").value.trim(),
    first_name: $("fiveStarCrewFirstName").value.trim(),
    phone: $("fiveStarCrewPhone").value.trim(),
    email: $("fiveStarCrewEmail").value.trim(),
    address: $("fiveStarCrewAddress").value.trim(),
    truck_number: $("fiveStarCrewTruck").value.trim(),
    dot_number: $("fiveStarCrewDot").value.trim(),
    position: $("fiveStarCrewPosition").value
  };
  if (fiveStarSignedIn) {
    values.admin_privileges_requested = $("fiveStarCrewAdminRequested").checked;
    values.allowed_sections = [...document.querySelectorAll("[data-five-star-section]:checked")]
      .map(input => input.dataset.fiveStarSection);
  }
  if (!values.last_name || !values.first_name || !["Owner", "Foreman", "Lawn Care", "SOD", "Truck Driver"].includes(values.position)) {
    showFiveStarFormError("fiveStarCrewFormError", "Enter a first and last name and select a position.");
    return;
  }
  const editingId = fiveStarCrewEditingId;
  const member = editingId ? fiveStarCrew.find(item => item.id === editingId) : null;
  if (editingId && !member) {
    showFiveStarFormError("fiveStarCrewFormError", "This crew profile is no longer available. Refresh the list.");
    return;
  }
  const username = fiveStarSignedIn ? $("fiveStarCrewUsername").value.trim().toLowerCase() : "";
  const pin = fiveStarSignedIn ? $("fiveStarCrewPin").value : "";
  if (fiveStarSignedIn && ((pin && !username) || (member?.login_username && !username))) {
    showFiveStarFormError("fiveStarCrewFormError", "Enter a username for the crew login.");
    return;
  }
  if (username && !member?.login_username && !pin) {
    showFiveStarFormError("fiveStarCrewFormError", "Enter a four-digit PIN for the new crew login.");
    return;
  }
  const updateLogin = Boolean(username && (pin || username !== member?.login_username));
  if (editingId) values.comment = $("fiveStarCrewComment").value.trim();
  const epoch = fiveStarCrewViewEpoch;
  let savedProfileId = "";
  $("saveFiveStarCrew").disabled = true;
  $("cancelFiveStarCrew").disabled = true;
  $("fiveStarCrewFormError").classList.add("hidden");
  try {
    const query = editingId
      ? fiveStarClient.from("five_star_crew").update(values).eq("id", editingId)
      : fiveStarClient.from("five_star_crew").insert(values);
    const { data: saved, error } = await query.select("id").maybeSingle();
    if (error || !saved) throw error || new Error("The crew profile was not returned.");
    savedProfileId = saved.id;
    if (updateLogin) {
      await callFiveStarCrewAuth({ action: "provision", profileId: saved.id, username, pin });
    }
    if (fiveStarCrewViewIsCurrent(epoch)) {
      $("fiveStarCrewForm").classList.add("hidden");
      $("fiveStarCrewForm").reset();
      fiveStarCrewEditingId = "";
      await refreshFiveStarCrew();
    }
    showToast("Crew profile saved.");
  } catch (error) {
    console.error("Could not confirm Five Star crew profile or login save.", error);
    if (fiveStarCrewViewIsCurrent(epoch)) {
      if (savedProfileId) {
        fiveStarCrewEditingId = savedProfileId;
        await refreshFiveStarCrew();
        showFiveStarFormError("fiveStarCrewFormError", `Profile saved, but the login could not be confirmed: ${error.message || "check the setup"}. Re-enter the PIN before retrying.`);
      } else {
        fiveStarCrewLoaded = false;
        showFiveStarFormError("fiveStarCrewFormError", "Could not confirm the save. Check the connection and database setup; refresh before retrying.");
      }
    } else showToast("Could not confirm the crew profile save. Refresh before retrying.");
  } finally {
    $("fiveStarCrewPin").value = "";
    $("saveFiveStarCrew").disabled = false;
    $("cancelFiveStarCrew").disabled = false;
  }
});
$("backFromFiveStarLawn").addEventListener("click", () => {
  if (lawnSaveInProgress()) {
    showToast("Wait for the current save to finish.");
    return;
  }
  const destination = fiveStarLawnReturnToForeman ? "Foreman" : "Admin";
  if ((lawnFormIsOpen("lawnPropertyForm") || lawnFormIsOpen("lawnWorkForm")) &&
      !window.confirm(`Discard the open form and return to ${destination}?`)) return;
  if (fiveStarLawnReturnToForeman) showFiveStarForeman();
  else showFiveStarMenu();
});
$("refreshLawnProperties").addEventListener("click", refreshLawnProperties);
function openLawnPropertyForm() {
  if (lawnFormIsOpen("lawnPropertyForm")) {
    $("lawnOwner").focus();
    return;
  }
  if (lawnFormIsOpen("lawnWorkForm")) {
    showToast("Finish or cancel the open work form first.");
    return;
  }
  $("lawnPropertyForm").reset();
  lawnPropertyCommentsSequence++;
  lawnPropertyCommentsLoaded = false;
  lawnPendingPropertyComment = null;
  $("lawnPropertyComments").classList.add("hidden");
  if (!fiveStarLawnReturnToForeman) $("lawnPropertyType").value = "Lawn Care";
  lawnEditingPropertyId = "";
  $("lawnProfileAddWork").classList.add("hidden");
  $("lawnPropertyFormHeading").textContent = "Add customer profile";
  $("lawnPropertyFormError").classList.add("hidden");
  if (!lawnLoaded) {
    showFiveStarFormError("lawnPropertyFormError", "Properties must load successfully before you can save. Check the message above, then select Refresh.");
  }
  $("lawnPropertyForm").classList.remove("hidden");
  $("lawnPropertyForm").scrollIntoView({ behavior: "smooth", block: "start" });
  $("lawnOwner").focus();
}
$("showLawnPropertyForm").addEventListener("click", openLawnPropertyForm);
$("cancelLawnProperty").addEventListener("click", () => {
  if (lawnSaveInProgress()) return;
  if ($("lawnPropertyComment").value.trim() && !window.confirm("Discard the unposted property comment?")) return;
  lawnPropertyCommentsSequence++;
  lawnPropertyCommentsLoaded = false;
  lawnPendingPropertyComment = null;
  $("lawnPropertyForm").classList.add("hidden");
  lawnEditingPropertyId = "";
  renderLawnWorkHistory();
});
function openLawnWorkFromProfile(workId = "") {
  if (lawnSaveInProgress()) return;
  const propertyId = lawnEditingPropertyId;
  if (!lawnLoaded || !lawnProperties.some(property => property.id === propertyId) ||
      (workId && !lawnWork.some(work => work.id === workId && work.property_id === propertyId))) {
    showFiveStarFormError("lawnPropertyFormError", "This customer or work detail is not available. Refresh the list before continuing.");
    return;
  }
  if (lawnProfileValuesSnapshot() !== lawnPropertyOriginalValues &&
      !window.confirm("Discard your unsaved profile changes and open the work detail?")) return;
  if ($("lawnPropertyComment").value.trim() && !window.confirm("Discard the unposted property comment?")) return;
  $("lawnPropertyForm").classList.add("hidden");
  lawnEditingPropertyId = "";
  openLawnWorkForm(propertyId, workId);
}
$("lawnProfileAddWork").addEventListener("click", () => openLawnWorkFromProfile());
$("lawnWorkHistory").addEventListener("click", event => {
  const edit = event.target.closest("[data-lawn-edit-work]");
  if (edit) openLawnWorkFromProfile(edit.dataset.lawnEditWork);
});
$("cancelLawnWork").addEventListener("click", () => $("lawnWorkForm").classList.add("hidden"));
$("lawnWorkDescription").addEventListener("input", () => updateLawnWordCount("lawnWorkDescription", "lawnWorkWordCount"));
$("lawnWorkPaymentStatus").addEventListener("change", updateLawnPaymentStatusColor);
$("lawnPropertyList").addEventListener("click", event => {
  if (!lawnLoaded) {
    showToast("Refresh properties before continuing.");
    return;
  }
  const view = event.target.closest("[data-lawn-view]");
  const add = event.target.closest("[data-lawn-add-work]");
  if (view) {
    if (lawnFormIsOpen("lawnPropertyForm") || lawnFormIsOpen("lawnWorkForm")) {
      showToast("Finish or cancel the open form first.");
      return;
    }
    const property = lawnProperties.find(item => item.id === view.dataset.lawnView);
    if (!property) {
      showToast("That customer is no longer available. Refresh the list.");
      return;
    }
    lawnSelectedPropertyId = property.id;
    lawnEditingPropertyId = property.id;
    $("lawnPropertyForm").reset();
    lawnPropertyCommentsSequence++;
    lawnPropertyCommentsLoaded = false;
    lawnPendingPropertyComment = null;
    $("lawnPropertyComments").classList.remove("hidden");
    $("lawnPropertyCommentCount").textContent = "0 / 250 words";
    $("lawnPropertyCommentList").replaceChildren();
    $("lawnPropertyFormHeading").textContent = "View/Edit customer profile";
    $("lawnPropertyFormError").classList.add("hidden");
    $("lawnPropertyPid").value = formatFiveStarPid(property.pid);
    $("lawnPropertyType").value = property.property_type || "";
    $("lawnOwner").value = property.owner_name;
    $("lawnPhone").value = property.phone;
    $("lawnEmail").value = property.email || "";
    $("lawnAddress").value = property.address;
    $("lawnPropertyNotes").value = property.property_notes || "";
    lawnPropertyOriginalValues = lawnProfileValuesSnapshot();
    $("lawnProfileAddWork").classList.remove("hidden");
    $("lawnPropertyForm").classList.remove("hidden");
    renderLawnProperties();
    refreshLawnPropertyComments();
    $("lawnPropertyForm").scrollIntoView({ behavior: "smooth", block: "start" });
    $("lawnOwner").focus();
  } else if (add) {
    openLawnWorkForm(add.dataset.lawnAddWork);
  }
});
$("lawnPropertyForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (lawnSaveInProgress()) return;
  if ($("lawnPropertyComment").value.trim()) {
    showFiveStarFormError("lawnPropertyFormError", "Post or clear the property comment before saving the profile.");
    return;
  }
  if (!lawnLoaded || !fiveStarCanAccess("Lawn-Care") || !fiveStarClient) {
    showFiveStarFormError("lawnPropertyFormError", "Properties must load successfully before you can save. Check the message above, then select Refresh.");
    return;
  }
  if (!event.target.reportValidity()) return;
  const owner = $("lawnOwner").value.trim();
  const phone = $("lawnPhone").value.trim();
  const address = $("lawnAddress").value.trim();
  const pid = $("lawnPropertyPid").value;
  if (!owner || !phone || !address) {
    showFiveStarFormError("lawnPropertyFormError", "Enter a name, phone number, and address.");
    return;
  }
  const editingId = lawnEditingPropertyId;
  if (editingId && !lawnProperties.some(property => property.id === editingId)) {
    showFiveStarFormError("lawnPropertyFormError", "This customer is no longer available. Refresh the list.");
    return;
  }
  const values = {
    owner_name: owner, phone, email: $("lawnEmail").value.trim(),
    address, property_notes: $("lawnPropertyNotes").value.trim(), property_type: $("lawnPropertyType").value, pid: Number(pid)
  };
  const epoch = lawnViewEpoch;
  $("saveLawnProperty").disabled = true;
  $("cancelLawnProperty").disabled = true;
  $("lawnProfileAddWork").disabled = true;
  $("lawnPropertyFormError").classList.add("hidden");
  try {
    const query = editingId
      ? fiveStarClient.from("five_star_lawn_properties").update(values).eq("id", editingId)
      : fiveStarClient.from("five_star_lawn_properties").insert(values);
    const { data: saved, error } = await query.select("id").maybeSingle();
    if (error || !saved) throw error || new Error("The customer profile was not returned.");
    if (lawnViewIsCurrent(epoch)) {
      lawnSelectedPropertyId = saved.id;
      lawnEditingPropertyId = "";
      $("lawnPropertyForm").classList.add("hidden");
      $("lawnPropertyForm").reset();
      await refreshLawnProperties();
    }
    showToast("Customer profile saved.");
  } catch (error) {
    console.error("Could not confirm Five Star property save.", error);
    if (lawnViewIsCurrent(epoch)) {
      if (error.code === "23505") {
        showFiveStarFormError("lawnPropertyFormError", "That PID is already in use. Enter a different six-digit PID.");
      } else {
        lawnLoaded = false;
        showFiveStarFormError("lawnPropertyFormError", "Could not confirm the save. Check the connection and database setup; refresh before retrying.");
      }
    }
    else showToast("Could not confirm the property save. Refresh before retrying.");
  } finally {
    $("saveLawnProperty").disabled = false;
    $("cancelLawnProperty").disabled = false;
    $("lawnProfileAddWork").disabled = false;
  }
});
$("lawnPropertyComment").addEventListener("input", () => {
  const value = $("lawnPropertyComment").value;
  $("lawnPropertyCommentCount").textContent = `${countWords(value)} / 250 words`;
  if (lawnPendingPropertyComment && lawnPendingPropertyComment.body !== value.trim()) lawnPendingPropertyComment = null;
});
$("refreshLawnPropertyComments").addEventListener("click", () => {
  if (!lawnPropertyCommentSaving) refreshLawnPropertyComments();
});
$("postLawnPropertyComment").addEventListener("click", async () => {
  if (!navigator.onLine) {
    showConnectionStatus(false);
    return;
  }
  const body = $("lawnPropertyComment").value.trim();
  const propertyId = lawnEditingPropertyId;
  if (!lawnPropertyCommentsLoaded || lawnSaveInProgress() || !propertyId || !fiveStarCanAccess("Lawn-Care")) return;
  if (!body || countWords(body) > 250) {
    $("lawnPropertyCommentStatus").textContent = "Enter a comment of up to 250 words.";
    return;
  }
  const epoch = lawnViewEpoch;
  if (!lawnPendingPropertyComment) lawnPendingPropertyComment = { propertyId, body, requestId: makeId() };
  const pending = lawnPendingPropertyComment;
  lawnPropertyCommentSaving = true;
  $("postLawnPropertyComment").disabled = true;
  $("lawnPropertyComment").disabled = true;
  $("lawnPropertyCommentStatus").textContent = "Posting comment...";
  try {
    const { data, error } = await fiveStarClient.rpc("five_star_add_property_comment", {
      p_property_id: pending.propertyId, p_body: pending.body, p_request_id: pending.requestId
    });
    if (error || !data) throw error || new Error("Comment save was not confirmed.");
    if (lawnViewIsCurrent(epoch) && lawnEditingPropertyId === propertyId) {
      lawnPendingPropertyComment = null;
      $("lawnPropertyComment").value = "";
      $("lawnPropertyCommentCount").textContent = "0 / 250 words";
      await refreshLawnPropertyComments();
    }
  } catch (error) {
    console.error("Could not confirm Five Star property comment.", error);
    if (lawnViewIsCurrent(epoch) && lawnEditingPropertyId === propertyId) {
      $("lawnPropertyCommentStatus").textContent = "Could not confirm the comment. Check the connection and database setup, then retry.";
    }
  } finally {
    lawnPropertyCommentSaving = false;
    $("lawnPropertyComment").disabled = false;
    $("postLawnPropertyComment").disabled = !lawnPropertyCommentsLoaded;
  }
});
$("lawnWorkForm").addEventListener("submit", async event => {
  event.preventDefault();
  if ($("saveLawnWork").disabled) return;
  if (!lawnLoaded || !fiveStarCanAccess("Lawn-Care") || !fiveStarClient) {
    showFiveStarFormError("lawnWorkFormError", "Refresh the properties and sign in before saving.");
    return;
  }
  if (!lawnEditingWorkId && !lawnInvoicesLoaded) {
    showFiveStarFormError("lawnWorkFormError", "Invoice numbers are unavailable. Check the connection and invoice setup, then refresh before creating a work detail.");
    return;
  }
  updateLawnWordCount("lawnWorkDescription", "lawnWorkWordCount");
  if (!event.target.reportValidity()) return;
  const description = $("lawnWorkDescription").value.trim();
  if (!description || !lawnProperties.some(property => property.id === lawnSelectedPropertyId)) {
    showFiveStarFormError("lawnWorkFormError", "Enter a work description and select a property.");
    return;
  }
  const assignedCrewIds = [1, 2, 3].map(index => $(`lawnWorkCrew${index}`).value).filter(Boolean);
  if (!assignedCrewIds.length || new Set(assignedCrewIds).size !== assignedCrewIds.length ||
      assignedCrewIds.some(id => !lawnCrewChoices.some(member => member.id === id))) {
    showFiveStarFormError("lawnWorkFormError", "Select one to three different available crew members.");
    return;
  }
  const epoch = lawnViewEpoch;
  const propertyId = lawnSelectedPropertyId;
  const values = {
    description, scheduled_date: $("lawnWorkScheduled").value,
    finished_date: $("lawnWorkFinished").value || null, comment: $("lawnWorkComment").value.trim(),
    assigned_crew_ids: assignedCrewIds,
    payment_status: $("lawnWorkPaymentStatus").value || null,
    amount_due: $("lawnWorkAmountDue").value || null
  };
  $("saveLawnWork").disabled = true;
  $("cancelLawnWork").disabled = true;
  $("lawnWorkFormError").classList.add("hidden");
  try {
    const query = lawnEditingWorkId
      ? fiveStarClient.from("five_star_lawn_work").update(values).eq("id", lawnEditingWorkId).eq("property_id", propertyId)
      : fiveStarClient.from("five_star_lawn_work").insert({ ...values, property_id: propertyId });
    const { data: saved, error } = await query.select("id").maybeSingle();
    if (error || !saved) throw error || new Error("The work detail was not returned.");
    if (lawnViewIsCurrent(epoch)) {
      $("lawnWorkForm").classList.add("hidden");
      $("lawnWorkForm").reset();
      await refreshLawnProperties();
      if (lawnViewIsCurrent(epoch)) {
        if (lawnLoaded && lawnWork.some(work => work.id === saved.id && work.property_id === propertyId)) {
          openLawnWorkForm(propertyId, saved.id);
          const label = lawnWorkInvoiceLabel(saved.id);
          showToast(label === "Unavailable" || label === "Not assigned"
            ? "Work detail saved, but its invoice number is unavailable. Check invoice setup and refresh."
            : `Work detail saved. Invoice ${label}.`);
        } else {
          showToast("Work detail saved, but it could not be reloaded. Check the connection and refresh.");
        }
      }
    } else {
      showToast("Work detail saved.");
    }
  } catch (error) {
    console.error("Could not confirm Five Star work detail save.", error);
    if (lawnViewIsCurrent(epoch)) {
      lawnLoaded = false;
      showFiveStarFormError("lawnWorkFormError", "Could not confirm the save. Check the connection and database setup; refresh before retrying.");
    }
    else showToast("Could not confirm the work detail save. Refresh before retrying.");
  } finally {
    $("saveLawnWork").disabled = false;
    $("cancelLawnWork").disabled = false;
  }
});
async function returnToCompanyHome() {
  try {
    const fromLoad = document.body.classList.contains("bbb-load-portal-active");
    const onLoadHome = !$("portalHomeScreen").classList.contains("hidden");
    if (bbbOwnerBusy) return false;
    if (!canLeaveBbbLoadForm()) return false;
    if (bbbOwnerRecoveryReady) {
      const { error } = await bbbOwnerClient.auth.signOut({ scope: "local" });
      if (error) throw error;
      bbbOwnerRecoveryReady = false;
      $("bbbOwnerResetForm").reset();
    }
    if (bbbOwnerCompany && !canLeaveBbbDashboardEditor()) return false;
    if (dirtworksSaveBusy) {
      showToast("Wait for the Dirtworks save to finish.");
      return false;
    }
    if (!$("fiveStarCrewScreen").classList.contains("hidden")) {
      if ($("saveFiveStarCrew").disabled) {
        showToast("Wait for the current save to finish.");
        return false;
      }
      if (!$("fiveStarCrewForm").classList.contains("hidden") &&
          !window.confirm("Discard the open crew profile and return Home?")) return false;
    }
    if (!$("fiveStarLawnScreen").classList.contains("hidden")) {
      if (lawnSaveInProgress()) {
        showToast("Wait for the current save to finish.");
        return false;
      }
      if ((lawnFormIsOpen("lawnPropertyForm") || lawnFormIsOpen("lawnWorkForm")) &&
          !window.confirm("Discard the open form and return Home?")) return false;
    }
    if ((fiveStarSignedIn || fiveStarWorkerSignedIn) && !await signOutFiveStar()) return false;
    if (!await signOutDirtworks()) return false;
    showScreen(fromLoad
      ? (bbbOwnerSignedIn || bbbLoadMembership ? "bbbLoadMenuScreen" : onLoadHome ? "companyScreen" : "portalHomeScreen")
      : (bbbOwnerSignedIn ? "bbbOwnerScreen" : "companyScreen"));
    return true;
  } catch (error) {
    console.error("Could not return home.", error);
    showToast("Could not sign out. Check your connection and try again.");
    return false;
  }
}
$("homeButton").addEventListener("click", returnToCompanyHome);

function dirtworksDataIsCurrent(epoch, screen) {
  return dirtworksSignedIn && dirtworksDataEpoch === epoch && !$(screen).classList.contains("hidden");
}

async function fetchDirtworksRows(table, columns, order) {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    let query = dirtworksClient.from(table).select(columns);
    for (const column of order) query = query.order(column);
    const { data: page, error } = await query.range(offset, offset + 999);
    if (error) throw error;
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

function openDirtworksProperties() {
  if (!dirtworksSignedIn && !dirtworksPreviewMode) return;
  $("dirtworksPropertyForm").classList.add("hidden");
  $("dirtworksPropertyView").classList.add("hidden");
  showScreen("dirtworksPropertiesScreen");
  return refreshDirtworksProperties();
}

async function refreshDirtworksProperties() {
  const epoch = ++dirtworksDataEpoch;
  $("addDirtworksProperty").disabled = true;
  $("dirtworksPropertiesList").replaceChildren();
  dirtworksPropertyAdmin = false;
  if (!dirtworksSignedIn) {
    $("dirtworksPropertiesStatus").textContent = "Preview only: sign in as a foreman to see company data.";
    return;
  }
  $("dirtworksPropertiesStatus").textContent = "Loading...";
  try {
    const [properties, admins] = await Promise.all([
      fetchDirtworksRows("dirtworks_properties", "id,pid,name,owner,phone,email,address,status", ["pid", "id"]),
      fetchDirtworksRows("dirtworks_property_admins", "user_id", ["user_id"])
    ]);
    if (!dirtworksDataIsCurrent(epoch, "dirtworksPropertiesScreen")) return;
    dirtworksPropertyRows = properties;
    dirtworksPropertyAdmin = admins.length > 0;
    $("addDirtworksProperty").disabled = !dirtworksPropertyAdmin;
    $("dirtworksPropertiesStatus").textContent = dirtworksPropertyAdmin ? "" : "Only a designated property admin can add properties or change PIDs.";
    $("dirtworksPropertiesList").innerHTML = properties.length
      ? `<table class="report-table dirtworks-data-table"><thead><tr><th>PID</th><th>Status</th><th>Property name</th><th>Owner</th><th>Phone</th><th>Email</th><th>Address</th><th>Actions</th></tr></thead><tbody>${properties.map(property => `<tr><td>${escapeHtml(property.pid)}</td><td>${renderDirtworksPropertyStatus(property.status)}</td><td>${escapeHtml(property.name)}</td><td>${escapeHtml(property.owner)}</td><td>${escapeHtml(property.phone)}</td><td>${escapeHtml(property.email)}</td><td>${escapeHtml(property.address)}</td><td><div class="lawn-profile-actions"><button type="button" class="button button-secondary" data-dirtworks-property-view="${escapeHtml(property.id)}">View</button><button type="button" class="button button-secondary" data-dirtworks-property-edit="${escapeHtml(property.id)}">Edit</button></div></td></tr>`).join("")}</tbody></table>`
      : "No properties added yet.";
  } catch (error) {
    console.error("Could not load Dirtworks properties.", error);
    if (dirtworksDataIsCurrent(epoch, "dirtworksPropertiesScreen")) $("dirtworksPropertiesStatus").textContent = "Could not load properties. Check the connection and Dirtworks database setup, then select Refresh.";
  }
}

function renderDirtworksPropertyStatus(status) {
  return `<span class="dirtworks-status" data-status="${escapeHtml(status)}">${escapeHtml(status)}</span>`;
}

function updateDirtworksPropertyStatusColor() {
  $("dirtworksPropertyStatus").dataset.status = $("dirtworksPropertyStatus").value;
}

function openDirtworksPropertyForm(property = null) {
  if (!dirtworksSignedIn || dirtworksSaveBusy || (!property && !dirtworksPropertyAdmin)) return;
  dirtworksPropertyEditing = property?.id || "";
  dirtworksPropertyViewing = "";
  dirtworksPropertyCommentsEpoch++;
  $("dirtworksPropertyView").classList.add("hidden");
  $("dirtworksPropertyForm").reset();
  $("dirtworksPropertyFormTitle").textContent = property ? "Edit property" : "Add property";
  $("dirtworksPropertyPid").value = property?.pid || "";
  $("dirtworksPropertyPid").readOnly = !dirtworksPropertyAdmin;
  $("dirtworksPropertyPidHelp").textContent = dirtworksPropertyAdmin ? "Enter a unique six-digit PID." : "Only a property admin can change the PID.";
  $("dirtworksPropertyName").value = property?.name || "";
  $("dirtworksPropertyOwner").value = property?.owner || "";
  $("dirtworksPropertyPhone").value = property?.phone || "";
  $("dirtworksPropertyEmail").value = property?.email || "";
  $("dirtworksPropertyAddress").value = property?.address || "";
  $("dirtworksPropertyStatus").value = property?.status || "Active";
  updateDirtworksPropertyStatusColor();
  updateDirtworksTruckCommentCount("dirtworksPropertyFormComment", "dirtworksPropertyFormCommentCount");
  $("dirtworksPropertyFormError").classList.add("hidden");
  $("dirtworksPropertyForm").classList.remove("hidden");
  refreshDirtworksPropertyFormComments(property?.id || "");
  $(dirtworksPropertyAdmin ? "dirtworksPropertyPid" : "dirtworksPropertyName").focus();
}

async function refreshDirtworksPropertyFormComments(propertyId) {
  const epoch = dirtworksDataEpoch;
  const sequence = ++dirtworksPropertyFormCommentsEpoch;
  const current = () => dirtworksDataIsCurrent(epoch, "dirtworksPropertiesScreen") &&
    dirtworksPropertyEditing === propertyId && dirtworksPropertyFormCommentsEpoch === sequence &&
    !$("dirtworksPropertyForm").classList.contains("hidden");
  $("dirtworksPropertyFormComments").replaceChildren();
  $("dirtworksPropertyFormCommentsStatus").textContent = propertyId ? "Loading comments..." : "No previous comments yet.";
  if (!propertyId) return;
  try {
    const comments = await fetchDirtworksComments("dirtworks_property_comments", "property_id", propertyId);
    if (!current()) return;
    $("dirtworksPropertyFormComments").innerHTML = renderDirtworksComments(comments, true);
    $("dirtworksPropertyFormCommentsStatus").textContent = comments.length ? "" : "No previous comments yet.";
  } catch (error) {
    console.error("Could not load Dirtworks property form comments.", error);
    if (current()) $("dirtworksPropertyFormCommentsStatus").textContent = "Could not load previous comments. Close and reopen the property to try again.";
  }
}

$("dirtworksPropertyFormComment").addEventListener("input", () => updateDirtworksTruckCommentCount("dirtworksPropertyFormComment", "dirtworksPropertyFormCommentCount"));
$("dirtworksPropertyStatus").addEventListener("change", updateDirtworksPropertyStatusColor);
$("backFromDirtworksProperties").addEventListener("click", () => {
  if (dirtworksSaveBusy) return showToast("Wait for the Dirtworks save to finish.");
  showDirtworksForeman();
});
$("refreshDirtworksProperties").addEventListener("click", () => {
  if (dirtworksSaveBusy) return;
  $("dirtworksPropertyForm").classList.add("hidden");
  $("dirtworksPropertyView").classList.add("hidden");
  refreshDirtworksProperties();
});
$("addDirtworksProperty").addEventListener("click", () => openDirtworksPropertyForm());
$("cancelDirtworksProperty").addEventListener("click", () => { if (!dirtworksSaveBusy) $("dirtworksPropertyForm").classList.add("hidden"); });
$("closeDirtworksPropertyView").addEventListener("click", () => {
  if (dirtworksSaveBusy) return;
  dirtworksPropertyViewing = "";
  dirtworksPropertyCommentsEpoch++;
  $("dirtworksPropertyView").classList.add("hidden");
});
$("dirtworksPropertiesList").addEventListener("click", event => {
  if (dirtworksSaveBusy) return;
  const edit = event.target.closest("[data-dirtworks-property-edit]");
  const view = event.target.closest("[data-dirtworks-property-view]");
  const property = dirtworksPropertyRows.find(row => row.id === (edit?.dataset.dirtworksPropertyEdit || view?.dataset.dirtworksPropertyView));
  if (!property) return;
  if (edit) return openDirtworksPropertyForm(property);
  dirtworksPropertyViewing = property.id;
  $("dirtworksPropertyForm").classList.add("hidden");
  $("dirtworksPropertyViewDetails").innerHTML = `<p class="dirtworks-detail-line">PID: ${escapeHtml(property.pid)} &nbsp; Status: ${renderDirtworksPropertyStatus(property.status)}</p><p class="dirtworks-detail-line">Property name: ${escapeHtml(property.name)}</p><p class="dirtworks-detail-line">Owner: ${escapeHtml(property.owner || "Not recorded")}</p><p class="dirtworks-detail-line">Phone: ${escapeHtml(property.phone || "Not recorded")}</p><p class="dirtworks-detail-line">Email: ${escapeHtml(property.email || "Not recorded")}</p><p class="dirtworks-detail-line">Address: ${escapeHtml(property.address || "Not recorded")}</p>`;
  $("dirtworksPropertyCommentForm").reset();
  updateDirtworksTruckCommentCount("dirtworksPropertyComment", "dirtworksPropertyCommentCount");
  $("dirtworksPropertyCommentError").classList.add("hidden");
  $("dirtworksPropertyView").classList.remove("hidden");
  refreshDirtworksPropertyComments(property.id);
});
$("dirtworksPropertyForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!dirtworksSignedIn || dirtworksSaveBusy) return;
  const values = {
    p_id: dirtworksPropertyEditing || null, p_pid: $("dirtworksPropertyPid").value.trim(),
    p_name: $("dirtworksPropertyName").value.trim(), p_owner: $("dirtworksPropertyOwner").value.trim(),
    p_phone: $("dirtworksPropertyPhone").value.trim(), p_email: $("dirtworksPropertyEmail").value.trim(),
    p_address: $("dirtworksPropertyAddress").value.trim(), p_status: $("dirtworksPropertyStatus").value,
    p_comment: $("dirtworksPropertyFormComment").value.trim()
  };
  if (!/^[0-9]{6}$/.test(values.p_pid) || !values.p_name || !["Active", "Unactive", "Not set"].includes(values.p_status)) {
    return dirtworksFormError("dirtworksPropertyFormError", "Enter a six-digit PID and property name, and select a status.");
  }
  if (countWords(values.p_comment) > 250) return dirtworksFormError("dirtworksPropertyFormError", "Comments must be 250 words or fewer.");
  dirtworksSaveBusy = true;
  $("saveDirtworksProperty").disabled = true;
  $("dirtworksPropertyFormError").classList.add("hidden");
  try {
    const { data: id, error } = await dirtworksClient.rpc("dirtworks_save_property_with_comment", values);
    if (error || !id) throw error || new Error("The saved property was not returned.");
    $("dirtworksPropertyForm").classList.add("hidden");
    await refreshDirtworksProperties();
    showToast("Property saved.");
  } catch (error) {
    console.error("Could not confirm Dirtworks property save.", error);
    dirtworksFormError("dirtworksPropertyFormError", error.code === "23505" ? "That PID is already in use." : error.code === "42501" ? "Property admin access is required to create or change a PID." : "Could not confirm the save. Check the connection and refresh the list before trying again.");
  } finally {
    dirtworksSaveBusy = false;
    $("saveDirtworksProperty").disabled = false;
  }
});

async function refreshDirtworksPropertyComments(propertyId) {
  const epoch = dirtworksDataEpoch;
  const sequence = ++dirtworksPropertyCommentsEpoch;
  const current = () => dirtworksDataIsCurrent(epoch, "dirtworksPropertiesScreen") &&
    dirtworksPropertyViewing === propertyId && dirtworksPropertyCommentsEpoch === sequence &&
    !$("dirtworksPropertyView").classList.contains("hidden");
  $("postDirtworksPropertyComment").disabled = true;
  $("dirtworksPropertyComments").replaceChildren();
  $("dirtworksPropertyCommentsStatus").textContent = "Loading comments...";
  try {
    const comments = await fetchDirtworksComments("dirtworks_property_comments", "property_id", propertyId);
    if (!current()) return;
    $("dirtworksPropertyComments").innerHTML = renderDirtworksComments(comments, true);
    $("dirtworksPropertyCommentsStatus").textContent = comments.length ? "" : "No comments yet.";
    $("postDirtworksPropertyComment").disabled = false;
  } catch (error) {
    console.error("Could not load Dirtworks property comments.", error);
    if (current()) $("dirtworksPropertyCommentsStatus").textContent = "Could not load comments. Close and reopen the property to try again.";
  }
}

$("dirtworksPropertyComment").addEventListener("input", () => updateDirtworksTruckCommentCount("dirtworksPropertyComment", "dirtworksPropertyCommentCount"));
$("dirtworksPropertyCommentForm").addEventListener("submit", async event => {
  event.preventDefault();
  const body = $("dirtworksPropertyComment").value.trim();
  if (!dirtworksSignedIn || dirtworksSaveBusy || $("postDirtworksPropertyComment").disabled || !dirtworksPropertyViewing) return;
  if (!body || countWords(body) > 250) return dirtworksFormError("dirtworksPropertyCommentError", "Enter a comment of 250 words or fewer.");
  const propertyId = dirtworksPropertyViewing;
  dirtworksSaveBusy = true;
  $("postDirtworksPropertyComment").disabled = true;
  $("dirtworksPropertyCommentError").classList.add("hidden");
  try {
    const { data: id, error } = await dirtworksClient.rpc("dirtworks_add_property_comment", { p_property_id: propertyId, p_body: body });
    if (error || !id) throw error || new Error("The saved comment was not returned.");
    $("dirtworksPropertyComment").value = "";
    updateDirtworksTruckCommentCount("dirtworksPropertyComment", "dirtworksPropertyCommentCount");
    await refreshDirtworksPropertyComments(propertyId);
    showToast("Comment posted.");
  } catch (error) {
    console.error("Could not confirm Dirtworks property comment save.", error);
    dirtworksFormError("dirtworksPropertyCommentError", "Could not confirm the comment was saved. Close and reopen the property to check before trying again.");
  } finally {
    dirtworksSaveBusy = false;
  }
});

function renderDirtworksCrew() {
  const list = $("dirtworksCrewList");
  if (!dirtworksCrewRows.length) {
    list.textContent = "No crew members added yet.";
    return;
  }
  list.innerHTML = `<table class="report-table dirtworks-data-table"><thead><tr><th>Last name</th><th>First name</th><th>Phone</th><th>Category</th><th>Company</th><th>Truck</th><th>Actions</th></tr></thead><tbody>${dirtworksCrewRows.map(member => {
    const truck = dirtworksTruckRows.find(item => item.id === member.truck_id);
    return `<tr><td>${escapeHtml(member.last_name)}</td><td>${escapeHtml(member.first_name)}</td><td>${escapeHtml(member.phone)}</td><td>${escapeHtml(member.category)}</td><td>${escapeHtml(member.company)}</td><td>${escapeHtml(truck?.truck_number || "Not assigned")}</td><td><div class="lawn-profile-actions"><button type="button" class="button button-secondary" data-dirtworks-crew-view="${escapeHtml(member.id)}">View</button><button type="button" class="button button-secondary" data-dirtworks-crew-edit="${escapeHtml(member.id)}">Edit</button></div></td></tr>`;
  }).join("")}</tbody></table>`;
}

function renderDirtworksTrucks(list = $("dirtworksTruckList")) {
  if (!dirtworksTruckRows.length) {
    list.textContent = "No trucks added yet.";
    return;
  }
  list.innerHTML = `<table class="report-table dirtworks-data-table"><thead><tr><th>Truck number</th><th>DOT number</th><th>Actions</th></tr></thead><tbody>${dirtworksTruckRows.map(truck => `<tr><td>${escapeHtml(truck.truck_number)}</td><td>${escapeHtml(truck.dot_number)}</td><td><div class="lawn-profile-actions"><button type="button" class="button button-secondary" data-dirtworks-truck-view="${escapeHtml(truck.id)}">View</button><button type="button" class="button button-secondary" data-dirtworks-truck-edit="${escapeHtml(truck.id)}">Edit</button></div></td></tr>`).join("")}</tbody></table>`;
}

function renderDirtworksMaterials() {
  const list = $("dirtworksMaterialsList");
  if (!dirtworksMaterialRows.length) {
    list.textContent = "No materials added yet.";
    return;
  }
  list.innerHTML = `<table class="report-table dirtworks-data-table"><thead><tr><th>Material</th>${dirtworksMaterialArchiveEnabled ? "<th>Status</th>" : ""}<th>Actions</th></tr></thead><tbody>${dirtworksMaterialRows.map(item => `<tr><td>${escapeHtml(item.name)}</td>${dirtworksMaterialArchiveEnabled ? `<td>${item.archived_at ? "Archived" : "Active"}</td>` : ""}<td><div class="lawn-profile-actions">${item.archived_at ? "" : `<button type="button" class="button button-secondary" data-dirtworks-material-view="${escapeHtml(item.id)}">View</button><button type="button" class="button button-secondary" data-dirtworks-material-edit="${escapeHtml(item.id)}">Edit</button>`}${dirtworksMaterialArchiveEnabled ? `<button type="button" class="button button-secondary" data-dirtworks-material-archive="${escapeHtml(item.id)}">${item.archived_at ? "Restore" : "Archive"}</button>` : ""}</div></td></tr>`).join("")}</tbody></table>`;
}

async function refreshDirtworksMaterials() {
  const sequence = ++dirtworksMaterialsSequence;
  const current = () => sequence === dirtworksMaterialsSequence && dirtworksSignedIn &&
    dirtworksTruckReturn === "foreman" && !$("dirtworksResourcesScreen").classList.contains("hidden");
  $("addDirtworksMaterial").disabled = true;
  $("dirtworksMaterialsList").replaceChildren();
  dirtworksMaterialArchiveEnabled = false;
  if (!dirtworksSignedIn) {
    $("dirtworksMaterialsStatus").textContent = "Preview only: sign in as a foreman to manage materials.";
    return;
  }
  $("dirtworksMaterialsStatus").textContent = "Loading materials...";
  try {
    let rows = await fetchDirtworksRows("dirtworks_materials", "id,name", ["name", "id"]);
    let archiveStatus = "";
    if (window.DIRTWORKS_MATERIAL_ARCHIVE_CONFIG?.enabled === true) {
      try {
        const { data: available, error } = await dirtworksClient.rpc("dirtworks_material_archive_available");
        if (error) throw error;
        if (available === true) {
          const archiveRows = [];
          for (let offset = 0; ; offset += 1000) {
            const { data: page, error: listError } = await dirtworksClient.rpc("dirtworks_material_archive_list")
              .order("name").order("id").range(offset, offset + 999);
            if (listError || !Array.isArray(page)) throw listError || new Error("Material list was not returned.");
            archiveRows.push(...page);
            if (page.length < 1000) break;
          }
          rows = archiveRows;
          if (!current()) return;
          dirtworksMaterialArchiveEnabled = true;
        } else {
          archiveStatus = "Material archiving is unavailable for this account or has not been enabled.";
        }
      } catch (error) {
        console.error("Could not load Dirtworks material archive.", error);
        archiveStatus = "Material archiving is unavailable. Check access and database setup.";
      }
    }
    if (!current()) return;
    dirtworksMaterialRows = rows;
    renderDirtworksMaterials();
    $("addDirtworksMaterial").disabled = false;
    $("dirtworksMaterialsStatus").textContent = archiveStatus;
  } catch (error) {
    console.error("Could not load Dirtworks materials.", error);
    if (current()) $("dirtworksMaterialsStatus").textContent = "Could not load materials. Check the connection and database setup, then refresh.";
  }
}

function openDirtworksMaterialForm(item = null, view = false) {
  if (!dirtworksSignedIn || dirtworksSaveBusy || $("addDirtworksMaterial").disabled) return;
  dirtworksMaterialEditing = item?.id || "";
  $("dirtworksMaterialForm").reset();
  $("dirtworksMaterialFormTitle").textContent = view ? "View material" : item ? "Edit material" : "Add material";
  $("dirtworksMaterialName").value = item?.name || "";
  $("dirtworksMaterialName").readOnly = view;
  $("saveDirtworksMaterial").classList.toggle("hidden", view);
  $("cancelDirtworksMaterial").textContent = view ? "Close" : "Cancel";
  $("dirtworksMaterialError").classList.add("hidden");
  $("dirtworksMaterialForm").classList.remove("hidden");
  $("dirtworksMaterialName").focus();
}

$("addDirtworksMaterial").addEventListener("click", () => openDirtworksMaterialForm());
$("cancelDirtworksMaterial").addEventListener("click", () => {
  if (!dirtworksSaveBusy) $("dirtworksMaterialForm").classList.add("hidden");
});
$("refreshDirtworksMaterials").addEventListener("click", () => {
  if (dirtworksSaveBusy) return;
  $("dirtworksMaterialForm").classList.add("hidden");
  refreshDirtworksMaterials();
});
$("dirtworksMaterialsList").addEventListener("click", async event => {
  if (dirtworksSaveBusy) return;
  const archive = event.target.closest("[data-dirtworks-material-archive]");
  if (archive) {
    const item = dirtworksMaterialRows.find(row => row.id === archive.dataset.dirtworksMaterialArchive);
    if (!dirtworksSignedIn || !dirtworksMaterialArchiveEnabled || !item) return;
    const archived = !item.archived_at;
    if (!window.confirm(`${archived ? "Archive" : "Restore"} material "${item.name}"?`)) return;
    dirtworksSaveBusy = true;
    archive.disabled = true;
    $("dirtworksMaterialForm").classList.add("hidden");
    try {
      const { error } = await dirtworksClient.rpc("dirtworks_set_material_archived", { p_id: item.id, p_archived: archived });
      if (error) throw error;
      await refreshDirtworksMaterials();
      showToast(archived ? "Material archived." : "Material restored.");
    } catch (error) {
      console.error("Could not change Dirtworks material archive status.", error);
      showToast("Could not confirm the archive change. Refresh the materials list before retrying.");
      archive.disabled = false;
    } finally {
      dirtworksSaveBusy = false;
    }
    return;
  }
  const view = event.target.closest("[data-dirtworks-material-view]");
  const edit = event.target.closest("[data-dirtworks-material-edit]");
  const item = dirtworksMaterialRows.find(row => row.id === (view?.dataset.dirtworksMaterialView || edit?.dataset.dirtworksMaterialEdit));
  if (item) openDirtworksMaterialForm(item, Boolean(view));
});
$("dirtworksMaterialForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!dirtworksSignedIn || dirtworksSaveBusy || $("addDirtworksMaterial").disabled || $("dirtworksMaterialName").readOnly) return;
  const name = $("dirtworksMaterialName").value.trim();
  if (!name || name.length > 100) return dirtworksFormError("dirtworksMaterialError", "Enter a material name of up to 100 characters.");
  dirtworksSaveBusy = true;
  $("saveDirtworksMaterial").disabled = true;
  $("dirtworksMaterialError").classList.add("hidden");
  try {
    const query = dirtworksMaterialEditing
      ? dirtworksClient.from("dirtworks_materials").update({ name }).eq("id", dirtworksMaterialEditing)
      : dirtworksClient.from("dirtworks_materials").insert({ name });
    const { data, error } = await query.select("id").maybeSingle();
    if (error || !data) throw error || new Error("The material was not returned.");
    $("dirtworksMaterialForm").classList.add("hidden");
    await refreshDirtworksMaterials();
    showToast("Material saved.");
  } catch (error) {
    console.error("Could not confirm Dirtworks material save.", error);
    dirtworksFormError("dirtworksMaterialError", error.code === "23505" ? "That material already exists." : "Could not confirm the save. Refresh the list before trying again.");
  } finally {
    dirtworksSaveBusy = false;
    $("saveDirtworksMaterial").disabled = false;
  }
});

function renderDirtworksEquipmentItems(category, list) {
  const rows = dirtworksEquipmentRows.filter(item => item.category === category);
  if (!rows.length) {
    list.textContent = "No items added yet.";
    return;
  }
  list.innerHTML = `<table class="report-table dirtworks-data-table"><thead><tr><th>Equipment type</th><th>Brand</th><th>Model</th><th>Serial number</th><th>Actions</th></tr></thead><tbody>${rows.map(item => `<tr><td>${escapeHtml(item.name)}</td><td>${escapeHtml(item.brand)}</td><td>${escapeHtml(item.model)}</td><td>${escapeHtml(item.serial_number)}</td><td><div class="lawn-profile-actions"><button type="button" class="button button-secondary" data-dirtworks-item-view="${escapeHtml(item.id)}">View</button><button type="button" class="button button-secondary" data-dirtworks-item-edit="${escapeHtml(item.id)}">Edit</button></div></td></tr>`).join("")}</tbody></table>`;
}

async function refreshDirtworksEquipment() {
  const epoch = ++dirtworksDataEpoch;
  const buttons = ["addDirtworksGroupTruck", "addDirtworksEquipmentItem", "addDirtworksMiscItem"];
  const lists = ["dirtworksGroupTruckList", "dirtworksEquipmentList", "dirtworksMiscList"];
  buttons.forEach(id => { $(id).disabled = true; });
  lists.forEach(id => $(id).replaceChildren());
  if (!dirtworksSignedIn) {
    $("dirtworksEquipmentStatus").textContent = "Preview only: sign in as a foreman to see and manage company data.";
    return;
  }
  $("dirtworksEquipmentStatus").textContent = "Loading...";
  try {
    const [trucks, items] = await Promise.all([
      fetchDirtworksRows("dirtworks_trucks", "id,truck_number,make,model,dot_number,license_plate", ["truck_number", "id"]),
      fetchDirtworksRows("dirtworks_equipment_items", "id,category,name,brand,model,serial_number", ["name", "id"])
    ]);
    if (!dirtworksDataIsCurrent(epoch, "dirtworksEquipmentScreen")) return;
    dirtworksTruckRows = trucks;
    dirtworksEquipmentRows = items;
    renderDirtworksTrucks($("dirtworksGroupTruckList"));
    renderDirtworksEquipmentItems("Equipment", $("dirtworksEquipmentList"));
    renderDirtworksEquipmentItems("Miscellaneous", $("dirtworksMiscList"));
    buttons.forEach(id => { $(id).disabled = false; });
    $("dirtworksEquipmentStatus").textContent = "";
  } catch (error) {
    console.error("Could not load Dirtworks equipment groups.", error);
    if (dirtworksDataIsCurrent(epoch, "dirtworksEquipmentScreen")) {
      $("dirtworksEquipmentStatus").textContent = "Could not load equipment groups. Check the connection and Dirtworks database setup, then select Refresh.";
    }
  }
}

function openDirtworksItemForm(category, item = null) {
  if (!dirtworksSignedIn || dirtworksSaveBusy) return;
  dirtworksItemCategory = category;
  dirtworksItemEditing = item?.id || "";
  dirtworksItemViewing = "";
  dirtworksItemCommentsEpoch++;
  const form = $("dirtworksItemForm");
  $(category === "Equipment" ? "dirtworksEquipmentGroup" : "dirtworksMiscGroup").appendChild(form);
  form.reset();
  $("dirtworksItemView").classList.add("hidden");
  $("dirtworksItemFormTitle").textContent = `${item ? "Edit" : "Add"} ${category}`;
  $("dirtworksItemName").value = item?.name || "";
  $("dirtworksItemBrand").value = item?.brand || "";
  $("dirtworksItemModel").value = item?.model || "";
  $("dirtworksItemSerial").value = item?.serial_number || "";
  updateDirtworksTruckCommentCount("dirtworksItemRemark", "dirtworksItemRemarkCount");
  $("dirtworksItemFormError").classList.add("hidden");
  form.classList.remove("hidden");
  $("dirtworksItemName").focus();
}

$("refreshDirtworksEquipment").addEventListener("click", () => {
  if (dirtworksSaveBusy) return;
  $("dirtworksItemForm").classList.add("hidden");
  $("dirtworksItemView").classList.add("hidden");
  refreshDirtworksEquipment();
});
$("addDirtworksGroupTruck").addEventListener("click", async () => {
  await openDirtworksData("trucks", "equipment");
  if (!$("dirtworksResourcesScreen").classList.contains("hidden")) openDirtworksTruckForm();
});
$("addDirtworksEquipmentItem").addEventListener("click", () => openDirtworksItemForm("Equipment"));
$("addDirtworksMiscItem").addEventListener("click", () => openDirtworksItemForm("Miscellaneous"));
$("cancelDirtworksItem").addEventListener("click", () => { if (!dirtworksSaveBusy) $("dirtworksItemForm").classList.add("hidden"); });
$("closeDirtworksItemView").addEventListener("click", () => {
  if (dirtworksSaveBusy) return;
  dirtworksItemViewing = "";
  dirtworksItemCommentsEpoch++;
  $("dirtworksItemView").classList.add("hidden");
});
["dirtworksEquipmentList", "dirtworksMiscList"].forEach(id => {
  $(id).addEventListener("click", event => {
    if (dirtworksSaveBusy) return;
    const edit = event.target.closest("[data-dirtworks-item-edit]");
    const view = event.target.closest("[data-dirtworks-item-view]");
    const item = dirtworksEquipmentRows.find(row => row.id === (edit?.dataset.dirtworksItemEdit || view?.dataset.dirtworksItemView));
    if (!item) return;
    if (edit) return openDirtworksItemForm(item.category, item);
    $("dirtworksItemForm").classList.add("hidden");
    const panel = $(item.category === "Equipment" ? "dirtworksEquipmentGroup" : "dirtworksMiscGroup");
    panel.appendChild($("dirtworksItemView"));
    $("dirtworksItemViewTitle").textContent = `${item.category} details`;
    $("dirtworksItemViewDetails").innerHTML = `<p class="dirtworks-detail-line">Equipment type: ${escapeHtml(item.name)}</p><p class="dirtworks-detail-line">Brand: ${escapeHtml(item.brand || "Not recorded")}</p><p class="dirtworks-detail-line">Model: ${escapeHtml(item.model || "Not recorded")}</p><p class="dirtworks-detail-line">Serial number: ${escapeHtml(item.serial_number || "Not recorded")}</p>`;
    dirtworksItemViewing = item.id;
    $("dirtworksItemCommentForm").reset();
    updateDirtworksTruckCommentCount("dirtworksItemNewComment", "dirtworksItemNewCommentCount");
    $("dirtworksItemCommentError").classList.add("hidden");
    $("dirtworksItemView").classList.remove("hidden");
    refreshDirtworksItemComments(item.id);
  });
});
$("dirtworksGroupTruckList").addEventListener("click", async event => {
  if (dirtworksSaveBusy) return;
  const edit = event.target.closest("[data-dirtworks-truck-edit]");
  const view = event.target.closest("[data-dirtworks-truck-view]");
  const id = edit?.dataset.dirtworksTruckEdit || view?.dataset.dirtworksTruckView;
  if (!id) return;
  await openDirtworksData("trucks", "equipment");
  if ($("dirtworksResourcesScreen").classList.contains("hidden")) return;
  const match = [...$("dirtworksTruckList").querySelectorAll(edit ? "[data-dirtworks-truck-edit]" : "[data-dirtworks-truck-view]")]
    .find(button => (edit ? button.dataset.dirtworksTruckEdit : button.dataset.dirtworksTruckView) === id);
  if (match) match.click();
  else showToast("Truck details could not be loaded. Refresh and try again.");
});
$("dirtworksItemForm").addEventListener("submit", event => {
  event.preventDefault();
  const values = {
    p_id: dirtworksItemEditing || null, p_category: dirtworksItemCategory,
    p_name: $("dirtworksItemName").value.trim(), p_brand: $("dirtworksItemBrand").value.trim(),
    p_model: $("dirtworksItemModel").value.trim(), p_serial_number: $("dirtworksItemSerial").value.trim(),
    p_comment: $("dirtworksItemRemark").value.trim()
  };
  if (!values.p_name || !["Equipment", "Miscellaneous"].includes(values.p_category)) {
    return dirtworksFormError("dirtworksItemFormError", "Enter an equipment type.");
  }
  if (countWords(values.p_comment) > 250) return dirtworksFormError("dirtworksItemFormError", "Comments must be 250 words or fewer.");
  saveDirtworksItem(values);
});

async function saveDirtworksItem(values) {
  if (!dirtworksSignedIn || dirtworksSaveBusy) return;
  dirtworksSaveBusy = true;
  $("saveDirtworksItem").disabled = true;
  $("dirtworksItemFormError").classList.add("hidden");
  try {
    const { data: id, error } = await dirtworksClient.rpc("dirtworks_save_equipment_item", values);
    if (error || !id) throw error || new Error("The saved item was not returned.");
    $("dirtworksItemForm").classList.add("hidden");
    await refreshDirtworksEquipment();
    showToast("Item saved.");
  } catch (error) {
    console.error("Could not confirm Dirtworks equipment save.", error);
    dirtworksFormError("dirtworksItemFormError", "Could not confirm the save. Check the connection and refresh the list before trying again.");
  } finally {
    dirtworksSaveBusy = false;
    $("saveDirtworksItem").disabled = false;
  }
}

async function refreshDirtworksItemComments(itemId) {
  const epoch = dirtworksDataEpoch;
  const sequence = ++dirtworksItemCommentsEpoch;
  const current = () => dirtworksDataIsCurrent(epoch, "dirtworksEquipmentScreen") &&
    dirtworksItemViewing === itemId && dirtworksItemCommentsEpoch === sequence &&
    !$("dirtworksItemView").classList.contains("hidden");
  $("saveDirtworksItemComment").disabled = true;
  $("dirtworksItemComments").replaceChildren();
  $("dirtworksItemCommentsStatus").textContent = "Loading comments...";
  try {
    const comments = await fetchDirtworksComments("dirtworks_equipment_comments", "item_id", itemId);
    if (!current()) return;
    $("dirtworksItemComments").innerHTML = renderDirtworksComments(comments);
    $("dirtworksItemCommentsStatus").textContent = comments.length ? "" : "No service comments yet.";
    $("saveDirtworksItemComment").disabled = false;
  } catch (error) {
    console.error("Could not load Dirtworks equipment comments.", error);
    if (current()) $("dirtworksItemCommentsStatus").textContent = "Could not load comments. Close and reopen the item to try again.";
  }
}

$("dirtworksItemRemark").addEventListener("input", () => updateDirtworksTruckCommentCount("dirtworksItemRemark", "dirtworksItemRemarkCount"));
$("dirtworksItemNewComment").addEventListener("input", () => updateDirtworksTruckCommentCount("dirtworksItemNewComment", "dirtworksItemNewCommentCount"));
$("dirtworksItemCommentForm").addEventListener("submit", async event => {
  event.preventDefault();
  const body = $("dirtworksItemNewComment").value.trim();
  if (!dirtworksSignedIn || dirtworksSaveBusy || $("saveDirtworksItemComment").disabled || !dirtworksItemViewing) return;
  if (!body || countWords(body) > 250) return dirtworksFormError("dirtworksItemCommentError", "Enter a comment of 250 words or fewer.");
  const itemId = dirtworksItemViewing;
  dirtworksSaveBusy = true;
  $("saveDirtworksItemComment").disabled = true;
  $("dirtworksItemCommentError").classList.add("hidden");
  try {
    const { data: id, error } = await dirtworksClient.rpc("dirtworks_add_equipment_comment", { p_item_id: itemId, p_body: body });
    if (error || !id) throw error || new Error("The saved comment was not returned.");
    $("dirtworksItemNewComment").value = "";
    updateDirtworksTruckCommentCount("dirtworksItemNewComment", "dirtworksItemNewCommentCount");
    await refreshDirtworksItemComments(itemId);
    showToast("Comment posted.");
  } catch (error) {
    console.error("Could not confirm Dirtworks equipment comment save.", error);
    dirtworksFormError("dirtworksItemCommentError", "Could not confirm the comment was saved. Close and reopen the item to check before trying again.");
  } finally {
    dirtworksSaveBusy = false;
  }
});

async function refreshDirtworksData(kind) {
  const crew = kind === "crew";
  const screen = crew ? "dirtworksCrewScreen" : "dirtworksResourcesScreen";
  const status = $(crew ? "dirtworksCrewStatus" : "dirtworksTruckStatus");
  const add = $(crew ? "addDirtworksCrew" : "addDirtworksTruck");
  const list = $(crew ? "dirtworksCrewList" : "dirtworksTruckList");
  const epoch = ++dirtworksDataEpoch;
  add.disabled = true;
  list.replaceChildren();
  if (!dirtworksSignedIn) {
    status.textContent = "Preview only: sign in as a foreman to see and manage company data.";
    return;
  }
  status.textContent = "Loading...";
  try {
    const [trucks, members, equipment] = await Promise.all([
      fetchDirtworksRows("dirtworks_trucks", "id,truck_number,make,model,dot_number,license_plate", ["truck_number", "id"]),
      crew ? fetchDirtworksRows("dirtworks_crew", "id,last_name,first_name,phone,category,company,truck_id,equipment_item_id,comment", ["last_name", "first_name", "id"]) : Promise.resolve([]),
      crew ? fetchDirtworksRows("dirtworks_equipment_items", "id,category,name,brand,model,serial_number", ["name", "id"]) : Promise.resolve([])
    ]);
    if (!dirtworksDataIsCurrent(epoch, screen)) return;
    dirtworksTruckRows = trucks;
    if (crew) {
      dirtworksEquipmentRows = equipment;
      dirtworksCrewRows = members.sort((a, b) =>
        a.last_name.localeCompare(b.last_name, undefined, { sensitivity: "base" }) ||
        a.first_name.localeCompare(b.first_name, undefined, { sensitivity: "base" }) ||
        a.id.localeCompare(b.id)
      );
      renderDirtworksCrew();
    } else renderDirtworksTrucks();
    add.disabled = false;
    status.textContent = "";
  } catch (error) {
    console.error("Could not load Dirtworks data.", error);
    if (dirtworksDataIsCurrent(epoch, screen)) status.textContent = "Could not load data. Check the connection and Dirtworks database setup, then select Refresh.";
  }
}

function openDirtworksData(kind, origin = "foreman") {
  if (!dirtworksSignedIn && !dirtworksPreviewMode) return;
  const crew = kind === "crew";
  if (!crew) {
    dirtworksTruckReturn = origin;
    $("dirtworksResourceTitle").textContent = origin === "equipment" ? "Trucks" : "Resources";
    $("backFromDirtworksResources").textContent = origin === "equipment" ? "Back to Equipment Management" : "Back to Foreman";
    $("dirtworksResourcesTrucks").classList.toggle("hidden", origin !== "equipment");
    $("dirtworksMaterialsSection").classList.toggle("hidden", origin === "equipment");
    $("dirtworksMaterialForm").classList.add("hidden");
    dirtworksMaterialsSequence++;
  }
  $(crew ? "dirtworksCrewForm" : "dirtworksTruckForm").classList.add("hidden");
  $(crew ? "dirtworksCrewView" : "dirtworksTruckView").classList.add("hidden");
  showScreen(crew ? "dirtworksCrewScreen" : "dirtworksResourcesScreen");
  if (!crew && origin !== "equipment") return refreshDirtworksMaterials();
  return refreshDirtworksData(kind);
}

function updateDirtworksCrewDot() {
  const truck = dirtworksTruckRows.find(item => item.id === $("dirtworksCrewTruck").value);
  $("dirtworksCrewDot").value = truck?.dot_number || "";
}

function openDirtworksCrewForm(member = null) {
  if (!dirtworksSignedIn || $("addDirtworksCrew").disabled || dirtworksSaveBusy) return;
  dirtworksCrewEditing = member?.id || "";
  $("dirtworksCrewView").classList.add("hidden");
  $("dirtworksCrewForm").reset();
  $("dirtworksCrewFormTitle").textContent = member ? "Edit crew member" : "Add crew member";
  $("dirtworksCrewLast").value = member?.last_name || "";
  $("dirtworksCrewFirst").value = member?.first_name || "";
  $("dirtworksCrewPhone").value = member?.phone || "";
  $("dirtworksCrewCategory").value = member?.category || "";
  $("dirtworksCrewCompany").value = member?.company || "";
  const select = $("dirtworksCrewTruck");
  select.replaceChildren(new Option("No truck assigned", ""));
  dirtworksTruckRows.forEach(truck => select.add(new Option(truck.truck_number, truck.id)));
  select.value = member?.truck_id || "";
  const equipmentSelect = $("dirtworksCrewEquipment");
  equipmentSelect.replaceChildren(new Option("No equipment assigned", ""));
  dirtworksEquipmentRows.forEach(item => equipmentSelect.add(new Option(
    [item.category, item.name, item.brand, item.model, item.serial_number ? `Serial: ${item.serial_number}` : ""].filter(Boolean).join(" · "), item.id
  )));
  equipmentSelect.value = member?.equipment_item_id || "";
  updateDirtworksCrewDot();
  $("dirtworksCrewFormError").classList.add("hidden");
  $("dirtworksCrewForm").classList.remove("hidden");
  $("dirtworksCrewLast").focus();
}

function openDirtworksTruckForm(truck = null) {
  if (!dirtworksSignedIn || $("addDirtworksTruck").disabled || dirtworksSaveBusy) return;
  dirtworksTruckEditing = truck?.id || "";
  dirtworksTruckViewing = "";
  dirtworksTruckCommentsEpoch++;
  $("dirtworksTruckView").classList.add("hidden");
  $("dirtworksTruckForm").reset();
  $("dirtworksTruckFormTitle").textContent = truck ? "Edit truck" : "Add truck";
  $("dirtworksTruckNumber").value = truck?.truck_number || "";
  $("dirtworksTruckMake").value = truck?.make || "";
  $("dirtworksTruckModel").value = truck?.model || "";
  $("dirtworksTruckDot").value = truck?.dot_number || "";
  $("dirtworksTruckPlate").value = truck?.license_plate || "";
  updateDirtworksTruckCommentCount("dirtworksTruckRemark", "dirtworksTruckRemarkCount");
  $("dirtworksTruckFormError").classList.add("hidden");
  $("dirtworksTruckForm").classList.remove("hidden");
  $("dirtworksTruckNumber").focus();
}

function updateDirtworksTruckCommentCount(inputId, countId) {
  const input = $(inputId);
  const count = countWords(input.value);
  $(countId).textContent = `${count} / 250 words`;
  input.setCustomValidity(count > 250 ? "Please use no more than 250 words." : "");
}

async function saveDirtworksTruck(values) {
  if (!dirtworksSignedIn || dirtworksSaveBusy) return;
  dirtworksSaveBusy = true;
  $("saveDirtworksTruck").disabled = true;
  $("dirtworksTruckFormError").classList.add("hidden");
  try {
    const { data: id, error } = await dirtworksClient.rpc("dirtworks_save_truck", values);
    if (error || !id) throw error || new Error("The saved truck was not returned.");
    $("dirtworksTruckForm").classList.add("hidden");
    if (dirtworksTruckReturn === "equipment") showDirtworksEquipment();
    else await refreshDirtworksData("trucks");
    showToast("Truck saved.");
  } catch (error) {
    console.error("Could not confirm Dirtworks truck save.", error);
    dirtworksFormError("dirtworksTruckFormError", error.code === "23505" ? "That truck number is already in use." : "Could not confirm the save. Check the connection and refresh the list before trying again.");
  } finally {
    dirtworksSaveBusy = false;
    $("saveDirtworksTruck").disabled = false;
  }
}

async function fetchDirtworksComments(table, foreignKey, id) {
  const comments = [];
  for (let offset = 0; ; offset += 1000) {
    const { data: page, error } = await dirtworksClient.from(table)
      .select("id,body,author_id,author_name,created_at").eq(foreignKey, id)
      .order("created_at", { ascending: false }).order("id").range(offset, offset + 999);
    if (error) throw error;
    comments.push(...page);
    if (page.length < 1000) return comments;
  }
}

function renderDirtworksComments(comments, showUserId = false) {
  return comments.map(comment =>
    `<div class="dirtworks-truck-comment"><strong>${escapeHtml(comment.author_name)} · ${escapeHtml(formatDisplayTimestamp(comment.created_at))}</strong>${showUserId ? `<div class="helper">User ID: ${escapeHtml(comment.author_id)}</div>` : ""}<p>${escapeHtml(comment.body)}</p></div>`
  ).join("");
}

async function refreshDirtworksTruckComments(truckId) {
  const epoch = dirtworksDataEpoch;
  const sequence = ++dirtworksTruckCommentsEpoch;
  const current = () => dirtworksDataIsCurrent(epoch, "dirtworksResourcesScreen") &&
    dirtworksTruckViewing === truckId && dirtworksTruckCommentsEpoch === sequence &&
    !$("dirtworksTruckView").classList.contains("hidden");
  $("saveDirtworksTruckComment").disabled = true;
  $("dirtworksTruckComments").replaceChildren();
  $("dirtworksTruckCommentsStatus").textContent = "Loading comments...";
  try {
    const comments = await fetchDirtworksComments("dirtworks_truck_comments", "truck_id", truckId);
    if (!current()) return;
    $("dirtworksTruckComments").innerHTML = renderDirtworksComments(comments);
    $("dirtworksTruckCommentsStatus").textContent = comments.length ? "" : "No service comments yet.";
    $("saveDirtworksTruckComment").disabled = false;
  } catch (error) {
    console.error("Could not load Dirtworks truck comments.", error);
    if (current()) $("dirtworksTruckCommentsStatus").textContent = "Could not load comments. Close and reopen the truck to try again.";
  }
}

$("dirtworksTruckRemark").addEventListener("input", () => updateDirtworksTruckCommentCount("dirtworksTruckRemark", "dirtworksTruckRemarkCount"));
$("dirtworksTruckNewComment").addEventListener("input", () => updateDirtworksTruckCommentCount("dirtworksTruckNewComment", "dirtworksTruckNewCommentCount"));
$("dirtworksTruckCommentForm").addEventListener("submit", async event => {
  event.preventDefault();
  const body = $("dirtworksTruckNewComment").value.trim();
  if (!dirtworksSignedIn || dirtworksSaveBusy || $("saveDirtworksTruckComment").disabled || !dirtworksTruckViewing) return;
  if (!body || countWords(body) > 250) return dirtworksFormError("dirtworksTruckCommentError", "Enter a comment of 250 words or fewer.");
  const truckId = dirtworksTruckViewing;
  dirtworksSaveBusy = true;
  $("saveDirtworksTruckComment").disabled = true;
  $("dirtworksTruckCommentError").classList.add("hidden");
  try {
    const { data: id, error } = await dirtworksClient.rpc("dirtworks_add_truck_comment", { p_truck_id: truckId, p_body: body });
    if (error || !id) throw error || new Error("The saved comment was not returned.");
    $("dirtworksTruckNewComment").value = "";
    updateDirtworksTruckCommentCount("dirtworksTruckNewComment", "dirtworksTruckNewCommentCount");
    await refreshDirtworksTruckComments(truckId);
    showToast("Comment posted.");
  } catch (error) {
    console.error("Could not confirm Dirtworks truck comment save.", error);
    dirtworksFormError("dirtworksTruckCommentError", "Could not confirm the comment was saved. Close and reopen the truck to check before trying again.");
  } finally {
    dirtworksSaveBusy = false;
  }
});

function dirtworksFormError(id, message) {
  $(id).textContent = message;
  $(id).classList.remove("hidden");
}

async function saveDirtworksRow({ table, id, values, errorId, formId, kind, buttonId }) {
  if (!dirtworksSignedIn || dirtworksSaveBusy) return;
  dirtworksSaveBusy = true;
  $(buttonId).disabled = true;
  $(errorId).classList.add("hidden");
  try {
    const query = id ? dirtworksClient.from(table).update(values).eq("id", id) : dirtworksClient.from(table).insert(values);
    const { data: saved, error } = await query.select("id").maybeSingle();
    if (error || !saved) throw error || new Error("The saved record was not returned.");
    $(formId).classList.add("hidden");
    if (kind === "trucks" && dirtworksTruckReturn === "equipment") {
      showDirtworksEquipment();
    } else if (kind === "equipment") await refreshDirtworksEquipment();
    else await refreshDirtworksData(kind);
    showToast("Saved.");
  } catch (error) {
    console.error("Could not confirm Dirtworks save.", error);
    dirtworksFormError(errorId, error.code === "23505" ? "That truck number is already in use." : "Could not confirm the save. Check the connection, then refresh the list before trying again.");
  } finally {
    dirtworksSaveBusy = false;
    $(buttonId).disabled = false;
  }
}

$("backFromDirtworksCrew").addEventListener("click", () => {
  if (dirtworksSaveBusy) return showToast("Wait for the Dirtworks save to finish.");
  showDirtworksForeman();
});
$("backFromDirtworksResources").addEventListener("click", () => {
  if (dirtworksSaveBusy) return showToast("Wait for the Dirtworks save to finish.");
  if (dirtworksTruckReturn === "equipment") showDirtworksEquipment();
  else showDirtworksForeman();
});
$("refreshDirtworksCrew").addEventListener("click", () => {
  if (dirtworksSaveBusy) return;
  $("dirtworksCrewForm").classList.add("hidden");
  $("dirtworksCrewView").classList.add("hidden");
  refreshDirtworksData("crew");
});
$("refreshDirtworksTrucks").addEventListener("click", () => {
  if (dirtworksSaveBusy) return;
  $("dirtworksTruckForm").classList.add("hidden");
  $("dirtworksTruckView").classList.add("hidden");
  refreshDirtworksData("trucks");
});
$("addDirtworksCrew").addEventListener("click", () => openDirtworksCrewForm());
$("addDirtworksTruck").addEventListener("click", () => openDirtworksTruckForm());
$("dirtworksCrewTruck").addEventListener("change", updateDirtworksCrewDot);
$("cancelDirtworksCrew").addEventListener("click", () => { if (!dirtworksSaveBusy) $("dirtworksCrewForm").classList.add("hidden"); });
$("cancelDirtworksTruck").addEventListener("click", () => { if (!dirtworksSaveBusy) $("dirtworksTruckForm").classList.add("hidden"); });
$("closeDirtworksCrewView").addEventListener("click", () => {
  if (dirtworksSaveBusy) return;
  dirtworksCrewViewing = "";
  dirtworksCrewProfileSequence++;
  $("dirtworksCrewView").classList.add("hidden");
});
$("closeDirtworksTruckView").addEventListener("click", () => {
  if (dirtworksSaveBusy) return;
  dirtworksTruckViewing = "";
  dirtworksTruckCommentsEpoch++;
  $("dirtworksTruckView").classList.add("hidden");
});

$("dirtworksCrewList").addEventListener("click", event => {
  if (dirtworksSaveBusy) return;
  const edit = event.target.closest("[data-dirtworks-crew-edit]");
  const view = event.target.closest("[data-dirtworks-crew-view]");
  const member = dirtworksCrewRows.find(item => item.id === (edit?.dataset.dirtworksCrewEdit || view?.dataset.dirtworksCrewView));
  if (!member) return;
  if (edit) return openDirtworksCrewForm(member);
  dirtworksCrewViewing = member.id;
  $("dirtworksCrewForm").classList.add("hidden");
  $("dirtworksCrewViewName").textContent = `${member.first_name} ${member.last_name}`;
  const truck = dirtworksTruckRows.find(item => item.id === member.truck_id);
  const equipment = dirtworksEquipmentRows.find(item => item.id === member.equipment_item_id);
  const equipmentName = equipment ? [equipment.category, equipment.name, equipment.brand, equipment.model, equipment.serial_number ? `Serial: ${equipment.serial_number}` : ""].filter(Boolean).join(" · ") : "Not assigned";
  $("dirtworksCrewViewDetails").innerHTML = `<p class="dirtworks-detail-line">Phone: ${escapeHtml(member.phone || "Not provided")}</p><p class="dirtworks-detail-line">Category: ${escapeHtml(member.category)}</p><p class="dirtworks-detail-line">Company: ${escapeHtml(member.company)}</p><p class="dirtworks-detail-line">Truck: ${escapeHtml(truck?.truck_number || "Not assigned")}</p><p class="dirtworks-detail-line">DOT: ${escapeHtml(truck?.dot_number || "Not assigned")}</p><p class="dirtworks-detail-line">Equipment: ${escapeHtml(equipmentName)}</p>`;
  $("dirtworksCrewComment").value = member.comment;
  $("dirtworksCommentError").classList.add("hidden");
  $("dirtworksCrewView").classList.remove("hidden");
  refreshDirtworksCrewProfileAccess(member.id);
});

async function refreshDirtworksCrewProfileAccess(crewId) {
  const epoch = dirtworksDataEpoch;
  const sequence = ++dirtworksCrewProfileSequence;
  const current = () => dirtworksDataIsCurrent(epoch, "dirtworksCrewScreen") &&
    dirtworksCrewViewing === crewId && dirtworksCrewProfileSequence === sequence &&
    !$("dirtworksCrewView").classList.contains("hidden");
  $("dirtworksCrewAdminPanel").classList.add("hidden");
  $("dirtworksCrewPinForm").reset();
  $("dirtworksCrewPinError").classList.add("hidden");
  $("dirtworksCrewProfileLogs").replaceChildren();
  $("saveDirtworksCrewPin").disabled = true;
  try {
    const admins = await fetchDirtworksRows("dirtworks_property_admins", "user_id", ["user_id"]);
    if (!current() || !admins.length) return;
    $("dirtworksCrewAdminPanel").classList.remove("hidden");
    $("dirtworksCrewProfileLogsStatus").textContent = "Loading crew sign-in and logs...";
    const logs = await fetchDirtworksCrewLogs("crew_id", crewId);
    if (!current()) return;
    $("dirtworksCrewProfileLogs").innerHTML = renderDirtworksCrewLogs(logs);
    $("dirtworksCrewProfileLogsStatus").textContent = logs.length ? "" : "No logs yet.";
    try {
      const login = await callDirtworksCrewAuth({ action: "status", crewId });
      if (!current()) return;
      $("dirtworksCrewUsername").value = login.username || "";
      $("saveDirtworksCrewPin").disabled = false;
    } catch (error) {
      console.error("Could not load Dirtworks crew PIN login.", error);
      if (current()) dirtworksFormError("dirtworksCrewPinError", error.message || "Could not load crew sign-in.");
    }
  } catch (error) {
    console.error("Could not load Dirtworks crew profile access.", error);
    if (current()) {
      $("dirtworksCrewAdminPanel").classList.remove("hidden");
      $("dirtworksCrewProfileLogsStatus").textContent = "Could not load crew sign-in or logs. Close and reopen the profile to try again.";
    }
  }
}

$("dirtworksCrewPinForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!dirtworksSignedIn || dirtworksSaveBusy || $("saveDirtworksCrewPin").disabled || !dirtworksCrewViewing) return;
  const username = $("dirtworksCrewUsername").value.trim().toLowerCase();
  const pin = $("dirtworksCrewPin").value;
  if (!/^[a-z0-9._-]{3,32}$/.test(username)) return dirtworksFormError("dirtworksCrewPinError", "Use 3–32 letters, numbers, dots, underscores, or hyphens for the username.");
  if (pin && !/^\d{4}$/.test(pin)) return dirtworksFormError("dirtworksCrewPinError", "The PIN must contain exactly four digits.");
  const crewId = dirtworksCrewViewing;
  dirtworksSaveBusy = true;
  $("saveDirtworksCrewPin").disabled = true;
  $("dirtworksCrewPinError").classList.add("hidden");
  try {
    await callDirtworksCrewAuth({ action: "provision", crewId, username, pin });
    $("dirtworksCrewPin").value = "";
    await refreshDirtworksCrewProfileAccess(crewId);
    showToast("Crew sign-in saved.");
  } catch (error) {
    console.error("Could not save Dirtworks crew sign-in.", error);
    dirtworksFormError("dirtworksCrewPinError", error.message || "Could not save crew sign-in.");
    $("saveDirtworksCrewPin").disabled = false;
  } finally {
    dirtworksSaveBusy = false;
  }
});

$("dirtworksTruckList").addEventListener("click", event => {
  if (dirtworksSaveBusy) return;
  const edit = event.target.closest("[data-dirtworks-truck-edit]");
  const view = event.target.closest("[data-dirtworks-truck-view]");
  const truck = dirtworksTruckRows.find(item => item.id === (edit?.dataset.dirtworksTruckEdit || view?.dataset.dirtworksTruckView));
  if (!truck) return;
  if (edit) return openDirtworksTruckForm(truck);
  dirtworksTruckViewing = truck.id;
  $("dirtworksTruckForm").classList.add("hidden");
  $("dirtworksTruckViewDetails").innerHTML = `<p class="dirtworks-detail-line">Truck: ${escapeHtml(truck.truck_number)}</p><p class="dirtworks-detail-line">Make: ${escapeHtml(truck.make || "Not recorded")}</p><p class="dirtworks-detail-line">Model: ${escapeHtml(truck.model || "Not recorded")}</p><p class="dirtworks-detail-line">DOT: ${escapeHtml(truck.dot_number)}</p><p class="dirtworks-detail-line">License plate: ${escapeHtml(truck.license_plate || "Not recorded")}</p>`;
  $("dirtworksTruckCommentForm").reset();
  updateDirtworksTruckCommentCount("dirtworksTruckNewComment", "dirtworksTruckNewCommentCount");
  $("dirtworksTruckCommentError").classList.add("hidden");
  $("dirtworksTruckView").classList.remove("hidden");
  refreshDirtworksTruckComments(truck.id);
});
$("dirtworksCrewForm").addEventListener("submit", event => {
  event.preventDefault();
  const values = {
    last_name: $("dirtworksCrewLast").value.trim(), first_name: $("dirtworksCrewFirst").value.trim(),
    phone: $("dirtworksCrewPhone").value.trim(), category: $("dirtworksCrewCategory").value,
    company: $("dirtworksCrewCompany").value, truck_id: $("dirtworksCrewTruck").value || null,
    equipment_item_id: $("dirtworksCrewEquipment").value || null
  };
  if (!values.last_name || !values.first_name ||   !["Foreman", "Operator", "Truck Driver"].includes(values.category) ||
      !["Dirtworks", "Contractor"].includes(values.company) ||
      (values.truck_id && !dirtworksTruckRows.some(truck => truck.id === values.truck_id)) ||
      (values.equipment_item_id && !dirtworksEquipmentRows.some(item => item.id === values.equipment_item_id))) {
    return dirtworksFormError("dirtworksCrewFormError", "Enter a first and last name and select a valid category, company and resources.");
  }
  saveDirtworksRow({ table: "dirtworks_crew", id: dirtworksCrewEditing, values, errorId: "dirtworksCrewFormError", formId: "dirtworksCrewForm", kind: "crew", buttonId: "saveDirtworksCrew" });
});
$("dirtworksTruckForm").addEventListener("submit", event => {
  event.preventDefault();
  const values = {
    p_id: dirtworksTruckEditing || null, p_truck_number: $("dirtworksTruckNumber").value.trim(),
    p_make: $("dirtworksTruckMake").value.trim(), p_model: $("dirtworksTruckModel").value.trim(),
    p_dot_number: $("dirtworksTruckDot").value.trim(), p_license_plate: $("dirtworksTruckPlate").value.trim(),
    p_comment: $("dirtworksTruckRemark").value.trim()
  };
  if (!values.p_truck_number || !values.p_dot_number) return dirtworksFormError("dirtworksTruckFormError", "Enter a truck number and DOT number.");
  if (countWords(values.p_comment) > 250) return dirtworksFormError("dirtworksTruckFormError", "Comments must be 250 words or fewer.");
  saveDirtworksTruck(values);
});
$("dirtworksCommentForm").addEventListener("submit", event => {
  event.preventDefault();
  if (!dirtworksCrewRows.some(member => member.id === dirtworksCrewViewing)) return;
  saveDirtworksRow({ table: "dirtworks_crew", id: dirtworksCrewViewing, values: { comment: $("dirtworksCrewComment").value }, errorId: "dirtworksCommentError", formId: "dirtworksCrewView", kind: "crew", buttonId: "saveDirtworksComment" });
});

const fiveStarPortalUrl = "https://bbblogistics.org/?page=five-star";
const fiveStarPortalLink = $("fiveStarPortalLink");
fiveStarPortalLink.href = fiveStarPortalUrl;
fiveStarPortalLink.textContent = fiveStarPortalUrl;
let fiveStarPortalQrFile = null;
try {
  if (typeof qrcode !== "function") throw new Error("QR generator did not load.");
  const qr = qrcode(0, "M");
  qr.addData(fiveStarPortalUrl);
  qr.make();
  const scale = 8;
  const margin = 4;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = (qr.getModuleCount() + margin * 2) * scale;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#000";
  for (let row = 0; row < qr.getModuleCount(); row++) {
    for (let column = 0; column < qr.getModuleCount(); column++) {
      if (qr.isDark(row, column)) context.fillRect((column + margin) * scale, (row + margin) * scale, scale, scale);
    }
  }
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "QR code for the Five Star customer portal");
  canvas.style.maxWidth = "100%";
  canvas.style.height = "auto";
  $("fiveStarPortalQr").appendChild(canvas);
  canvas.toBlob(blob => {
    if (!blob) {
      $("fiveStarPortalShareStatus").textContent = "Could not create the QR image. Share the portal link above instead.";
      return;
    }
    fiveStarPortalQrFile = new File([blob], "five-star-portal-qr.png", { type: "image/png" });
    $("downloadFiveStarPortalQr").href = URL.createObjectURL(blob);
    $("downloadFiveStarPortalQr").classList.remove("hidden");
    $("shareFiveStarPortal").disabled = false;
  }, "image/png");
} catch (error) {
  console.error("Could not create the Five Star portal QR code.", error);
  $("fiveStarPortalShareStatus").textContent = "Could not create the QR code. Share the portal link above instead.";
}
$("shareFiveStarPortal").addEventListener("click", async () => {
  const status = $("fiveStarPortalShareStatus");
  if (!navigator.share || !navigator.canShare || !navigator.canShare({ files: [fiveStarPortalQrFile] })) {
    status.textContent = "Sharing a QR image is not supported on this device. Download the QR code or share the portal link above.";
    return;
  }
  try {
    await navigator.share({ title: "Five Star customer portal", text: "Scan this code to visit the Five Star customer portal.", files: [fiveStarPortalQrFile] });
    status.textContent = "";
  } catch (error) {
    if (error.name === "AbortError") return;
    console.error("Could not share the Five Star portal QR code.", error);
    status.textContent = "Could not share the QR code. Download it or share the portal link above instead.";
  }
});

const initialPage = new URL(window.location.href).searchParams.get("page");
window.addEventListener("hashchange", () => {
  if (!bbbOwnerBusy && !bbbOwnerSignedIn && new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery") {
    openBbbOwnerRecovery();
  }
});
if (initialPage === "bbb-reset" || new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery") openBbbOwnerRecovery();
else if (initialPage === "bbb-owner") showScreen("bbbOwnerAuthScreen");
else if (initialPage === "ground-breakers") showScreen("groundBreakersScreen");
else if (initialPage === "ground-breakers-login") showScreen("groundBreakersLoginScreen");
else if (initialPage === "load-log") showScreen("portalHomeScreen");
else if (initialPage === "load-sign-in") showScreen("bbbLoadAuthScreen");
else if (initialPage === "workspaces") showScreen("companyScreen");
else if (initialPage === "five-star") showScreen("fiveStarScreen");
else if (initialPage === "five-star-crew") $("fiveStarOpenCrewLogin").click();
else if (initialPage === "dirtworks-crew" || initialPage === "dirtworks-foreman") {
  document.querySelector(`[data-dirtworks-role="${initialPage === "dirtworks-crew" ? "Crew" : "Foreman"}"]`).click();
} else showScreen("companyScreen");
