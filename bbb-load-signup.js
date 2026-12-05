// Load Log self sign-up and Square subscriptions.
// Flow: Create an Account (email + password) → confirm email → sign in → Choose Your Plan
// (business details, tier, card) → the bbb-load-billing server function creates the company with
// this person as admin and starts the Square subscription. Square notifications keep it current.
let bbbBillingConfig = null;
let bbbSquareLoading = null;
let bbbPlanCard = null;
let bbbSubCard = null;
let bbbPlanTier = "t15";
let bbbSubTier = "";
let bbbPlanInfo = null; // My Company's current plan (null for hand-made companies).
let bbbSubSequence = 0;
let bbbSignupCaptcha = null;
let bbbPlanUser = null;

const BBB_SQUARE_SDK = {
  sandbox: "https://sandbox.web.squarecdn.com/v1/square.js",
  production: "https://web.squarecdn.com/v1/square.js"
};

function bbbMoney(cents) {
  return `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
}

// Calls the billing server function and turns its error replies into readable messages.
async function bbbBilling(action, payload = {}, client = bbbLoadActiveClient() || bbbLoadClient) {
  if (!client) throw new Error("Sign-up isn't connected. Contact BBB Load Log.");
  const { data, error } = await client.functions.invoke("bbb-load-billing", { body: { action, ...payload } });
  if (error) {
    let message = "";
    if (error.context instanceof Response) {
      try { message = (await error.context.json()).error || ""; } catch { /* not JSON */ }
    }
    throw new Error(message || "Billing is unavailable right now. Check your connection and try again.");
  }
  return data || {};
}

async function bbbLoadBillingConfig() {
  if (bbbBillingConfig) return bbbBillingConfig;
  const config = await bbbBilling("config", {}, bbbLoadClient);
  if (!Array.isArray(config.tiers)) throw new Error("Plans could not be loaded.");
  bbbBillingConfig = config;
  return config;
}

function bbbLoadSquareSdk(environment) {
  if (window.Square) return Promise.resolve(window.Square);
  if (bbbSquareLoading) return bbbSquareLoading;
  bbbSquareLoading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = BBB_SQUARE_SDK[environment === "production" ? "production" : "sandbox"];
    script.onload = () => window.Square ? resolve(window.Square) : reject(new Error("Square didn't load."));
    script.onerror = () => reject(new Error("Square's card form couldn't load. Check your connection."));
    document.head.append(script);
  }).catch(error => { bbbSquareLoading = null; throw error; });
  return bbbSquareLoading;
}

async function bbbAttachCard(containerId) {
  const config = await bbbLoadBillingConfig();
  if (!config.ready) throw new Error("Online payments aren't set up yet. Contact BBB Load Log.");
  const Square = await bbbLoadSquareSdk(config.environment);
  const payments = Square.payments(config.applicationId, config.locationId);
  const card = await payments.card();
  $(containerId).replaceChildren();
  await card.attach(`#${containerId}`);
  return card;
}

async function bbbDestroyCard(card) {
  try { await card?.destroy(); } catch { /* already gone */ }
}

// Square checks the card (and asks the bank to confirm it if needed) before it can be saved.
async function bbbTokenizeCard(card, cents, contact) {
  if (!card) throw new Error("The card form isn't ready yet.");
  // Saving a card for later charges (STORE) must not include an amount.
  const result = await card.tokenize({
    intent: "STORE",
    customerInitiated: true, sellerKeyedIn: false, billingContact: contact
  });
  if (result.status !== "OK" || !result.token) {
    throw new Error(result.errors?.[0]?.message || "Check the card details and try again.");
  }
  return result.token;
}

// Tier choices; the 51+ option sends people to the contact form.
function bbbRenderTiers(containerId, selected, onPick, minUsers = 0) {
  const tiers = bbbBillingConfig?.tiers || [];
  $(containerId).innerHTML = tiers.map(tier => {
    const tooSmall = tier.limit < minUsers;
    return `<label class="bbb-tier${tooSmall ? " is-disabled" : ""}">
      <input type="radio" name="${containerId}-tier" value="${escapeHtml(tier.id)}"${tier.id === selected ? " checked" : ""}${tooSmall ? " disabled" : ""}>
      <span class="bbb-tier-users">${escapeHtml(tier.range)}</span>
      <span class="bbb-tier-price">${escapeHtml(bbbMoney(tier.cents))}<small>/month</small></span>
      ${tooSmall ? '<span class="bbb-tier-note">You have more users than this</span>' : ""}
    </label>`;
  }).join("") + `<button class="bbb-tier bbb-tier-contact" type="button" data-bbb-contact-sales>
      <span class="bbb-tier-users">51+ users</span><span class="bbb-tier-price">Contact BBB Load Log</span></button>`;
  $(containerId).querySelectorAll("input[type=radio]").forEach(input =>
    input.addEventListener("change", () => onPick(input.value)));
}

document.addEventListener("click", event => {
  if (!(event.target instanceof Element) || !event.target.closest("[data-bbb-contact-sales]")) return;
  showScreen("portalHomeScreen");
  const form = document.getElementById("portalContact");
  if (form) {
    form.scrollIntoView({ behavior: "smooth", block: "start" });
    const body = document.getElementById("portalContactBody");
    if (body && !body.value) body.value = "I'm interested in a Load Log plan for more than 50 users.";
  }
});

/* ---------- Create an Account ---------- */

function bbbOpenSignup() {
  $("bbbSignupForm").reset();
  $("bbbSignupStatus").textContent = "";
  $("bbbSignupEmail").value = $("bbbLoadUsername").value.includes("@") ? $("bbbLoadUsername").value.trim() : "";
  showScreen("bbbLoadSignupScreen");
  bbbPrepareSignupCaptcha();
  $("bbbSignupFirst").focus();
}
$("bbbLoadOpenSignup").addEventListener("click", bbbOpenSignup);
// Front page drop-down tabs: one open at a time; "See Plans" opens the pricing tab.
document.querySelectorAll(".portal-tab").forEach(tab => tab.addEventListener("toggle", () => {
  if (tab.open) document.querySelectorAll(".portal-tab").forEach(other => { if (other !== tab) other.open = false; });
}));
document.querySelectorAll("[data-bbb-open-tab]").forEach(button => button.addEventListener("click", () => {
  const tab = document.getElementById(button.dataset.bbbOpenTab);
  if (!tab) return;
  tab.open = true;
  tab.scrollIntoView({ behavior: "smooth", block: "start" });
}));
// "Get Started" / "Create an Account" buttons on the front page.
document.querySelectorAll("[data-bbb-open-signup]").forEach(button => button.addEventListener("click", bbbOpenSignup));
$("bbbSignupBack").addEventListener("click", () => showScreen("bbbLoadAuthScreen"));

// Optional bot check. Turn it on in Supabase (Auth → Bot and Abuse Protection → Turnstile) and set
// window.BBB_SIGNUP_TURNSTILE_SITE_KEY in a config script with the same site key.
function bbbPrepareSignupCaptcha() {
  const siteKey = window.BBB_SIGNUP_TURNSTILE_SITE_KEY;
  $("bbbSignupCaptcha").classList.toggle("hidden", !siteKey);
  if (!siteKey || !window.BBBTurnstile) return;
  if (!bbbSignupCaptcha) {
    bbbSignupCaptcha = window.BBBTurnstile.create({ element: $("bbbSignupCaptcha"), siteKey, action: "bbb-load-signup", onChange: () => {} });
  }
  bbbSignupCaptcha.prepare();
}

$("bbbSignupForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!bbbLoadClient) {
    $("bbbSignupStatus").textContent = "Sign-up isn't connected. Contact BBB Load Log.";
    return;
  }
  const password = $("bbbSignupPassword").value;
  if (password !== $("bbbSignupConfirm").value) {
    $("bbbSignupStatus").textContent = "The two passwords don't match.";
    return;
  }
  const captchaToken = bbbSignupCaptcha ? bbbSignupCaptcha.take() : undefined;
  if (window.BBB_SIGNUP_TURNSTILE_SITE_KEY && !captchaToken) {
    $("bbbSignupStatus").textContent = "Finish the security check, then try again.";
    return;
  }
  $("bbbSignupSubmit").disabled = true;
  $("bbbSignupStatus").textContent = "Creating your account...";
  const email = $("bbbSignupEmail").value.trim();
  try {
    const redirect = new URL(window.location.href);
    redirect.search = "?page=load-sign-in";
    redirect.hash = "";
    const { data, error } = await bbbLoadClient.auth.signUp({
      email, password,
      options: {
        emailRedirectTo: redirect.href, captchaToken,
        data: { first_name: $("bbbSignupFirst").value.trim(), last_name: $("bbbSignupLast").value.trim(), phone: $("bbbSignupPhone").value.trim() }
      }
    });
    if (error) throw error;
    $("bbbSignupForm").reset();
    if (data.session) {
      // Email confirmation is turned off in Supabase: go straight to choosing a plan.
      bbbOpenPlanScreen(data.user);
      return;
    }
    $("bbbLoadUsername").value = email;
    showScreen("bbbLoadAuthScreen");
    $("bbbLoadAuthStatus").textContent = "Almost done: we emailed you a link. Open it to confirm your email, then sign in here to choose your plan. Check spam if you don't see it.";
  } catch (error) {
    console.error("Load Log sign-up failed.", error);
    $("bbbSignupStatus").textContent = /password/i.test(error.message || "")
      ? "Choose a stronger password (at least 12 characters, not a common password)."
      : /rate|too many/i.test(error.message || "")
        ? "Too many attempts. Wait a few minutes and try again."
        : "Couldn't create the account. Check your email address and try again.";
  } finally {
    $("bbbSignupSubmit").disabled = false;
    bbbSignupCaptcha?.reset();
  }
});

// Used by the Load Log sign-in form for email addresses. Returns "owner" (the BBB owner flow takes
// over), "member" (opened their company), or "plan" (signed up but hasn't chosen a plan yet).
async function bbbLoadEmailSignIn(email, password) {
  const { data, error } = await bbbLoadClient.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    if (error?.code === "email_not_confirmed" || /not confirmed/i.test(error?.message || "")) {
      throw new Error("Confirm your email first: open the link we emailed you, then sign in.");
    }
    return "owner"; // The owner sign-in reports a wrong password the usual way.
  }
  const signOut = () => bbbLoadClient.auth.signOut({ scope: "local" });
  const { data: owner } = await bbbLoadClient.from("bbb_owners").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (owner) {
    await signOut();
    return "owner";
  }
  const { data: membership, error: memberError } = await bbbLoadClient.from("bbb_load_members")
    .select("company_id,role,crew_id").eq("user_id", data.user.id).maybeSingle();
  if (memberError) {
    await signOut();
    throw new Error("Couldn't open your account. Check your connection and try again.");
  }
  if (membership && ["admin", "driver"].includes(membership.role)) {
    bbbLoadMembership = membership;
    updateBbbLoadMenu();
    showScreen("bbbLoadMenuScreen");
    bbbRefreshPlanBanner();
    return "member";
  }
  bbbOpenPlanScreen(data.user);
  return "plan";
}

/* ---------- Choose Your Plan ---------- */

async function bbbOpenPlanScreen(user) {
  bbbPlanUser = user;
  const meta = user?.user_metadata || {};
  $("bbbPlanForm").reset();
  $("bbbPlanWho").textContent = user?.email ? `Signed in as ${user.email}` : "";
  $("bbbPlanFirst").value = meta.first_name || "";
  $("bbbPlanLast").value = meta.last_name || "";
  $("bbbPlanPhone").value = meta.phone || "";
  $("bbbPlanSubmit").disabled = true;
  $("bbbPlanStatus").textContent = "Loading plans...";
  showScreen("bbbLoadPlanScreen");
  try {
    const config = await bbbLoadBillingConfig();
    bbbRenderTiers("bbbPlanTiers", bbbPlanTier, tier => { bbbPlanTier = tier; bbbPlanButton(); }, 0);
    bbbPlanButton();
    bbbShowPromo(config.promo);
    await bbbDestroyCard(bbbPlanCard);
    bbbPlanCard = null;
    // During the holiday promo no card is needed to start; it's added later under My Company.
    if (!config.promo) bbbPlanCard = await bbbAttachCard("bbbPlanCard");
    $("bbbPlanSubmit").disabled = false;
    $("bbbPlanStatus").textContent = "";
  } catch (error) {
    console.error("Could not open plans.", error);
    $("bbbPlanStatus").textContent = error.message || "Plans couldn't be loaded.";
  }
}

function bbbPlanButton() {
  const tier = bbbBillingConfig?.tiers.find(entry => entry.id === bbbPlanTier);
  if (bbbBillingConfig?.promo) {
    $("bbbPlanSubmit").textContent = "Start My Free Month";
    return;
  }
  $("bbbPlanSubmit").textContent = tier ? `Subscribe – ${bbbMoney(tier.cents)}/month` : "Subscribe";
}

// Shows or hides the free-month offer on Choose Your Plan.
function bbbShowPromo(promo) {
  const on = Boolean(promo);
  $("bbbPlanPromo").classList.toggle("hidden", !on);
  $("bbbPlanCardLabel").classList.toggle("hidden", on);
  $("bbbPlanCard").classList.toggle("hidden", on);
  $("bbbPlanBillingNote").textContent = on
    ? `Your first month is free — no card needed today. Logging is free until ${formatDisplayDate(promo.freeUntil)}. Add a card under My Company → Subscription any time before then to keep going; your first charge happens when the free month ends.`
    : "Billed monthly by Square until you cancel. Your card is handled by Square and never stored on this site.";
  if (on) $("bbbPlanPromoText").textContent = `Holiday offer: sign up by ${formatDisplayDate(promo.lastDay)} and your first month is free. No card needed to start.`;
}

$("bbbPlanSignOut").addEventListener("click", async () => {
  await bbbDestroyCard(bbbPlanCard);
  bbbPlanCard = null;
  await bbbLoadClient?.auth.signOut({ scope: "local" });
  bbbPlanUser = null;
  showScreen("bbbLoadAuthScreen");
});

$("bbbPlanForm").addEventListener("submit", async event => {
  event.preventDefault();
  const tier = bbbBillingConfig?.tiers.find(entry => entry.id === bbbPlanTier);
  if (!tier || bbbLoadSaving) return;
  const details = {
    companyName: $("bbbPlanCompany").value.trim(), firstName: $("bbbPlanFirst").value.trim(),
    lastName: $("bbbPlanLast").value.trim(), phone: $("bbbPlanPhone").value.trim(), tier: tier.id
  };
  bbbLoadSaving = true;
  $("bbbPlanSubmit").disabled = true;
  try {
    let cardToken = "";
    if (bbbPlanCard) {
      $("bbbPlanStatus").textContent = "Checking your card...";
      cardToken = await bbbTokenizeCard(bbbPlanCard, tier.cents,
        { givenName: details.firstName, familyName: details.lastName, email: bbbPlanUser?.email });
    }
    $("bbbPlanStatus").textContent = "Setting up your account...";
    const { companyId } = await bbbBilling("start", details, bbbLoadClient);
    if (cardToken) {
      $("bbbPlanStatus").textContent = "Starting your subscription with Square...";
      await bbbBilling("pay", { companyId, cardToken }, bbbLoadClient);
    }
    const { data: membership, error } = await bbbLoadClient.from("bbb_load_members")
      .select("company_id,role,crew_id").eq("user_id", bbbPlanUser.id).maybeSingle();
    if (error || !membership) throw new Error("Your subscription started, but your account didn't open. Sign out and back in.");
    await bbbDestroyCard(bbbPlanCard);
    bbbPlanCard = null;
    bbbLoadMembership = membership;
    updateBbbLoadMenu();
    showScreen("bbbLoadMenuScreen");
    await bbbRefreshPlanBanner();
    showToast(cardToken ? "Welcome! Add your drivers under My Company." : "Welcome! Your free month has started. Add your drivers under My Company.");
  } catch (error) {
    console.error("Could not finish sign-up.", error);
    $("bbbPlanStatus").textContent = error.message || "Couldn't finish sign-up. Try again.";
  } finally {
    bbbLoadSaving = false;
    $("bbbPlanSubmit").disabled = false;
  }
});

/* ---------- Menu banner ---------- */

async function bbbReadPlan(companyId) {
  const client = bbbLoadActiveClient();
  if (!client || !companyId) return null;
  const { data, error } = await client.rpc("bbb_load_company_plan", { p_company: companyId });
  if (error) {
    // Older databases without subscriptions: treat as no plan.
    if (["PGRST202", "42883"].includes(error.code)) return null;
    throw error;
  }
  const row = Array.isArray(data) ? data[0] : data;
  return row?.tier ? row : null;
}

function bbbPlanState(plan) {
  if (!plan) return { label: "", tone: "" };
  // Free month (holiday promo): logging works; remind them to add a card before it ends.
  if (plan.can_log && plan.free_until && !(plan.square_status === "ACTIVE" && plan.payment_ok)) {
    const until = formatDisplayDate(plan.free_until);
    return plan.has_card && ["PENDING", "ACTIVE"].includes(plan.square_status)
      ? { label: `Free until ${until}`, tone: "ok", message: `Your first charge happens on ${until}.` }
      : { label: `Free until ${until}`, tone: "warn", free: true,
        message: `Your free month ends ${until}. Add a card before then to keep logging loads.` };
  }
  if (plan.can_log) return plan.canceled_date
    ? { label: `Cancels ${formatDisplayDate(plan.canceled_date)}`, tone: "warn" } : { label: "Active", tone: "ok" };
  if (plan.square_status === "NONE") return { label: "Not started", tone: "bad", message: "Finish setting up payment to start logging loads." };
  if (["CANCELED", "DEACTIVATED"].includes(plan.square_status)) return { label: "Canceled", tone: "bad", message: "This subscription has ended. Add a card to start it again." };
  if (plan.square_status === "PAUSED") return { label: "Paused", tone: "bad", message: "This subscription is paused. Contact BBB Load Log." };
  if (plan.square_status === "ACTIVE" && !plan.payment_ok && plan.charged_through) {
    return { label: "Payment due", tone: "bad", message: "A payment didn't go through. Pay the open invoice or update your card to keep logging loads." };
  }
  return { label: "Processing", tone: "warn", message: "Square is processing your first payment. This usually takes a minute — tap Refresh." };
}

async function bbbRefreshPlanBanner() {
  $("bbbLoadPlanBanner").classList.add("hidden");
  if (bbbLoadMembership?.role !== "admin") return;
  try {
    const plan = await bbbReadPlan(bbbLoadMembership.company_id);
    const state = bbbPlanState(plan);
    if (state.free) {
      $("bbbLoadPlanBannerText").textContent = `${state.label}. ${state.message}`;
      $("bbbLoadPlanBanner").classList.remove("hidden");
      return;
    }
    if (!plan || plan.can_log) return;
    $("bbbLoadPlanBannerText").textContent = `Subscription: ${state.label}. ${state.message || ""} Logging new loads is paused until then.`;
    $("bbbLoadPlanBanner").classList.remove("hidden");
  } catch (error) {
    console.error("Could not check the subscription.", error);
  }
}
$("bbbLoadPlanBannerOpen").addEventListener("click", () => {
  bbbAdminWantTab = "Subscription";
  $("openBbbLoadMyCompany").click();
});

/* ---------- My Company → Subscription ---------- */

function clearBbbSubscription() {
  bbbSubSequence++;
  bbbPlanInfo = null;
  $("bbbLoadSubscriptionPanel").classList.add("hidden");
  $("bbbLoadPlanBanner").classList.add("hidden");
  bbbCloseSubForms();
}

function bbbCloseSubForms() {
  $("bbbSubCardForm").classList.add("hidden");
  $("bbbSubPlanForm").classList.add("hidden");
  bbbDestroyCard(bbbSubCard);
  bbbSubCard = null;
}

function bbbRenderSubscription(plan, openInvoiceUrl = "") {
  bbbPlanInfo = plan;
  const panel = $("bbbLoadSubscriptionPanel");
  panel.classList.toggle("hidden", !plan);
  const userCount = $("bbbLoadUserCount");
  if (userCount) {
    userCount.classList.toggle("hidden", !plan);
    userCount.textContent = plan ? `Users with logins: ${plan.users} of ${plan.user_limit} on this plan.` : "";
  }
  if (!plan) return;
  const tier = bbbBillingConfig?.tiers.find(entry => entry.id === plan.tier);
  const state = bbbPlanState(plan);
  $("bbbSubBadge").textContent = state.label;
  $("bbbSubBadge").dataset.tone = state.tone;
  $("bbbSubDetails").innerHTML = [
    ["Plan", tier ? `${tier.range} · ${bbbMoney(tier.cents)}/month` : `Up to ${plan.user_limit} users`],
    ["Users", `${plan.users} of ${plan.user_limit}`],
    ["Card", plan.card_summary || "None on file"],
    ...(plan.free_until ? [["Free month ends", formatDisplayDate(plan.free_until)]] : []),
    ...(plan.charged_through ? [["Paid through", formatDisplayDate(plan.charged_through)]] : []),
    ...(plan.canceled_date ? [["Ends on", formatDisplayDate(plan.canceled_date)]] : [])
  ].map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("");
  $("bbbSubStatus").textContent = state.message || "";
  const ended = ["NONE", "CANCELED", "DEACTIVATED"].includes(plan.square_status);
  $("bbbSubPayInvoice").classList.toggle("hidden", !openInvoiceUrl);
  if (openInvoiceUrl) $("bbbSubPayInvoice").href = openInvoiceUrl;
  $("bbbSubUpdateCard").textContent = ended ? "Add Card & Subscribe" : "Update Card";
  $("bbbSubCancel").classList.toggle("hidden", ended || Boolean(plan.canceled_date));
  $("bbbSubChangePlan").classList.toggle("hidden", Boolean(plan.canceled_date));
}

async function refreshBbbSubscription({ fromSquare = true } = {}) {
  const companyId = bbbLoadCompanyId;
  const sequence = ++bbbSubSequence;
  const current = () => sequence === bbbSubSequence && companyId === bbbLoadCompanyId;
  bbbCloseSubForms();
  try {
    let plan = await bbbReadPlan(companyId);
    if (!current()) return;
    if (plan) await bbbLoadBillingConfig().catch(() => null);
    bbbRenderSubscription(plan);
    if (!plan || !fromSquare || plan.square_status === "NONE") return;
    // Ask Square for the latest status (and an open invoice link, if a payment is due).
    const result = await bbbBilling("refresh", { companyId });
    plan = await bbbReadPlan(companyId);
    if (current()) bbbRenderSubscription(plan, result.openInvoiceUrl || "");
  } catch (error) {
    console.error("Could not load the subscription.", error);
    if (current()) $("bbbSubStatus").textContent = error.message || "Couldn't load the subscription.";
  }
}

async function bbbSubAction(button, work, doneMessage) {
  if (bbbLoadSaving) return;
  bbbLoadSaving = true;
  button.disabled = true;
  $("bbbSubStatus").textContent = "Working with Square...";
  try {
    await work();
    await refreshBbbSubscription();
    $("bbbSubStatus").textContent = doneMessage;
    bbbRefreshPlanBanner();
  } catch (error) {
    console.error("Subscription change failed.", error);
    $("bbbSubStatus").textContent = error.message || "That didn't work. Try again.";
  } finally {
    bbbLoadSaving = false;
    button.disabled = false;
  }
}

$("bbbSubRefresh").addEventListener("click", () => bbbSubAction($("bbbSubRefresh"), async () => {}, "Up to date."));

$("bbbSubUpdateCard").addEventListener("click", async () => {
  bbbCloseSubForms();
  $("bbbSubCardTitle").textContent = $("bbbSubUpdateCard").textContent;
  $("bbbSubCardForm").classList.remove("hidden");
  try {
    bbbSubCard = await bbbAttachCard("bbbSubCard");
  } catch (error) {
    $("bbbSubStatus").textContent = error.message;
  }
});
$("bbbSubCardCancel").addEventListener("click", bbbCloseSubForms);
$("bbbSubCardForm").addEventListener("submit", event => {
  event.preventDefault();
  const tier = bbbBillingConfig?.tiers.find(entry => entry.id === bbbPlanInfo?.tier);
  bbbSubAction($("bbbSubCardSave"), async () => {
    const cardToken = await bbbTokenizeCard(bbbSubCard, tier?.cents || 0, {});
    await bbbBilling("pay", { companyId: bbbLoadCompanyId, cardToken });
  }, "Card saved. Square will use it for your subscription.");
});

$("bbbSubChangePlan").addEventListener("click", () => {
  bbbCloseSubForms();
  bbbSubTier = bbbPlanInfo?.tier || "";
  bbbRenderTiers("bbbSubTiers", bbbSubTier, tier => { bbbSubTier = tier; }, Number(bbbPlanInfo?.users || 0));
  $("bbbSubPlanForm").classList.remove("hidden");
});
$("bbbSubPlanCancel").addEventListener("click", bbbCloseSubForms);
$("bbbSubPlanForm").addEventListener("submit", event => {
  event.preventDefault();
  if (!bbbSubTier || bbbSubTier === bbbPlanInfo?.tier) return bbbCloseSubForms();
  bbbSubAction($("bbbSubPlanSave"), () => bbbBilling("changeTier", { companyId: bbbLoadCompanyId, tier: bbbSubTier }),
    "Plan changed. Your new user limit applies now; Square bills the new price from your next billing date.");
});

$("bbbSubCancel").addEventListener("click", () => {
  if (!window.confirm("Cancel your Load Log subscription? You can keep logging loads until the end of the period you've paid for. After that, you can still sign in to view and print your history.")) return;
  bbbSubAction($("bbbSubCancel"), () => bbbBilling("cancel", { companyId: bbbLoadCompanyId }),
    "Subscription canceled. It stays active until the end of your paid period.");
});

/* ---------- BBB owner: one-time Square plan setup ---------- */

$("bbbLoadSetupPlans").classList.toggle("hidden", true);
$("openBbbLoadCompanies").addEventListener("click", () => {
  $("bbbLoadSetupPlans").classList.toggle("hidden", !bbbOwnerSignedIn);
});
$("bbbLoadSetupPlans").addEventListener("click", async () => {
  if (!bbbOwnerSignedIn) return;
  if (!window.confirm("Create the three Load Log subscription plans ($15, $25, $40 per month) in your Square account? Only do this once.")) return;
  $("bbbLoadSetupPlans").disabled = true;
  $("bbbLoadSetupPlansResult").classList.remove("hidden");
  $("bbbLoadSetupPlansResult").textContent = "Creating plans in Square...";
  try {
    const result = await bbbBilling("setupPlans", {}, bbbOwnerClient);
    $("bbbLoadSetupPlansResult").textContent = "Plans created. Add these as Edge Function secrets in the Five Star Supabase project:\n\n" +
      Object.entries(result.secrets || {}).map(([name, value]) => `${name}=${value}`).join("\n");
  } catch (error) {
    $("bbbLoadSetupPlansResult").textContent = error.message || "Couldn't create the plans.";
  } finally {
    $("bbbLoadSetupPlans").disabled = false;
  }
});

/* ---------- Remembered sign-in ---------- */
// The Load Log keeps its sign-in on the device, so a page reload (phones do this when switching
// apps) opens the person's Load Log menu again instead of the sign-in screen.
// Where each person was in the Load Log (and their Log Load draft), kept per login on the device.
const BBB_LOAD_PLACE_SCREENS = {
  bbbLoadMenuScreen: null, bbbLoadEntryScreen: "openBbbLogLoad", bbbLoadHistoryScreen: "openBbbLoadHistory",
  bbbLoadDriversScreen: "openBbbLoadDrivers", bbbLoadCompanyViewScreen: "openBbbLoadMyCompany"
};
let bbbLoadPlaceUser = "";
let bbbLoadRestoring = false;

function bbbLoadPlaceKey() {
  return bbbLoadPlaceUser ? `bbb-load-place:${bbbLoadPlaceUser}` : "";
}

function bbbLoadReadPlace() {
  try {
    return JSON.parse(localStorage.getItem(bbbLoadPlaceKey()) || "null") || {};
  } catch {
    return {};
  }
}

function bbbLoadSavePlace(changes) {
  const key = bbbLoadPlaceKey();
  if (!key || !bbbLoadMembership || bbbLoadRestoring) return;
  try {
    localStorage.setItem(key, JSON.stringify({ ...bbbLoadReadPlace(), ...changes }));
  } catch (error) {
    console.error("Could not remember the Load Log screen.", error);
  }
}

function onBbbLoadScreenChange(screenId) {
  if (Object.hasOwn(BBB_LOAD_PLACE_SCREENS, screenId)) bbbLoadSavePlace({ screen: screenId });
}

function bbbLoadForgetPlace() {
  try {
    if (bbbLoadPlaceKey()) localStorage.removeItem(bbbLoadPlaceKey());
  } catch {}
  bbbLoadPlaceUser = "";
}

// Opens the screen the person was last on, with any Log Load draft.
async function bbbLoadReturnToPlace() {
  const place = bbbLoadReadPlace();
  showScreen("bbbLoadMenuScreen");
  const button = BBB_LOAD_PLACE_SCREENS[place.screen];
  if (!button || $(button).classList.contains("hidden")) return;
  bbbLoadRestoring = true;
  try {
    if (place.screen === "bbbLoadEntryScreen") await bbbEntryRestoreDraft(place.entry);
    else $(button).click();
  } finally {
    bbbLoadRestoring = false;
  }
  bbbLoadSavePlace({ screen: place.screen });
}

function bbbLoadForgetSignIn() {
  bbbLoadForgetPlace();
  bbbLoadMembership = null;
  clearBbbLoadData();
  clearBbbSubscription();
  updateBbbLoadMenu();
  const onLoadScreen = [...bbbLoadPortalScreens].some(id => !$(id).classList.contains("hidden"));
  if (onLoadScreen && !bbbOwnerSignedIn) showScreen("portalHomeScreen");
}

async function bbbLoadRestoreSignIn() {
  if (!bbbLoadClient) return;
  const startScreen = screens.find(id => !$(id).classList.contains("hidden"));
  try {
    const { data, error } = await bbbLoadClient.auth.getSession();
    const user = data?.session?.user;
    if (error || !user || bbbLoadMembership || bbbOwnerSignedIn) return;
    const { data: membership, error: memberError } = await bbbLoadClient.from("bbb_load_members")
      .select("company_id,role,crew_id").eq("user_id", user.id).maybeSingle();
    if (memberError) {
      // Keep the saved sign-in through a bad connection; the next reload tries again.
      console.error("Could not restore the Load Log sign-in.", memberError);
      return;
    }
    if (!membership || !["admin", "driver"].includes(membership.role)) {
      await bbbLoadClient.auth.signOut({ scope: "local" });
      return;
    }
    if (bbbLoadMembership || bbbOwnerSignedIn) return;
    bbbLoadMembership = membership;
    bbbLoadPlaceUser = user.id;
    updateBbbLoadMenu();
    bbbRefreshPlanBanner();
    // Only move if the person hasn't gone somewhere else while this was loading.
    const current = screens.find(id => !$(id).classList.contains("hidden"));
    if (current === startScreen && ["portalHomeScreen", "bbbLoadAuthScreen"].includes(current)) {
      await bbbLoadReturnToPlace();
    }
  } catch (error) {
    console.error("Could not restore the Load Log sign-in.", error);
  }
}

if (bbbLoadClient) {
  // If the sign-in ends on its own (expired or removed by an admin), go back to the Load Log home.
  bbbLoadClient.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      if (bbbLoadMembership) setTimeout(bbbLoadForgetSignIn, 0);
      else bbbLoadForgetPlace();
    } else if (session?.user && event === "SIGNED_IN") bbbLoadPlaceUser = session.user.id;
  });
  bbbLoadRestoreSignIn();
}

// Load Log home page: shows the holiday promo announcement while the promo is running
// (the billing server says when; after the last day it stays hidden on its own).
let bbbHomePromoChecked = false;
async function bbbShowHomePromo() {
  if (bbbHomePromoChecked || $("portalHomeScreen").classList.contains("hidden")) return;
  bbbHomePromoChecked = true;
  try {
    const { promo } = await bbbLoadBillingConfig();
    if (!promo) return;
    $("portalPromoLastDay").textContent = new Date(`${promo.lastDay}T12:00:00`)
      .toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
    $("portalPromo").classList.remove("hidden");
    document.querySelectorAll(".portal-hero [data-bbb-open-signup]").forEach(button => {
      button.textContent = "Get Started – First Month Free";
    });
  } catch (error) {
    bbbHomePromoChecked = false; // try again next time the home page opens
    console.warn("Could not check the promo.", error);
  }
}
new MutationObserver(bbbShowHomePromo).observe($("portalHomeScreen"), { attributes: true, attributeFilter: ["class"] });
bbbShowHomePromo();
