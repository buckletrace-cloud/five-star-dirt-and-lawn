(() => {
  const config = window.GROUND_BREAKERS_LIVE_CONFIG;
  const localPreview = location.hostname === "127.0.0.1" && location.port === "18742";
  if (!config || localPreview || typeof config.apiBase !== "string" ||
      !/^\/[a-z0-9/_-]+$/i.test(config.apiBase) || config.apiBase.startsWith("//")) return;
  const base = config.apiBase.replace(/\/+$/, "");
  const get = id => document.getElementById(id);
  const captchaMode = config.captchaMode === undefined ? "turnstile" : config.captchaMode;
  const submitEnabled = config.submit === true && (captchaMode === "none" || (captchaMode === "turnstile" &&
    (typeof config.getCaptcha === "function" || (typeof config.captchaSiteKey === "string" && !!config.captchaSiteKey.trim()))));
  const inboxEnabled = config.inbox === true && typeof config.getAccessToken === "function";
  if (submitEnabled) {
    let kind = "message", photos = [], requestId = "", busy = false, draft = 0;
    const form = get("groundContactForm"), fieldset = get("groundContactFields");
    const status = get("groundContactStatus"), list = get("groundPhotoPreview");
    let captchaProvider = null;
    if (captchaMode === "turnstile" && typeof config.getCaptcha !== "function") {
      const area = document.createElement("div"), widgetElement = document.createElement("div");
      const notice = document.createElement("p"), retry = document.createElement("button");
      notice.className = "helper"; notice.setAttribute("role", "status"); notice.setAttribute("aria-live", "polite");
      retry.type = "button"; retry.className = "button button-secondary"; retry.textContent = "Retry verification"; retry.hidden = true;
      area.append(widgetElement, notice, retry);
      fieldset.insertBefore(area, get("groundContactSubmit"));
      captchaProvider = window.BBBTurnstile.create({
        element: widgetElement, siteKey: config.captchaSiteKey.trim(), action: "ground-breakers-contact",
        onChange(token, state) {
          notice.textContent = state === "complete" ? "Verification complete."
            : state === "loading" ? "Loading verification."
            : state === "checking" ? "Checking verification."
            : "Verification unavailable or expired.";
          retry.hidden = state !== "error" && state !== "expired";
        }
      });
      retry.addEventListener("click", () => { void captchaProvider.prepare(); });
    }
    function renderPhotos(message = "") {
      list.replaceChildren();
      photos.forEach((photo, index) => {
        const row = document.createElement("div"), label = document.createElement("span"), button = document.createElement("button");
        row.className = "ground-photo-item";
        label.textContent = `Selected photo ${index + 1}`;
        button.type = "button";
        button.className = "button button-secondary";
        button.textContent = `Remove photo ${index + 1}`;
        button.addEventListener("click", () => { photos.splice(index, 1); requestId = ""; renderPhotos(); });
        row.append(label, button);
        list.append(row);
      });
      get("groundPhotoStatus").textContent = `${photos.length} of 5 photos selected.${message ? ` ${message}` : ""}`;
    }
    document.addEventListener("click", event => {
      const button = event.target.closest("[data-ground-contact]");
      if (!button) return;
      kind = button.dataset.groundContact === "quote" ? "quote" : "message";
      photos = []; requestId = ""; draft++;
      if (captchaProvider) void captchaProvider.prepare();
      queueMicrotask(() => {
        fieldset.disabled = busy;
        get("groundContactNotice").textContent = captchaMode === "none"
          ? "Fill in the form and send. Ground Breakers will get back to you." : "Complete the quick check below, then send.";
      });
    }, true);
    // Phone photos are shrunk in the browser (longest side 1600px, JPEG) so five fit in one request.
    async function shrinkPhoto(file) {
      if (!file.type.startsWith("image/") || !file.size || file.size > 30 * 1024 * 1024) throw new Error("Unsupported photo.");
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      try {
        for (const [edge, quality] of [[1600, 0.82], [1280, 0.72], [1024, 0.65]]) {
          const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
          if (blob && blob.size <= 850 * 1024) return new File([blob], `photo-${Date.now()}.jpg`, { type: "image/jpeg" });
        }
        throw new Error("Photo is too large.");
      } finally { bitmap.close?.(); }
    }
    let preparing = 0;
    document.addEventListener("change", async event => {
      const input = event.target;
      if (!["groundPhotoPicker", "groundPhotoCamera"].includes(input.id)) return;
      event.stopImmediatePropagation();
      const selected = Array.from(input.files);
      input.value = "";
      if (!selected.length) return;
      if (photos.length + selected.length > 5) return renderPhotos("Please choose no more than 5 photos.");
      const currentDraft = draft; preparing++;
      get("groundContactSubmit").disabled = true;
      get("groundPhotoStatus").textContent = "Preparing photos…";
      try {
        const ready = [];
        for (const file of selected) ready.push(await shrinkPhoto(file));
        if (currentDraft !== draft) return;
        if (photos.length + ready.length > 5) return renderPhotos("Please choose no more than 5 photos.");
        photos.push(...ready); requestId = ""; renderPhotos();
      } catch {
        if (currentDraft === draft) renderPhotos("That photo couldn't be read. Try a different photo, or take a screenshot of it and add that.");
      } finally {
        preparing--;
        if (!preparing) get("groundContactSubmit").disabled = false;
      }
    }, true);
    // The customer menu cards stop saying "not connected" once the forms are live.
    for (const [kind, text] of [["message", "Send us a message and we'll get back to you."],
      ["quote", "Tell us about your project, add photos if you like, and we'll get back to you with a quote."]]) {
      const card = document.querySelector(`[data-ground-contact="${kind}"]`)?.closest(".ground-portal-card-content");
      const note = card?.querySelector("p");
      if (note) note.textContent = text;
    }
    form.addEventListener("input", () => { if (!busy) requestId = ""; }, true);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (busy || !form.reportValidity()) return;
      if (preparing) { status.textContent = "Photos are still being prepared. Try again in a moment."; return; }
      if (["groundContactName", "groundContactPhone", "groundContactEmail", "groundContactMessage"]
        .some(id => !get(id).value.trim()) || (kind === "quote" && !get("groundContactAddress").value.trim())) {
        status.textContent = "Please complete all required fields."; return;
      }
      if (typeof crypto.randomUUID !== "function") { status.textContent = "Secure submission is unavailable in this browser."; return; }
      requestId ||= crypto.randomUUID();
      const currentDraft = draft;
      busy = true; fieldset.disabled = true;
      status.textContent = captchaMode === "none" ? "Sending your request." : "Verifying and sending your request.";
      try {
        let token;
        if (captchaMode === "turnstile") {
          token = captchaProvider ? captchaProvider.take() : await config.getCaptcha();
          if (typeof token !== "string" || !token) {
            status.textContent = "Complete verification before sending.";
            return;
          }
        }
        if (currentDraft !== draft || get("groundBreakersContactScreen").classList.contains("hidden")) return;
        const body = new FormData();
        for (const [key, value] of Object.entries({
          kind, name: get("groundContactName").value, phone: get("groundContactPhone").value,
          email: get("groundContactEmail").value, body: get("groundContactMessage").value,
          request_id: requestId
        })) body.append(key, value);
        if (captchaMode === "turnstile") body.append("captcha", token);
        if (kind === "quote") {
          body.append("address", get("groundContactAddress").value);
          photos.forEach(photo => body.append("photo", photo));
        }
        const result = await fetch(`${base}/contact`, { method: "POST", body, credentials: "same-origin", cache: "no-store" });
        const data = await result.json();
        if (!result.ok || data.submitted !== true) throw new Error("Delivery not confirmed.");
        if (currentDraft === draft && !get("groundBreakersContactScreen").classList.contains("hidden")) {
          form.reset(); photos = []; requestId = ""; renderPhotos();
          status.textContent = "Your request was sent.";
        }
      } catch {
        if (currentDraft === draft && !get("groundBreakersContactScreen").classList.contains("hidden")) {
          status.textContent = "Could not confirm delivery. Try again; do not send a new request until checking with Ground Breakers.";
        }
      } finally {
        if (captchaProvider) captchaProvider.reset();
        busy = false; fieldset.disabled = false;
      }
    }, true);
  }
  if (!inboxEnabled) return;
  const screen = document.createElement("section");
  screen.id = "groundLiveInboxScreen";
  screen.className = "screen ground-screen hidden";
  screen.innerHTML = `<div class="section-heading"><h2 id="groundLiveInboxTitle">Messages</h2>
      <button id="groundLiveInboxBack" class="button button-secondary" type="button">Back to Foreman</button></div>
    <div class="panel"><button id="groundLiveInboxRefresh" class="button button-secondary" type="button">Refresh</button>
      <p id="groundLiveInboxStatus" role="status" aria-live="polite"></p>
      <div id="groundLiveInboxList"></div><div id="groundLiveInboxDetail"></div></div>`;
  get("groundBreakersInboxScreen").after(screen);
  screens.push(screen.id);
  let activeKind = "message", generation = 0, authEpoch = 0, objectUrls = [], started = false, backScreen = "groundBreakersForemanScreen";
  function clearDetail() {
    generation++;
    objectUrls.forEach(url => URL.revokeObjectURL(url)); objectUrls = [];
    get("groundLiveInboxDetail").replaceChildren();
  }
  async function call(path, options = {}) {
    const epoch = authEpoch;
    const token = await config.getAccessToken();
    if (epoch !== authEpoch || typeof token !== "string" || !token) throw new Error("Sign-in required.");
    const result = await fetch(`${base}${path}`, { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` },
      credentials: "same-origin", cache: "no-store" });
    if (epoch !== authEpoch || !result.ok) throw new Error("Inbox unavailable.");
    return result;
  }
  async function refreshCounts() {
    const epoch = authEpoch;
    const [messages, quotes] = await Promise.all(["message", "quote"].map(async kind =>
      (await (await call(`/inbox?kind=${kind}`)).json()).unread));
    if (epoch !== authEpoch) throw new Error("Sign-in changed.");
      for (const [id, count, kind] of [["groundMessageCount", messages, "message"], ["groundQuoteCount", quotes, "quote"]]) {
        if (!Number.isSafeInteger(count) || count < 0) throw new Error("Invalid inbox count.");
        get(id).textContent = String(count); get(id).classList.toggle("hidden", count === 0);
        document.querySelectorAll(`[data-ground-unread="${kind}"]`).forEach(badge => {
          badge.textContent = count > 99 ? "99+" : String(count); badge.hidden = count === 0;
          badge.setAttribute("aria-label", `${count} unread`);
        });
      }
  }
  async function refresh() {
    clearDetail();
    const current = generation, epoch = authEpoch;
    const list = get("groundLiveInboxList"), status = get("groundLiveInboxStatus");
    list.replaceChildren(); status.textContent = "Loading requests.";
    try {
      const result = await (await call(`/inbox?kind=${activeKind}`)).json();
      if (current !== generation || epoch !== authEpoch) return;
      if (!Array.isArray(result.entries)) throw new Error("Invalid inbox.");
      const noun = activeKind === "quote" ? "quote" : "message";
      const unread = result.entries.filter(entry => !entry.is_read).length;
      status.textContent = result.entries.length
        ? `${result.entries.length} ${noun}${result.entries.length === 1 ? "" : "s"}, ${unread} unread.` : `No ${noun}s yet.`;
      if (result.entries.length) renderTable(result.entries);
      await refreshCounts();
    } catch { if (current === generation && epoch === authEpoch) status.textContent = "Could not load requests. Check your sign-in and try again."; }
  }
  const cellText = (row, label, value, className = "") => {
    const cell = document.createElement("td"); cell.dataset.label = label; cell.textContent = value || "";
    if (className) cell.className = className; row.append(cell); return cell;
  };
  const shortDate = value => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  };
  function renderTable(entries) {
    const list = get("groundLiveInboxList"), quote = activeKind === "quote";
    const scroll = document.createElement("div"), table = document.createElement("table");
    scroll.className = "ground-load-scroll"; table.className = "ground-load-grid ground-inbox-grid";
    const head = table.createTHead().insertRow();
    const labels = ["Read", "Received", "Name", "Phone", "Email", ...(quote ? ["Address", "Photos"] : []), "Customer", ""];
    labels.forEach(label => { const th = document.createElement("th"); th.textContent = label; head.append(th); });
    const body = table.createTBody();
    entries.forEach(entry => {
      const row = body.insertRow(); row.className = entry.is_read ? "ground-inbox-read" : "ground-inbox-unread";
      const readCell = document.createElement("td"); readCell.dataset.label = "Read"; readCell.className = "ground-inbox-check";
      const label = document.createElement("label"), box = document.createElement("input");
      box.type = "checkbox"; box.checked = entry.is_read === true;
      box.setAttribute("aria-label", `Mark ${entry.name} as read`);
      label.append(box, document.createTextNode(" Read")); readCell.append(label); row.append(readCell);
      box.addEventListener("change", async () => {
        box.disabled = true;
        try {
          await call(`/inbox/${encodeURIComponent(entry.id)}/read`, {
            method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ is_read: box.checked })
          });
          entry.is_read = box.checked; row.className = box.checked ? "ground-inbox-read" : "ground-inbox-unread";
          await refreshCounts();
          const unread = entries.filter(item => !item.is_read).length;
          get("groundLiveInboxStatus").textContent = `${entries.length} ${quote ? "quote" : "message"}${entries.length === 1 ? "" : "s"}, ${unread} unread.`;
        } catch { box.checked = !box.checked; get("groundLiveInboxStatus").textContent = "Could not update read status."; }
        finally { box.disabled = false; }
      });
      cellText(row, "Received", shortDate(entry.created_at));
      cellText(row, "Name", entry.name, "ground-inbox-name");
      cellText(row, "Phone", entry.phone);
      cellText(row, "Email", entry.email);
      if (quote) { cellText(row, "Address", entry.address); cellText(row, "Photos", entry.photo_count ? String(entry.photo_count) : ""); }
      const customerCell = cellText(row, "Customer", "");
      if (entry.customer_id) customerCell.textContent = "Customer added";
      else if (window.groundBreakersLiveStaff?.canMakeCustomer?.()) {
        const make = document.createElement("button"); make.type = "button"; make.className = "button button-primary";
        make.textContent = "Make customer";
        make.addEventListener("click", () => window.groundBreakersLiveStaff.customerFromRequest(entry, activeKind));
        customerCell.append(make);
      }
      const actions = document.createElement("td"); actions.className = "ground-inbox-actions";
      const view = document.createElement("button"); view.type = "button"; view.className = "button button-secondary";
      view.textContent = quote ? "View quote" : "View message";
      view.addEventListener("click", () => { showDetail(entry); get("groundLiveInboxDetail").scrollIntoView({ behavior: "smooth", block: "start" }); });
      actions.append(view); row.append(actions);
    });
    scroll.append(table); list.append(scroll);
    if (typeof window.groundBreakersMakeSortable === "function") {
      window.groundBreakersMakeSortable(table, labels.map(label => ["Read", ""].includes(label) ? null
        : { label, type: label === "Received" ? "date" : label === "Photos" ? "number" : "text" }));
    }
  }
  function showDetail(entry) {
    clearDetail();
    const detail = get("groundLiveInboxDetail");
    detail.className = "ground-inbox-detail";
    const heading = document.createElement("h3"); heading.textContent = `${activeKind === "quote" ? "Quote" : "Message"} from ${entry.name}`;
    detail.append(heading);
    for (const [label, value] of [["Name", entry.name], ["Phone", entry.phone], ["Email", entry.email],
      ["Address", entry.address], ["Message", entry.body], ["Received", shortDate(entry.created_at)]]) {
      if (!value) continue;
      const p = document.createElement("p"); p.textContent = `${label}: ${value}`; detail.append(p);
    }
    if (!entry.customer_id && window.groundBreakersLiveStaff?.canMakeCustomer?.()) {
      const make = document.createElement("button"); make.type = "button"; make.className = "button button-primary";
      make.textContent = "Make customer";
      make.addEventListener("click", () => window.groundBreakersLiveStaff.customerFromRequest(entry, activeKind));
      detail.append(make);
    }
    const count = Number.isInteger(entry.photo_count) ? Math.min(5, Math.max(0, entry.photo_count)) : 0;
    for (let index = 0; index < count; index++) {
      const button = document.createElement("button");
      button.type = "button"; button.className = "button button-secondary"; button.textContent = `View photo ${index + 1}`;
      button.addEventListener("click", async () => {
        const current = generation; button.disabled = true;
        try {
          const blob = await (await call(`/inbox/${encodeURIComponent(entry.id)}/photos/${index}`)).blob();
          if (current !== generation) return;
          if (!["image/jpeg", "image/png", "image/webp"].includes(blob.type) || blob.size > 2 * 1024 * 1024) throw new Error("Invalid photo.");
          const image = document.createElement("img"), url = URL.createObjectURL(blob);
          objectUrls.push(url); image.src = url; image.alt = `Quote photo ${index + 1}`;
          image.style.maxWidth = "100%"; detail.append(image);
        } catch { get("groundLiveInboxStatus").textContent = "Could not load the photo."; }
        finally { button.disabled = false; }
      });
      detail.append(button);
    }
  }
  for (const [id, kind] of [["groundQuoteShortcut", "quote"], ["groundMessageShortcut", "message"]]) {
    get(id).addEventListener("click", () => window.groundBreakersLiveInbox.open(kind));
  }
  get("groundLiveInboxRefresh").addEventListener("click", refresh);
  get("groundLiveInboxBack").addEventListener("click", () => {
    clearDetail(); showScreen(backScreen); refreshCounts().catch(() => {});
  });
  window.groundBreakersLiveInbox = {
    refreshCounts() { return started ? refreshCounts() : Promise.resolve(); },
    get started() { return started; },
    async start() {
      try {
        const epoch = authEpoch;
        await refreshCounts();
        if (epoch !== authEpoch) throw new Error("Sign-in changed.");
        started = true;
        get("groundQuoteShortcut").disabled = false; get("groundMessageShortcut").disabled = false;
        get("groundInboxNotice").textContent = "Messages and quote requests.";
      } catch { this.stop(); throw new Error("Inbox access could not be verified."); }
    },
    open(kind, fromStaff = false) {
      if (!started || !["message", "quote"].includes(kind)) throw new Error("Inbox access unavailable.");
      activeKind = kind;
      backScreen = fromStaff === true ? "groundStaffLiveHome" : "groundBreakersForemanScreen";
      get("groundLiveInboxBack").textContent = "Back";
      get("groundLiveInboxTitle").textContent = kind === "quote" ? "Quotes" : "Messages";
      showScreen(screen.id); refresh();
    },
    stop() {
      authEpoch++;
      started = false;
      clearDetail(); get("groundLiveInboxList").replaceChildren();
      for (const id of ["groundQuoteShortcut", "groundMessageShortcut"]) get(id).disabled = true;
      for (const id of ["groundQuoteCount", "groundMessageCount"]) { get(id).textContent = ""; get(id).classList.add("hidden"); }
      get("groundInboxNotice").textContent = "Messages and quotes are unavailable until Ground Breakers sign-in and inbox access are configured.";
      if (!screen.classList.contains("hidden")) showScreen("groundBreakersLoginScreen");
    }
  };
})();

(() => {
  const config = window.GROUND_BREAKERS_LIVE_CONFIG;
  if (!config || config.staff !== true || typeof config.getAccessToken !== "function" ||
      typeof config.apiBase !== "string" || !/^\/[a-z0-9/_-]+$/i.test(config.apiBase) ||
      config.apiBase.startsWith("//") || (location.hostname === "127.0.0.1" && location.port === "18742")) return;
  const base = config.apiBase.replace(/\/+$/, ""), get = id => document.getElementById(id);
  const home = document.createElement("section");
  home.id = "groundStaffLiveHome"; home.className = "screen ground-screen hidden";
  home.innerHTML = `<div class="intro"><h2>Ground Breakers Staff</h2></div>
    <nav class="ground-inbox-boxes" aria-label="Customer portal inbox" hidden>
      <button type="button" class="ground-inbox-box" data-ground-inbox="message"><span>Messages</span>
        <span class="ground-unread-badge" data-ground-unread="message" hidden></span></button>
      <button type="button" class="ground-inbox-box" data-ground-inbox="quote"><span>Quotes</span>
        <span class="ground-unread-badge" data-ground-unread="quote" hidden></span></button>
    </nav>
    <div class="home-role-grid ground-breakers-menu"></div>
    <p id="groundStaffLiveHomeStatus" role="status" aria-live="polite"></p>
    <button id="groundStaffLiveExit" class="button button-secondary" type="button">Back to Ground Breakers</button>`;
  get("groundBreakersCrewScreen").after(home); screens.push(home.id);
  const menu = home.querySelector(".ground-breakers-menu");
  const makeButton = (text, parent) => {
    const button = document.createElement("button");
    button.type = "button"; button.className = "home-role-button company-role-bubble ground-breakers-resources";
    button.textContent = text; button.hidden = true; parent.append(button); return button;
  };
  const crewButton = makeButton("Crew Management", menu);
  const equipmentButton = makeButton("Equipment", menu);
  const historyButton = makeButton("Load History", menu);
  const propertyButton = makeButton("Property Management", menu);
  const workButton = makeButton("Work Orders", menu);
  const customersButton = makeButton("Customers", menu);
  const managerButtons = [crewButton, equipmentButton, historyButton, propertyButton, workButton, customersButton];
  const inboxBoxes = home.querySelector(".ground-inbox-boxes");
  const newLoadButton = makeButton("New Load", menu);
  const todayButton = makeButton("Today's Loads", menu);
  const section = document.createElement("section");
  section.id = "groundStaffLiveScreen"; section.className = "screen ground-screen hidden";
  section.innerHTML = `<div class="section-heading"><h2 id="groundStaffLiveTitle"></h2>
    <button id="groundStaffLiveBack" class="button button-secondary" type="button">Back</button></div>
    <div class="panel"><p id="groundStaffLiveStatus" role="status" aria-live="polite"></p>
    <div id="groundStaffLiveContent"></div></div><div id="groundStaffLivePrint" class="hidden"></div>`;
  get("groundBreakersCrewScreen").after(section); screens.push(section.id);
  const style = document.createElement("style");
  style.textContent = `#groundStaffLiveHome button[hidden] { display:none; }
  .ground-load-grid th:has(.ground-sort-button) { padding:0; }
  .ground-sort-button { display:flex; align-items:center; justify-content:space-between; gap:8px; width:100%; min-height:40px;
    padding:6px 9px; border:0; background:transparent; color:inherit; font:inherit; font-weight:700; text-align:left; cursor:pointer; }
  .ground-sort-button:hover { background:#5a4030; }
  .ground-sort-button:focus-visible { outline:3px solid #ff8a24; outline-offset:-3px; }
  .ground-sort-icon { font-size:11px; opacity:.6; }
  th[aria-sort="ascending"] .ground-sort-icon, th[aria-sort="descending"] .ground-sort-icon { opacity:1; color:#ffb360; }
  .ground-sort-mobile { display:none; }
  @media (max-width:680px) {
    .ground-sort-mobile { display:flex; align-items:center; gap:8px; margin:0 0 10px; color:#ffe0be; font-weight:700; }
    .ground-sort-mobile select { flex:1; min-height:48px; padding:6px 8px; border:1px solid #80502c; border-radius:6px;
      background:#171615; color:#fff3e6; font-size:16px; }
  }
  .ground-inbox-boxes { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:14px; max-width:640px; margin:0 auto 22px; }
  .ground-inbox-boxes[hidden] { display:none; }
  .ground-inbox-box { position:relative; min-height:72px; padding:14px 18px; border:2px solid #ff8a24; border-radius:12px; background:#171615;
    color:#ffd1a5; font:bold 24px "Times New Roman", Times, serif; cursor:pointer; box-shadow:0 0 12px #ff8a2444; }
  .ground-inbox-box:hover { background:#241c16; }
  .ground-inbox-box:focus-visible { outline:3px solid #8cc9ff; outline-offset:3px; }
  .ground-unread-badge { position:absolute; top:-12px; right:-10px; min-width:32px; height:32px; padding:0 8px; border:2px solid #171615;
    border-radius:999px; background:#d92d20; color:#fff; font:bold 16px/28px Arial, sans-serif; text-align:center;
    box-shadow:0 2px 8px #000a; animation:ground-pop .35s ease-out; }
  .ground-unread-badge[hidden] { display:none; }
  @keyframes ground-pop { 0% { transform:scale(.4); } 70% { transform:scale(1.15); } 100% { transform:scale(1); } }
  @media (prefers-reduced-motion: reduce) { .ground-unread-badge { animation:none; } }
  .ground-inbox-unread td { font-weight:700; color:#fff3e6; }
  .ground-inbox-unread td.ground-inbox-name::before { content:"● "; color:#d92d20; }
  .ground-inbox-read td { color:#cbbfb3; }
  .ground-inbox-check label { display:flex; align-items:center; gap:8px; min-height:40px; cursor:pointer; white-space:nowrap; }
  .ground-inbox-check input { width:22px; height:22px; accent-color:#ff8a24; }
  .ground-inbox-grid .button, .ground-inbox-actions .button { width:auto; min-height:38px; margin:0; padding:6px 10px; white-space:nowrap; }
  .ground-inbox-detail { margin-top:16px; padding:14px; border:1px solid #ff8a24; border-radius:10px; background:#2b221b; }
  .ground-inbox-detail:empty { display:none; }
  .ground-inbox-detail .button { width:auto; margin:6px 8px 0 0; }
  @media (max-width:600px) {
    .ground-inbox-boxes { gap:12px; }
    .ground-inbox-box { min-height:64px; font-size:20px; }
    .ground-inbox-grid .button { width:100%; min-height:48px; }
  }
  .ground-work-ids { font-size:18px; font-weight:700; color:#ffb360; }
  .ground-work-form fieldset { margin:14px 0; padding:12px; border:1px solid #80502c; border-radius:10px; }
  .ground-work-form legend { padding:0 6px; color:#ffb360; font-weight:700; }
  .ground-work-picker { display:grid; grid-template-columns:repeat(auto-fill, minmax(240px, 1fr)); gap:4px 14px; }
  .ground-work-picker legend { grid-column:1 / -1; }
  .ground-quote-input { font-size:20px; }
  .ground-work-open h3 { border-bottom-color:#ff8a24; }
  .ground-work-in-progress h3 { color:#ffd166; border-bottom-color:#ffd166; }
  .ground-work-closed h3 { color:#ded0c2; border-bottom-color:#80502c; }
  .ground-work-closed tbody td { color:#bfb3a8; }
  .ground-work-grid td[data-label="WO / Invoice"], .ground-work-grid td[data-label="Customer"] { white-space:pre-line; }
  .ground-work-grid td[data-label="WO / Invoice"] { font-weight:700; }
  .ground-work-grid td[data-label="Work to be done"] { min-width:180px; max-width:260px; white-space:normal; }
  .ground-work-grid td[data-label="Workers"], .ground-work-grid td[data-label="Equipment"] { max-width:170px; white-space:normal; }
  .ground-work-grid select { min-height:38px; padding:4px 8px; border:1px solid #80502c; border-radius:6px; background:#171615; color:#fff3e6; }
  .ground-equipment-status { font-weight:700; }
  .ground-equipment-available { color:#8fd18f; }
  .ground-equipment-in-use { color:#ffd166; }
  .ground-equipment-down-for-repair { color:#ff8a80; }
  .ground-equipment-retired { color:#9e9286; }
  @media (max-width:600px) {
    .ground-work-picker { grid-template-columns:1fr; }
    .ground-work-grid select { width:100%; min-height:48px; font-size:16px; }
  }
  .ground-history-tools { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:10px; margin:0 0 16px; }
  .ground-history-tools .button { width:100%; min-height:48px; margin:0; background:#4a382c; border:2px solid #ff8a24; color:#fff3e6; font-size:16px; }
  .ground-sub-menu { margin-top:8px; }
  .ground-driver-form-settings label { font-size:18px; }
  .ground-hauled { font-weight:700; color:#ffb360; }
  .ground-hauled-total { margin:4px 0 12px; font-weight:700; color:#ffb360; }
  .ground-weight-summary { margin:0 0 22px; padding:12px; border:1px solid #ff8a24; border-radius:10px; background:#2b221b; }
  .ground-weight-input { font-size:20px; letter-spacing:1px; }
  .ground-unit-switch { display:flex; align-items:center; gap:10px; margin:6px 0 14px; color:#ffe0be; font-weight:700; }
  .ground-unit-switch select { min-height:44px; padding:4px 10px; border:1px solid #ff8a24; border-radius:6px; background:#171615; color:#fff3e6; font-size:16px; }
  @media (max-width:600px) { .ground-unit-switch select { flex:1; min-height:48px; } }
  @media (max-width:600px) { .ground-history-tools { grid-template-columns:1fr; } }
  .ground-crew-toolbar { display:flex; flex-wrap:wrap; align-items:center; gap:10px; margin:0 0 14px; }
  .ground-crew-toolbar .button { width:auto; margin:0; }
  .ground-crew-filter { display:flex; align-items:center; gap:8px; margin-left:auto; color:#ffe0be; font-weight:700; }
  .ground-crew-filter select, .ground-crew-grid select { min-height:38px; padding:4px 8px; border:1px solid #80502c; border-radius:6px; background:#171615; color:#fff3e6; }
  .ground-crew-group { margin:0 0 18px; }
  .ground-crew-group h3 { margin:0 0 8px; padding-bottom:6px; border-bottom:2px solid #ff8a24; color:#ffb360; }
  .ground-crew-inactive h3 { border-bottom-color:#80502c; color:#ded0c2; }
  .ground-crew-inactive tbody td { color:#bfb3a8; }
  .ground-crew-grid td { vertical-align:middle; }
  .ground-crew-actions { display:flex; gap:6px; }
  .ground-crew-actions .button { width:auto; min-height:36px; margin:0; padding:6px 10px; }
  .ground-load-scroll { overflow-x:auto; margin:8px 0 14px; }
  .ground-load-grid { width:100%; border-collapse:collapse; table-layout:auto; font-size:14px; }
  .ground-load-grid th, .ground-load-grid td { border:1px solid #80502c; padding:6px 9px; text-align:left; white-space:nowrap; }
  .ground-load-grid th { background:#473327; color:#fff3e6; position:sticky; top:0; }
  .ground-load-grid tbody tr:nth-child(even) { background:#302720; }
  #groundStaffLivePrint .ground-load-grid { table-layout:fixed; font-size:11px; color:black; }
  #groundStaffLivePrint .ground-load-grid th, #groundStaffLivePrint .ground-load-grid td { border:1px solid #000; background:white; color:black;
    white-space:normal; overflow-wrap:anywhere; padding:4px 5px; position:static; }
  #groundStaffLivePrint .ground-load-grid th { background:#e6e6e6; }
  #groundStaffLivePrint .ground-load-scroll { overflow:visible; }
  @media print {
    @page { margin:0; }
    #groundStaffLivePrint { padding:0.5in; box-sizing:border-box; }
    #groundStaffLivePrint .ground-print-title { font-size:32px; text-align:center; margin:0 0 6px; color:black; }
    #groundStaffLivePrint .ground-print-pid { font-size:22px; text-align:center; margin:0 0 14px; color:black; }
    #groundStaffLivePrint .ground-load-grid th:first-child, #groundStaffLivePrint .ground-load-grid td:first-child { width:9%; text-align:center; }
    #groundStaffLivePrint .ground-load-grid { page-break-inside:auto; }
    #groundStaffLivePrint .ground-load-grid tr { page-break-inside:avoid; }
    #groundStaffLivePrint .ground-load-grid thead { display:table-header-group; }
    body.printing-ground-staff > :not(.app-shell), body.printing-ground-staff .app-shell > :not(#groundStaffLiveScreen),
    body.printing-ground-staff #groundStaffLiveScreen > :not(#groundStaffLivePrint) { display:none !important; }
    body.printing-ground-staff * { visibility:hidden !important; }
    body.printing-ground-staff #groundStaffLivePrint, body.printing-ground-staff #groundStaffLivePrint * { visibility:visible !important; }
    body.printing-ground-staff #groundStaffLivePrint { display:block !important; position:absolute; inset:0 auto auto 0; width:100%; background:white; color:black; }
  }`;
  document.head.append(style);
  let epoch = 0, role = "", loadId = "", pendingKey = "", busy = false, viewRevision = 0;
  const content = get("groundStaffLiveContent"), status = get("groundStaffLiveStatus");
  async function call(path, options = {}) {
    const current = epoch, token = await config.getAccessToken();
    if (current !== epoch || typeof token !== "string" || !token) throw new Error("Sign-in required.");
    const response = await fetch(`${base}${path}`, { ...options, credentials: "same-origin", cache: "no-store",
      headers: { ...options.headers, Authorization: `Bearer ${token}` } });
    const data = await response.json();
    if (current !== epoch) throw new Error("Sign-in changed.");
    if (!response.ok) { const error = new Error("Request unavailable."); error.status = response.status; throw error; }
    return data;
  }
  const uncertain = error => !Number.isInteger(error?.status) || error.status >= 500;
  async function all(path, key) {
    const items = [];
    for (let offset = 0; offset <= 100000; offset += 100) {
      const data = await call(`${path}${path.includes("?") ? "&" : "?"}offset=${offset}`);
      if (!Array.isArray(data[key]) || (data.nextOffset !== null && data.nextOffset !== offset + 100)) throw new Error("Invalid page.");
      items.push(...data[key]);
      if (data.nextOffset === null) return items;
    }
    throw new Error("Too many results.");
  }
  const element = (tag, text, parent) => {
    const node = document.createElement(tag); if (text !== null) node.textContent = text;
    parent.append(node); return node;
  };
  const field = (form, label, type, name, required = true) => {
    const wrapper = element("label", label, form), input = element("input", null, wrapper);
    input.type = type; input.name = name; input.required = required; return input;
  };
  // Date, PID, driver, truck, pickup, drop-off, material; the same grid is used on screen and in print.
  const timeOnly = value => String(value ?? "").replace(/^.*[T ](\d{2}:\d{2}).*$/, "$1");
  // Sortable tables: tap a column header to sort by it (tap again to reverse). Phones also get a "Sort by" menu.
  const sortCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  const sortWords = { text: ["A to Z", "Z to A"], number: ["Low to high", "High to low"], date: ["Oldest first", "Newest first"],
    time: ["Earliest first", "Latest first"] };
  function makeSortable(table, columns, state = { col: -1, dir: 1 }, onChange = () => {}) {
    const body = table.tBodies[0], original = [...body.rows], headers = [...table.tHead.rows[0].cells];
    const cellValue = (row, index) => {
      const cell = row.cells[index], select = cell?.querySelector("select");
      return (select ? select.value : cell?.textContent || "").trim();
    };
    const mobile = document.createElement("label"); mobile.className = "ground-sort-mobile"; mobile.textContent = "Sort by ";
    const picker = document.createElement("select"); mobile.append(picker);
    picker.append(new Option("Default order", ""));
    columns.forEach((column, index) => {
      if (!column) return;
      const [up, down] = sortWords[column.type || "text"];
      picker.append(new Option(`${column.label}: ${up}`, `${index}:1`), new Option(`${column.label}: ${down}`, `${index}:-1`));
    });
    (table.closest(".ground-load-scroll") || table).before(mobile);
    const apply = () => {
      const column = columns[state.col];
      const rows = !column ? original : original.map((row, position) => ({ row, position, value: cellValue(row, state.col) }))
        .sort((a, b) => {
          if (!a.value !== !b.value) return a.value ? -1 : 1; // blanks always last
          const number = value => parseFloat(value.replace(/[^0-9.-]/g, "")) || 0;
          const result = column.type === "number" ? number(a.value) - number(b.value)
            : sortCollator.compare(a.value, b.value);
          return state.dir * result || a.position - b.position;
        }).map(item => item.row);
      body.append(...rows);
      headers.forEach((header, index) => {
        if (!columns[index]) return;
        const active = index === state.col;
        header.setAttribute("aria-sort", active ? (state.dir > 0 ? "ascending" : "descending") : "none");
        header.querySelector(".ground-sort-icon").textContent = active ? (state.dir > 0 ? "▲" : "▼") : "↕";
      });
      picker.value = column ? `${state.col}:${state.dir}` : "";
    };
    headers.forEach((header, index) => {
      if (!columns[index]) return;
      const label = header.textContent, button = document.createElement("button");
      button.type = "button"; button.className = "ground-sort-button";
      button.setAttribute("aria-label", `Sort by ${label}`);
      const text = document.createElement("span"); text.textContent = label;
      const icon = document.createElement("span"); icon.className = "ground-sort-icon"; icon.setAttribute("aria-hidden", "true");
      button.append(text, icon); header.replaceChildren(button);
      button.addEventListener("click", () => {
        state.dir = state.col === index ? -state.dir : 1; state.col = index;
        apply(); onChange(state);
      });
    });
    picker.addEventListener("change", () => {
      const [col, dir] = picker.value ? picker.value.split(":").map(Number) : [-1, 1];
      state.col = col; state.dir = dir; apply(); onChange(state);
    });
    apply();
    return { order: () => [...body.rows] };
  }
  // Weights are stored in pounds; managers can view them in pounds or US tons (2,000 lb). The choice is kept on this device.
  let weightUnit = "lb";
  try { if (localStorage.getItem("groundBreakersWeightUnit") === "ton") weightUnit = "ton"; } catch {}
  const unitName = () => weightUnit === "ton" ? "tons" : "lb";
  const weight = value => !Number.isFinite(value) ? "" : weightUnit === "ton"
    ? (value / 2000).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : value.toLocaleString("en-US");
  const weightWithUnit = value => `${weight(value)} ${unitName()}`;
  function unitSwitch(parent, onChange) {
    const wrapper = element("label", "Show weights in ", parent); wrapper.className = "ground-unit-switch";
    const select = element("select", null, wrapper);
    select.append(new Option("Pounds (lb)", "lb"), new Option("Tons", "ton")); select.value = weightUnit;
    select.addEventListener("change", () => {
      weightUnit = select.value;
      try { localStorage.setItem("groundBreakersWeightUnit", weightUnit); } catch {}
      onChange();
    });
    return wrapper;
  }
  const hauled = row => Number.isInteger(row.amount_hauled) ? row.amount_hauled
    : Number.isInteger(row.in_weight) && Number.isInteger(row.exit_weight) ? Math.abs(row.exit_weight - row.in_weight) : null;
  // Optional columns (material, times, weights) only appear when at least one load in the table has a value.
  const loadColumns = [
    { label: "Load #", type: "number", value: (row, number) => number },
    { label: "Date", type: "date", value: row => row.load_date }, { label: "PID", value: row => row.pid },
    { label: "Driver", value: row => row.driver_name }, { label: "Truck #", value: row => row.truck },
    { label: "Pickup", type: "time", optional: true, value: row => row.pickup_local ? timeOnly(row.pickup_local) : "" },
    { label: "Drop-off", type: "time", optional: true, value: row => row.dropoff_local ? timeOnly(row.dropoff_local) : "" },
    { label: "Material", optional: true, value: row => row.material || "" },
    { label: "In-Weight", unit: true, type: "number", optional: true, value: row => weight(row.in_weight) },
    { label: "Exit-Weight", unit: true, type: "number", optional: true, value: row => weight(row.exit_weight) },
    { label: "Amount Hauled", unit: true, type: "number", optional: true, value: row => weight(hauled(row)) }];
  const columnLabel = column => column.unit ? `${column.label} (${unitName()})` : column.label;
  // Sortable on screen; printed copies pass print: true and the on-screen order (each load keeps its Load #).
  function loadGrid(parent, rows, { print = false, numbers = rows.map((_, index) => index + 1) } = {}) {
    const scroll = element("div", null, parent), table = element("table", null, scroll);
    scroll.className = "ground-load-scroll"; table.className = "ground-load-grid";
    const columns = loadColumns.filter(column => !column.optional || rows.some(row => column.value(row) !== ""));
    const head = element("tr", null, element("thead", null, table));
    columns.forEach(column => element("th", columnLabel(column), head));
    const body = element("tbody", null, table);
    rows.forEach((row, index) => {
      const line = element("tr", null, body); line.dataset.index = String(index);
      columns.forEach(column => {
        const value = column.value(row, numbers[index]);
        const cell = element("td", value === null || value === undefined ? "" : String(value), line);
        cell.dataset.label = columnLabel(column);
        if (column.label === "Amount Hauled") cell.className = "ground-hauled";
      });
    });
    const totalHauled = rows.reduce((sum, row) => sum + (hauled(row) || 0), 0);
    if (rows.some(row => hauled(row) !== null)) {
      element("p", `Total amount hauled: ${weightWithUnit(totalHauled)}`, parent).className = "ground-hauled-total";
    }
    const sorter = print ? null : makeSortable(table, columns.map(column => ({ ...column, label: columnLabel(column) })));
    table.currentOrder = () => {
      const indexes = sorter ? sorter.order().map(line => Number(line.dataset.index)) : rows.map((_, index) => index);
      return { rows: indexes.map(index => rows[index]), numbers: indexes.map(index => numbers[index]) };
    };
    return table;
  }
  function printHeader(target, pid) {
    element("h1", "Ground Breakers Construction LLC", target).className = "ground-print-title";
    if (pid) element("h2", `PID ${pid}`, target).className = "ground-print-pid";
  }
  let backTo = null;
  function resetView(title, back = null) {
    viewRevision++; content.replaceChildren(); status.textContent = ""; get("groundStaffLiveTitle").textContent = title;
    backTo = back;
    showScreen(section.id);
  }
  async function materials() {
    resetView("Materials", loadHistory); status.textContent = "Loading materials.";
    const current = epoch, revision = viewRevision;
    try {
      const [list, versions] = await Promise.all([all("/staff/materials", "materials"), archiveVersions("material")]);
      if (current !== epoch || revision !== viewRevision) return;
      const ul = element("ul", null, content);
      list.forEach(item => {
        const row = element("li", null, ul); element("span", item.name, row);
        if (canArchiveItems()) {
          const version = versions.get(item.id);
          if (!version) throw new Error("Material archive version unavailable.");
          action(row, "Archive", () => changeArchive("material",
            { id: item.id, label: item.name, version }, true, materials));
        }
      });
      status.textContent = list.length ? `${list.length} material${list.length === 1 ? "" : "s"}.` : "No materials yet.";
      if (canArchiveItems()) action(content, "Archived Materials", () => archivePage("material", "Materials", materials));
      if (!["owner", "foreman"].includes(role)) return;
      const form = element("form", null, content), input = field(form, "Material name", "text", "name");
      input.maxLength = 100;
      const add = element("button", "Add", form); add.className = "button button-primary"; add.type = "submit";
      form.addEventListener("submit", async event => {
        event.preventDefault();
        if (busy || !form.reportValidity() || !input.value.trim()) return;
        busy = true; add.disabled = true; status.textContent = "Saving material.";
        try {
          await call("/staff/materials", { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: input.value }) });
          if (current === epoch && revision === viewRevision) await materials();
        } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not save material. Check for duplicates and try again."; }
        finally { busy = false; add.disabled = false; }
      });
    } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not load materials."; }
  }
  const action = (parent, title, handler) => {
    const button = element("button", title, parent); button.type = "button";
    button.className = "button button-secondary"; button.addEventListener("click", handler); return button;
  };
  const write = (path, body) => call(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  async function archivePage(kind, label, back) {
    resetView(`Archived ${label}`, back);
    action(content, "Back", back);
    status.textContent = "Loading archived records.";
    const current = epoch, revision = viewRevision;
    try {
      const records = await all(`/staff/archive?kind=${encodeURIComponent(kind)}&archived=true`, "records");
      if (current !== epoch || revision !== viewRevision) return;
      records.forEach(record => {
        const row = element("div", null, content);
        element("span", `${record.label} `, row);
        action(row, "Restore", () => changeArchive(kind, record, false, () => archivePage(kind, label, back)));
      });
      status.textContent = records.length ? `${records.length} archived ${label.toLowerCase()}.` : `No archived ${label.toLowerCase()}.`;
    } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not load archived records."; }
  }
  async function changeArchive(kind, record, archived, refresh) {
    const linkedCrewNotice = archived && kind === "crew"
      ? "\n\nA linked login will be deactivated immediately and will not be re-enabled by restoring the profile." : "";
    if (busy || !window.confirm(`${archived ? "Archive" : "Restore"} this ${kind}?\n\n${record.label}${linkedCrewNotice}`)) return;
    busy = true;
    status.textContent = archived ? "Archiving record." : "Restoring record.";
    try {
      await write("/staff/archive", { kind, id: record.id, version: record.version, archived });
      await refresh();
    } catch (error) {
      if (error?.status === 409) status.textContent = "The record changed. Refresh and try again.";
      else status.textContent = archived ? "Could not confirm archive status. Refresh before retrying."
        : "Could not confirm restore status. Refresh before retrying.";
    } finally { busy = false; }
  }
  const archiveVersions = async kind => new Map(
    (await all(`/staff/archive?kind=${encodeURIComponent(kind)}&archived=false`, "records"))
      .map(record => [record.id, record.version])
  );
  const canArchiveItems = () => ["owner", "foreman", "admin"].includes(role);
  const pidLengthOkay = value => typeof Intl.Segmenter === "function" &&
    [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(value)].length <= 10 && value.length > 0;
  function labeled(form, label, name, value = "", required = false, type = "text") {
    const input = field(form, label, type, name, required); input.value = value || ""; return input;
  }
  function choices(form, label, name, values, selected) {
    const wrapper = element("label", label, form), select = element("select", null, wrapper);
    select.name = name; select.required = true; select.add(new Option("Select", ""));
    values.forEach(value => select.add(new Option(value, value))); select.value = selected || ""; return select;
  }
  const subMenu = items => {
    const grid = element("div", null, content); grid.className = "home-role-grid ground-breakers-menu ground-sub-menu";
    items.forEach(([label, handler]) => {
      const button = element("button", label, grid); button.type = "button";
      button.className = "home-role-button company-role-bubble ground-breakers-resources";
      button.addEventListener("click", handler);
    });
  };
  function propertyManagement() {
    resetView("Property Management");
    subMenu([["PIDs", pids], ["Properties", properties]]);
  }
  function comingSoon(title) {
    resetView(title);
    element("p", `${title} isn't set up yet. Tell us what you'd like to track here and it will be added.`, content).className = "helper";
  }
  const loadHistory = () => report(false);
  const loadFormFields = [["material", "Material"], ["pickup", "Pickup time"], ["dropoff", "Drop-off time"],
    ["in_weight", "In-Weight"], ["exit_weight", "Exit-Weight"]];
  async function driverForm() {
    resetView("Driver Form", loadHistory); status.textContent = "Loading driver form settings.";
    const current = epoch, revision = viewRevision;
    try {
      const { settings } = await call("/staff/load-form");
      if (current !== epoch || revision !== viewRevision) return;
      status.textContent = "";
      const form = element("form", null, content); form.className = "ground-driver-form-settings";
      element("p", "Checked items show on the driver's load form and must be filled in. Unchecked items don't appear on the form at all. Load date and PID always show.", form).className = "helper";
      const boxes = {};
      for (const [key, label] of loadFormFields) {
        const wrapper = element("label", null, form), box = element("input", null, wrapper);
        box.type = "checkbox"; box.name = key; box.checked = settings[key] === true; boxes[key] = box;
        wrapper.append(document.createTextNode(` ${label}`));
      }
      element("p", "Amount Hauled is worked out automatically as the difference between In-Weight and Exit-Weight when both are checked.", form).className = "helper";
      const save = element("button", "Save Driver Form", form); save.type = "submit"; save.className = "button button-primary";
      form.addEventListener("submit", async event => {
        event.preventDefault(); if (busy) return;
        busy = true; save.disabled = true; status.textContent = "Saving driver form.";
        try {
          await write("/staff/load-form", Object.fromEntries(loadFormFields.map(([key]) => [key, boxes[key].checked])));
          if (current === epoch && revision === viewRevision) status.textContent = "Driver form saved. Drivers see the change the next time they open New Load.";
        } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not save the driver form. Try again."; }
        finally { busy = false; save.disabled = false; }
      });
    } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not load driver form settings."; }
  }
  async function pids() {
    resetView("PIDs", propertyManagement); const current = epoch, revision = viewRevision;
    action(content, "Add PID", () => pidEditor(null));
    try {
      const items = await all("/staff/pids", "pids");
      if (current !== epoch || revision !== viewRevision) return;
      status.textContent = items.length ? `${items.length} PIDs.` : "No PIDs yet.";
      items.forEach(item => {
        const row = element("div", null, content); element("span", `${item.pid} - ${item.company || "Not set"} `, row);
        action(row, "View / Edit", () => pidEditor(item));
      });
    } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not load PIDs."; }
  }
  function pidEditor(existing) {
    resetView(existing?.id ? "View / Edit PID" : "Add PID", pids);
    const current = epoch, revision = viewRevision, form = element("form", null, content);
    const code = labeled(form, "PID", "pid", existing?.pid, true);
    const company = labeled(form, "Company name", "company", existing?.company, true);
    const contact = labeled(form, "Contact name", "contact", existing?.contact);
    const phone = labeled(form, "Contact phone", "phone", existing?.phone);
    const email = labeled(form, "Contact email", "email", existing?.email, false, "email");
    const commentLabel = element("label", "Comments", form), comments = element("textarea", null, commentLabel);
    comments.name = "comments"; comments.value = existing?.comments || ""; comments.rows = 3;
    const draft = () => ({ id: existing?.id || null, pid: code.value, company: company.value,
      contact: contact.value, phone: phone.value, email: email.value, comments: comments.value });
    const valid = () => {
      if (!form.reportValidity() || !company.value.trim()) return false;
      if (!pidLengthOkay(code.value)) { status.textContent = "Enter a PID of 1-10 characters in a supported browser."; return false; }
      if (comments.value.trim() && comments.value.trim().split(/\s+/).length > 250) { status.textContent = "Comments must not exceed 250 words."; return false; }
      return true;
    };
    const save = element("button", "Save PID", form); save.type = "submit"; save.className = "button button-primary";
    action(form, "Create Property", () => { if (valid()) propertyEditor(null, draft()); });
    action(form, "Cancel", pids);
    form.addEventListener("submit", async event => {
      event.preventDefault(); if (busy || !valid()) return;
      let blocked = false; busy = true; save.disabled = true; status.textContent = "Saving PID.";
      try { await write("/staff/pids", draft()); if (current === epoch && revision === viewRevision) await pids(); }
      catch (error) {
        blocked = uncertain(error);
        if (current === epoch && revision === viewRevision) status.textContent = blocked
          ? "Could not confirm the save. Return to the PID list and check before trying again."
          : "Could not save PID. Check its details and whether it is already in use.";
      } finally { busy = false; save.disabled = blocked; }
    });
  }
  async function properties() {
    resetView("Properties", propertyManagement); const current = epoch, revision = viewRevision;
    action(content, "Add Property", () => propertyEditor(null, null));
    try {
      const [items, versions] = await Promise.all([all("/staff/properties", "properties"), archiveVersions("property")]);
      if (current !== epoch || revision !== viewRevision) return;
      if (canArchiveItems()) action(content, "Archived Properties", () => archivePage("property", "Properties", properties));
      status.textContent = items.length ? `${items.length} properties.` : "No properties yet.";
      for (const category of ["Haul", "Construction", "SOD", "EPA", "Space-Force"]) {
        const group = element("section", null, content); element("h3", category, group);
        items.filter(item => item.category === category).forEach(item => {
          const row = element("div", null, group);
          element("span", `${item.ground_breakers_pids?.pid || ""} - ${item.address} (${item.status}) `, row);
          action(row, "View / Edit", () => propertyEditor(item, null));
          if (canArchiveItems()) {
            const version = versions.get(item.id);
            if (!version) throw new Error("Property archive version unavailable.");
            action(row, "Archive", () => changeArchive("property",
              { id: item.id, label: `${item.ground_breakers_pids?.pid || ""} - ${item.address}`, version }, true, properties));
          }
        });
      }
    } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not load properties."; }
  }
  function propertyEditor(existing, pidDraft) {
    resetView(existing ? "View / Edit Property" : "Add Property", () => pidDraft ? pidEditor(pidDraft) : properties());
    const current = epoch, revision = viewRevision, form = element("form", null, content);
    const code = labeled(form, "PID", "pid", pidDraft?.pid || existing?.ground_breakers_pids?.pid, true); code.readOnly = !!pidDraft;
    const category = choices(form, "Property category", "category", ["Haul", "Construction", "SOD", "EPA", "Space-Force"], existing?.category);
    const state = choices(form, "Property status", "status", ["Active", "Inactive", "Not set"], existing?.status || "Not set");
    const owner = labeled(form, "Name", "owner", pidDraft?.contact || existing?.owner, true);
    const phone = labeled(form, "Phone number", "phone", pidDraft?.phone || existing?.phone, true);
    const email = labeled(form, "Email", "email", pidDraft?.email || existing?.email, false, "email");
    const address = labeled(form, "Address", "address", existing?.address, true);
    const notesLabel = element("label", "Property notes", form), notes = element("textarea", null, notesLabel);
    notes.name = "notes"; notes.value = existing?.notes || ""; notes.rows = 3;
    const save = element("button", "Save Property", form); save.type = "submit"; save.className = "button button-primary";
    action(form, "Cancel", () => pidDraft ? pidEditor(pidDraft) : properties());
    form.addEventListener("submit", async event => {
      event.preventDefault(); if (busy || !form.reportValidity()) return;
      if (!pidLengthOkay(code.value)) { status.textContent = "Enter a PID of 1-10 characters in a supported browser."; return; }
      const property = { id: existing?.id || null, pid: code.value, category: category.value, status: state.value,
        owner: owner.value, phone: phone.value, email: email.value, address: address.value, notes: notes.value };
      let blocked = false; busy = true; save.disabled = true; status.textContent = "Saving property.";
      try {
        await write(pidDraft ? "/staff/pid-property" : "/staff/properties", pidDraft ? { pid: pidDraft, property } : property);
        if (current === epoch && revision === viewRevision) {
          if (!pidDraft) await properties();
          else {
            try {
              const found = (await all("/staff/pids", "pids")).find(item => item.pid === pidDraft.pid);
              if (!found) throw new Error("Saved PID unavailable.");
              if (current === epoch && revision === viewRevision) { pidEditor(found); status.textContent = "PID and property saved."; }
            } catch {
              if (current === epoch && revision === viewRevision) {
                await properties(); status.textContent = "PID and property saved, but the PID could not be reopened.";
              }
            }
          }
        }
      } catch (error) {
        blocked = uncertain(error);
        if (current === epoch && revision === viewRevision) status.textContent = blocked
          ? "Could not confirm the save. Return to the property list and check before trying again."
          : "Could not save property. Check its details and whether its PID is already in use.";
      } finally { busy = false; save.disabled = blocked; }
    });
  }
  let crewFilter = "All";
  const crewSort = { col: -1, dir: 1 };
  const crewColumns = [{ label: "Name" }, { label: "Position" }, { label: "Truck #" }, { label: "Phone" }, { label: "Sign-in" },
    { label: "Status" }, null];
  async function crew() {
    resetView("Crew Management"); const current = epoch, revision = viewRevision;
    const toolbar = element("div", null, content); toolbar.className = "ground-crew-toolbar";
    action(toolbar, "Add Crew Member", () => crewEditor(null)).className = "button button-primary";
    const filterLabel = element("label", "Show ", toolbar); filterLabel.className = "ground-crew-filter";
    const filter = element("select", null, filterLabel);
    ["All", "Active", "Inactive"].forEach(value => filter.append(new Option(value === "All" ? "All crew" : value, value)));
    filter.value = crewFilter;
    status.textContent = "Loading crew.";
    try {
      const [items, versions] = await Promise.all([all("/staff/crew", "crew"), archiveVersions("crew")]);
      if (current !== epoch || revision !== viewRevision) return;
      if (canArchiveItems()) action(toolbar, "Archived Crew", () => archivePage("crew", "Crew", crew));
      const groups = { Active: [], Inactive: [] };
      items.forEach(item => groups[item.status === "Inactive" ? "Inactive" : "Active"].push(item));
      const byName = (a, b) => `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`);
      groups.Active.sort(byName); groups.Inactive.sort(byName);
      status.textContent = items.length
        ? `${items.length} crew member${items.length === 1 ? "" : "s"}: ${groups.Active.length} active, ${groups.Inactive.length} inactive.`
        : "No crew members yet.";
      const lists = element("div", null, content);
      const render = () => {
        lists.replaceChildren();
        for (const name of ["Active", "Inactive"]) {
          if (crewFilter !== "All" && crewFilter !== name) continue;
          const group = element("section", null, lists); group.className = `ground-crew-group ground-crew-${name.toLowerCase()}`;
          element("h3", `${name} (${groups[name].length})`, group);
          if (!groups[name].length) { element("p", `No ${name.toLowerCase()} crew members.`, group).className = "helper"; continue; }
          const scroll = element("div", null, group); scroll.className = "ground-load-scroll";
          const table = element("table", null, scroll); table.className = "ground-load-grid ground-crew-grid";
          const head = element("tr", null, element("thead", null, table));
          ["Name", "Position", "Truck #", "Phone", "Sign-in", "Status", ""].forEach(label => element("th", label, head));
          const body = element("tbody", null, table);
          groups[name].forEach(item => {
            const row = element("tr", null, body);
            element("td", `${item.last_name}, ${item.first_name}`, row);
            element("td", item.position, row);
            element("td", item.truck || "", row);
            element("td", item.phone || "", row);
            element("td", item.login_username || "None", row);
            const statusCell = element("td", null, row);
            const select = element("select", null, statusCell);
            select.setAttribute("aria-label", `Status for ${item.first_name} ${item.last_name}`);
            ["Active", "Inactive"].forEach(value => select.append(new Option(value, value)));
            select.value = name;
            select.disabled = !canArchiveItems();
            select.addEventListener("change", () => changeCrewStatus(item, select, name));
            const actions = element("td", null, row); actions.className = "ground-crew-actions";
            action(actions, "View / Edit", () => crewEditor(item));
            if (canArchiveItems()) {
              const version = versions.get(item.id);
              if (!version) throw new Error("Crew archive version unavailable.");
              action(actions, "Archive", () => changeArchive("crew",
                { id: item.id, label: `${item.last_name}, ${item.first_name}`, version }, true, crew));
            }
          });
          // Both sections share one sort choice, so changing it in one re-sorts the other too.
          makeSortable(table, crewColumns, crewSort, () => render());
        }
      };
      filter.addEventListener("change", () => { crewFilter = filter.value; render(); });
      render();
    } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not load crew members."; }
  }
  async function changeCrewStatus(item, select, previous) {
    const next = select.value, person = `${item.first_name} ${item.last_name}`;
    const effect = !item.login_username ? "" : next === "Inactive"
      ? "\n\nTheir sign-in will stop working and anyone signed in as them will be signed out."
      : "\n\nTheir existing sign-in and PIN will work again.";
    if (busy || !window.confirm(`Set ${person} to ${next}?${effect}`)) { select.value = previous; return; }
    busy = true; select.disabled = true; status.textContent = `Setting ${person} to ${next}.`;
    const current = epoch, revision = viewRevision;
    try {
      await write("/staff/crew-status", { id: item.id, status: next });
      if (current === epoch && revision === viewRevision) await crew();
    } catch (error) {
      select.value = previous;
      if (current === epoch && revision === viewRevision) status.textContent = error?.status === 403
        ? "You can't change this crew member's status (you can't change your own)."
        : error?.status === 409 ? "Restore this crew member from Archived Crew before changing their status."
        : "Could not confirm the status change. Refresh the crew list before trying again.";
    } finally { busy = false; select.disabled = !canArchiveItems(); }
  }
  function crewEditor(existing) {
    resetView(existing ? "View / Edit Crew" : "Add Crew Member", crew);
    const current = epoch, revision = viewRevision, form = element("form", null, content);
    const first = labeled(form, "First name", "first", existing?.first_name, true);
    const last = labeled(form, "Last name", "last", existing?.last_name, true);
    const truck = labeled(form, "Truck #", "truck", existing?.truck);
    const dot = labeled(form, "DOT #", "dot", existing?.dot);
    const phone = labeled(form, "Phone number", "phone", existing?.phone);
    const company = labeled(form, "Company", "company", existing?.company);
    const position = choices(form, "Position", "position", ["Foreman", "Admin", "Truck Driver", "Operator", "Laborer"], existing?.position);
    let driverAccount = null, unlinkDriver = null;
    let driverAccounts = [];
    // The owner can create or change sign-ins; an admin can set one only while adding a new crew member.
    const ownerLogin = config.login === true && (role === "owner" || (role === "admin" && !existing));
    let provisionLogin = null, loginUsername = null, loginPin = null;
    if (role === "admin" && existing) {
      element("p", existing.login_username
        ? `Sign-in: ${existing.login_username}. Only the owner can change a sign-in or PIN after it is created.`
        : "This crew member has no sign-in. Sign-ins can only be set when a crew member is added; ask the owner to add one.", form)
        .className = "helper";
    }
    if (ownerLogin) {
      const wrapper = element("label", role === "admin" ? "Create a sign-in for this crew member" : "Create or update crew sign-in", form);
      provisionLogin = element("input", null, wrapper); provisionLogin.type = "checkbox";
      provisionLogin.checked = !!existing?.login_username;
      const credentials = element("div", null, form);
      credentials.hidden = !provisionLogin.checked;
      loginUsername = labeled(credentials, "Username", "login_username", existing?.login_username, provisionLogin.checked);
      loginUsername.autocomplete = "username"; loginUsername.maxLength = 32; loginUsername.pattern = "[A-Za-z0-9._-]{3,32}";
      loginPin = labeled(credentials, existing?.login_username ? "New four-digit PIN (leave blank to keep current)" : "Four-digit PIN",
        "login_pin", "", provisionLogin.checked && !existing?.login_username, "password");
      loginPin.autocomplete = "new-password"; loginPin.inputMode = "numeric"; loginPin.maxLength = 4; loginPin.pattern = "\\d{4}";
      provisionLogin.addEventListener("change", () => {
        credentials.hidden = !provisionLogin.checked;
        loginUsername.required = provisionLogin.checked;
        loginPin.required = provisionLogin.checked && !existing?.login_username;
      });
      if (!existing?.login_username) element("p", role === "admin"
        ? "A four-digit PIN is required. You can't change the username or PIN after the crew member is saved. Foreman sign-ins are created by the owner."
        : "A four-digit PIN is required when creating a sign-in.", credentials);
    } else if (role === "owner") {
      element("p", "Crew PIN sign-in is unavailable until the Ground Breakers identity service is configured.", form);
    }
    if (existing?.driver_user_id) {
      element("p", "To unlink this sign-in or change its position, first set the crew member Inactive in the crew list.", form);
      if (config.driverLinking === true) {
        const wrapper = element("label", null, form);
        unlinkDriver = element("input", null, wrapper); unlinkDriver.type = "checkbox";
        wrapper.append(document.createTextNode(" Unlink suspended driver account"));
      }
    }
    else if (config.driverLinking === true && !ownerLogin) {
      const wrapper = element("label", "Existing driver sign-in", form);
      driverAccount = element("select", null, wrapper); driverAccount.name = "driver_user_id"; driverAccount.disabled = true;
      driverAccount.append(new Option("No sign-in linked", ""));
      element("p", "Only an already-provisioned active load-worker account can be linked.", form);
      all("/staff/available-drivers", "availableDrivers").then(items => {
        if (current !== epoch || revision !== viewRevision) return;
        if (items.some(item => !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.user_id || "") ||
            !/^[a-z0-9._-]{3,32}$/.test(item.username || "") || !["truck_driver", "operator", "laborer"].includes(item.role))) {
          throw new Error("Invalid load-worker account.");
        }
        driverAccounts = items;
        items.forEach(item => driverAccount.append(new Option(`${item.username} (${item.role})`, item.user_id)));
        driverAccount.disabled = false;
      }).catch(() => {
        if (current === epoch && revision === viewRevision) status.textContent = "Driver accounts could not be loaded; this profile can still be saved without a new link.";
      });
    } else if (!ownerLogin && role !== "admin") element("p", "This profile does not create or assign a sign-in account.", form);
    const save = element("button", "Save Crew", form); save.type = "submit"; save.className = "button button-primary";
    action(form, "Cancel", crew);
    form.addEventListener("submit", async event => {
      event.preventDefault(); if (busy || !form.reportValidity()) return;
      const data = { id: existing?.id || null, first_name: first.value, last_name: last.value, truck: truck.value,
        dot: dot.value, phone: phone.value, company: company.value, position: position.value,
        driver_user_id: unlinkDriver?.checked ? null : existing?.driver_user_id || driverAccount?.value || null };
      const loadPosition = ["Truck Driver", "Operator", "Laborer"].includes(data.position);
      const selectedAccount = driverAccounts.find(item => item.user_id === data.driver_user_id);
      if (data.driver_user_id && !loadPosition) {
        status.textContent = existing?.driver_user_id ? "Suspend and unlink the existing load-worker account before changing to a manager position."
          : "Select a load-worker position or remove the account link."; return;
      }
      if (selectedAccount && selectedAccount.role !== data.position.toLowerCase().replaceAll(" ", "_")) {
        status.textContent = "Choose an account with the same position as this crew profile."; return;
      }
      if (provisionLogin?.checked && role === "admin" && data.position === "Foreman") {
        status.textContent = "Only the owner can create a Foreman sign-in. Uncheck the sign-in box or choose another position."; return;
      }
      if (provisionLogin?.checked && (!/^[a-z0-9._-]{3,32}$/i.test(loginUsername.value.trim()) ||
          (!existing?.login_username && !/^\d{4}$/.test(loginPin.value)))) {
        status.textContent = "Enter a valid username and, for a new sign-in, a four-digit PIN."; return;
      }
      let blocked = false; busy = true; save.disabled = true; status.textContent = "Saving crew profile.";
      try {
        const saved = await write("/staff/crew", data);
        if (provisionLogin?.checked) {
          try {
            await write("/staff/crew-login", { profile_id: saved.id, username: loginUsername.value.trim(), pin: loginPin.value });
          } catch {
            if (current === epoch && revision === viewRevision) {
              await crew();
              status.textContent = "Crew profile saved, but its sign-in could not be saved. Reopen this crew profile and check before retrying.";
            }
            return;
          }
        }
        if (current === epoch && revision === viewRevision) await crew();
      }
      catch (error) {
        blocked = uncertain(error);
        if (current === epoch && revision === viewRevision) status.textContent = blocked
          ? "Could not confirm the save. Return to crew and check before trying again."
          : unlinkDriver?.checked ? "Could not unlink the account. Confirm the driver is suspended and try again."
          : "Could not save crew profile.";
      } finally { busy = false; save.disabled = blocked; }
    });
  }
  async function newLoad() {
    resetView("New Load"); status.textContent = "Loading driver assignment and choices.";
    const current = epoch, revision = viewRevision;
    try {
      try { loadId = sessionStorage.getItem(pendingKey) || ""; }
      catch { status.textContent = "Tab storage is unavailable; load retries cannot be protected."; return; }
      if (loadId && !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(loadId)) {
        status.textContent = "Saved retry information is invalid. Contact your foreman before submitting."; return;
      }
      const form = element("form", null, content);
      const pendingControls = element("div", null, form);
      if (loadId) {
        const check = action(pendingControls, "Check previous load", async () => {
          check.disabled = true;
          try {
            const result = await call(`/staff/loads/${encodeURIComponent(loadId)}`);
            if (current !== epoch || revision !== viewRevision) return;
            if (!result.load && result.deleted === true) {
              status.textContent = "Your previous load was deleted by the owner.";
              check.remove();
              action(pendingControls, "Start a new load", () => {
                try { sessionStorage.removeItem(pendingKey); }
                catch { status.textContent = "Could not clear retry information. Check tab storage."; return; }
                loadId = ""; pendingControls.replaceChildren(); form.reset();
                status.textContent = "You can enter a new load.";
              });
              return;
            }
            if (!result.load) { status.textContent = "Previous load was not found. Retry the same details or check with your foreman."; return; }
            const previous = result.load;
            status.textContent = `Previous load saved: PID ${previous.pid}, ${previous.load_date}${previous.material ? `, ${previous.material}` : ""}.`;
            check.remove();
            action(pendingControls, "Previous load confirmed; start a new load", () => {
              try { sessionStorage.removeItem(pendingKey); }
              catch { status.textContent = "Could not clear retry information. Check tab storage."; return; }
              loadId = ""; pendingControls.replaceChildren(); form.reset();
              status.textContent = "Previous load confirmed. You can enter a new load.";
            });
          } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not check the previous load."; }
          finally { check.disabled = false; }
        });
        status.textContent = "A previous load was not confirmed. Check it or retry the same details.";
      }
      const { settings } = await call("/staff/load-form");
      const [assignment, destinations, materialsList] = await Promise.all([
        call("/staff/assignment"), all("/staff/destinations", "destinations"),
        settings.material ? all("/staff/materials", "materials") : Promise.resolve([])
      ]);
      if (current !== epoch || revision !== viewRevision) return;
      if (!assignment.assignment || !destinations.length || (settings.material && !materialsList.length)) {
        status.textContent = settings.material ? "A driver assignment, active destination and material are required."
          : "A driver assignment and active destination are required."; return;
      }
      element("p", `Driver: ${assignment.assignment.driver_name}`, form);
      element("p", `Truck: ${assignment.assignment.truck}`, form);
      const select = (label, name, items, describe) => {
        const wrapper = element("label", label, form), input = element("select", null, wrapper);
        input.name = name; input.required = true; input.add(new Option("Select", ""));
        items.forEach(item => input.add(new Option(describe(item), item.id))); return input;
      };
      const destination = select("Property PID", "property", destinations, item => `${item.pid} - ${item.address} (${item.category})`);
      const date = field(form, "Load date", "date", "date");
      const stamp = (input, label, dateOnly = false) => {
        const button = element("button", label, form); button.type = "button"; button.className = "button button-secondary";
        button.addEventListener("click", () => {
          const now = new Date(), local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString();
          input.value = local.slice(0, dateOnly ? 10 : 16);
          input.dispatchEvent(new Event("input", { bubbles: true }));
        });
      };
      stamp(date, "Set to Today", true);
      let pickup = null, dropoff = null, material = null, inWeight = null, exitWeight = null;
      if (settings.pickup) { pickup = field(form, "Pickup date and time", "datetime-local", "pickup"); stamp(pickup, "Set pickup to Now"); }
      if (settings.dropoff) { dropoff = field(form, "Drop-off date and time", "datetime-local", "dropoff"); stamp(dropoff, "Set drop-off to Now"); }
      if (settings.material) material = select("Material", "material", materialsList, item => item.name);
      const weightField = (label, name) => {
        const input = field(form, label, "text", name);
        input.inputMode = "numeric"; input.pattern = "\\d{1,6}"; input.maxLength = 6; input.autocomplete = "off";
        input.title = "Whole number, up to 6 digits"; input.className = "ground-weight-input";
        input.addEventListener("input", () => { input.value = input.value.replace(/\D/g, "").slice(0, 6); showHauled(); });
        return input;
      };
      const hauledLine = element("p", "", form); hauledLine.className = "ground-hauled-total";
      const showHauled = () => {
        hauledLine.textContent = inWeight?.value && exitWeight?.value
          ? `Amount hauled: ${Math.abs(Number(exitWeight.value) - Number(inWeight.value)).toLocaleString("en-US")} lb` : "";
      };
      if (settings.in_weight) inWeight = weightField("In-Weight (lb)", "in_weight");
      if (settings.exit_weight) exitWeight = weightField("Exit-Weight (lb)", "exit_weight");
      form.append(hauledLine);
      const submit = element("button", "Submit load", form); submit.className = "button button-primary"; submit.type = "submit";
      if (!loadId) status.textContent = settings.material ? "Choose an active destination and material." : "Choose an active destination.";
      form.addEventListener("submit", async event => {
        event.preventDefault();
        if (busy || !form.reportValidity()) return;
        if (typeof crypto.randomUUID !== "function") { status.textContent = "Secure submission is unavailable."; return; }
        if (!loadId) {
          const nextId = crypto.randomUUID();
          try { sessionStorage.setItem(pendingKey, nextId); loadId = nextId; }
          catch { status.textContent = "Tab storage is unavailable; load retries cannot be protected."; return; }
        }
        busy = true; submit.disabled = true;
        const inputs = [...form.elements]; inputs.forEach(input => { input.disabled = true; });
        status.textContent = "Saving load.";
        try {
          await call("/staff/loads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
            id: loadId, property_id: destination.value, material_id: material?.value || null, load_date: date.value,
            pickup: pickup?.value || null, dropoff: dropoff?.value || null,
            in_weight: inWeight ? Number(inWeight.value) : null, exit_weight: exitWeight ? Number(exitWeight.value) : null
          }) });
          if (current === epoch && revision === viewRevision) {
            try { sessionStorage.removeItem(pendingKey); }
            catch { status.textContent = "Load saved, but retry information could not be cleared. Check tab storage."; return; }
            form.reset(); showHauled(); pendingControls.replaceChildren(); loadId = ""; status.textContent = "Load saved.";
          }
        } catch (error) {
          if (current === epoch && revision === viewRevision) status.textContent = error?.status === 422
            ? "The load form was changed by your manager. Go back and open New Load again."
            : error?.status === 409
            ? "This retry ID was used for different details. Check the previous load before starting another."
            : "Could not confirm the load. Retry without changing it, or check with your foreman.";
        }
        finally { busy = false; inputs.forEach(input => { input.disabled = false; }); }
      });
    } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not load driver assignment or choices."; }
  }
  async function today() {
    resetView("Today's Loads"); status.textContent = "Loading today's loads.";
    const current = epoch, revision = viewRevision;
    try {
      const rows = await all("/staff/today-loads", "loads");
      if (current !== epoch || revision !== viewRevision) return;
      status.textContent = rows.length ? `${rows.length} load${rows.length === 1 ? "" : "s"} submitted today.` : "No loads submitted today.";
      if (rows.some(row => hauled(row) !== null)) unitSwitch(content, today);
      const groups = new Map();
      rows.forEach(row => { if (!groups.has(row.pid)) groups.set(row.pid, []); groups.get(row.pid).push(row); });
      for (const [pid, loads] of groups) {
        const group = element("section", null, content); element("h3", `PID ${pid}`, group);
        const grid = loadGrid(group, loads);
        const print = element("button", "Print / Save as PDF", group); print.type = "button"; print.className = "button button-secondary";
        print.addEventListener("click", async () => {
          print.disabled = true;
          let latest;
          try { latest = (await all("/staff/today-loads", "loads")).filter(row => row.pid === pid); }
          catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not refresh today's loads for printing."; print.disabled = false; return; }
          if (current !== epoch || revision !== viewRevision) return;
          if (latest.length !== loads.length || latest.some((row, i) => row.id !== loads[i].id)) {
            await today();
            status.textContent = "Today's loads changed. Choose a group again to print."; return;
          }
          const target = get("groundStaffLivePrint"); target.replaceChildren();
          printHeader(target, pid);
          loadGrid(target, grid.currentOrder().rows, { print: true, numbers: grid.currentOrder().numbers });
          document.body.classList.add("printing-ground-staff");
          try { window.print(); } catch { status.textContent = "Could not open the print dialog."; document.body.classList.remove("printing-ground-staff"); target.replaceChildren(); }
          finally { print.disabled = false; }
        });
      }
    } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not load today's loads. Check sign-in and operating timezone."; }
  }
  async function report(byPid) {
    resetView(byPid ? "PID Loads" : "Load History", byPid ? loadHistory : null);
    if (!byPid) {
      const tools = element("div", null, content); tools.className = "ground-history-tools";
      [["Materials", materials], ["PID Loads", () => report(true)], ["Driver Form", driverForm]].forEach(([label, handler]) => {
        action(tools, label, handler);
      });
    }
    const current = epoch, revision = viewRevision, form = element("form", null, content);
    let date;
    date = field(form, byPid ? "Report date (optional)" : "Report date", "date", "date", !byPid);
    if (!byPid) {
      const now = new Date();
      date.value = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    }
    const refresh = element("button", "Refresh", form); refresh.type = "submit"; refresh.className = "button button-secondary";
    unitSwitch(content, () => render());
    const results = element("div", null, content);
    let requestRevision = 0;
    async function render() {
      if (date && !form.reportValidity()) return;
      const requested = ++requestRevision, selectedDate = date?.value;
      results.replaceChildren(); status.textContent = "Loading loads.";
      const path = selectedDate ? `/staff/report?load_date=${encodeURIComponent(selectedDate)}` : "/staff/report";
      const snapshot = async () => {
        const data = await call(path);
        if (!Array.isArray(data.loads)) throw new Error("Invalid report.");
        return data.loads;
      };
      try {
        const rows = await snapshot();
        if (current !== epoch || revision !== viewRevision || requested !== requestRevision || (date && date.value !== selectedDate)) return;
        status.textContent = rows.length ? `${rows.length} load${rows.length === 1 ? "" : "s"}.` : "No loads.";
        if (!byPid && rows.length) {
          const selection = element("fieldset", null, results); element("legend", "Select drivers to print", selection);
          const chosen = new Set(), drivers = new Map(rows.map(row => [row.driver_id, row.driver_name]));
          const allLabel = element("label", null, selection), allBox = element("input", null, allLabel);
          allBox.type = "checkbox"; allLabel.append(document.createTextNode(" Select all drivers"));
          const boxes = [];
          for (const [id, name] of drivers) {
            const label = element("label", null, selection), box = element("input", null, label);
            box.type = "checkbox"; label.append(document.createTextNode(` ${name}`)); boxes.push({ id, box });
            box.addEventListener("change", () => {
              if (box.checked) chosen.add(id); else chosen.delete(id);
              allBox.checked = chosen.size === drivers.size; allBox.indeterminate = chosen.size > 0 && chosen.size < drivers.size;
              selectedPrint.disabled = chosen.size === 0;
            });
          }
          const selectedPrint = element("button", "Print Selected / Save as PDF", selection);
          selectedPrint.type = "button"; selectedPrint.className = "button button-secondary"; selectedPrint.disabled = true;
          allBox.addEventListener("change", () => {
            chosen.clear(); boxes.forEach(({ id, box }) => { box.checked = allBox.checked; if (box.checked) chosen.add(id); });
            allBox.indeterminate = false; selectedPrint.disabled = chosen.size === 0;
          });
          selectedPrint.addEventListener("click", async () => {
            if (!chosen.size) return;
            selectedPrint.disabled = true;
            const ids = new Set(chosen), selected = rows.filter(row => ids.has(row.driver_id));
            try {
              const latest = (await snapshot()).filter(row => ids.has(row.driver_id));
              if (current !== epoch || revision !== viewRevision || requested !== requestRevision || date.value !== selectedDate) return;
              if (latest.length !== selected.length || latest.some((row, i) => row.id !== selected[i].id)) {
                await render(); status.textContent = "Loads changed. Choose drivers again to print."; return;
              }
              const target = get("groundStaffLivePrint"); target.replaceChildren();
              printHeader(target);
              loadGrid(target, selected, { print: true });
              document.body.classList.add("printing-ground-staff");
              try { window.print(); } catch { status.textContent = "Could not open the print dialog."; document.body.classList.remove("printing-ground-staff"); target.replaceChildren(); }
            } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not refresh loads for printing."; }
            finally { selectedPrint.disabled = chosen.size === 0; }
          });
        }
        if (byPid && rows.length) {
          const totals = new Map();
          for (const row of rows) {
            const entry = totals.get(row.pid) || { loads: 0, weighed: 0, hauled: 0 };
            entry.loads++;
            if (hauled(row) !== null) { entry.weighed++; entry.hauled += hauled(row); }
            totals.set(row.pid, entry);
          }
          const summary = element("section", null, results); summary.className = "ground-weight-summary";
          element("h3", "Weight hauled by PID", summary);
          const scroll = element("div", null, summary), table = element("table", null, scroll);
          scroll.className = "ground-load-scroll"; table.className = "ground-load-grid";
          const headRow = element("tr", null, element("thead", null, table));
          ["PID", "Loads", "Weighed loads", `Amount Hauled (${unitName()})`].forEach(label => element("th", label, headRow));
          const body = element("tbody", null, table);
          for (const [pid, entry] of totals) {
            const line = element("tr", null, body);
            [["PID", pid], ["Loads", entry.loads], ["Weighed loads", entry.weighed],
              [`Amount Hauled (${unitName()})`, entry.weighed ? weight(entry.hauled) : ""]].forEach(([label, value]) => {
              const cell = element("td", String(value), line); cell.dataset.label = label;
              if (label.startsWith("Amount Hauled")) cell.className = "ground-hauled";
            });
          }
          const grand = [...totals.values()].reduce((sum, entry) => sum + entry.hauled, 0);
          element("p", `All PIDs: ${rows.length} load${rows.length === 1 ? "" : "s"}, ${weightWithUnit(grand)} hauled.`, summary).className = "ground-hauled-total";
          makeSortable(table, [{ label: "PID" }, { label: "Loads", type: "number" }, { label: "Weighed loads", type: "number" },
            { label: `Amount Hauled (${unitName()})`, type: "number" }]);
        }
        const groups = new Map();
        for (const row of rows) {
          const key = byPid ? row.pid : `${row.driver_id}\u0000${row.pid}`;
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(row);
        }
        for (const groupRows of groups.values()) {
          const first = groupRows[0], group = element("section", null, results);
          const heading = byPid ? `PID ${first.pid}` : `${first.driver_name} - PID ${first.pid}`;
          element("h3", heading, group);
          if (byPid) {
            const totals = new Map();
            groupRows.forEach(row => totals.set(row.material || "No material", (totals.get(row.material || "No material") || 0) + 1));
            const summary = element("ul", null, group);
            for (const [material, count] of totals) element("li", `${material}: ${count}`, summary);
          }
          const grid = loadGrid(group, groupRows);
          const print = element("button", "Print / Save as PDF", group); print.type = "button"; print.className = "button button-secondary";
          print.addEventListener("click", async () => {
            print.disabled = true;
            try {
              const latest = (await snapshot()).filter(row => byPid ? row.pid === first.pid
                : row.pid === first.pid && row.driver_id === first.driver_id);
              if (current !== epoch || revision !== viewRevision || requested !== requestRevision || (date && date.value !== selectedDate)) return;
              if (latest.length !== groupRows.length || latest.some((row, i) => row.id !== groupRows[i].id)) {
                await render(); status.textContent = "Loads changed. Choose a group again to print."; return;
              }
              const target = get("groundStaffLivePrint"); target.replaceChildren();
              printHeader(target, first.pid);
              loadGrid(target, grid.currentOrder().rows, { print: true, numbers: grid.currentOrder().numbers });
              document.body.classList.add("printing-ground-staff");
              try { window.print(); } catch { status.textContent = "Could not open the print dialog."; document.body.classList.remove("printing-ground-staff"); target.replaceChildren(); }
            } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not refresh loads for printing."; }
            finally { print.disabled = false; }
          });
        }
      } catch (error) {
        if (current === epoch && revision === viewRevision && requested === requestRevision) {
          status.textContent = error?.status === 422 ? "Report exceeds 10,000 loads. Choose a date." : "Could not load report.";
        }
      }
    }
    form.addEventListener("submit", event => { event.preventDefault(); render(); });
    if (date) date.addEventListener("change", () => { requestRevision++; results.replaceChildren(); status.textContent = "Date changed. Select Refresh."; });
    await render();
  }
  newLoadButton.addEventListener("click", newLoad);
  todayButton.addEventListener("click", today);
  crewButton.addEventListener("click", crew);
  equipmentButton.addEventListener("click", () => equipmentPage());
  historyButton.addEventListener("click", loadHistory);
  propertyButton.addEventListener("click", propertyManagement);
  workButton.addEventListener("click", () => workOrders());
  customersButton.addEventListener("click", () => customers());
  // Messages and Quotes boxes: unread counts refresh on sign-in, every minute and when returning to this screen.
  let inboxTimer = null;
  async function startInbox() {
    const current = epoch;
    if (!window.groundBreakersLiveInbox) return;
    try {
      await window.groundBreakersLiveInbox.start();
      if (current !== epoch) return;
      inboxBoxes.hidden = false;
      clearInterval(inboxTimer);
      inboxTimer = setInterval(() => { if (!home.classList.contains("hidden")) window.groundBreakersLiveInbox.refreshCounts().catch(() => {}); }, 60000);
    } catch { if (current === epoch) inboxBoxes.hidden = true; }
  }
  inboxBoxes.querySelectorAll("[data-ground-inbox]").forEach(box => box.addEventListener("click", () => {
    try { window.groundBreakersLiveInbox.open(box.dataset.groundInbox, true); }
    catch { get("groundStaffLiveHomeStatus").textContent = "Messages and quotes are unavailable right now."; }
  }));
  new MutationObserver(() => {
    if (!home.classList.contains("hidden") && !inboxBoxes.hidden) window.groundBreakersLiveInbox?.refreshCounts().catch(() => {});
  }).observe(home, { attributes: true, attributeFilter: ["class"] });

  // ---------- Customers ----------
  async function customers() {
    resetView("Customers"); const current = epoch, revision = viewRevision;
    const toolbar = element("div", null, content); toolbar.className = "ground-crew-toolbar";
    action(toolbar, "Add Customer", () => customerEditor(null)).className = "button button-primary";
    const searchLabel = element("label", "Search ", toolbar); searchLabel.className = "ground-crew-filter";
    const search = element("input", null, searchLabel); search.type = "search"; search.placeholder = "Name, phone, PID…";
    status.textContent = "Loading customers.";
    try {
      const items = await all("/staff/customers", "customers");
      if (current !== epoch || revision !== viewRevision) return;
      status.textContent = items.length ? `${items.length} customer${items.length === 1 ? "" : "s"}.` : "No customers yet. Add one, or use Make customer on a message or quote.";
      if (!items.length) return;
      const scroll = element("div", null, content); scroll.className = "ground-load-scroll";
      const table = element("table", null, scroll); table.className = "ground-load-grid ground-customer-grid";
      const labels = ["Name", "Phone", "Email", "Address", "PID", "From", "Added", ""];
      const head = element("tr", null, element("thead", null, table));
      labels.forEach(label => element("th", label, head));
      const body = element("tbody", null, table);
      items.forEach(item => {
        const row = element("tr", null, body);
        row.dataset.search = [item.name, item.phone, item.email, item.address, item.pid, item.notes].join(" ").toLowerCase();
        [["Name", item.name], ["Phone", item.phone], ["Email", item.email], ["Address", item.address], ["PID", item.pid],
          ["From", item.source_kind === "quote" ? "Quote" : item.source_kind === "message" ? "Message" : "Added"],
          ["Added", (item.created_at || "").slice(0, 10)]].forEach(([label, value]) => {
          const cell = element("td", value || "", row); cell.dataset.label = label;
        });
        const actions = element("td", null, row); actions.className = "ground-crew-actions";
        action(actions, "View / Edit", () => customerEditor(item));
        action(actions, "New work order", () => workOrderEditor(null, { customer: item }));
      });
      makeSortable(table, labels.map(label => label ? { label, type: label === "Added" ? "date" : "text" } : null));
      search.addEventListener("input", () => {
        const term = search.value.trim().toLowerCase();
        [...body.rows].forEach(row => { row.hidden = !!term && !row.dataset.search.includes(term); });
      });
    } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not load customers."; }
  }
  // source = { entry, kind } when making a customer from a message or quote.
  function customerEditor(existing, source = null) {
    const back = source ? () => window.groundBreakersLiveInbox.open(source.kind, true) : customers;
    resetView(existing ? "View / Edit Customer" : "Add Customer", back);
    const current = epoch, revision = viewRevision, form = element("form", null, content);
    if (source) element("p", `From the ${source.kind} sent by ${source.entry.name}. Check the details, add a PID if you have one, and save.`, form).className = "helper";
    const prefill = existing || (source ? { name: source.entry.name, phone: source.entry.phone, email: source.entry.email,
      address: source.entry.address, notes: source.entry.body } : {});
    const name = labeled(form, "Name", "name", prefill.name, true); name.maxLength = 200;
    const phone = labeled(form, "Phone", "phone", prefill.phone, false, "tel"); phone.maxLength = 100;
    const mail = labeled(form, "Email", "email", prefill.email, false, "email"); mail.maxLength = 254;
    const address = labeled(form, "Address", "address", prefill.address); address.maxLength = 500;
    const pidInput = labeled(form, "PID (optional)", "pid", prefill.pid); pidInput.maxLength = 10;
    const pidList = element("datalist", null, form); pidList.id = `groundCustomerPids${viewRevision}`;
    pidInput.setAttribute("list", pidList.id);
    all("/staff/pids", "pids").then(items => {
      if (current !== epoch || revision !== viewRevision) return;
      items.forEach(item => pidList.append(new Option(item.company ? `${item.pid} - ${item.company}` : item.pid, item.pid)));
    }).catch(() => {});
    const notesLabel = element("label", "Notes", form), notes = element("textarea", null, notesLabel);
    notes.name = "notes"; notes.rows = 5; notes.maxLength = 10000; notes.value = prefill.notes || "";
    const save = element("button", source ? "Save as customer" : "Save Customer", form); save.type = "submit"; save.className = "button button-primary";
    action(form, "Cancel", back);
    form.addEventListener("submit", async event => {
      event.preventDefault(); if (busy || !form.reportValidity()) return;
      if (pidInput.value.trim() && !pidLengthOkay(pidInput.value.trim())) { status.textContent = "PID can be up to 10 characters."; return; }
      busy = true; save.disabled = true; status.textContent = "Saving customer.";
      try {
        await write("/staff/customers", { id: existing?.id || null, source_request_id: source ? source.entry.id : null,
          name: name.value, phone: phone.value, email: mail.value, address: address.value, pid: pidInput.value.trim(), notes: notes.value });
        if (current !== epoch || revision !== viewRevision) return;
        if (source) { window.groundBreakersLiveInbox.open(source.kind, true); return; }
        await customers(); status.textContent = "Customer saved.";
      } catch (error) {
        if (current === epoch && revision === viewRevision) status.textContent = error?.status === 409
          ? "This message or quote is already a customer." : "Could not save the customer. Check the details and try again.";
      } finally { busy = false; save.disabled = false; }
    });
  }
  // ---------- Equipment ----------
  const equipmentStatuses = ["Available", "In Use", "Down for Repair", "Retired"];
  async function equipmentPage() {
    resetView("Equipment"); const current = epoch, revision = viewRevision;
    const toolbar = element("div", null, content); toolbar.className = "ground-crew-toolbar";
    action(toolbar, "Add Equipment", () => equipmentEditor(null)).className = "button button-primary";
    const searchLabel = element("label", "Search ", toolbar); searchLabel.className = "ground-crew-filter";
    const search = element("input", null, searchLabel); search.type = "search"; search.placeholder = "Unit, make, model…";
    status.textContent = "Loading equipment.";
    try {
      const items = await all("/staff/equipment", "equipment");
      if (current !== epoch || revision !== viewRevision) return;
      const inService = items.filter(item => item.status !== "Retired").length;
      status.textContent = items.length ? `${items.length} item${items.length === 1 ? "" : "s"} (${inService} in service).` : "No equipment yet. Add your first item.";
      if (!items.length) return;
      const scroll = element("div", null, content); scroll.className = "ground-load-scroll";
      const table = element("table", null, scroll); table.className = "ground-load-grid ground-equipment-grid";
      const labels = ["Unit #", "Type", "Make", "Model", "Year", "Serial / VIN", "Status", ""];
      const head = element("tr", null, element("thead", null, table));
      labels.forEach(label => element("th", label, head));
      const body = element("tbody", null, table);
      items.forEach(item => {
        const row = element("tr", null, body);
        row.dataset.search = [item.unit, item.type, item.make, item.model, item.year, item.serial, item.status, item.notes].join(" ").toLowerCase();
        [["Unit #", item.unit || "—"], ["Type", item.type], ["Make", item.make], ["Model", item.model], ["Year", item.year ? String(item.year) : ""],
          ["Serial / VIN", item.serial], ["Status", item.status]].forEach(([label, value]) => {
          const cell = element("td", value || "", row); cell.dataset.label = label;
          if (label === "Status") cell.className = `ground-equipment-status ground-equipment-${item.status.toLowerCase().replaceAll(" ", "-")}`;
        });
        const actions = element("td", null, row); actions.className = "ground-crew-actions";
        action(actions, "View / Edit", () => equipmentEditor(item));
      });
      makeSortable(table, labels.map(label => label ? { label, type: label === "Year" ? "number" : "text" } : null));
      search.addEventListener("input", () => {
        const term = search.value.trim().toLowerCase();
        [...body.rows].forEach(row => { row.hidden = !!term && !row.dataset.search.includes(term); });
      });
    } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not load equipment."; }
  }
  function equipmentEditor(existing) {
    resetView(existing ? "View / Edit Equipment" : "Add Equipment", equipmentPage);
    const current = epoch, revision = viewRevision, form = element("form", null, content);
    const unit = labeled(form, "Unit #", "unit", existing?.unit); unit.maxLength = 60;
    const type = labeled(form, "Type (excavator, dump truck, skid steer…)", "type", existing?.type, true); type.maxLength = 100;
    const make = labeled(form, "Make", "make", existing?.make); make.maxLength = 100;
    const model = labeled(form, "Model", "model", existing?.model); model.maxLength = 100;
    const year = labeled(form, "Year", "year", existing?.year ? String(existing.year) : ""); year.inputMode = "numeric";
    year.pattern = "(19|20)\\d{2}"; year.maxLength = 4; year.title = "Four-digit year";
    const serial = labeled(form, "Serial / VIN", "serial", existing?.serial); serial.maxLength = 100;
    const state = choices(form, "Status", "status", equipmentStatuses, existing?.status || "Available");
    const notesLabel = element("label", "Notes", form), notes = element("textarea", null, notesLabel);
    notes.rows = 4; notes.maxLength = 10000; notes.value = existing?.notes || "";
    const save = element("button", "Save Equipment", form); save.type = "submit"; save.className = "button button-primary";
    action(form, "Cancel", equipmentPage);
    form.addEventListener("submit", async event => {
      event.preventDefault(); if (busy || !form.reportValidity()) return;
      busy = true; save.disabled = true; status.textContent = "Saving equipment.";
      try {
        await write("/staff/equipment", { id: existing?.id || null, unit: unit.value, type: type.value, make: make.value, model: model.value,
          year: year.value ? Number(year.value) : null, serial: serial.value, status: state.value, notes: notes.value });
        if (current === epoch && revision === viewRevision) { await equipmentPage(); status.textContent = "Equipment saved."; }
      } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not save the equipment. Check the details and try again."; }
      finally { busy = false; save.disabled = false; }
    });
  }

  // ---------- Work orders ----------
  const workStatuses = ["Open", "In-Progress", "Closed"];
  const money = value => value === null || value === undefined || value === "" ? ""
    : Number(value).toLocaleString("en-US", { style: "currency", currency: "USD" });
  let workFilter = "All";
  const workSort = { col: -1, dir: 1 };
  async function workOrders() {
    resetView("Work Orders"); const current = epoch, revision = viewRevision;
    const toolbar = element("div", null, content); toolbar.className = "ground-crew-toolbar";
    action(toolbar, "New Work Order", () => workOrderEditor(null)).className = "button button-primary";
    const filterLabel = element("label", "Show ", toolbar); filterLabel.className = "ground-crew-filter";
    const filter = element("select", null, filterLabel);
    ["All", ...workStatuses].forEach(value => filter.append(new Option(value === "All" ? "All work orders" : value, value)));
    filter.value = workFilter;
    status.textContent = "Loading work orders.";
    try {
      const [orders, crewList, equipmentList] = await Promise.all([all("/staff/work-orders", "workOrders"),
        all("/staff/crew", "crew"), all("/staff/equipment", "equipment")]);
      if (current !== epoch || revision !== viewRevision) return;
      const crewNames = new Map(crewList.map(item => [item.id, `${item.first_name} ${item.last_name}`]));
      const equipmentNames = new Map(equipmentList.map(item => [item.id, item.unit ? `${item.unit} ${item.type}` : item.type]));
      const groups = Object.fromEntries(workStatuses.map(name => [name, []]));
      orders.forEach(order => (groups[order.status] || groups.Open).push(order));
      Object.values(groups).forEach(list => list.sort((a, b) => Number(b.number) - Number(a.number)));
      status.textContent = orders.length
        ? `${orders.length} work order${orders.length === 1 ? "" : "s"}: ${groups.Open.length} open, ${groups["In-Progress"].length} in progress, ${groups.Closed.length} closed.`
        : "No work orders yet.";
      const lists = element("div", null, content);
      const render = () => {
        lists.replaceChildren();
        for (const name of workStatuses) {
          if (workFilter !== "All" && workFilter !== name) continue;
          const group = element("section", null, lists); group.className = `ground-crew-group ground-work-${name.toLowerCase()}`;
          const quoted = groups[name].reduce((sum, order) => sum + (Number(order.quote_amount) || 0), 0);
          element("h3", `${name} (${groups[name].length})${quoted ? ` — quoted ${money(quoted)}` : ""}`, group);
          if (!groups[name].length) { element("p", `No ${name.toLowerCase()} work orders.`, group).className = "helper"; continue; }
          const scroll = element("div", null, group); scroll.className = "ground-load-scroll";
          const table = element("table", null, scroll); table.className = "ground-load-grid ground-work-grid";
          const labels = ["WO / Invoice", "Customer", "PID", "Work to be done", "Workers", "Equipment", "Scheduled", "Quote", "Status", ""];
          const head = element("tr", null, element("thead", null, table));
          labels.forEach(label => element("th", label, head));
          const body = element("tbody", null, table);
          groups[name].forEach(order => {
            const row = element("tr", null, body);
            const work = order.work.length > 80 ? `${order.work.slice(0, 77)}…` : order.work;
            [["WO / Invoice", `WO-${order.number}\n${order.invoice_number || ""}`],
              ["Customer", [order.customer_name, order.address].filter(Boolean).join("\n")],
              ["PID", order.pid], ["Work to be done", work],
              ["Workers", order.crew_ids.map(id => crewNames.get(id)).filter(Boolean).join(", ")],
              ["Equipment", order.equipment_ids.map(id => equipmentNames.get(id)).filter(Boolean).join(", ")],
              ["Scheduled", order.scheduled_date || ""], ["Quote", money(order.quote_amount)]].forEach(([label, value]) => {
              const cell = element("td", value || "", row); cell.dataset.label = label;
              if (label === "Quote") cell.className = "ground-hauled";
            });
            const statusCell = element("td", null, row); statusCell.dataset.label = "Status";
            const select = element("select", null, statusCell);
            select.setAttribute("aria-label", `Status for WO-${order.number}`);
            workStatuses.forEach(value => select.append(new Option(value, value))); select.value = name;
            select.addEventListener("change", () => changeWorkStatus(order, select, name));
            const actions = element("td", null, row); actions.className = "ground-crew-actions";
            action(actions, "View / Edit", () => workOrderEditor(order));
          });
          makeSortable(table, labels.map(label => !label ? null
            : { label, type: ["WO / Invoice", "Quote"].includes(label) ? "number" : label === "Scheduled" ? "date" : "text" }), workSort, () => render());
        }
      };
      filter.addEventListener("change", () => { workFilter = filter.value; render(); });
      render();
    } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not load work orders."; }
  }
  async function changeWorkStatus(order, select, previous) {
    if (busy) { select.value = previous; return; }
    busy = true; select.disabled = true; status.textContent = `Setting WO-${order.number} to ${select.value}.`;
    const current = epoch, revision = viewRevision;
    try {
      await write("/staff/work-orders/status", { id: order.id, status: select.value });
      if (current === epoch && revision === viewRevision) await workOrders();
    } catch {
      select.value = previous;
      if (current === epoch && revision === viewRevision) status.textContent = "Could not change the status. Refresh and try again.";
    } finally { busy = false; select.disabled = false; }
  }
  // prefill = { customer } when starting from the Customers list.
  async function workOrderEditor(existing, prefill = null) {
    const back = prefill ? customers : workOrders;
    resetView(existing ? `Work Order WO-${existing.number}` : "New Work Order", back);
    const current = epoch, revision = viewRevision;
    status.textContent = "Loading customers, crew and equipment.";
    let customerList = [], crewList = [], equipmentList = [], pidList = [];
    try {
      [customerList, crewList, equipmentList, pidList] = await Promise.all([all("/staff/customers", "customers"),
        all("/staff/crew", "crew"), all("/staff/equipment", "equipment"), all("/staff/pids", "pids").catch(() => [])]);
    } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not load customers, crew or equipment."; return; }
    if (current !== epoch || revision !== viewRevision) return;
    status.textContent = "";
    const form = element("form", null, content); form.className = "ground-work-form";
    if (existing) element("p", `Work order WO-${existing.number} · Invoice ${existing.invoice_number}`, form).className = "ground-work-ids";
    else element("p", "The work order and invoice numbers are assigned when you save.", form).className = "helper";

    const customerSection = element("fieldset", null, form); element("legend", "Customer", customerSection);
    const pickLabel = element("label", "Choose a customer", customerSection), pick = element("select", null, pickLabel);
    pick.append(new Option("— Not in the customer list —", ""));
    [...customerList].sort((a, b) => a.name.localeCompare(b.name))
      .forEach(item => pick.append(new Option(item.pid ? `${item.name} (${item.pid})` : item.name, item.id)));
    const start = existing || (prefill?.customer ? { customer_id: prefill.customer.id, customer_name: prefill.customer.name,
      customer_phone: prefill.customer.phone, customer_email: prefill.customer.email, address: prefill.customer.address,
      pid: prefill.customer.pid } : {});
    pick.value = start.customer_id && customerList.some(item => item.id === start.customer_id) ? start.customer_id : "";
    const name = labeled(customerSection, "Customer name", "customer_name", start.customer_name); name.maxLength = 200;
    const phone = labeled(customerSection, "Phone", "customer_phone", start.customer_phone, false, "tel"); phone.maxLength = 100;
    const mail = labeled(customerSection, "Email", "customer_email", start.customer_email, false, "email"); mail.maxLength = 254;
    const address = labeled(form, "Job address", "address", start.address); address.maxLength = 500;
    const pidInput = labeled(form, "PID (optional)", "pid", start.pid); pidInput.maxLength = 10;
    const pidOptions = element("datalist", null, form); pidOptions.id = `groundWorkPids${viewRevision}`;
    pidInput.setAttribute("list", pidOptions.id);
    pidList.forEach(item => pidOptions.append(new Option(item.company ? `${item.pid} - ${item.company}` : item.pid, item.pid)));
    // Choosing a customer fills in their details (still editable).
    pick.addEventListener("change", () => {
      const chosen = customerList.find(item => item.id === pick.value);
      if (!chosen) return;
      name.value = chosen.name || ""; phone.value = chosen.phone || ""; mail.value = chosen.email || "";
      address.value = chosen.address || ""; if (chosen.pid) pidInput.value = chosen.pid;
      status.textContent = `Filled in ${chosen.name}'s details.`;
    });

    const workLabel = element("label", "Work to be done", form), work = element("textarea", null, workLabel);
    work.rows = 4; work.required = true; work.maxLength = 10000; work.value = existing?.work || "";
    const quote = labeled(form, "Quoted amount ($)", "quote_amount",
      existing?.quote_amount !== null && existing?.quote_amount !== undefined ? Number(existing.quote_amount).toFixed(2) : "");
    quote.inputMode = "decimal"; quote.pattern = "\\d{1,8}(\\.\\d{1,2})?"; quote.title = "Dollar amount, for example 4850 or 4850.50";
    quote.placeholder = "0.00"; quote.className = "ground-quote-input";
    const scheduled = labeled(form, "Scheduled date", "scheduled_date", existing?.scheduled_date || "", false, "date");
    const state = choices(form, "Status", "status", workStatuses, existing?.status || "Open");

    const picker = (legend, items, selected, describe) => {
      const set = element("fieldset", null, form); set.className = "ground-work-picker"; element("legend", legend, set);
      const boxes = [];
      if (!items.length) element("p", "None added yet.", set).className = "helper";
      items.forEach(item => {
        const wrapper = element("label", null, set), box = element("input", null, wrapper);
        box.type = "checkbox"; box.value = item.id; box.checked = selected.includes(item.id);
        wrapper.append(document.createTextNode(` ${describe(item)}`)); boxes.push(box);
      });
      return () => boxes.filter(box => box.checked).map(box => box.value);
    };
    const activeCrew = crewList.filter(item => item.status !== "Inactive" || existing?.crew_ids?.includes(item.id))
      .sort((a, b) => `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`));
    const chosenCrew = picker("Workers", activeCrew, existing?.crew_ids || [], item => `${item.first_name} ${item.last_name} — ${item.position}`);
    const usableEquipment = equipmentList.filter(item => item.status !== "Retired" || existing?.equipment_ids?.includes(item.id));
    const chosenEquipment = picker("Equipment", usableEquipment, existing?.equipment_ids || [],
      item => [item.unit, item.type, item.make, item.model].filter(Boolean).join(" · ") + (item.status !== "Available" ? ` (${item.status})` : ""));
    const notesLabel = element("label", "Notes", form), notes = element("textarea", null, notesLabel);
    notes.rows = 5; notes.maxLength = 10000; notes.value = existing?.notes || "";
    notes.placeholder = "Gate codes, site contacts, materials, anything the crew should know…";
    const save = element("button", existing ? "Save Work Order" : "Create Work Order", form); save.type = "submit"; save.className = "button button-primary";
    action(form, "Cancel", back);
    form.addEventListener("submit", async event => {
      event.preventDefault(); if (busy || !form.reportValidity()) return;
      if (pidInput.value.trim() && !pidLengthOkay(pidInput.value.trim())) { status.textContent = "PID can be up to 10 characters."; return; }
      const amount = quote.value.trim() ? Number(quote.value.trim()) : null;
      if (amount !== null && (!Number.isFinite(amount) || amount < 0 || amount > 99999999.99)) { status.textContent = "Enter the quote as a dollar amount, like 4850.50."; return; }
      busy = true; save.disabled = true; status.textContent = "Saving work order.";
      try {
        await write("/staff/work-orders", { id: existing?.id || null, status: state.value, customer_id: pick.value || null,
          customer_name: name.value, customer_phone: phone.value, customer_email: mail.value, address: address.value,
          pid: pidInput.value.trim(), work: work.value, notes: notes.value, scheduled_date: scheduled.value || null,
          equipment_ids: chosenEquipment(), crew_ids: chosenCrew(), quote_amount: amount === null ? null : Math.round(amount * 100) / 100 });
        if (current === epoch && revision === viewRevision) { await workOrders(); status.textContent = "Work order saved."; }
      } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not save the work order. Check the details and try again."; }
      finally { busy = false; save.disabled = false; }
    });
  }
  window.groundBreakersMakeSortable = makeSortable;
  get("groundStaffLiveBack").addEventListener("click", () => {
    if (typeof backTo === "function") { backTo(); return; }
    viewRevision++; content.replaceChildren(); showScreen(home.id);
  });
  window.addEventListener("afterprint", () => { document.body.classList.remove("printing-ground-staff"); get("groundStaffLivePrint").replaceChildren(); });
  window.groundBreakersLiveStaff = {
    async start() {
      this.stop();
      const current = epoch, identity = await call("/staff/me");
      if (current !== epoch || !["owner", "foreman", "admin", "truck_driver", "operator", "laborer"].includes(identity.role) ||
          typeof identity.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(identity.id)) throw new Error("Staff access unavailable.");
      role = identity.role;
      pendingKey = `ground-breakers-pending-load:${identity.id}`;
      const loadWorker = ["truck_driver", "operator", "laborer"].includes(role);
      managerButtons.forEach(button => { button.hidden = loadWorker; });
      newLoadButton.hidden = todayButton.hidden = !loadWorker;
      if (!loadWorker) await startInbox();
    },
    canMakeCustomer() { return ["owner", "foreman", "admin"].includes(role); },
    customerFromRequest(entry, kind) {
      if (!["owner", "foreman", "admin"].includes(role)) return;
      customerEditor(null, { entry, kind });
    },
    open() {
      if (!role) throw new Error("Staff access unavailable.");
      showScreen(home.id);
    },
    stop() {
      epoch++; viewRevision++; role = ""; loadId = ""; pendingKey = "";
      managerButtons.forEach(button => { button.hidden = true; }); newLoadButton.hidden = todayButton.hidden = true;
      inboxBoxes.hidden = true; clearInterval(inboxTimer); inboxTimer = null; get("groundStaffLiveHomeStatus").textContent = "";
      window.groundBreakersLiveInbox?.stop();
      content.replaceChildren(); status.textContent = "";
      document.body.classList.remove("printing-ground-staff"); get("groundStaffLivePrint").replaceChildren();
      if (!section.classList.contains("hidden") || !home.classList.contains("hidden")) {
        showScreen(config.ownerMode === true ? "bbbOwnerScreen" : "groundBreakersLoginScreen");
      }
    }
  };
  get("groundStaffLiveExit").addEventListener("click", () => {
    const ownerMode = config.ownerMode === true;
    config.ownerMode = false;
    window.groundBreakersLiveStaff.stop();
    showScreen(ownerMode ? "bbbOwnerScreen" : "groundBreakersScreen");
  });
})();

(() => {
  const config = window.GROUND_BREAKERS_LIVE_CONFIG;
  if (!config || config.login !== true || config.staff !== true ||
      typeof config.getAccessToken !== "function" || typeof config.setSession !== "function" ||
      typeof config.clearSession !== "function" || typeof config.apiBase !== "string" ||
      !/^\/[a-z0-9/_-]+$/i.test(config.apiBase) || config.apiBase.startsWith("//") ||
      (location.hostname === "127.0.0.1" && location.port === "18742")) return;
  const get = id => document.getElementById(id);
  const username = get("groundBreakersLoginUsername"), pin = get("groundBreakersLoginPin");
  const submit = get("groundBreakersLoginSubmit"), notice = document.querySelector(".ground-login-notice");
  username.disabled = pin.disabled = submit.disabled = false;
  notice.setAttribute("role", "status");
  notice.textContent = "Sign in with your Ground Breakers username and four-digit PIN.";
  let busy = false, epoch = 0;
  submit.addEventListener("click", async () => {
    if (busy) return;
    const name = username.value.trim(), secret = pin.value;
    pin.value = "";
    if (!/^[a-z0-9._-]{3,32}$/i.test(name) || !/^\d{4}$/.test(secret)) {
      notice.textContent = "Enter your username and four-digit PIN."; return;
    }
    const current = epoch;
    busy = true; submit.disabled = true; notice.textContent = "Signing in.";
    try {
      const response = await fetch(`${config.apiBase.replace(/\/+$/, "")}/auth/sign-in`, {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: name, pin: secret })
      });
      if (!response.ok) { const error = new Error("Sign-in failed."); error.status = response.status; throw error; }
      const session = await response.json();
      if (current !== epoch) throw new Error("Sign-in changed.");
      if (typeof session.access_token !== "string" || !session.access_token ||
          !Number.isSafeInteger(session.expires_at) || session.expires_at * 1000 <= Date.now()) throw new Error("Invalid session.");
      await config.setSession(session.access_token, session.expires_at);
      if (current !== epoch) throw new Error("Sign-in changed.");
      await window.groundBreakersLiveStaff.start();
      if (current !== epoch) throw new Error("Sign-in changed.");
      window.groundBreakersLiveStaff.open();
      notice.textContent = "Signed in.";
    } catch (error) {
      window.groundBreakersLiveStaff.stop();
      let cleared = true;
      try { await config.clearSession(); } catch { cleared = false; console.error("Ground Breakers session could not be cleared."); }
      if (current === epoch) notice.textContent = !cleared ? "Could not clear the session. Close this browser session and contact Ground Breakers."
        : error?.status === 401 ? "Username or PIN is incorrect."
        : error?.status === 429 ? "Too many attempts. Try again later."
          : "Sign-in is unavailable. Try again later.";
    } finally { busy = false; submit.disabled = false; }
  });
  for (const input of [username, pin]) input.addEventListener("keydown", event => {
    if (event.key === "Enter") { event.preventDefault(); submit.click(); }
  });
  get("groundStaffLiveExit").addEventListener("click", async () => {
    epoch++; pin.value = ""; busy = true; submit.disabled = true;
    try { await config.clearSession(); }
    catch {
      console.error("Ground Breakers session could not be cleared.");
      notice.textContent = "Could not clear the session. Close this browser session and contact Ground Breakers.";
    } finally { busy = false; submit.disabled = false; }
  });
  get("backFromGroundBreakersLogin").addEventListener("click", () => { epoch++; pin.value = ""; });
})();
