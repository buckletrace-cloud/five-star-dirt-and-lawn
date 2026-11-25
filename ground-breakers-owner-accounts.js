(() => {
  const config = window.GROUND_BREAKERS_OWNER_ACCOUNTS_CONFIG;
  if (!config || config.enabled !== true || typeof config.apiBase !== "string" ||
      !/^\/[a-z0-9/_-]+$/i.test(config.apiBase) || config.apiBase.startsWith("//") ||
      (location.hostname === "127.0.0.1" && location.port === "18742")) return;
  const base = config.apiBase.replace(/\/+$/, "");
  const button = document.createElement("button"), screen = document.createElement("section");
  button.type = "button"; button.className = "button button-secondary";
  button.textContent = "Ground Breakers staff accounts";
  document.getElementById("bbbOwnerScreen").append(button);
  screen.id = "groundOwnerAccountsScreen"; screen.className = "screen hidden";
  screen.innerHTML = `<div class="section-heading"><h2>Ground Breakers staff accounts</h2>
    <button id="groundOwnerAccountsBack" class="button button-secondary" type="button">Back to owner area</button></div>
    <div class="panel"><p>Account creation and password changes are not configured yet.</p>
    <p>Suspension blocks Ground Breakers access, but provider session revocation is not yet verified.</p>
    <button id="groundOwnerAccountsRefresh" class="button button-secondary" type="button">Refresh</button>
    <p id="groundOwnerAccountsStatus" role="status" aria-live="polite"></p><div id="groundOwnerAccountsList"></div></div>`;
  document.getElementById("bbbOwnerScreen").after(screen);
  screens.push(screen.id);
  const status = document.getElementById("groundOwnerAccountsStatus"), list = document.getElementById("groundOwnerAccountsList");
  let generation = 0, busyRevision = null;
  const current = revision => bbbOwnerSignedIn && revision === generation && !screen.classList.contains("hidden");
  async function call(path, options = {}) {
    const revision = generation;
    if (!current(revision)) throw new Error("Owner sign-in required.");
    const session = await verifyBbbOwner();
    if (!current(revision) || typeof session.access_token !== "string" || !session.access_token) throw new Error("Owner sign-in changed.");
    const result = await fetch(`${base}${path}`, {
      ...options, headers: { ...options.headers, Authorization: `Bearer ${session.access_token}` },
      credentials: "same-origin", cache: "no-store"
    });
    if (!current(revision) || !result.ok) throw new Error("Account request unavailable.");
    return result.json();
  }
  async function refresh() {
    if (busyRevision !== null) return;
    const revision = ++generation;
    busyRevision = revision; list.replaceChildren(); status.textContent = "Loading accounts.";
    try {
      const result = await call("/owner/accounts");
      if (!current(revision)) return;
      if (!Array.isArray(result.accounts)) throw new Error("Invalid account list.");
      for (const account of result.accounts) {
        const row = document.createElement("p"), label = document.createElement("span"), suspend = document.createElement("button");
        label.textContent = `${account.username} (${account.role.replace("_", " ")}) — ${account.active ? "Active" : "Suspended"} `;
        suspend.type = "button"; suspend.className = "button button-secondary"; suspend.textContent = "Suspend";
        suspend.disabled = !account.active;
        suspend.addEventListener("click", async () => {
          if (busyRevision !== null || !current(revision) || !window.confirm(`Suspend ${account.username}?`)) return;
          busyRevision = revision; suspend.disabled = true; status.textContent = "Suspending account.";
          try {
            const result = await call("/owner/accounts/suspend", {
              method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user_id: account.user_id })
            });
            if (!current(revision)) return;
            if (!["suspended", "already_suspended"].includes(result.status)) throw new Error("Suspension not confirmed.");
            label.textContent = `${account.username} (${account.role.replace("_", " ")}) — Suspended `;
            status.textContent = "Ground Breakers access is suspended. Provider session revocation is not verified.";
          } catch {
            if (current(revision)) status.textContent = "Could not confirm suspension. Refresh before retrying.";
          } finally { if (busyRevision === revision) busyRevision = null; if (current(revision)) suspend.disabled = true; }
        });
        row.append(label, suspend); list.append(row);
      }
      status.textContent = result.accounts.length ? "" : "No staff accounts.";
    } catch { if (current(revision)) status.textContent = "Could not load accounts. Check your sign-in and try Refresh."; }
    finally { if (busyRevision === revision) busyRevision = null; }
  }
  button.addEventListener("click", () => { if (bbbOwnerSignedIn) { showScreen(screen.id); void refresh(); } });
  document.getElementById("groundOwnerAccountsRefresh").addEventListener("click", refresh);
  document.getElementById("groundOwnerAccountsBack").addEventListener("click", () => showScreen("bbbOwnerScreen"));
  new MutationObserver(() => {
    if (screen.classList.contains("hidden")) { generation++; busyRevision = null; list.replaceChildren(); status.textContent = ""; }
  }).observe(screen, { attributes: true, attributeFilter: ["class"] });
})();
