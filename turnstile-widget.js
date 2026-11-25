(() => {
  let loading = null;
  function load() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      const timer = setTimeout(() => finish(false), 15000);
      function finish(ok) {
        clearTimeout(timer);
        script.onload = script.onerror = null;
        if (ok && window.turnstile) resolve(window.turnstile);
        else { script.remove(); reject(new Error("Turnstile unavailable.")); }
      }
      script.onload = () => finish(true);
      script.onerror = () => finish(false);
      document.head.append(script);
    }).catch(error => { loading = null; throw error; });
    return loading;
  }
  window.BBBTurnstile = {
    create({ element, siteKey, action, onChange }) {
      let widget = null, pending = null, token = "";
      function update(value, state) {
        token = value;
        onChange(value, state);
      }
      function reset() {
        if (widget === null) return;
        update("", "checking");
        try { window.turnstile.reset(widget); }
        catch { update("", "error"); }
      }
      async function prepare() {
        if (widget !== null) { reset(); return; }
        if (pending) return pending;
        update("", "loading");
        pending = (async () => {
          try {
            const api = await load();
            widget = api.render(element, {
              sitekey: siteKey, action, size: "compact", "response-field": false,
              callback: value => update(typeof value === "string" ? value : "", typeof value === "string" && value ? "complete" : "error"),
              "error-callback": () => { update("", "error"); },
              "expired-callback": () => { update("", "expired"); },
              "timeout-callback": () => { update("", "expired"); }
            });
          } catch { update("", "error"); }
          finally { pending = null; }
        })();
        return pending;
      }
      return {
        prepare, reset,
        take() { const value = token; token = ""; return value; }
      };
    }
  };
})();
