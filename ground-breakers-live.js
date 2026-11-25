(() => {
  const config = window.GROUND_BREAKERS_LIVE_CONFIG;
  const localPreview = location.hostname === "127.0.0.1" && location.port === "18742";
  if (!config || localPreview || typeof config.apiBase !== "string" ||
      !/^\/[a-z0-9/_-]+$/i.test(config.apiBase) || config.apiBase.startsWith("//")) return;
  const base = config.apiBase.replace(/\/+$/, "");
  const get = id => document.getElementById(id);
  const submitEnabled = config.submit === true && typeof config.getCaptcha === "function";
  const inboxEnabled = config.inbox === true && typeof config.getAccessToken === "function";
  if (submitEnabled) {
    let kind = "message", photos = [], requestId = "", busy = false, draft = 0;
    const form = get("groundContactForm"), fieldset = get("groundContactFields");
    const status = get("groundContactStatus"), list = get("groundPhotoPreview");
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
      queueMicrotask(() => {
        fieldset.disabled = busy;
        get("groundContactNotice").textContent = "Verify to send a request.";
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
      status.textContent = "Verifying and sending your request.";
      try {
        const token = await config.getCaptcha();
        if (typeof token !== "string" || !token) throw new Error("Verification unavailable.");
        if (currentDraft !== draft || get("groundBreakersContactScreen").classList.contains("hidden")) return;
        const body = new FormData();
        for (const [key, value] of Object.entries({
          kind, name: get("groundContactName").value, phone: get("groundContactPhone").value,
          email: get("groundContactEmail").value, body: get("groundContactMessage").value,
          captcha: token, request_id: requestId
        })) body.append(key, value);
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
      } finally { busy = false; fieldset.disabled = false; }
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
  let activeKind = "message", generation = 0, authEpoch = 0, objectUrls = [];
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
    get(id).addEventListener("click", () => {
      activeKind = kind; get("groundLiveInboxTitle").textContent = kind === "quote" ? "Quotes" : "Messages";
      showScreen(screen.id); refresh();
    });
  }
  get("groundLiveInboxRefresh").addEventListener("click", refresh);
  get("groundLiveInboxBack").addEventListener("click", () => { clearDetail(); showScreen("groundBreakersForemanScreen"); });
  window.groundBreakersLiveInbox = {
    async start() {
      try {
        const epoch = authEpoch;
        await refreshCounts();
        if (epoch !== authEpoch) throw new Error("Sign-in changed.");
        get("groundQuoteShortcut").disabled = false; get("groundMessageShortcut").disabled = false;
        get("groundInboxNotice").textContent = "Messages and quote requests.";
      } catch { this.stop(); throw new Error("Inbox access could not be verified."); }
    },
    stop() {
      authEpoch++;
      clearDetail(); get("groundLiveInboxList").replaceChildren();
      for (const id of ["groundQuoteShortcut", "groundMessageShortcut"]) get(id).disabled = true;
      for (const id of ["groundQuoteCount", "groundMessageCount"]) { get(id).textContent = ""; get(id).classList.add("hidden"); }
      get("groundInboxNotice").textContent = "Messages and quotes are unavailable until Ground Breakers sign-in and inbox access are configured.";
      if (!screen.classList.contains("hidden")) showScreen("groundBreakersLoginScreen");
    }
  };
})();
