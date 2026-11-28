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
  if ((["bbbLoadMaterialName", "bbbLoadCellValue"].some(id => $(id).value.trim())) &&
      !window.confirm("Discard the unadded material or cell entry and continue?")) return false;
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
  $("bbbLoadMaterialsList").replaceChildren();
  $("bbbLoadCellsList").replaceChildren();
  $("bbbLoadMaterialForm").reset();
  $("bbbLoadCellForm").reset();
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
}

function bbbLoadError(error, action) {
  console.error(`Could not ${action}.`, error);
  return ["42P01", "PGRST205"].includes(error.code)
    ? "Company storage needs setup. Apply supabase/bbb_load_companies.sql in the Five Star project, then refresh."
    : `Could not ${action}. Check your connection and owner access, then refresh before retrying.`;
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
  showScreen("bbbLoadCompanyViewScreen");
  await Promise.all([refreshBbbLoadCrew(), refreshBbbLoadResources()]);
}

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

async function refreshBbbLoadResources() {
  const client = bbbLoadActiveClient();
  if (!client || !bbbLoadCanManage() || !bbbLoadCompanyId) return;
  const companyId = bbbLoadCompanyId;
  const sequence = ++bbbLoadResourcesSequence;
  const current = () => bbbLoadActiveClient() === client && bbbLoadCompanyId === companyId && sequence === bbbLoadResourcesSequence;
  $("bbbLoadMaterialsStatus").textContent = "Loading materials...";
  $("bbbLoadCellsStatus").textContent = "Loading cells...";
  $("bbbLoadMaterialsList").replaceChildren();
  $("bbbLoadCellsList").replaceChildren();
  try {
    const [materials, cells] = await Promise.all([
      bbbLoadResourceRows(client, "bbb_load_materials", "id,name", companyId),
      bbbLoadResourceRows(client, "bbb_load_cells", "id,cell", companyId)
    ]);
    if (!current()) return;
    materials.sort((a, b) => a.name.localeCompare(b.name));
    cells.sort((a, b) => a.cell.localeCompare(b.cell));
    $("bbbLoadMaterialsList").innerHTML = materials.length
      ? materials.map(row => `<p class="helper">${escapeHtml(row.name)}</p>`).join("")
      : '<p class="helper">No materials added yet.</p>';
    $("bbbLoadCellsList").innerHTML = cells.length
      ? cells.map(row => `<p class="helper">${escapeHtml(row.cell)}</p>`).join("")
      : '<p class="helper">No cells added yet.</p>';
    $("bbbLoadMaterialsStatus").textContent = `${materials.length} material${materials.length === 1 ? "" : "s"}.`;
    $("bbbLoadCellsStatus").textContent = `${cells.length} cell${cells.length === 1 ? "" : "s"}.`;
  } catch (error) {
    if (!current()) return console.error("Could not load materials and cells.", error);
    const message = bbbLoadError(error, "load materials and cells");
    $("bbbLoadMaterialsStatus").textContent = message;
    $("bbbLoadCellsStatus").textContent = "";
  }
}

async function bbbLoadAddResource(table, row, statusId, action) {
  const client = bbbLoadActiveClient();
  if (bbbLoadSaving || !client || !bbbLoadCanManage() || !bbbLoadCompanyId) return false;
  bbbLoadSaving = true;
  $(statusId).textContent = "Saving...";
  try {
    const { data, error } = await client.from(table)
      .insert({ company_id: bbbLoadCompanyId, ...row }).select("id").maybeSingle();
    if (error) {
      if (error.code === "23505") throw new Error("This entry has already been added for the company.");
      throw error;
    }
    if (!data) throw new Error("The entry was not saved.");
    return true;
  } catch (error) {
    $(statusId).textContent = error.message?.includes("already been added")
      ? error.message : bbbLoadError(error, action);
    return false;
  } finally {
    bbbLoadSaving = false;
  }
}

$("bbbLoadMaterialForm").addEventListener("submit", async event => {
  event.preventDefault();
  const name = $("bbbLoadMaterialName").value.trim();
  if (!name) return;
  if (await bbbLoadAddResource("bbb_load_materials", { name }, "bbbLoadMaterialsStatus", "add the material")) {
    $("bbbLoadMaterialForm").reset();
    await refreshBbbLoadResources();
  }
});
$("bbbLoadCellForm").addEventListener("submit", async event => {
  event.preventDefault();
  const cell = $("bbbLoadCellValue").value.trim();
  if (!cell) return;
  if (await bbbLoadAddResource("bbb_load_cells", { cell }, "bbbLoadCellsStatus", "add the cell")) {
    $("bbbLoadCellForm").reset();
    await refreshBbbLoadResources();
  }
});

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
$("bbbLoadCrewList").addEventListener("click", event => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest("[data-bbb-create-driver], [data-bbb-crew-edit]");
  if (!button) return;
  if (button.dataset.bbbCrewEdit) {
    const member = bbbLoadCrewRows.find(row => row.id === button.dataset.bbbCrewEdit);
    if (member) openBbbLoadCrewForm(member);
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
