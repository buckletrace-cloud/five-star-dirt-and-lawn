(() => {
  const get = id => document.getElementById(id);
  let contactType = "message";
  let photoCount = 0;
  const isLocalPreview = () => location.protocol === "http:" && location.hostname === "127.0.0.1" &&
    location.port === "18742" && document.documentElement.dataset.groundPreview === "true";

  function updateWords() {
    const text = get("groundContactMessage").value.trim();
    const count = text ? text.split(/\s+/).length : 0;
    get("groundContactWordCount").textContent = `${count} / 250 words`;
    get("groundContactMessage").setCustomValidity(count > 250 ? "Please use no more than 250 words." : "");
  }

  function renderPhotos(message = "") {
    const list = get("groundPhotoPreview");
    list.replaceChildren();
    for (let index = 0; index < photoCount; index++) {
      const item = document.createElement("div");
      item.className = "ground-photo-item";
      const label = document.createElement("span");
      label.textContent = `Selected photo ${index + 1}`;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "button button-secondary";
      remove.textContent = `Remove photo ${index + 1}`;
      remove.addEventListener("click", () => {
        photoCount--;
        renderPhotos();
      });
      item.append(label, remove);
      list.append(item);
    }
    get("groundPhotoStatus").textContent = `${photoCount} of 5 photos selected.${message ? ` ${message}` : ""}`;
  }

  function addPhotos(input) {
    const files = Array.from(input.files);
    input.value = "";
    if (!files.length) return;
    if (photoCount + files.length > 5) {
      renderPhotos("Please choose no more than 5 photos.");
      return;
    }
    if (files.some(file => !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size === 0 || file.size > 2 * 1024 * 1024)) {
      renderPhotos("Each photo must be a JPEG, PNG or WebP image no larger than 2 MB.");
      return;
    }
    photoCount += files.length;
    renderPhotos();
  }

  function clearContact() {
    get("groundContactForm").reset();
    photoCount = 0;
    renderPhotos();
    updateWords();
    get("groundContactStatus").textContent = "";
  }

  function openContact(type) {
    clearContact();
    contactType = type;
    const quote = type === "quote";
    get("groundContactTitle").textContent = quote ? "Request a Quote" : "Contact Us";
    get("groundContactMessageLabel").textContent = quote ? "Describe your project" : "Message";
    get("groundContactSubmit").textContent = isLocalPreview()
      ? quote ? "Submit sample quote" : "Submit sample message"
      : quote ? "Send quote request" : "Send message";
    get("groundContactAddressGroup").classList.toggle("hidden", !quote);
    get("groundQuotePhotos").classList.toggle("hidden", !quote);
    get("groundContactAddress").required = quote;
    showScreen("groundBreakersContactScreen");
    if (isLocalPreview()) get("groundContactName").focus();
  }

  document.querySelectorAll("[data-ground-contact]").forEach(button => {
    button.addEventListener("click", () => openContact(button.dataset.groundContact));
  });
  get("backFromGroundContact").addEventListener("click", () => showScreen("groundBreakersScreen"));
  get("groundContactMessage").addEventListener("input", updateWords);
  ["groundPhotoPicker", "groundPhotoCamera"].forEach(id => get(id).addEventListener("change", event => addPhotos(event.target)));
  get("groundContactForm").addEventListener("submit", event => {
    event.preventDefault();
    if (!isLocalPreview()) {
      get("groundContactStatus").textContent = "Online delivery is unavailable. Please call Ground Breakers.";
      return;
    }
    updateWords();
    if (!event.currentTarget.reportValidity()) return;
    const fields = ["groundContactName", "groundContactPhone", "groundContactEmail", "groundContactMessage"];
    if (contactType === "quote") fields.push("groundContactAddress");
    if (fields.some(id => !get(id).value.trim())) {
      get("groundContactStatus").textContent = "Please complete all fields using fictional information.";
      return;
    }
    if (photoCount > 5) {
      get("groundContactStatus").textContent = "Please choose no more than 5 photos.";
      return;
    }
    const sample = { kind: contactType, photoCount, recorded: false };
    window.dispatchEvent(new CustomEvent("ground-breakers-sample-submission", { detail: sample }));
    if (!sample.recorded) {
      get("groundContactStatus").textContent = "The local sample could not be added. Nothing was sent.";
      return;
    }
    clearContact();
    get("groundContactStatus").textContent = "Nothing was sent. A fictional example was added to the local preview inbox.";
  });
  get("groundInvoiceForm").addEventListener("submit", event => {
    event.preventDefault();
    get("groundInvoiceForm").reset();
    get("groundInvoiceStatus").textContent = "Invoice lookup is unavailable. No verification code was sent; please call Ground Breakers.";
  });
  get("groundInvoiceForm").closest("details").addEventListener("toggle", event => {
    if (!event.currentTarget.open) {
      get("groundInvoiceForm").reset();
      get("groundInvoiceStatus").textContent = "";
    }
  });
  new MutationObserver(() => {
    if (get("groundBreakersContactScreen").classList.contains("hidden")) clearContact();
  }).observe(get("groundBreakersContactScreen"), { attributes: true, attributeFilter: ["class"] });
  new MutationObserver(() => {
    if (get("groundBreakersScreen").classList.contains("hidden")) {
      get("groundInvoiceForm").reset();
      get("groundInvoiceStatus").textContent = "";
    }
  }).observe(get("groundBreakersScreen"), { attributes: true, attributeFilter: ["class"] });
})();
