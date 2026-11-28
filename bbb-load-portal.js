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
  const openForm = ["bbbLoadCompanyForm", "bbbLoadCrewForm", "bbbLoadAccountForm"].map(id => $(id))
    .find(form => !form.classList.contains("hidden"));
  if (openForm && !window.confirm("Discard the open form and continue?")) return false;
  if ((["bbbLoadMaterialName", "bbbLoadCellValue", "bbbLoadPidValue"].some(id => $(id).value.trim())) &&
      !window.confirm("Discard the unadded material, cell, or PID entry and continue?")) return false;
  if (!$("bbbLoadEntryScreen").classList.contains("hidden")) {
    if (bbbEntryPending && !window.confirm("This load may already have been saved. If you leave, ask an admin to check Load History before submitting it again. Leave anyway?")) return false;
    if (!bbbEntryPending &&
        ["bbbEntryPid", "bbbEntryPickupTime", "bbbEntryDropoffTime", "bbbEntryMaterial", "bbbEntryCell"]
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
  // Only the BBB owner browses all companies; admins open their own company.
  $("openBbbLoadCompanies").classList.toggle("hidden", !bbbOwnerSignedIn);
  $("openBbbLoadMyCompany").classList.toggle("hidden", bbbLoadMembership?.role !== "admin");
  $("openBbbLoadHistory").classList.toggle("hidden", !bbbLoadCanManage() && bbbLoadMembership?.role !== "driver");
  // Without a company bubble, Load History sits beside Log Load.
  $("openBbbLoadHistory").classList.toggle("bbb-load-centered", bbbLoadCanManage());
  $("bbbLoadSignOut").classList.toggle("hidden", !bbbLoadMembership);
}

function bbbLoadError(error, action) {
  console.error(`Could not ${action}.`, error);
  if (["42P01", "PGRST205"].includes(error.code)) {
    return "Company storage needs setup. Apply supabase/bbb_load_companies.sql in the Five Star project, then refresh.";
  }
  if (["42703", "PGRST204"].includes(error.code)) {
    return "Load Log storage needs an upgrade. Re-run the latest supabase/bbb_load_workflow.sql in the Five Star project, then refresh.";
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
  showScreen("bbbLoadCompanyViewScreen");
  await Promise.all([refreshBbbLoadCrew(), refreshBbbLoadResources()]);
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
  { table: "bbb_load_pids", column: "pid", label: "PID", singular: "PID", plural: "PIDs",
    listId: "bbbLoadPidsList", statusId: "bbbLoadPidsStatus", formId: "bbbLoadPidForm",
    inputId: "bbbLoadPidValue", saveId: "bbbLoadAddPid", cancelId: "bbbLoadCancelPid",
    editingId: "", rows: [] },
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
function openBbbLoadCrewForm(member) {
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
  $("bbbLoadCrewFormStatus").textContent = "";
  $("bbbLoadCrewForm").classList.remove("hidden");
  $("bbbLoadCrewFirst").focus();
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
    bbbLoadEditingCrewId = "";
    bbbLoadEditingCrewRole = "";
    $("bbbLoadCrewForm").reset();
    $("bbbLoadCrewForm").classList.add("hidden");
    await refreshBbbLoadCrew();
  } catch (error) {
    $("bbbLoadCrewFormStatus").textContent = error.message?.includes("login role was not updated")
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
  const button = event.target.closest("[data-bbb-create-driver], [data-bbb-crew-edit], [data-bbb-crew-delete]");
  if (!button) return;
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
  const role = member?.role === "admin" ? "admin" : "driver";
  openBbbLoadAccount(role, button.dataset.bbbCreateDriver,
    `Create ${role === "admin" ? "Admin" : "Driver"} Login for ${button.dataset.driverName}`);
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
