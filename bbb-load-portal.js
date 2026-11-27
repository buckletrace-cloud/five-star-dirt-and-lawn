const bbbLoadClient = fiveStarConfigured
  ? window.supabase.createClient(fiveStarConfig.url, fiveStarConfig.anonKey, {
    auth: { storageKey: "bbb-load-auth", persistSession: false, autoRefreshToken: true, detectSessionInUrl: false }
  }) : null;
let bbbLoadMembership = null;
let bbbLoadAccountRole = "";
let bbbLoadAccountCrew = "";
let bbbLoadCompanies = [];
let bbbLoadCompanyId = "";
let bbbLoadEditingCompanyId = "";
let bbbLoadCompanyRequestId = "";
let bbbLoadCrewRequestId = "";
let bbbLoadCompaniesSequence = 0;
let bbbLoadCrewSequence = 0;
let bbbLoadMembersSequence = 0;
let bbbLoadSaving = false;
let bbbLoadAuthPending = false;

function bbbLoadNewId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = [...bytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  showToast("Secure ID generation is unavailable. Use a current browser over HTTPS.");
  return "";
}

function canLeaveBbbLoadForm() {
  if (bbbLoadSaving) {
    showToast("Wait for the current save to finish.");
    return false;
  }
  const openForm = ["bbbLoadCompanyForm", "bbbLoadCrewForm", "bbbLoadAccountForm"].map(id => $(id))
    .find(form => !form.classList.contains("hidden"));
  if (openForm && !window.confirm("Discard the open form and continue?")) return false;
  if (!$("bbbLoadEntryScreen").classList.contains("hidden")) {
    if (bbbEntryPending && !window.confirm("This load may already have been saved. If you leave, ask an admin to check Load History before submitting it again. Leave anyway?")) return false;
    if (!bbbEntryPending &&
        ["bbbEntryPid", "bbbEntryPickup", "bbbEntryDropoff", "bbbEntryPickupTime", "bbbEntryDropoffTime", "bbbEntryMaterial"]
          .some(id => $(id).value) && !window.confirm("Discard the unfinished load and continue?")) return false;
  }
  if (openForm) {
    openForm.reset();
    openForm.classList.add("hidden");
  }
  return true;
}

function clearBbbLoadData() {
  bbbLoadCompaniesSequence++;
  bbbLoadCrewSequence++;
  bbbLoadMembersSequence++;
  bbbLoadCompanies = [];
  bbbLoadCompanyId = "";
  bbbLoadEditingCompanyId = "";
  $("bbbLoadCompaniesList").replaceChildren();
  $("bbbLoadCompanyDetails").replaceChildren();
  $("bbbLoadCrewList").replaceChildren();
  $("bbbLoadMembersList").replaceChildren();
  $("bbbHistoryList").replaceChildren();
  $("bbbHistoryPrint").replaceChildren();
}

function bbbLoadActiveClient() {
  return bbbOwnerSignedIn ? bbbOwnerClient : bbbLoadMembership ? bbbLoadClient : null;
}

function bbbLoadCanManage() {
  return bbbOwnerSignedIn || bbbLoadMembership?.role === "admin";
}

function updateBbbLoadMenu() {
  $("openBbbAdmin").classList.toggle("hidden", !bbbOwnerSignedIn);
  $("openBbbLoadCompanies").classList.toggle("hidden", !bbbLoadCanManage());
  $("openBbbLoadHistory").classList.toggle("hidden", !bbbLoadCanManage());
  $("bbbLoadSignOut").classList.toggle("hidden", !bbbLoadMembership);
  $("bbbLoadCompanyArchiveFilter").classList.toggle("hidden", !bbbOwnerSignedIn);
  $("bbbLoadCompanyArchiveMode").classList.toggle("hidden", !bbbOwnerSignedIn);
  if (!bbbOwnerSignedIn) $("bbbLoadCompanyArchiveMode").value = "active";
}

function bbbLoadError(error, action) {
  console.error(`Could not ${action}.`, error);
  return ["42P01", "PGRST205"].includes(error.code)
    ? "Load Log storage is unavailable. Ask an administrator to inspect the setup before making database changes."
    : `Could not ${action}. Check your connection and account access, then refresh before retrying.`;
}

$("bbbLoadAuthBack").addEventListener("click", () => showScreen("portalHomeScreen"));
$("bbbLoadAuthForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (bbbLoadAuthPending) return;
  const identifier = $("bbbLoadUsername").value.trim();
  const username = identifier.toLowerCase();
  const password = $("bbbLoadPassword").value;
  if (identifier.includes("@")) {
    bbbLoadAuthPending = true;
    $("bbbLoadAuthSubmit").disabled = true;
    $("bbbLoadAuthStatus").textContent = "Signing in...";
    try {
      const signedIn = await signInBbbOwner(identifier, password, message => {
        $("bbbLoadAuthStatus").textContent = message;
      });
      if (signedIn) {
        $("bbbLoadAuthForm").reset();
        $("bbbLoadAuthStatus").textContent = "";
      }
    } finally {
      $("bbbLoadPassword").value = "";
      $("bbbLoadAuthSubmit").disabled = bbbOwnerCleanupFailed;
      bbbLoadAuthPending = false;
    }
    return;
  }
  if (!bbbLoadClient || !/^[a-z0-9._-]{3,32}$/.test(username)) {
    $("bbbLoadAuthStatus").textContent = "Enter a valid username and check that sign-in is configured.";
    return;
  }
  bbbLoadAuthPending = true;
  $("bbbLoadAuthSubmit").disabled = true;
  $("bbbLoadAuthBack").disabled = true;
  $("bbbLoadOwnerRecovery").disabled = true;
  $("homeButton").disabled = true;
  $("bbbLoadAuthStatus").textContent = "Signing in...";
  let hasSession = false;
  let cleanupFailed = false;
  try {
    const encodedUsername = [...username].map(char => char.charCodeAt(0).toString(16).padStart(2, "0")).join("");
    const { data, error } = await bbbLoadClient.auth.signInWithPassword({
      email: `${encodedUsername}@login.bbblog.invalid`, password
    });
    if (error || !data.user) throw new Error("Username or password is incorrect, or the connection is unavailable.");
    hasSession = true;
    const { data: membership, error: roleError } = await bbbLoadClient.from("bbb_load_members")
      .select("company_id,role,crew_id").eq("user_id", data.user.id).maybeSingle();
    if (roleError || !membership || !["admin", "driver"].includes(membership.role)) {
      throw new Error("This account is not linked to a Load Log company.");
    }
    if ($("bbbLoadAuthScreen").classList.contains("hidden")) throw new Error("Sign-in was canceled.");
    bbbLoadMembership = membership;
    $("bbbLoadAuthForm").reset();
    $("bbbLoadAuthStatus").textContent = "";
    updateBbbLoadMenu();
    showScreen("bbbLoadMenuScreen");
  } catch (error) {
    console.error("Load Log sign-in failed.", error);
    if (hasSession && !bbbLoadMembership) {
      const { error: signOutError } = await bbbLoadClient.auth.signOut({ scope: "local" });
      if (signOutError) {
        console.error("Could not clear Load Log sign-in.", signOutError);
        cleanupFailed = true;
        $("bbbLoadAuthStatus").textContent = "Could not clear the sign-in. Reload before trying again.";
        $("bbbLoadPassword").value = "";
        return;
      }
    }
    $("bbbLoadAuthStatus").textContent = error.message || "Could not sign in.";
  } finally {
    $("bbbLoadPassword").value = "";
    $("bbbLoadAuthSubmit").disabled = cleanupFailed;
    $("bbbLoadAuthBack").disabled = false;
    $("bbbLoadOwnerRecovery").disabled = false;
    $("homeButton").disabled = false;
    bbbLoadAuthPending = false;
  }
});
$("bbbLoadSignOut").addEventListener("click", async () => {
  if (!bbbLoadClient || !canLeaveBbbLoadForm()) return;
  $("bbbLoadSignOut").disabled = true;
  try {
    const { error } = await bbbLoadClient.auth.signOut({ scope: "local" });
    if (error) throw error;
    bbbLoadMembership = null;
    clearBbbLoadData();
    updateBbbLoadMenu();
    showScreen("portalHomeScreen");
  } catch (error) {
    console.error("Could not sign out of Load Log.", error);
    showToast("Could not sign out. Check your connection and try again.");
  } finally {
    $("bbbLoadSignOut").disabled = false;
  }
});

async function refreshBbbLoadCompanies() {
  const client = bbbLoadActiveClient();
  if (!client || !bbbLoadCanManage()) return;
  const sequence = ++bbbLoadCompaniesSequence;
  const current = () => bbbLoadActiveClient() === client && sequence === bbbLoadCompaniesSequence;
  const archived = bbbOwnerSignedIn && $("bbbLoadCompanyArchiveMode").value === "archived";
  $("bbbLoadRefreshCompanies").disabled = true;
  $("bbbLoadAddCompany").disabled = true;
  $("bbbLoadCompaniesStatus").textContent = "Loading companies...";
  try {
    const rows = [];
    for (let offset = 0; ; offset += 500) {
      let query = client.from("bbb_load_companies").select("id,name,contact_person,phone,email,address,notes");
      query = archived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
      const { data, error } = await query.order("name").order("id").range(offset, offset + 499);
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error("Company records were not returned.");
      rows.push(...data);
      if (data.length < 500) break;
    }
    if (!current()) return;
    bbbLoadCompanies = rows;
    $("bbbLoadCompaniesList").innerHTML = rows.length ? rows.map(company => `
      <article class="panel bbb-load-company-card">
        <h3>${escapeHtml(company.name)}</h3>
        <dl class="bbb-load-company-details">${[
          ["Contact person", company.contact_person], ["Phone", company.phone],
          ["Email", company.email], ["Address", company.address], ["Notes", company.notes]
        ].map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value || "Not provided")}</dd></div>`).join("")}</dl>
        <div class="crew-edit-actions">
          ${!archived ? `<button class="button button-secondary" type="button" data-bbb-company-view="${escapeHtml(company.id)}">View</button>` : ""}
          ${bbbOwnerSignedIn && !archived ? `<button class="button button-secondary" type="button" data-bbb-company-edit="${escapeHtml(company.id)}">Edit</button>` : ""}
          ${bbbOwnerSignedIn ? `<button class="button button-secondary" type="button" data-bbb-item-type="company" data-bbb-item-id="${escapeHtml(company.id)}" data-bbb-archived="${archived}">${archived ? "Restore" : "Archive"}</button>` : ""}
        </div>
      </article>`).join("") : '<p class="helper">No companies added yet.</p>';
    $("bbbLoadCompaniesStatus").textContent = `${rows.length} compan${rows.length === 1 ? "y" : "ies"}.`;
    $("bbbLoadAddCompany").disabled = !bbbOwnerSignedIn;
    $("bbbLoadAddCompany").classList.toggle("hidden", !bbbOwnerSignedIn);
  } catch (error) {
    if (current()) {
      bbbLoadCompanies = [];
      $("bbbLoadCompaniesList").replaceChildren();
      $("bbbLoadCompaniesStatus").textContent = bbbLoadError(error, "load companies");
    } else console.error("Could not load companies.", error);
  } finally {
    if (current()) $("bbbLoadRefreshCompanies").disabled = false;
  }
}

function openBbbLoadCompanyForm(company) {
  if (!bbbOwnerSignedIn) return;
  if (!canLeaveBbbLoadForm()) return;
  bbbLoadEditingCompanyId = company?.id || "";
  bbbLoadCompanyRequestId = company?.id || bbbLoadNewId();
  if (!bbbLoadCompanyRequestId) return;
  $("bbbLoadCompanyForm").reset();
  $("bbbLoadCompanyFormTitle").textContent = company ? "Edit Company" : "Add Company";
  $("bbbLoadCompanyName").value = company?.name || "";
  $("bbbLoadCompanyContact").value = company?.contact_person || "";
  $("bbbLoadCompanyPhone").value = company?.phone || "";
  $("bbbLoadCompanyEmail").value = company?.email || "";
  $("bbbLoadCompanyAddress").value = company?.address || "";
  $("bbbLoadCompanyNotes").value = company?.notes || "";
  $("bbbLoadCompanyFormStatus").textContent = "";
  $("bbbLoadCompanyForm").classList.remove("hidden");
  $("bbbLoadCompanyName").focus();
}

async function openBbbLoadCompany(company) {
  if (!canLeaveBbbLoadForm()) return;
  bbbLoadCompanyId = company.id;
  $("bbbLoadCompanyViewTitle").textContent = company.name;
  const details = [
    ["Contact person", company.contact_person], ["Phone", company.phone],
    ["Email", company.email], ["Address", company.address], ["Notes", company.notes]
  ];
  $("bbbLoadCompanyDetails").innerHTML = `<dl class="bbb-load-company-details">${details.map(([label, value]) =>
    `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value || "Not provided")}</dd></div>`).join("")}</dl>
    ${bbbOwnerSignedIn ? '<button class="button button-secondary" type="button" id="bbbLoadEditViewedCompany">Edit Company</button>' : ""}`;
  $("bbbLoadEditViewedCompany")?.addEventListener("click", () => {
    if (!canLeaveBbbLoadForm()) return;
    showScreen("bbbLoadCompaniesScreen");
    openBbbLoadCompanyForm(company);
  });
  $("bbbLoadAdminAccountArea").classList.toggle("hidden", !bbbOwnerSignedIn);
  $("bbbLoadCrewArchiveMode").value = "active";
  showScreen("bbbLoadCompanyViewScreen");
  await Promise.all([refreshBbbLoadCrew(), refreshBbbLoadMembers()]);
}

async function refreshBbbLoadCrew() {
  const client = bbbLoadActiveClient();
  if (!client || !bbbLoadCanManage() || !bbbLoadCompanyId) return;
  const companyId = bbbLoadCompanyId;
  const sequence = ++bbbLoadCrewSequence;
  const current = () => bbbLoadActiveClient() === client && bbbLoadCompanyId === companyId && sequence === bbbLoadCrewSequence;
  const archived = $("bbbLoadCrewArchiveMode").value === "archived";
  $("bbbLoadAddCrew").disabled = true;
  $("bbbLoadCrewStatus").textContent = "Loading crew...";
  $("bbbLoadCrewList").replaceChildren();
  try {
    const rows = [];
    for (let offset = 0; ; offset += 500) {
      let query = client.from("bbb_load_crew")
        .select("id,first_name,last_name,truck_number,dot_number,phone").eq("company_id", companyId);
      query = archived ? query.not("archived_at", "is", null) : query.is("archived_at", null);
      const { data, error } = await query.order("last_name").order("first_name").order("id").range(offset, offset + 499);
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error("Crew records were not returned.");
      rows.push(...data);
      if (data.length < 500) break;
    }
    if (!current()) return;
    $("bbbLoadCrewList").innerHTML = rows.length ? rows.map(member => `
      <article class="bbb-load-crew-card">
        <strong>${escapeHtml(`${member.first_name} ${member.last_name}`)}</strong>
        <p class="helper">Truck: ${escapeHtml(member.truck_number || "Not provided")} &middot;
          DOT: ${escapeHtml(member.dot_number || "Not provided")} &middot;
          Phone: ${escapeHtml(member.phone || "Not provided")}</p>
        ${!archived ? `<button class="button button-secondary" type="button" data-bbb-create-driver="${escapeHtml(member.id)}"
          data-driver-name="${escapeHtml(`${member.first_name} ${member.last_name}`)}">Create Login</button>` : ""}
        <button class="button button-secondary" type="button" data-bbb-item-type="crew" data-bbb-item-id="${escapeHtml(member.id)}" data-bbb-archived="${archived}">${archived ? "Restore" : "Archive"}</button>
      </article>`).join("") : '<p class="helper">No crew profiles added yet.</p>';
    $("bbbLoadCrewStatus").textContent = `${rows.length} crew profile${rows.length === 1 ? "" : "s"}.`;
    $("bbbLoadAddCrew").disabled = false;
  } catch (error) {
    if (current()) $("bbbLoadCrewStatus").textContent = bbbLoadError(error, "load crew");
    else console.error("Could not load crew.", error);
  }
}

async function refreshBbbLoadMembers() {
  const client = bbbLoadActiveClient();
  const companyId = bbbLoadCompanyId;
  if (!client || !bbbLoadCanManage() || !companyId) return;
  const sequence = ++bbbLoadMembersSequence;
  const current = () => bbbLoadActiveClient() === client && bbbLoadCompanyId === companyId && sequence === bbbLoadMembersSequence;
  $("bbbLoadMembersList").replaceChildren();
  $("bbbLoadMembersStatus").textContent = "Loading logins...";
  try {
    const data = [];
    for (let offset = 0; ; offset += 500) {
      const { data: page, error } = await client.rpc("bbb_load_list_members", { p_company: companyId }).range(offset, offset + 499);
      if (error) throw error;
      if (!Array.isArray(page)) throw new Error("Logins were not returned.");
      data.push(...page);
      if (page.length < 500) break;
    }
    if (!current()) return;
    $("bbbLoadMembersList").innerHTML = data.length ? data.map(member => `
      <article class="bbb-load-crew-card">
        <strong>${escapeHtml(member.username)}</strong>
        <p class="helper">${escapeHtml(member.role)} &middot; ${member.archived_at ? "Archived" : member.effective_active ? "Active" : "Unavailable: company or crew archived"}</p>
        ${member.owner_account ? '<p class="helper">BBB owner accounts cannot be archived here.</p>' : `<button class="button button-secondary" type="button" data-bbb-item-type="user" data-bbb-item-id="${escapeHtml(member.user_id)}" data-bbb-archived="${Boolean(member.archived_at)}">${member.archived_at ? "Restore" : "Archive"}</button>`}
      </article>`).join("") : '<p class="helper">No logins found.</p>';
    $("bbbLoadMembersStatus").textContent = `${data.length} login${data.length === 1 ? "" : "s"}.`;
  } catch (error) {
    if (current()) $("bbbLoadMembersStatus").textContent = bbbLoadError(error, "load logins");
    else console.error("Could not load logins.", error);
  }
}

async function setBbbLoadItemArchived(button) {
  const client = bbbLoadActiveClient();
  if (!client || !bbbLoadCanManage() || bbbLoadSaving || !canLeaveBbbLoadForm()) return;
  const type = button.dataset.bbbItemType;
  const archived = button.dataset.bbbArchived === "true";
  const prompt = archived
    ? `Restore this ${type}? Restore its parent first. Eligible logins may regain access.`
    : `Archive this ${type}? Linked history is retained; affected logins lose Load Log access.`;
  if (!window.confirm(prompt)) return;
  const companyId = bbbLoadCompanyId;
  bbbLoadSaving = true;
  button.disabled = true;
  try {
    const { error } = await client.rpc("bbb_load_set_item_archived", {
      p_type: type, p_id: button.dataset.bbbItemId, p_archived: !archived
    });
    if (error) throw error;
    if (client !== bbbLoadActiveClient()) return;
    if (type === "company") await refreshBbbLoadCompanies();
    else if (companyId === bbbLoadCompanyId) await Promise.all([refreshBbbLoadCrew(), refreshBbbLoadMembers()]);
  } catch (error) {
    console.error("Could not update item archive.", error);
    showToast("Could not update the archive. Refresh and check permissions before retrying.");
    button.disabled = false;
  } finally {
    bbbLoadSaving = false;
  }
}

$("openBbbAdmin").addEventListener("click", () => {
  showScreen("bbbOwnerScreen");
});
$("openBbbLoadCompanies").addEventListener("click", () => {
  showScreen("bbbLoadCompaniesScreen");
  refreshBbbLoadCompanies();
});
document.querySelectorAll("[data-bbb-load-back]").forEach(button => button.addEventListener("click", () => {
  if (!canLeaveBbbLoadForm()) return;
  showScreen("bbbLoadMenuScreen");
}));
$("bbbLoadBackToCompanies").addEventListener("click", () => {
  if (!canLeaveBbbLoadForm()) return;
  bbbLoadCrewSequence++;
  showScreen("bbbLoadCompaniesScreen");
  refreshBbbLoadCompanies();
});
$("bbbLoadRefreshCompanies").addEventListener("click", () => {
  if (canLeaveBbbLoadForm()) refreshBbbLoadCompanies();
});
$("bbbLoadCompanyArchiveMode").addEventListener("change", () => {
  if (canLeaveBbbLoadForm()) refreshBbbLoadCompanies();
  else $("bbbLoadCompanyArchiveMode").value = $("bbbLoadCompanyArchiveMode").value === "active" ? "archived" : "active";
});
$("bbbLoadCrewArchiveMode").addEventListener("change", () => {
  if (canLeaveBbbLoadForm()) refreshBbbLoadCrew();
  else $("bbbLoadCrewArchiveMode").value = $("bbbLoadCrewArchiveMode").value === "active" ? "archived" : "active";
});
$("bbbLoadAddCompany").addEventListener("click", () => openBbbLoadCompanyForm(null));
$("bbbLoadCancelCompany").addEventListener("click", () => {
  if (!canLeaveBbbLoadForm()) return;
  $("bbbLoadAddCompany").focus();
});
$("bbbLoadCompaniesList").addEventListener("click", event => {
  if (!(event.target instanceof Element)) return;
  const archive = event.target.closest("[data-bbb-item-type]");
  if (archive) { setBbbLoadItemArchived(archive); return; }
  const button = event.target.closest("[data-bbb-company-view], [data-bbb-company-edit]");
  if (!button) return;
  const company = bbbLoadCompanies.find(row => row.id === (button.dataset.bbbCompanyView || button.dataset.bbbCompanyEdit));
  if (!company) return;
  if (button.dataset.bbbCompanyView) openBbbLoadCompany(company);
  else openBbbLoadCompanyForm(company);
});
$("bbbLoadCompanyForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (bbbLoadSaving || !bbbOwnerSignedIn || !bbbOwnerClient) return;
  const name = $("bbbLoadCompanyName").value.trim();
  if (!name) {
    $("bbbLoadCompanyFormStatus").textContent = "Enter a company name.";
    return;
  }
  const company = {
    name,
    contact_person: $("bbbLoadCompanyContact").value.trim(),
    phone: $("bbbLoadCompanyPhone").value.trim(),
    email: $("bbbLoadCompanyEmail").value.trim(),
    address: $("bbbLoadCompanyAddress").value.trim(),
    notes: $("bbbLoadCompanyNotes").value.trim()
  };
  bbbLoadSaving = true;
  $("bbbLoadSaveCompany").disabled = true;
  $("bbbLoadCompanyFormStatus").textContent = "Saving...";
  try {
    const query = bbbLoadEditingCompanyId
      ? bbbOwnerClient.from("bbb_load_companies").update(company).eq("id", bbbLoadEditingCompanyId)
      : bbbOwnerClient.from("bbb_load_companies").insert({ id: bbbLoadCompanyRequestId, ...company });
    const { data, error } = await query.select("id").maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("The company was not saved.");
    $("bbbLoadCompanyForm").reset();
    $("bbbLoadCompanyForm").classList.add("hidden");
    await refreshBbbLoadCompanies();
  } catch (error) {
    $("bbbLoadCompanyFormStatus").textContent = bbbLoadError(error, "save the company");
  } finally {
    bbbLoadSaving = false;
    $("bbbLoadSaveCompany").disabled = false;
  }
});
$("bbbLoadAddCrew").addEventListener("click", () => {
  if (!canLeaveBbbLoadForm()) return;
  bbbLoadCrewRequestId = bbbLoadNewId();
  if (!bbbLoadCrewRequestId) return;
  $("bbbLoadCrewForm").reset();
  $("bbbLoadCrewFormStatus").textContent = "";
  $("bbbLoadCrewForm").classList.remove("hidden");
  $("bbbLoadCrewFirst").focus();
});
$("bbbLoadCancelCrew").addEventListener("click", () => {
  if (!canLeaveBbbLoadForm()) return;
  $("bbbLoadAddCrew").focus();
});
$("bbbLoadCrewForm").addEventListener("submit", async event => {
  event.preventDefault();
  const client = bbbLoadActiveClient();
  if (bbbLoadSaving || !client || !bbbLoadCanManage() || !bbbLoadCompanyId) return;
  const firstName = $("bbbLoadCrewFirst").value.trim();
  const lastName = $("bbbLoadCrewLast").value.trim();
  if (!firstName || !lastName) {
    $("bbbLoadCrewFormStatus").textContent = "Enter a first and last name.";
    return;
  }
  bbbLoadSaving = true;
  $("bbbLoadSaveCrew").disabled = true;
  $("bbbLoadCrewFormStatus").textContent = "Saving...";
  try {
    const { data, error } = await client.from("bbb_load_crew").insert({
      id: bbbLoadCrewRequestId, company_id: bbbLoadCompanyId, first_name: firstName, last_name: lastName,
      truck_number: $("bbbLoadCrewTruck").value.trim(), dot_number: $("bbbLoadCrewDot").value.trim(),
      phone: $("bbbLoadCrewPhone").value.trim()
    }).select("id").maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("The crew profile was not saved.");
    $("bbbLoadCrewForm").reset();
    $("bbbLoadCrewForm").classList.add("hidden");
    await refreshBbbLoadCrew();
  } catch (error) {
    $("bbbLoadCrewFormStatus").textContent = bbbLoadError(error, "save the crew profile");
  } finally {
    bbbLoadSaving = false;
    $("bbbLoadSaveCrew").disabled = false;
  }
});

function openBbbLoadAccount(role, crewId, title) {
  if (!bbbLoadCanManage() || !canLeaveBbbLoadForm()) return;
  bbbLoadAccountRole = role;
  bbbLoadAccountCrew = crewId;
  $("bbbLoadAccountForm").reset();
  $("bbbLoadAccountTitle").textContent = title;
  $("bbbLoadAccountStatus").textContent = "";
  $("bbbLoadAccountForm").classList.remove("hidden");
  $("bbbLoadAccountUsername").focus();
}
function bbbLoadPasswordValid(password) {
  return [...password].length >= 12 && new TextEncoder().encode(password).length <= 72;
}
$("bbbLoadCreateAdmin").addEventListener("click", () => {
  if (bbbOwnerSignedIn) openBbbLoadAccount("admin", "", "Create Company Admin Login");
});
$("bbbLoadCrewList").addEventListener("click", event => {
  if (!(event.target instanceof Element)) return;
  const archive = event.target.closest("[data-bbb-item-type]");
  if (archive) { setBbbLoadItemArchived(archive); return; }
  const button = event.target.closest("[data-bbb-create-driver]");
  if (button) openBbbLoadAccount("driver", button.dataset.bbbCreateDriver, `Create Login for ${button.dataset.driverName}`);
});
$("bbbLoadMembersList").addEventListener("click", event => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("[data-bbb-item-type]");
  if (button) setBbbLoadItemArchived(button);
});
$("bbbLoadAccountCancel").addEventListener("click", canLeaveBbbLoadForm);
$("bbbLoadAccountForm").addEventListener("submit", async event => {
  event.preventDefault();
  const client = bbbLoadActiveClient();
  if (!client || !bbbLoadCanManage() || bbbLoadSaving) return;
  const password = $("bbbLoadAccountPassword").value;
  if (!bbbLoadPasswordValid(password)) {
    $("bbbLoadAccountStatus").textContent = "Password must be at least 12 characters and no more than 72 UTF-8 bytes.";
    return;
  }
  bbbLoadSaving = true;
  $("bbbLoadAccountSave").disabled = true;
  $("bbbLoadAccountStatus").textContent = "Creating login...";
  try {
    const { data, error } = await client.functions.invoke("bbb-load-accounts", {
      body: { companyId: bbbLoadCompanyId, role: bbbLoadAccountRole, crewId: bbbLoadAccountCrew,
        username: $("bbbLoadAccountUsername").value.trim(), password }
    });
    if (error) {
      console.error("Could not confirm Load Log login creation.", error);
      if (error.context instanceof Response) {
        let detail;
        try {
          detail = await error.context.json();
        } catch (parseError) {
          console.error("Could not read the account creation response.", parseError);
        }
        throw new Error(detail?.error || "Could not confirm login creation. Ask an administrator to check before retrying.");
      }
      throw new Error("Could not confirm login creation. Ask an administrator to check before retrying.");
    }
    if (!data?.ok) throw new Error("Could not confirm login creation. Ask an administrator to check before retrying.");
    $("bbbLoadAccountForm").reset();
    $("bbbLoadAccountForm").classList.add("hidden");
    $("bbbLoadCrewStatus").textContent = "Login created. Give the username and password to the user securely.";
    await refreshBbbLoadMembers();
  } catch (error) {
    console.error("Could not create Load Log login.", error);
    $("bbbLoadAccountStatus").textContent = error.message || "Could not create login. Check the connection and setup.";
  } finally {
    bbbLoadSaving = false;
    $("bbbLoadAccountSave").disabled = false;
  }
});
