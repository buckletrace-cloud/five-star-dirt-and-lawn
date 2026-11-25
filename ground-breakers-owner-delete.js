(() => {
  const config = window.GROUND_BREAKERS_OWNER_DELETE_CONFIG;
  if (!config || config.enabled !== true || typeof config.apiBase !== "string" ||
      !/^\/[a-z0-9/_-]+$/i.test(config.apiBase) || config.apiBase.startsWith("//") ||
      (location.hostname === "127.0.0.1" && location.port === "18742")) return;
  const base = config.apiBase.replace(/\/+$/, "");
  const button = document.createElement("button"), screen = document.createElement("section");
  button.type = "button"; button.className = "button button-secondary"; button.textContent = "Delete Ground Breakers records";
  document.getElementById("bbbOwnerScreen").append(button);
  screen.id = "groundOwnerDeleteScreen"; screen.className = "screen hidden";
  screen.innerHTML = `<div class="section-heading"><h2>Delete Ground Breakers records</h2>
    <button id="groundDeleteBack" class="button button-secondary" type="button">Back to owner area</button></div>
    <div class="panel"><p>Deletion is permanent. Linked records and driver accounts may prevent deletion.</p>
    <label>Record type <select id="groundDeleteKind">
      <option value="load">Loads</option><option value="property">Properties</option><option value="crew">Crew</option>
    </select></label>
    <button id="groundDeleteRefresh" class="button button-secondary" type="button">Refresh</button>
    <p id="groundDeleteStatus" role="status" aria-live="polite"></p><div id="groundDeleteList"></div></div>`;
  document.getElementById("bbbOwnerScreen").after(screen);
  screens.push(screen.id);
  const kind = document.getElementById("groundDeleteKind"), status = document.getElementById("groundDeleteStatus");
  const list = document.getElementById("groundDeleteList"), refreshButton = document.getElementById("groundDeleteRefresh");
  let generation = 0, busy = null;
  const setBusy = value => { busy = value; kind.disabled = value !== null; refreshButton.disabled = value !== null; };
  const current = revision => bbbOwnerSignedIn && revision === generation && !screen.classList.contains("hidden");
  async function call(path, revision, options = {}) {
    if (!current(revision)) throw new Error("Owner sign-in required.");
    const session = await verifyBbbOwner();
    if (!current(revision) || typeof session.access_token !== "string" || !session.access_token) throw new Error("Owner sign-in changed.");
    const result = await fetch(`${base}${path}`, {
      ...options, headers: { ...options.headers, Authorization: `Bearer ${session.access_token}` },
      credentials: "same-origin", cache: "no-store"
    });
    if (!current(revision)) throw new Error("Owner sign-in changed.");
    if (!result.ok) {
      const error = new Error("Request failed."); error.status = result.status; throw error;
    }
    return result.json();
  }
  async function refresh() {
    if (busy !== null) return;
    const revision = ++generation, selectedKind = kind.value;
    setBusy(revision); list.replaceChildren(); status.textContent = "Loading records.";
    try {
      const data = await call(`/owner/records?kind=${encodeURIComponent(selectedKind)}`, revision);
      if (!current(revision)) return;
      if (!Array.isArray(data.records)) throw new Error("Invalid records.");
      for (const record of data.records) {
        const row = document.createElement("p"), label = document.createElement("span"), remove = document.createElement("button");
        label.textContent = `${record.label} (${record.id}) `; remove.type = "button"; remove.className = "button button-secondary";
        remove.textContent = "Delete";
        remove.addEventListener("click", async () => {
          if (busy !== null || !current(revision) || !window.confirm(`Permanently delete this ${selectedKind}?\n\n${record.label}\nID: ${record.id}`)) return;
          setBusy(revision); remove.disabled = true; status.textContent = "Deleting record.";
          try {
            const result = await call("/owner/records/delete", revision, {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ kind: selectedKind, id: record.id, version: record.version, confirm: true })
            });
            if (!current(revision)) return;
            if (result.deleted !== true) throw new Error("Deletion not confirmed.");
            row.remove(); status.textContent = "Record deleted.";
          } catch (error) {
            if (current(revision)) status.textContent = error.status === 409
              ? "The record changed or has related records. Refresh and resolve any links first."
              : "Could not confirm deletion. Refresh before retrying.";
          } finally { if (busy === revision) setBusy(null); }
        });
        row.append(label, remove); list.append(row);
      }
      status.textContent = data.records.length ? "" : "No records.";
    } catch { if (current(revision)) status.textContent = "Could not load records. Check your sign-in and try Refresh."; }
    finally { if (busy === revision) setBusy(null); }
  }
  button.addEventListener("click", () => { if (bbbOwnerSignedIn) { showScreen(screen.id); void refresh(); } });
  refreshButton.addEventListener("click", refresh);
  kind.addEventListener("change", () => { void refresh(); });
  document.getElementById("groundDeleteBack").addEventListener("click", () => showScreen("bbbOwnerScreen"));
  new MutationObserver(() => {
    if (screen.classList.contains("hidden")) { generation++; setBusy(null); list.replaceChildren(); status.textContent = ""; }
  }).observe(screen, { attributes: true, attributeFilter: ["class"] });
})();
