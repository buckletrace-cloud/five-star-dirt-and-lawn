let bbbAccountsContext = null;
let bbbAccountsRows = [];
let bbbAccountSelected = null;
let bbbAccountSequence = 0;
let bbbAccountBusy = false;

const bbbAccountFields = {
  company_name: "bbbAccountCompany",
  name: "bbbAccountOwner",
  phone: "bbbAccountPhone",
  email: "bbbAccountEmail",
  status: "bbbAccountStatus"
};

function onBbbAccountsScreenChange(screenId) {
  if (!bbbOwnerSignedIn && bbbAccountsContext && !bbbAccountsContext.preview) {
    bbbAccountSequence++;
    bbbAccountsContext = null;
    bbbAccountsRows = [];
    bbbAccountSelected = null;
    $("bbbAccountsGroups").replaceChildren();
    $("bbbAccountPostList").replaceChildren();
    $("bbbAccountForm").reset();
    $("bbbAccountPostForm").reset();
  }
}

function bbbAccountsCurrent(context, sequence, screen) {
  return bbbAccountsContext === context && context.active() && sequence === bbbAccountSequence &&
    !$(screen).classList.contains("hidden");
}

async function fetchBbbAccountRows(makeQuery) {
  const rows = [];
  let total;
  do {
    const { data, error, count } = await makeQuery().range(rows.length, rows.length + 499);
    if (error || !Array.isArray(data) || count == null || (!data.length && rows.length < count)) {
      throw error || new Error("The list could not be fully loaded.");
    }
    total = count;
    rows.push(...data);
  } while (rows.length < total);
  return rows;
}

function bbbRealAccountsAdapter(standalone) {
  const records = standalone ? "bbb_owner_customer_records" : "bbb_customers";
  const notes = standalone ? "bbb_owner_customer_notes" : "bbb_customer_posts";
  return {
    async list() {
      const columns = "id,company_name,name,phone,email,status,created_at";
      if (!standalone) return fetchBbbRows(records, columns);
      return fetchBbbAccountRows(() => bbbOwnerClient.from(records).select(columns, { count: "exact" })
        .order("created_at", { ascending: false }).order("id"));
    },
    async save(record, id) {
      const query = id
        ? bbbOwnerClient.from(records).update(record).eq("id", id)
        : bbbOwnerClient.from(records).insert(record);
      const { data, error } = await query.select("id,company_name,name,phone,email,status,created_at").single();
      if (error || !data) throw error || new Error("Save was not confirmed.");
      return data;
    },
    async posts(id) {
      return fetchBbbAccountRows(() => bbbOwnerClient.from(notes)
          .select("id,body,created_at", { count: "exact" }).eq("customer_id", id)
          .order("created_at", { ascending: false }).order("id"));
    },
    async post(id, body) {
      const { data, error } = await bbbOwnerClient.from(notes)
        .insert({ customer_id: id, body }).select("id,body,created_at").single();
      if (error || !data) throw error || new Error("Post was not confirmed.");
      return data;
    }
  };
}

function openBbbCustomerManager() {
  if (!bbbOwnerSignedIn || !bbbOwnerClient || bbbOwnerBusy) return;
  if (bbbOwnerCompany) {
    if (!canLeaveBbbDashboardEditor()) return;
    restoreBbbDashboardEditors();
  }
  const standalone = window.BBB_CUSTOMERS_STORAGE === "standalone";
  const incompatible = standalone && window.BBB_CONTACT_INBOX_ENABLED === true;
  bbbAccountsContext = {
    preview: false,
    active: () => bbbOwnerSignedIn && Boolean(bbbOwnerClient),
    show: showScreen,
    incompatible,
    adapter: window.BBB_CUSTOMERS_ENABLED === true && !incompatible ? bbbRealAccountsAdapter(standalone) : null
  };
  showBbbAccounts();
}

function openBbbCustomerPreview(adapter, show, active) {
  if (location.protocol !== "http:" || location.hostname !== "127.0.0.1" || location.port !== "18742" || !active()) return;
  bbbAccountsContext = { preview: true, adapter, show, active };
  showBbbAccounts();
}

function renderBbbAccounts() {
  const group = (status, title) => {
    const rows = bbbAccountsRows.filter(row => row.status === status);
    return `<section class="panel"><div class="section-heading"><h3>${title}</h3>
      <button class="button button-primary bbb-account-add" type="button" data-bbb-account-add="${status}">Add</button></div>
      ${rows.length ? `<table class="bbb-accounts-grid"><thead><tr><th scope="col">Company</th><th scope="col">Owner</th><th scope="col">Phone</th><th scope="col">Email</th><th scope="col">Actions</th></tr></thead><tbody>${rows.map(row => `
        <tr><td data-label="Company">${escapeHtml(row.company_name)}</td><td data-label="Owner">${escapeHtml(row.name)}</td>
        <td data-label="Phone">${escapeHtml(row.phone)}</td><td data-label="Email">${escapeHtml(row.email)}</td>
        <td><div class="bbb-account-actions"><button class="button button-secondary" type="button" data-bbb-account-view="${escapeHtml(row.id)}" aria-label="View ${escapeHtml(row.company_name)}">View</button>
        <button class="button button-secondary" type="button" data-bbb-account-edit="${escapeHtml(row.id)}" aria-label="Edit ${escapeHtml(row.company_name)}">Edit</button></div></td></tr>`).join("")}</tbody></table>` : `<p class="helper">No ${title.toLowerCase()} yet.</p>`}
    </section>`;
  };
  $("bbbAccountsGroups").innerHTML = group("customer", "Customers") + group("prospect", "Prospects");
}

async function showBbbAccounts() {
  const context = bbbAccountsContext;
  if (!context || !context.active() || bbbAccountBusy) return;
  const sequence = ++bbbAccountSequence;
  bbbAccountSelected = null;
  context.show("bbbAccountsScreen");
  $("bbbAccountsGroups").replaceChildren();
  $("bbbAccountsNotice").textContent = context.preview
    ? "Fictional local examples only. Entries are replaced with fixed samples; nothing is sent or saved after reload."
    : "";
  if (!context.adapter) {
    $("bbbAccountsStatus").textContent = context.incompatible
      ? "Standalone Customers cannot be used while the Messages inbox is enabled. No records have been loaded or saved."
      : "Customers are not configured. No records have been loaded or saved.";
    return;
  }
  $("bbbAccountsStatus").textContent = "Loading customers and prospects...";
  try {
    const rows = await context.adapter.list();
    if (!bbbAccountsCurrent(context, sequence, "bbbAccountsScreen")) return;
    bbbAccountsRows = rows;
    renderBbbAccounts();
    $("bbbAccountsStatus").textContent = "";
  } catch (error) {
    console.error("Could not load BBB customers.", error);
    if (bbbAccountsCurrent(context, sequence, "bbbAccountsScreen")) {
      $("bbbAccountsStatus").textContent = "Could not load customers and prospects. Check setup and try again.";
    }
  }
}

function bbbAccountWordCount() {
  const value = $("bbbAccountPost").value.trim();
  const count = value ? value.split(/\s+/).length : 0;
  $("bbbAccountWordCount").textContent = `${count} / 250 words`;
  $("bbbAccountPost").setCustomValidity(!value ? "Enter a post." : count > 250 ? "Please use 250 words or fewer." : "");
  return count;
}

async function openBbbAccount(row, mode, status = "customer") {
  const context = bbbAccountsContext;
  if (!context || !context.active() || !context.adapter || bbbAccountBusy) return;
  const sequence = ++bbbAccountSequence;
  bbbAccountSelected = row;
  context.show("bbbAccountDetailScreen");
  $("bbbAccountTitle").textContent = mode === "add" ? "Add customer or prospect" : mode === "edit" ? "Edit record" : "View record";
  $("bbbAccountForm").reset();
  $("bbbAccountPostForm").reset();
  bbbAccountWordCount();
  for (const [key, id] of Object.entries(bbbAccountFields)) {
    $(id).value = row ? row[key] : key === "status" ? status : "";
    if (key === "status") $(id).disabled = mode === "view";
    else $(id).readOnly = mode === "view";
  }
  $("bbbAccountSave").classList.toggle("hidden", mode === "view");
  $("bbbAccountPosts").classList.toggle("hidden", !row);
  $("bbbAccountFormStatus").textContent = "";
  $("bbbAccountPostsStatus").textContent = "";
  $("bbbAccountPostList").replaceChildren();
  if (!row) return;
  $("bbbAccountPostsStatus").textContent = "Loading posts...";
  try {
    const posts = await context.adapter.posts(row.id);
    if (!bbbAccountsCurrent(context, sequence, "bbbAccountDetailScreen")) return;
    renderBbbAccountPosts(posts);
    $("bbbAccountPostsStatus").textContent = "";
  } catch (error) {
    console.error("Could not load BBB customer posts.", error);
    if (bbbAccountsCurrent(context, sequence, "bbbAccountDetailScreen")) $("bbbAccountPostsStatus").textContent = "Could not load posts. Return to the list and try again.";
  }
}

function renderBbbAccountPosts(posts) {
  $("bbbAccountPostList").innerHTML = posts.length ? posts.map(post => {
    const date = new Date(post.created_at);
    const display = Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleString();
    return `<article class="bbb-account-post"><strong>${escapeHtml(display)}</strong><div>${escapeHtml(post.body)}</div></article>`;
  }).join("") : '<p class="helper">No posts yet.</p>';
}

$("bbbManageCustomers").addEventListener("click", openBbbCustomerManager);
$("bbbAccountsBack").addEventListener("click", () => {
  if (!bbbAccountsContext || !bbbAccountsContext.active() || bbbAccountBusy) return;
  bbbAccountSequence++;
  bbbAccountsContext.show("bbbOwnerScreen");
});
$("bbbAccountBack").addEventListener("click", showBbbAccounts);
$("bbbAccountsGroups").addEventListener("click", event => {
  const add = event.target.closest("[data-bbb-account-add]");
  const view = event.target.closest("[data-bbb-account-view]");
  const edit = event.target.closest("[data-bbb-account-edit]");
  if (add) return void openBbbAccount(null, "add", add.dataset.bbbAccountAdd);
  const button = view || edit;
  if (!button) return;
  const row = bbbAccountsRows.find(item => item.id === (view ? view.dataset.bbbAccountView : edit.dataset.bbbAccountEdit));
  if (row) openBbbAccount(row, view ? "view" : "edit");
});
$("bbbAccountForm").addEventListener("submit", async event => {
  event.preventDefault();
  const context = bbbAccountsContext;
  if (!context || !context.active() || !context.adapter || bbbAccountBusy) return;
  const record = Object.fromEntries(Object.entries(bbbAccountFields).map(([key, id]) => [key, $(id).value.trim()]));
  $("bbbAccountCompany").setCustomValidity(record.company_name ? "" : "Enter a company name.");
  if (!event.currentTarget.reportValidity()) return;
  const sequence = bbbAccountSequence;
  bbbAccountBusy = true;
  $("bbbAccountSave").disabled = true;
  $("bbbAccountFormStatus").textContent = "";
  try {
    await context.adapter.save(record, bbbAccountSelected?.id || null);
    if (bbbAccountsCurrent(context, sequence, "bbbAccountDetailScreen")) {
      bbbAccountBusy = false;
      await showBbbAccounts();
    }
  } catch (error) {
    console.error("Could not save BBB customer.", error);
    if (bbbAccountsCurrent(context, sequence, "bbbAccountDetailScreen")) $("bbbAccountFormStatus").textContent = "Could not confirm the save. Check the list before trying again.";
  } finally {
    bbbAccountBusy = false;
    $("bbbAccountSave").disabled = false;
  }
});
$("bbbAccountCompany").addEventListener("input", () => $("bbbAccountCompany").setCustomValidity(""));
$("bbbAccountPost").addEventListener("input", bbbAccountWordCount);
$("bbbAccountPostForm").addEventListener("submit", async event => {
  event.preventDefault();
  const context = bbbAccountsContext;
  const row = bbbAccountSelected;
  if (!context || !context.active() || !context.adapter || !row || bbbAccountBusy) return;
  bbbAccountWordCount();
  if (!event.currentTarget.reportValidity()) return;
  const sequence = bbbAccountSequence;
  bbbAccountBusy = true;
  $("bbbAccountPostSubmit").disabled = true;
  $("bbbAccountPostsStatus").textContent = "";
  try {
    await context.adapter.post(row.id, $("bbbAccountPost").value.trim());
    const posts = await context.adapter.posts(row.id);
    if (!bbbAccountsCurrent(context, sequence, "bbbAccountDetailScreen")) return;
    event.currentTarget.reset();
    bbbAccountWordCount();
    renderBbbAccountPosts(posts);
  } catch (error) {
    console.error("Could not confirm BBB customer post.", error);
    if (bbbAccountsCurrent(context, sequence, "bbbAccountDetailScreen")) $("bbbAccountPostsStatus").textContent = "Could not confirm the post. Check the post list before trying again.";
  } finally {
    bbbAccountBusy = false;
    $("bbbAccountPostSubmit").disabled = false;
  }
});
