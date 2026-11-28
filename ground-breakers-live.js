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
          ? "This form does not use CAPTCHA." : "Verify to send a request.";
      });
    }, true);
    document.addEventListener("change", event => {
      const input = event.target;
      if (!["groundPhotoPicker", "groundPhotoCamera"].includes(input.id)) return;
      event.stopImmediatePropagation();
      const selected = Array.from(input.files);
      input.value = "";
      if (photos.length + selected.length > 5) return renderPhotos("Please choose no more than 5 photos.");
      if (selected.some(file => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || !file.size || file.size > 2 * 1024 * 1024)) {
        return renderPhotos("Each photo must be a JPEG, PNG or WebP image no larger than 2 MB.");
      }
      photos.push(...selected); requestId = ""; renderPhotos();
    }, true);
    form.addEventListener("input", () => { if (!busy) requestId = ""; }, true);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (busy || !form.reportValidity()) return;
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
    for (const [id, count] of [["groundMessageCount", messages], ["groundQuoteCount", quotes]]) {
      if (!Number.isSafeInteger(count) || count < 0) throw new Error("Invalid inbox count.");
      get(id).textContent = String(count); get(id).classList.toggle("hidden", count === 0);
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
      status.textContent = result.entries.length ? `${result.entries.length} requests shown.` : "No requests.";
      result.entries.forEach(entry => {
        const row = document.createElement("div"), button = document.createElement("button");
        button.type = "button"; button.className = "button button-secondary";
        button.textContent = `${entry.is_read ? "" : "Unread: "}${entry.name}`;
        button.addEventListener("click", () => showDetail(entry));
        row.append(button); list.append(row);
      });
      await refreshCounts();
    } catch { if (current === generation && epoch === authEpoch) status.textContent = "Could not load requests. Check your sign-in and try again."; }
  }
  function showDetail(entry) {
    clearDetail();
    const detail = get("groundLiveInboxDetail");
    for (const [label, value] of [["Name", entry.name], ["Phone", entry.phone], ["Email", entry.email],
      ["Address", entry.address], ["Message", entry.body], ["Received", entry.created_at]]) {
      if (!value) continue;
      const p = document.createElement("p"); p.textContent = `${label}: ${value}`; detail.append(p);
    }
    const readLabel = document.createElement("label"), checkbox = document.createElement("input");
    checkbox.type = "checkbox"; checkbox.checked = entry.is_read === true;
    readLabel.append(checkbox, document.createTextNode(" Read")); detail.append(readLabel);
    checkbox.addEventListener("change", async () => {
      checkbox.disabled = true;
      try {
        await call(`/inbox/${encodeURIComponent(entry.id)}/read`, {
          method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ is_read: checkbox.checked })
        });
        await refresh();
      } catch { checkbox.checked = !checkbox.checked; get("groundLiveInboxStatus").textContent = "Could not update read status."; }
      finally { checkbox.disabled = false; }
    });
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
  get("groundLiveInboxBack").addEventListener("click", () => { clearDetail(); showScreen(backScreen); });
  window.groundBreakersLiveInbox = {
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
      get("groundLiveInboxBack").textContent = fromStaff === true ? "Back to Staff" : "Back to Foreman";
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
  const materialsButton = makeButton("Materials", menu);
  const pidButton = makeButton("PIDs", menu);
  const propertyButton = makeButton("Properties", menu);
  const crewButton = makeButton("Crew Management", menu);
  const historyButton = makeButton("Load History", menu);
  const reportButton = makeButton("PID Loads", menu);
  const messagesButton = makeButton("Messages", menu);
  const quotesButton = makeButton("Quotes", menu);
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
  function loadGrid(parent, rows) {
    const scroll = element("div", null, parent), table = element("table", null, scroll);
    scroll.className = "ground-load-scroll"; table.className = "ground-load-grid";
    const head = element("tr", null, element("thead", null, table));
    ["Load #", "Date", "PID", "Driver", "Truck #", "Pickup", "Drop-off", "Material"].forEach(label => element("th", label, head));
    const body = element("tbody", null, table);
    rows.forEach((row, index) => {
      const line = element("tr", null, body);
      [index + 1, row.load_date, row.pid, row.driver_name, row.truck, timeOnly(row.pickup_local), timeOnly(row.dropoff_local), row.material]
        .forEach(value => element("td", value === null || value === undefined ? "" : String(value), line));
    });
    return table;
  }
  function printHeader(target, pid) {
    element("h1", "Ground Breakers Construction LLC", target).className = "ground-print-title";
    if (pid) element("h2", `PID ${pid}`, target).className = "ground-print-pid";
  }
  function resetView(title) {
    viewRevision++; content.replaceChildren(); status.textContent = ""; get("groundStaffLiveTitle").textContent = title;
    showScreen(section.id);
  }
  async function materials() {
    resetView("Materials"); status.textContent = "Loading materials.";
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
    resetView(`Archived ${label}`);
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
  async function pids() {
    resetView("PIDs"); const current = epoch, revision = viewRevision;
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
    resetView(existing?.id ? "View / Edit PID" : "Add PID");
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
    resetView("Properties"); const current = epoch, revision = viewRevision;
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
    resetView(existing ? "View / Edit Property" : "Add Property");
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
  async function crew() {
    resetView("Crew Management"); const current = epoch, revision = viewRevision;
    action(content, "Add Crew Member", () => crewEditor(null));
    try {
      const [items, versions] = await Promise.all([all("/staff/crew", "crew"), archiveVersions("crew")]);
      if (current !== epoch || revision !== viewRevision) return;
      if (canArchiveItems()) action(content, "Archived Crew", () => archivePage("crew", "Crew", crew));
      status.textContent = items.length ? `${items.length} crew profiles.` : "No crew profiles yet.";
      items.forEach(item => {
        const row = element("div", null, content); element("span", `${item.last_name}, ${item.first_name} - ${item.position} `, row);
        action(row, "View / Edit", () => crewEditor(item));
        if (canArchiveItems()) {
          const version = versions.get(item.id);
          if (!version) throw new Error("Crew archive version unavailable.");
          action(row, "Archive", () => changeArchive("crew",
            { id: item.id, label: `${item.last_name}, ${item.first_name}`, version }, true, crew));
        }
      });
    } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not load crew profiles."; }
  }
  function crewEditor(existing) {
    resetView(existing ? "View / Edit Crew" : "Add Crew Member");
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
    const ownerLogin = role === "owner" && config.login === true;
    let provisionLogin = null, loginUsername = null, loginPin = null;
    if (ownerLogin) {
      const wrapper = element("label", "Create or update crew sign-in", form);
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
      if (!existing?.login_username) element("p", "A four-digit PIN is required when creating a sign-in.", credentials);
    } else if (role === "owner") {
      element("p", "Crew PIN sign-in is unavailable until the Ground Breakers identity service is configured.", form);
    }
    if (existing?.driver_user_id) {
      element("p", "Suspend the existing driver account before unlinking or changing its position.", form);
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
    } else if (!ownerLogin) element("p", "This profile does not create or assign a sign-in account.", form);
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
            status.textContent = `Previous load saved: PID ${previous.pid}, ${previous.load_date}, ${previous.material}.`;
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
      const [assignment, destinations, materialsList] = await Promise.all([
        call("/staff/assignment"), all("/staff/destinations", "destinations"), all("/staff/materials", "materials")
      ]);
      if (current !== epoch || revision !== viewRevision) return;
      if (!assignment.assignment || !destinations.length || !materialsList.length) {
        status.textContent = "A driver assignment, active destination and material are required."; return;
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
      const pickup = field(form, "Pickup date and time", "datetime-local", "pickup");
      stamp(pickup, "Set pickup to Now");
      const dropoff = field(form, "Drop-off date and time", "datetime-local", "dropoff");
      stamp(dropoff, "Set drop-off to Now");
      const material = select("Material", "material", materialsList, item => item.name);
      const submit = element("button", "Submit load", form); submit.className = "button button-primary"; submit.type = "submit";
      if (!loadId) status.textContent = "Choose an active destination and material.";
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
            id: loadId, property_id: destination.value, material_id: material.value, load_date: date.value,
            pickup: pickup.value, dropoff: dropoff.value
          }) });
          if (current === epoch && revision === viewRevision) {
            try { sessionStorage.removeItem(pendingKey); }
            catch { status.textContent = "Load saved, but retry information could not be cleared. Check tab storage."; return; }
            form.reset(); pendingControls.replaceChildren(); loadId = ""; status.textContent = "Load saved.";
          }
        } catch (error) {
          if (current === epoch && revision === viewRevision) status.textContent = error?.status === 409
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
      const groups = new Map();
      rows.forEach(row => { if (!groups.has(row.pid)) groups.set(row.pid, []); groups.get(row.pid).push(row); });
      for (const [pid, loads] of groups) {
        const group = element("section", null, content); element("h3", `PID ${pid}`, group);
        loadGrid(group, loads);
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
          loadGrid(target, loads);
          document.body.classList.add("printing-ground-staff");
          try { window.print(); } catch { status.textContent = "Could not open the print dialog."; document.body.classList.remove("printing-ground-staff"); target.replaceChildren(); }
          finally { print.disabled = false; }
        });
      }
    } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not load today's loads. Check sign-in and operating timezone."; }
  }
  async function report(byPid) {
    resetView(byPid ? "PID Loads" : "Load History");
    const current = epoch, revision = viewRevision, form = element("form", null, content);
    let date;
    date = field(form, byPid ? "Report date (optional)" : "Report date", "date", "date", !byPid);
    if (!byPid) {
      const now = new Date();
      date.value = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    }
    const refresh = element("button", "Refresh", form); refresh.type = "submit"; refresh.className = "button button-secondary";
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
              loadGrid(target, selected);
              document.body.classList.add("printing-ground-staff");
              try { window.print(); } catch { status.textContent = "Could not open the print dialog."; document.body.classList.remove("printing-ground-staff"); target.replaceChildren(); }
            } catch { if (current === epoch && revision === viewRevision) status.textContent = "Could not refresh loads for printing."; }
            finally { selectedPrint.disabled = chosen.size === 0; }
          });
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
            groupRows.forEach(row => totals.set(row.material, (totals.get(row.material) || 0) + 1));
            const summary = element("ul", null, group);
            for (const [material, count] of totals) element("li", `${material}: ${count}`, summary);
          }
          loadGrid(group, groupRows);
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
              loadGrid(target, groupRows);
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
  materialsButton.addEventListener("click", materials); newLoadButton.addEventListener("click", newLoad);
  todayButton.addEventListener("click", today);
  pidButton.addEventListener("click", pids); propertyButton.addEventListener("click", properties);
  crewButton.addEventListener("click", crew);
  historyButton.addEventListener("click", () => report(false));
  reportButton.addEventListener("click", () => report(true));
  async function openInbox(kind) {
    const current = epoch, homeStatus = get("groundStaffLiveHomeStatus");
    messagesButton.disabled = quotesButton.disabled = true;
    homeStatus.textContent = "Checking inbox access.";
    try {
      await window.groundBreakersLiveInbox.start();
      if (current !== epoch) return;
      homeStatus.textContent = "";
      window.groundBreakersLiveInbox.open(kind, true);
    } catch { if (current === epoch) homeStatus.textContent = "Could not verify inbox access."; }
    finally { messagesButton.disabled = quotesButton.disabled = false; }
  }
  messagesButton.addEventListener("click", () => openInbox("message"));
  quotesButton.addEventListener("click", () => openInbox("quote"));
  get("groundStaffLiveBack").addEventListener("click", () => { viewRevision++; content.replaceChildren(); showScreen(home.id); });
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
      materialsButton.hidden = pidButton.hidden = propertyButton.hidden = crewButton.hidden = historyButton.hidden = reportButton.hidden = loadWorker;
      messagesButton.hidden = quotesButton.hidden = loadWorker || !window.groundBreakersLiveInbox;
      newLoadButton.hidden = todayButton.hidden = !loadWorker;
    },
    open() {
      if (!role) throw new Error("Staff access unavailable.");
      showScreen(home.id);
    },
    stop() {
      epoch++; viewRevision++; role = ""; loadId = ""; pendingKey = "";
      materialsButton.hidden = pidButton.hidden = propertyButton.hidden = crewButton.hidden = historyButton.hidden = reportButton.hidden = newLoadButton.hidden = todayButton.hidden = true;
      messagesButton.hidden = quotesButton.hidden = true; get("groundStaffLiveHomeStatus").textContent = "";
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
