(() => {
  const config = window.FIVE_STAR_PRIVATE_QUOTE_CONFIG;
  if (!config || config.enabled !== true ||
      (location.hostname === "127.0.0.1" && location.port === "18742")) return;
  const validBase = typeof config.apiBase === "string" && /^\/[a-z0-9/_-]+$/i.test(config.apiBase) &&
    !config.apiBase.startsWith("//");
  const base = validBase ? config.apiBase.replace(/\/+$/, "") : "";
  const form = document.getElementById("fiveStarContactForm");
  const captchaMode = config.captchaMode === undefined ? "turnstile" : config.captchaMode;
  let captchaProvider = null;
  if (captchaMode === "none") {
    const notice = document.createElement("p");
    notice.className = "helper";
    notice.textContent = "This form does not use CAPTCHA.";
    form.insertBefore(notice, document.getElementById("fiveStarContactStatus"));
  }
  if (captchaMode === "turnstile" && typeof config.getCaptcha !== "function" && typeof config.captchaSiteKey === "string" && config.captchaSiteKey.trim()) {
    const area = document.createElement("div"), widgetElement = document.createElement("div");
    const notice = document.createElement("p"), retry = document.createElement("button");
    notice.className = "helper"; notice.setAttribute("role", "status");
    retry.type = "button"; retry.className = "button button-secondary"; retry.textContent = "Retry verification";
    retry.hidden = true;
    area.append(widgetElement, notice, retry);
    form.insertBefore(area, document.getElementById("fiveStarContactStatus"));
    const widget = window.BBBTurnstile.create({
      element: widgetElement, siteKey: config.captchaSiteKey.trim(), action: "five-star-contact",
      onChange(token, state) {
        notice.textContent = state === "complete" ? "Verification complete."
          : state === "loading" ? "Loading verification."
          : state === "checking" ? "Checking verification."
          : "Verification unavailable or expired.";
        retry.hidden = state !== "error" && state !== "expired";
      }
    });
    retry.addEventListener("click", () => { void widget.prepare(); });
    document.querySelectorAll('[data-five-star-action="Get Quote"], [data-five-star-action="Message Mark"]')
      .forEach(button => button.addEventListener("click", () => { void widget.prepare(); }));
    captchaProvider = {
      async get() {
        const token = widget.take();
        if (!token) notice.textContent = "Complete verification before sending.";
        return token;
      },
      reset: widget.reset
    };
  }
  let requestId = "", draft = 0, lastSequence = -1, busy = false;
  function changed() { requestId = ""; draft++; }
  form.addEventListener("input", changed);
  form.addEventListener("change", changed);
  document.getElementById("fiveStarPhotoPreview").addEventListener("click", event => {
    if (event.target.closest("button")) changed();
  }, true);
  const current = sequence => fiveStarContactSequence === sequence &&
    !document.getElementById("fiveStarContactScreen").classList.contains("hidden");

  window.FiveStarProtectedContact = {
    async submit(request, photos, sequence) {
      const status = document.getElementById("fiveStarContactStatus");
      const submit = document.getElementById("fiveStarContactSubmit");
      if (busy) return;
      if (!validBase || !["turnstile", "none"].includes(captchaMode) ||
          (captchaMode === "turnstile" && typeof config.getCaptcha !== "function" && !captchaProvider) ||
          typeof crypto.randomUUID !== "function") {
        status.textContent = "Secure delivery is unavailable. Please try again later.";
        return;
      }
      if (lastSequence !== sequence) { changed(); lastSequence = sequence; }
      requestId ||= crypto.randomUUID();
      const id = requestId, revision = draft;
      busy = true; submit.disabled = true;
      status.textContent = captchaMode === "none" ? "Sending your request." : "Verifying and sending your request.";
      try {
        let token;
        if (captchaMode === "turnstile") {
          token = captchaProvider ? await captchaProvider.get() : await config.getCaptcha();
          if (typeof token !== "string" || !token) {
            if (current(sequence)) status.textContent = "Complete verification before sending.";
            return;
          }
        }
        if (!current(sequence)) return;
        if (draft !== revision) {
          status.textContent = "The form changed. Review it and send again.";
          return;
        }
        const body = new FormData();
        for (const [key, value] of Object.entries({ ...request, request_id: id })) body.append(key, value);
        if (captchaMode === "turnstile") body.append("captcha", token);
        photos.forEach(photo => body.append("photo", photo));
        const response = await fetch(`${base}/contact`, { method: "POST", body, credentials: "same-origin", cache: "no-store" });
        const result = await response.json();
        if (!response.ok || result.submitted !== true) throw new Error("Delivery not confirmed.");
        if (current(sequence)) {
          if (draft !== revision) {
            status.textContent = "The previous request was sent. Your current changes were not sent.";
          } else {
            form.reset(); clearFiveStarQuotePhotos(); updateFiveStarContactWordCount(); changed();
            status.textContent = request.kind === "quote" ? "Your quote request was sent." : "Your message was sent to Mark.";
          }
        }
      } catch {
        if (current(sequence)) status.textContent = "Could not confirm delivery. Check with Five Star before sending a new request.";
      } finally {
        if (captchaProvider) captchaProvider.reset();
        busy = false; submit.disabled = false;
      }
    }
  };

  window.FiveStarPrivatePhotos = {
    async show(id, detail) {
      const section = document.createElement("section"), status = document.createElement("p");
      section.append(status); detail.append(section);
      const active = () => section.isConnected && fiveStarSignedIn &&
        !document.getElementById("fiveStarInboxScreen").classList.contains("hidden");
      if (!validBase) { status.textContent = "Private photos are unavailable."; return; }
      async function call(path) {
        const session = await fiveStarClient.auth.getSession();
        const token = session.data?.session?.access_token;
        if (session.error || !token || !active()) throw new Error("Sign-in unavailable.");
        const response = await fetch(`${base}${path}`, {
          headers: { Authorization: `Bearer ${token}` }, credentials: "same-origin", cache: "no-store"
        });
        if (!response.ok || !active()) throw new Error("Photo access unavailable.");
        return response;
      }
      status.textContent = "Checking private photos.";
      try {
        const result = await (await call(`/photos/${encodeURIComponent(id)}`)).json();
        if (!active()) return;
        if (!Array.isArray(result.positions) || result.positions.some(p => !Number.isInteger(p) || p < 0 || p > 2) ||
            new Set(result.positions).size !== result.positions.length) throw new Error("Invalid photo list.");
        status.textContent = result.positions.length ? "Private quote photos:" : "";
        result.positions.forEach(position => {
          const button = document.createElement("button");
          button.type = "button"; button.className = "button button-secondary";
          button.textContent = `View photo ${position + 1}`;
          button.addEventListener("click", async () => {
            button.disabled = true;
            try {
              const blob = await (await call(`/photos/${encodeURIComponent(id)}/${position}`)).blob();
              if (!active()) return;
              if (!["image/jpeg", "image/png", "image/webp"].includes(blob.type) || !blob.size || blob.size > 2097152) {
                throw new Error("Invalid photo.");
              }
              const image = document.createElement("img"), url = URL.createObjectURL(blob);
              image.alt = `Quote photo ${position + 1}`; image.style.maxWidth = "100%";
              image.onload = image.onerror = () => URL.revokeObjectURL(url);
              image.src = url; section.append(image);
            } catch { if (active()) status.textContent = "Could not load the private photo."; }
            finally { button.disabled = false; }
          });
          section.append(button);
        });
      } catch { if (active()) status.textContent = "Could not load private photos."; }
    }
  };
})();
