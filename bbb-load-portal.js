let bbbAdminOpenedCompany = "";
let bbbAdminWantTab = "";
// Load Log sign-ins are remembered on the device (phones reload pages when switching apps) until
// the person taps Sign Out. The saved sign-in is restored at the end of bbb-load-signup.js.
const bbbLoadClient = fiveStarConfigured
  ? window.supabase.createClient(fiveStarConfig.url, fiveStarConfig.anonKey, {
    auth: { storageKey: "bbb-load-auth", persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  }) : null;
let bbbLoadMembership = null;
let bbbLoadAccountRole = "";
let bbbLoadAccountCrew = "";
let bbbLoadCompanies = [];
let bbbLoadCompanyId = "";
let bbbLoadEditingCompanyId = "";
let bbbLoadCompanyRequestId = "";
let bbbLoadCrewRequestId = "";
let bbbLoadCrewRows = [];
let bbbLoadMembersByCrew = new Map();
let bbbLoadEditingCrewId = "";
let bbbLoadEditingCrewRole = "";
let bbbLoadCompaniesSequence = 0;
let bbbLoadCrewSequence = 0;
let bbbLoadResourcesSequence = 0;
let bbbLoadSaving = false;
let bbbLoadAuthPending = false;

function canLeaveBbbLoadForm() {
  if (bbbLoadSaving) {
    showToast("Wait for the current save to finish.");
    return false;
  }
  const openForm = ["bbbLoadCompanyForm", "bbbLoadCrewForm", "bbbLoadAccountForm", "bbbLoadPidForm"].map(id => $(id))
    .find(form => !form.classList.contains("hidden"));
  if (openForm && !window.confirm("Discard the open form and continue?")) return false;
  if ((["bbbLoadMaterialName", "bbbLoadCellValue"].some(id => $(id).value.trim())) &&
      !window.confirm("Discard the unadded material or cell entry and continue?")) return false;
  if (bbbPidSettingsDirty() && !window.confirm("Discard the unsaved PID form settings and continue?")) return false;
  if (!$("bbbLoadEntryScreen").classList.contains("hidden")) {
    if (bbbEntryPending && !window.confirm("This load may already have been saved. If you leave, ask an admin to check Load History before submitting it again. Leave anyway?")) return false;
    if (!bbbEntryPending &&
        bbbEntryHasUnsaved() && !window.confirm("Discard the unfinished load and continue?")) return false;
  }
  if (openForm) {
    openForm.reset();
    openForm.classList.add("hidden");
  }
  closeBbbPidView();
  return true;
}

function clearBbbLoadData() {
  bbbLoadCompaniesSequence++;
  bbbLoadCrewSequence++;
  bbbLoadResourcesSequence++;
  bbbLoadCompanies = [];
  bbbLoadCompanyId = "";
  bbbLoadEditingCompanyId = "";
  bbbLoadCrewRows = [];
  bbbLoadMembersByCrew = new Map();
  bbbLoadEditingCrewId = "";
  bbbLoadEditingCrewRole = "";
  $("bbbLoadCompaniesList").replaceChildren();
  $("bbbLoadCompanyDetails").replaceChildren();
  $("bbbLoadCrewList").replaceChildren();
  for (const panel of bbbLoadResourcePanels) {
    panel.rows = [];
    $(panel.listId).replaceChildren();
    bbbLoadResetResourceForm(panel);
  }
  clearBbbLoadPids();
  $("bbbHistoryTotals").replaceChildren();
  $("bbbHistoryList").replaceChildren();
  $("bbbLoadPrintSheet").replaceChildren();
}

function bbbLoadActiveClient() {
  return bbbOwnerSignedIn ? bbbOwnerClient : bbbLoadMembership ? bbbLoadClient : null;
}

function bbbLoadCanManage() {
  return bbbOwnerSignedIn || bbbLoadMembership?.role === "admin";
}

function updateBbbLoadMenu() {
  $("openBbbAdmin").classList.toggle("hidden", !bbbOwnerSignedIn);
  // Only the BBB owner browses all companies; admins open their own company.
  $("openBbbLoadCompanies").classList.toggle("hidden", !bbbOwnerSignedIn);
  $("openBbbLoadMyCompany").classList.toggle("hidden", bbbLoadMembership?.role !== "admin");
  $("openBbbLoadHistory").classList.toggle("hidden", !bbbLoadCanManage() && bbbLoadMembership?.role !== "driver");
  // Admins and the owner get four bubbles (Log Load, company, Load History, Drivers); drivers get two.
  $("openBbbLoadHistory").classList.remove("bbb-load-centered");
  $("openBbbLoadDrivers").classList.toggle("hidden", !bbbLoadCanManage());
  $("bbbLoadSignOut").classList.toggle("hidden", !bbbLoadMembership);
}

function bbbLoadError(error, action) {
  console.error(`Could not ${action}.`, error);
  if (["42P01", "PGRST205"].includes(error.code)) {
    return "Company storage needs setup. Apply supabase/bbb_load_companies.sql in the Five Star project, then refresh.";
  }
  if (["42703", "PGRST204"].includes(error.code)) {
    return "Load Log storage needs an upgrade. Apply supabase/bbb_load_pid_forms.sql in the Five Star project, then refresh.";
  }
  return `Could not ${action}. Check your connection and owner access, then refresh before retrying.`;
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
      // Email sign-ins are either the BBB owner or a Load Log account that signed up with email.
      const route = bbbLoadClient ? await bbbLoadEmailSignIn(identifier, password) : "owner";
      if (route === "owner") {
        const signedIn = await signInBbbOwner(identifier, password, message => {
          $("bbbLoadAuthStatus").textContent = message;
        });
        if (signedIn) {
          $("bbbLoadAuthForm").reset();
          $("bbbLoadAuthStatus").textContent = "";
        }
      } else {
        $("bbbLoadAuthForm").reset();
        $("bbbLoadAuthStatus").textContent = "";
      }
    } catch (error) {
      $("bbbLoadAuthStatus").textContent = error.message || "Could not sign in.";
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
    bbbRefreshPlanBanner();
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
    clearBbbSubscription();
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
  $("bbbLoadRefreshCompanies").disabled = true;
  $("bbbLoadAddCompany").disabled = true;
  $("bbbLoadCompaniesStatus").textContent = "Loading companies...";
  try {
    const rows = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await client.from("bbb_load_companies")
        .select("id,name,contact_person,phone,email,address,notes").order("name").order("id").range(offset, offset + 499);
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
          <button class="button button-secondary" type="button" data-bbb-company-view="${escapeHtml(company.id)}">View</button>
          ${bbbOwnerSignedIn ? `<button class="button button-secondary" type="button" data-bbb-company-edit="${escapeHtml(company.id)}">Edit</button>` : ""}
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
  bbbLoadCompanyRequestId = company?.id || makeId();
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
  $("bbbLoadBackToCompanies").textContent = bbbOwnerSignedIn ? "Back to Companies" : "Back";
  // A different company starts on its Company section; reopening the same one keeps your place.
  if (bbbAdminOpenedCompany !== company.id) bbbAdminShowTab("Company");
  bbbAdminOpenedCompany = company.id;
  showScreen("bbbLoadCompanyViewScreen");
  await Promise.all([refreshBbbLoadCrew(), refreshBbbLoadResources(), refreshBbbLoadPids(), refreshBbbSubscription()]);
  if (bbbAdminWantTab) { bbbAdminShowTab(bbbAdminWantTab); bbbAdminWantTab = ""; }
}

$("openBbbLoadMyCompany").addEventListener("click", async () => {
  const client = bbbLoadActiveClient();
  if (!client || bbbLoadMembership?.role !== "admin" || !canLeaveBbbLoadForm()) return;
  $("openBbbLoadMyCompany").disabled = true;
  try {
    const { data, error } = await client.from("bbb_load_companies")
      .select("id,name,contact_person,phone,email,address,notes")
      .eq("id", bbbLoadMembership.company_id).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("Your company is unavailable.");
    await openBbbLoadCompany(data);
  } catch (error) {
    console.error("Could not open your company.", error);
    showToast(bbbLoadError(error, "open your company"));
  } finally {
    $("openBbbLoadMyCompany").disabled = false;
  }
});

async function refreshBbbLoadCrew() {
  const client = bbbLoadActiveClient();
  if (!client || !bbbLoadCanManage() || !bbbLoadCompanyId) return;
  const companyId = bbbLoadCompanyId;
  const sequence = ++bbbLoadCrewSequence;
  const current = () => bbbLoadActiveClient() === client && bbbLoadCompanyId === companyId && sequence === bbbLoadCrewSequence;
  $("bbbLoadAddCrew").disabled = true;
  $("bbbLoadCrewStatus").textContent = "Loading crew...";
  $("bbbLoadCrewList").replaceChildren();
  try {
    const rows = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error } = await client.from("bbb_load_crew")
        .select("id,first_name,last_name,truck_number,dot_number,phone,role")
        .eq("company_id", companyId).order("last_name").order("first_name").order("id").range(offset, offset + 499);
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error("Crew records were not returned.");
      rows.push(...data);
      if (data.length < 500) break;
    }
    const members = new Map();
    const { data: memberRows, error: memberError } = await client.from("bbb_load_members")
      .select("crew_id,role").eq("company_id", companyId).not("crew_id", "is", null);
    if (memberError) throw memberError;
    for (const row of memberRows || []) members.set(row.crew_id, row.role);
    if (!current()) return;
    bbbLoadCrewRows = rows;
    bbbLoadMembersByCrew = members;
    $("bbbLoadCrewList").innerHTML = rows.length ? rows.map(member => `
      <article class="bbb-load-crew-card">
        <strong>${escapeHtml(`${member.first_name} ${member.last_name}`)}</strong>
        <p class="helper">Role: ${escapeHtml(member.role === "admin" ? "Admin" : "Truck Driver")} &middot;
          Truck: ${escapeHtml(member.truck_number || "Not provided")} &middot;
          DOT: ${escapeHtml(member.dot_number || "Not provided")} &middot;
          Phone: ${escapeHtml(member.phone || "Not provided")} &middot;
          Login: ${escapeHtml(members.has(member.id) ? (members.get(member.id) === "admin" ? "Admin" : "Truck Driver") : "None")}</p>
        <div class="crew-edit-actions">
          <button class="button button-secondary" type="button" data-bbb-crew-edit="${escapeHtml(member.id)}">View / Edit</button>
          <button class="button button-secondary" type="button" data-bbb-crew-delete="${escapeHtml(member.id)}">Delete</button>
          ${members.has(member.id) ? `<button class="button button-secondary" type="button" data-bbb-crew-reset="${escapeHtml(member.id)}">Reset Password</button>` : ""}
          ${members.has(member.id) ? "" : `<button class="button button-secondary" type="button" data-bbb-create-driver="${escapeHtml(member.id)}"
            data-driver-name="${escapeHtml(`${member.first_name} ${member.last_name}`)}">Create Login</button>`}
        </div>
      </article>`).join("") : '<p class="helper">No crew profiles added yet.</p>';
    $("bbbLoadCrewStatus").textContent = `${rows.length} crew profile${rows.length === 1 ? "" : "s"}.`;
    $("bbbLoadAddCrew").disabled = false;
  } catch (error) {
    if (current()) $("bbbLoadCrewStatus").textContent = bbbLoadError(error, "load crew");
    else console.error("Could not load crew.", error);
  }
}

async function bbbLoadResourceRows(client, table, columns, companyId) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await client.from(table).select(columns)
      .eq("company_id", companyId).order("id").range(offset, offset + 499);
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("Records were not returned.");
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

const bbbLoadResourcePanels = [
  { table: "bbb_load_materials", column: "name", label: "Material", singular: "material", plural: "materials",
    listId: "bbbLoadMaterialsList", statusId: "bbbLoadMaterialsStatus", formId: "bbbLoadMaterialForm",
    inputId: "bbbLoadMaterialName", saveId: "bbbLoadAddMaterial", cancelId: "bbbLoadCancelMaterial",
    editingId: "", rows: [] },
  { table: "bbb_load_cells", column: "cell", label: "Cell", singular: "cell", plural: "cells",
    listId: "bbbLoadCellsList", statusId: "bbbLoadCellsStatus", formId: "bbbLoadCellForm",
    inputId: "bbbLoadCellValue", saveId: "bbbLoadAddCell", cancelId: "bbbLoadCancelCell",
    editingId: "", rows: [] }
];

function bbbLoadResetResourceForm(panel) {
  panel.editingId = "";
  $(panel.formId).reset();
  $(panel.saveId).textContent = `Add ${panel.label}`;
  $(panel.cancelId).classList.add("hidden");
}

async function refreshBbbLoadResources() {
  const client = bbbLoadActiveClient();
  if (!client || !bbbLoadCanManage() || !bbbLoadCompanyId) return;
  const companyId = bbbLoadCompanyId;
  const sequence = ++bbbLoadResourcesSequence;
  const current = () => bbbLoadActiveClient() === client && bbbLoadCompanyId === companyId && sequence === bbbLoadResourcesSequence;
  for (const panel of bbbLoadResourcePanels) {
    bbbLoadResetResourceForm(panel);
    $(panel.statusId).textContent = `Loading ${panel.plural}...`;
    $(panel.listId).replaceChildren();
  }
  try {
    const results = await Promise.all(bbbLoadResourcePanels.map(panel =>
      bbbLoadResourceRows(client, panel.table, `id,${panel.column}`, companyId)));
    if (!current()) return;
    bbbLoadResourcePanels.forEach((panel, index) => {
      const rows = results[index].sort((a, b) => a[panel.column].localeCompare(b[panel.column]));
      panel.rows = rows;
      $(panel.listId).innerHTML = rows.length ? rows.map(row => `
        <div class="bbb-load-resource-row"><span>${escapeHtml(row[panel.column])}</span>
          <span class="crew-edit-actions">
            <button class="button button-secondary" type="button" data-bbb-resource-edit="${escapeHtml(row.id)}">Edit</button>
            <button class="button button-secondary" type="button" data-bbb-resource-delete="${escapeHtml(row.id)}">Delete</button>
          </span></div>`).join("") : `<p class="helper">No ${panel.plural} added yet.</p>`;
      $(panel.statusId).textContent = `${rows.length} ${rows.length === 1 ? panel.singular : panel.plural}.`;
    });
  } catch (error) {
    if (!current()) return console.error("Could not load materials and cells.", error);
    const message = bbbLoadError(error, "load materials and cells");
    $("bbbLoadMaterialsStatus").textContent = message;
    $("bbbLoadCellsStatus").textContent = "";
  }
}

async function bbbLoadSaveResource(panel, value) {
  const client = bbbLoadActiveClient();
  if (bbbLoadSaving || !client || !bbbLoadCanManage() || !bbbLoadCompanyId) return false;
  bbbLoadSaving = true;
  $(panel.statusId).textContent = "Saving...";
  try {
    const query = panel.editingId
      ? client.from(panel.table).update({ [panel.column]: value })
          .eq("id", panel.editingId).eq("company_id", bbbLoadCompanyId)
      : client.from(panel.table).insert({ company_id: bbbLoadCompanyId, [panel.column]: value });
    const { data, error } = await query.select("id").maybeSingle();
    if (error) {
      if (error.code === "23505") throw new Error(`This ${panel.singular} has already been added for the company.`);
      throw error;
    }
    if (!data) throw new Error("The entry was not saved.");
    return true;
  } catch (error) {
    $(panel.statusId).textContent = error.message?.includes("already been added")
      ? error.message : bbbLoadError(error, `save the ${panel.singular}`);
    return false;
  } finally {
    bbbLoadSaving = false;
  }
}

async function bbbLoadDeleteResource(panel, id) {
  const client = bbbLoadActiveClient();
  if (bbbLoadSaving || !client || !bbbLoadCanManage() || !bbbLoadCompanyId) return;
  bbbLoadSaving = true;
  $(panel.statusId).textContent = "Deleting...";
  try {
    const { data, error } = await client.from(panel.table).delete()
      .eq("id", id).eq("company_id", bbbLoadCompanyId).select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("The entry was not deleted.");
  } catch (error) {
    $(panel.statusId).textContent = bbbLoadError(error, `delete the ${panel.singular}`);
    return;
  } finally {
    bbbLoadSaving = false;
  }
  await refreshBbbLoadResources();
}

for (const panel of bbbLoadResourcePanels) {
  $(panel.listId).addEventListener("click", async event => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest("[data-bbb-resource-edit], [data-bbb-resource-delete]");
    if (!button) return;
    const row = panel.rows.find(entry => entry.id === (button.dataset.bbbResourceEdit || button.dataset.bbbResourceDelete));
    if (!row) return;
    if (button.dataset.bbbResourceEdit) {
      panel.editingId = row.id;
      $(panel.inputId).value = row[panel.column];
      $(panel.saveId).textContent = `Save ${panel.label}`;
      $(panel.cancelId).classList.remove("hidden");
      $(panel.inputId).focus();
      return;
    }
    if (!window.confirm(`Delete ${panel.singular} "${row[panel.column]}"? Loads already recorded keep their saved details.`)) return;
    await bbbLoadDeleteResource(panel, row.id);
  });
  $(panel.cancelId).addEventListener("click", () => {
    bbbLoadResetResourceForm(panel);
    $(panel.statusId).textContent = "";
  });
  $(panel.formId).addEventListener("submit", async event => {
    event.preventDefault();
    const value = $(panel.inputId).value.trim();
    if (!value) return;
    if (await bbbLoadSaveResource(panel, value)) await refreshBbbLoadResources();
  });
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
  if (!bbbOwnerSignedIn) {
    showScreen("bbbLoadMenuScreen");
    return;
  }
  showScreen("bbbLoadCompaniesScreen");
  refreshBbbLoadCompanies();
});
$("bbbLoadRefreshCompanies").addEventListener("click", () => {
  if (canLeaveBbbLoadForm()) refreshBbbLoadCompanies();
});
$("bbbLoadAddCompany").addEventListener("click", () => openBbbLoadCompanyForm(null));
$("bbbLoadCancelCompany").addEventListener("click", () => {
  if (!canLeaveBbbLoadForm()) return;
  $("bbbLoadAddCompany").focus();
});
$("bbbLoadCompaniesList").addEventListener("click", event => {
  if (!(event.target instanceof Element)) return;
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
// Login details are part of the crew form, so a person and their sign-in are made in one save.
let bbbLoadCrewUsernameTouched = false;
const BBB_PASSWORD_WORDS = ["Gravel", "Dozer", "Loader", "Trailer", "Diesel", "Bucket", "Grader", "Dumper", "Haul", "Quarry",
  "Asphalt", "Boulder", "Clay", "Ditch", "Rock", "Shovel", "Tandem", "Tread", "Wheel", "Yard", "Cement", "Sand", "Pit", "Ridge"];
function bbbSuggestPassword() {
  const pick = new Uint32Array(3);
  crypto.getRandomValues(pick);
  const word = i => BBB_PASSWORD_WORDS[pick[i] % BBB_PASSWORD_WORDS.length];
  return `${word(0)}-${word(1)}-${String(1000 + (pick[2] % 9000))}`.padEnd(12, "7");
}
function bbbSuggestUsername() {
  const clean = value => value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");
  return [clean($("bbbLoadCrewFirst").value), clean($("bbbLoadCrewLast").value)].filter(Boolean).join(".").slice(0, 32);
}
function bbbLoadCrewLoginWanted() {
  return !$("bbbLoadCrewMakeLogin").closest("label").classList.contains("hidden") && $("bbbLoadCrewMakeLogin").checked;
}
function bbbSyncCrewLoginFields() {
  $("bbbLoadCrewLoginFields").classList.toggle("hidden", !bbbLoadCrewLoginWanted());
}
function setupBbbLoadCrewLogin(member, wantLogin) {
  const hasLogin = Boolean(member && bbbLoadMembersByCrew.has(member.id));
  const plan = typeof bbbPlanInfo !== "undefined" ? bbbPlanInfo : null;
  const atLimit = Boolean(plan && Number(plan.users) >= Number(plan.user_limit));
  bbbLoadCrewUsernameTouched = false;
  $("bbbLoadCrewUsername").value = "";
  $("bbbLoadCrewPassword").value = "";
  $("bbbLoadCrewMakeLogin").closest("label").classList.toggle("hidden", hasLogin);
  $("bbbLoadCrewMakeLogin").disabled = atLimit;
  $("bbbLoadCrewMakeLogin").checked = !hasLogin && !atLimit && wantLogin;
  // People who already sign in can be given a new password here instead.
  $("bbbLoadCrewResetBox").classList.toggle("hidden", !hasLogin);
  $("bbbLoadCrewResetLogin").checked = hasLogin && wantLogin;
  $("bbbLoadCrewNewPassword").value = hasLogin && wantLogin ? bbbSuggestPassword() : "";
  $("bbbLoadCrewResetFields").classList.toggle("hidden", !(hasLogin && wantLogin));
  const note = hasLogin ? "This person already has a sign-in."
    : atLimit ? `Your plan's user limit is reached (${plan.users} of ${plan.user_limit}). Change plan under Subscription to add more sign-ins.` : "";
  $("bbbLoadCrewLoginNote").textContent = note;
  $("bbbLoadCrewLoginNote").classList.toggle("hidden", !note);
  if (bbbLoadCrewLoginWanted()) {
    $("bbbLoadCrewUsername").value = bbbSuggestUsername();
    $("bbbLoadCrewPassword").value = bbbSuggestPassword();
  }
  bbbSyncCrewLoginFields();
}
$("bbbLoadCrewMakeLogin").addEventListener("change", () => {
  if (bbbLoadCrewLoginWanted()) {
    if (!$("bbbLoadCrewUsername").value) $("bbbLoadCrewUsername").value = bbbSuggestUsername();
    if (!$("bbbLoadCrewPassword").value) $("bbbLoadCrewPassword").value = bbbSuggestPassword();
  }
  bbbSyncCrewLoginFields();
});
for (const id of ["bbbLoadCrewFirst", "bbbLoadCrewLast"]) $(id).addEventListener("input", () => {
  if (!bbbLoadCrewUsernameTouched && bbbLoadCrewLoginWanted()) $("bbbLoadCrewUsername").value = bbbSuggestUsername();
});
$("bbbLoadCrewUsername").addEventListener("input", () => { bbbLoadCrewUsernameTouched = true; });
$("bbbLoadCrewSuggest").addEventListener("click", () => { $("bbbLoadCrewPassword").value = bbbSuggestPassword(); });
$("bbbLoadCrewSuggestNew").addEventListener("click", () => { $("bbbLoadCrewNewPassword").value = bbbSuggestPassword(); });
$("bbbLoadCrewResetLogin").addEventListener("change", () => {
  const on = $("bbbLoadCrewResetLogin").checked;
  if (on && !$("bbbLoadCrewNewPassword").value) $("bbbLoadCrewNewPassword").value = bbbSuggestPassword();
  $("bbbLoadCrewResetFields").classList.toggle("hidden", !on);
});

function openBbbLoadCrewForm(member, wantLogin = !member) {
  if (!canLeaveBbbLoadForm()) return;
  bbbLoadEditingCrewId = member?.id || "";
  bbbLoadEditingCrewRole = member?.role || "driver";
  bbbLoadCrewRequestId = member?.id || makeId();
  $("bbbLoadCrewForm").reset();
  $("bbbLoadCrewFormTitle").textContent = member
    ? `Edit ${member.first_name} ${member.last_name}` : "New crew profile";
  $("bbbLoadCrewFirst").value = member?.first_name || "";
  $("bbbLoadCrewLast").value = member?.last_name || "";
  $("bbbLoadCrewTruck").value = member?.truck_number || "";
  $("bbbLoadCrewDot").value = member?.dot_number || "";
  $("bbbLoadCrewPhone").value = member?.phone || "";
  $("bbbLoadCrewRole").value = member?.role || "driver";
  setupBbbLoadCrewLogin(member, wantLogin);
  $("bbbLoadCrewFormStatus").textContent = "";
  $("bbbLoadCrewForm").classList.remove("hidden");
  const focusTarget = !wantLogin || !member ? "bbbLoadCrewFirst"
    : bbbLoadMembersByCrew.has(member.id) ? "bbbLoadCrewNewPassword" : "bbbLoadCrewUsername";
  $(focusTarget).focus();
}

// Reads the server function's error message, if it sent one.
async function bbbLoadFunctionError(error, fallback) {
  if (error?.context instanceof Response) {
    try { return (await error.context.json()).error || fallback; } catch { return fallback; }
  }
  return fallback;
}
$("bbbLoadAddCrew").addEventListener("click", () => openBbbLoadCrewForm(null));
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
  const role = $("bbbLoadCrewRole").value === "admin" ? "admin" : "driver";
  if (!firstName || !lastName) {
    $("bbbLoadCrewFormStatus").textContent = "Enter a first and last name.";
    return;
  }
  const makeLogin = bbbLoadCrewLoginWanted();
  const username = $("bbbLoadCrewUsername").value.trim().toLowerCase();
  const password = $("bbbLoadCrewPassword").value;
  if (makeLogin && !/^[a-z0-9._-]{3,32}$/.test(username)) {
    $("bbbLoadCrewFormStatus").textContent = "Usernames are 3–32 letters, numbers, dots, dashes, or underscores (no spaces).";
    $("bbbLoadCrewUsername").focus();
    return;
  }
  const resetLogin = !$("bbbLoadCrewResetBox").classList.contains("hidden") && $("bbbLoadCrewResetLogin").checked;
  const newPassword = $("bbbLoadCrewNewPassword").value;
  if (resetLogin && (newPassword.length < 12 || newPassword.length > 128)) {
    $("bbbLoadCrewFormStatus").textContent = "New passwords need at least 12 characters. Tap “Make One for Me” for an easy one.";
    $("bbbLoadCrewNewPassword").focus();
    return;
  }
  if (makeLogin && (password.length < 12 || password.length > 128)) {
    $("bbbLoadCrewFormStatus").textContent = "Passwords need at least 12 characters. Tap “Make One for Me” for an easy one.";
    $("bbbLoadCrewPassword").focus();
    return;
  }
  bbbLoadSaving = true;
  $("bbbLoadSaveCrew").disabled = true;
  $("bbbLoadCrewFormStatus").textContent = "Saving...";
  try {
    const profile = {
      first_name: firstName, last_name: lastName, role,
      truck_number: $("bbbLoadCrewTruck").value.trim(), dot_number: $("bbbLoadCrewDot").value.trim(),
      phone: $("bbbLoadCrewPhone").value.trim()
    };
    const query = bbbLoadEditingCrewId
      ? client.from("bbb_load_crew").update(profile).eq("id", bbbLoadEditingCrewId).eq("company_id", bbbLoadCompanyId)
      : client.from("bbb_load_crew").insert({ id: bbbLoadCrewRequestId, company_id: bbbLoadCompanyId, ...profile });
    const { data, error } = await query.select("id").maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("The crew profile was not saved.");
    // Keep an existing login's privileges in sync with the new role.
    if (bbbLoadEditingCrewId && role !== bbbLoadEditingCrewRole && bbbLoadMembersByCrew.has(bbbLoadEditingCrewId)) {
      $("bbbLoadCrewFormStatus").textContent = "Updating login role...";
      const { data: roleData, error: roleError } = await client.functions.invoke("bbb-load-accounts", {
        body: { action: "setRole", companyId: bbbLoadCompanyId, crewId: bbbLoadEditingCrewId, role }
      });
      if (roleError || !roleData?.ok) {
        throw new Error("The profile was saved, but the login role was not updated. Edit the profile and save again.");
      }
    }
    const savedId = data.id;
    let loginMessage = "";
    if (makeLogin) {
      // The profile is saved; from here on, a retry edits it instead of making a second one.
      bbbLoadEditingCrewId = savedId;
      bbbLoadEditingCrewRole = role;
      $("bbbLoadCrewFormStatus").textContent = "Creating sign-in...";
      const { data: loginData, error: loginError } = await client.functions.invoke("bbb-load-accounts", {
        body: { companyId: bbbLoadCompanyId, role, crewId: savedId, username, password }
      });
      if (loginError || !loginData?.ok) {
        const reason = await bbbLoadFunctionError(loginError, "The sign-in wasn't created.");
        throw new Error(`Profile saved, but the sign-in wasn't created: ${reason} Fix it and save again.`);
      }
      loginMessage = `Sign-in for ${firstName} ${lastName}: username ${username} · password ${password}`;
    }
    if (resetLogin) {
      bbbLoadEditingCrewId = savedId;
      bbbLoadEditingCrewRole = role;
      $("bbbLoadCrewFormStatus").textContent = "Setting the new password...";
      const { data: resetData, error: resetError } = await client.functions.invoke("bbb-load-accounts", {
        body: { action: "resetPassword", companyId: bbbLoadCompanyId, crewId: savedId, password: newPassword }
      });
      if (resetError || !resetData?.ok) {
        const reason = await bbbLoadFunctionError(resetError, "The password wasn't changed.");
        throw new Error(`Profile saved, but the password wasn't changed: ${reason}`);
      }
      loginMessage = `New password for ${firstName} ${lastName}: ${newPassword}`;
    }
    bbbLoadEditingCrewId = "";
    bbbLoadEditingCrewRole = "";
    $("bbbLoadCrewForm").reset();
    $("bbbLoadCrewForm").classList.add("hidden");
    await refreshBbbLoadCrew();
    if (makeLogin && typeof refreshBbbSubscription === "function") await refreshBbbSubscription({ fromSquare: false });
    if (loginMessage) $("bbbLoadCrewStatus").textContent = `${loginMessage}. Write it down or text it to them now.`;
  } catch (error) {
    $("bbbLoadCrewFormStatus").textContent = error.message?.includes("login role was not updated") ||
      error.message?.startsWith("Profile saved")
      ? error.message : bbbLoadError(error, "save the crew profile");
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
$("bbbLoadCreateAdmin").addEventListener("click", () => {
  if (bbbOwnerSignedIn) openBbbLoadAccount("admin", "", "Create Company Admin Login");
});
async function bbbLoadDeleteCrew(member) {
  const client = bbbLoadActiveClient();
  if (bbbLoadSaving || !client || !bbbLoadCanManage() || !bbbLoadCompanyId) return;
  const name = `${member.first_name} ${member.last_name}`;
  const loginNote = bbbLoadMembersByCrew.has(member.id) ? " and their login" : "";
  if (!window.confirm(`Delete ${name}${loginNote}? Crew with recorded loads cannot be deleted.`)) return;
  bbbLoadSaving = true;
  $("bbbLoadCrewStatus").textContent = `Deleting ${name}...`;
  try {
    const { data, error } = await client.functions.invoke("bbb-load-accounts", {
      body: { action: "deleteCrew", companyId: bbbLoadCompanyId, crewId: member.id }
    });
    if (error) {
      if (error.context instanceof Response) {
        const detail = await error.context.json();
        throw new Error(detail.error || "Could not delete the crew profile.");
      }
      throw error;
    }
    if (!data?.ok) throw new Error("The deletion was not confirmed.");
  } catch (error) {
    console.error("Could not delete the crew profile.", error);
    $("bbbLoadCrewStatus").textContent = error.message || "Could not delete the crew profile.";
    bbbLoadSaving = false;
    return;
  }
  bbbLoadSaving = false;
  await refreshBbbLoadCrew();
}

$("bbbLoadCrewList").addEventListener("click", event => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("[data-bbb-create-driver], [data-bbb-crew-edit], [data-bbb-crew-delete], [data-bbb-crew-reset]");
  if (!button) return;
  if (button.dataset.bbbCrewReset) {
    const member = bbbLoadCrewRows.find(row => row.id === button.dataset.bbbCrewReset);
    if (member) openBbbLoadCrewForm(member, true);
    return;
  }
  if (button.dataset.bbbCrewEdit) {
    const member = bbbLoadCrewRows.find(row => row.id === button.dataset.bbbCrewEdit);
    if (member) openBbbLoadCrewForm(member);
    return;
  }
  if (button.dataset.bbbCrewDelete) {
    const member = bbbLoadCrewRows.find(row => row.id === button.dataset.bbbCrewDelete);
    if (member) bbbLoadDeleteCrew(member);
    return;
  }
  const member = bbbLoadCrewRows.find(row => row.id === button.dataset.bbbCreateDriver);
  if (member) openBbbLoadCrewForm(member, true);
});
$("bbbLoadAccountCancel").addEventListener("click", canLeaveBbbLoadForm);
$("bbbLoadAccountForm").addEventListener("submit", async event => {
  event.preventDefault();
  const client = bbbLoadActiveClient();
  if (!client || !bbbLoadCanManage() || bbbLoadSaving) return;
  bbbLoadSaving = true;
  $("bbbLoadAccountSave").disabled = true;
  $("bbbLoadAccountStatus").textContent = "Creating login...";
  try {
    const { data, error } = await client.functions.invoke("bbb-load-accounts", {
      body: { companyId: bbbLoadCompanyId, role: bbbLoadAccountRole, crewId: bbbLoadAccountCrew,
        username: $("bbbLoadAccountUsername").value.trim(), password: $("bbbLoadAccountPassword").value }
    });
    if (error) {
      if (error.context instanceof Response) {
        const detail = await error.context.json();
        throw new Error(detail.error || "Could not create login.");
      }
      throw error;
    }
    if (!data?.ok) throw new Error("Account creation was not confirmed.");
    $("bbbLoadAccountForm").reset();
    $("bbbLoadAccountForm").classList.add("hidden");
    $("bbbLoadCrewStatus").textContent = "Login created. Give the username and password to the user securely.";
    await refreshBbbLoadCrew();
    $("bbbLoadCrewStatus").textContent = "Login created. Give the username and password to the user securely.";
  } catch (error) {
    console.error("Could not create Load Log login.", error);
    $("bbbLoadAccountStatus").textContent = error.message || "Could not create login. Check the connection and setup.";
  } finally {
    bbbLoadSaving = false;
    $("bbbLoadAccountSave").disabled = false;
  }
});

// Company admin page (My Company, or a company opened from Companies): one section at a time,
// picked from a side menu. On a computer the menu sits on the left; on a phone it slides out from
// the ☰ Menu button. Sections a company doesn't have (like Subscription for hand-made companies)
// drop out of the menu on their own.
const bbbAdminPanes = [...document.querySelectorAll("#bbbAdminLayout [data-bbb-admin-tab]")];
let bbbAdminTab = "Company";
// The owner's "Create Company Admin Login" form belongs with the Company section.
document.querySelector('[data-bbb-admin-tab="Company"]').append($("bbbLoadAccountForm"));

function bbbAdminPaneAvailable(pane) {
  return !pane.classList.contains("hidden");
}

function bbbAdminRenderTabs() {
  const available = bbbAdminPanes.filter(bbbAdminPaneAvailable);
  if (!available.some(pane => pane.dataset.bbbAdminTab === bbbAdminTab)) bbbAdminTab = available[0]?.dataset.bbbAdminTab || "Company";
  $("bbbAdminTabs").innerHTML = available.map(pane => {
    const name = pane.dataset.bbbAdminTab;
    const current = name === bbbAdminTab;
    return `<button type="button" class="bbb-admin-tab${current ? " active" : ""}" data-bbb-admin-open="${escapeHtml(name)}"${current ? ' aria-current="page"' : ""}>${escapeHtml(name)}</button>`;
  }).join("");
  for (const pane of bbbAdminPanes) pane.classList.toggle("bbb-admin-pane-off", pane.dataset.bbbAdminTab !== bbbAdminTab);
  $("bbbAdminMenuCurrent").textContent = `· ${bbbAdminTab}`;
  bbbAdminAvailableKey = available.map(pane => pane.dataset.bbbAdminTab).join("|");
}

function bbbAdminMenu(open) {
  $("bbbAdminLayout").classList.toggle("bbb-admin-menu-shown", open);
  $("bbbAdminBackdrop").classList.toggle("hidden", !open);
  $("bbbAdminMenuOpen").setAttribute("aria-expanded", String(open));
  if (open) $("bbbAdminTabs").querySelector(".active")?.focus();
}

// Opens a section by name ("Company", "Subscription", "Crew", "PIDs", "Materials", "Cells").
function bbbAdminShowTab(name) {
  if (name !== bbbAdminTab && !canLeaveBbbLoadForm()) return false;
  bbbAdminTab = name;
  bbbAdminRenderTabs();
  bbbAdminMenu(false);
  return true;
}

$("bbbAdminTabs").addEventListener("click", event => {
  const button = event.target instanceof Element && event.target.closest("[data-bbb-admin-open]");
  if (!button) return;
  if (bbbAdminShowTab(button.dataset.bbbAdminOpen)) $("bbbLoadCompanyViewScreen").scrollIntoView({ block: "start" });
});
$("bbbAdminMenuOpen").addEventListener("click", () => bbbAdminMenu(!$("bbbAdminLayout").classList.contains("bbb-admin-menu-shown")));
$("bbbAdminBackdrop").addEventListener("click", () => bbbAdminMenu(false));
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && $("bbbAdminLayout").classList.contains("bbb-admin-menu-shown")) bbbAdminMenu(false);
});
// Keep the menu in step when a section appears or disappears (e.g. Subscription loads).
let bbbAdminAvailableKey = "";
const bbbAdminWatch = new MutationObserver(() => {
  const key = bbbAdminPanes.filter(bbbAdminPaneAvailable).map(pane => pane.dataset.bbbAdminTab).join("|");
  if (key !== bbbAdminAvailableKey) bbbAdminRenderTabs();
});
for (const pane of bbbAdminPanes) bbbAdminWatch.observe(pane, { attributes: true, attributeFilter: ["class"] });
bbbAdminRenderTabs();
