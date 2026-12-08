(() => {
  const endpoint = "https://script.google.com/macros/s/AKfycbziHCNiVzh7kFeC12vbugb4Ixm6PYcsHDFfUYS_Q2gSYDqwCwXeDf_TsPX9xB2tNDNm/exec";
  let token = "";
  const errors = {
    INVALID_LOGIN: "Invalid User ID or password.",
    AUTH_REQUIRED: "Your session expired. Sign in again.",
    FORBIDDEN: "You do not have access to this action.",
    TRY_LATER: "Too many attempts. Try again in a few minutes.",
    WRITES_DISABLED: "Online submissions are not enabled yet. Please use the direct portal.",
    BAD_REQUEST: "Check your entry and try again."
  };

  async function request(action, args = []) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      body: JSON.stringify({ version: 1, action, args, token })
    });
    if (!response.ok) throw new Error("The collection portal is temporarily unavailable.");
    let payload;
    try { payload = await response.json(); }
    catch { throw new Error("The collection portal API is not available at this deployment."); }
    if (!payload.ok) {
      if (payload.error === "AUTH_REQUIRED") {
        token = "";
        location.reload();
      }
      throw new Error(errors[payload.error] || "The collection portal is temporarily unavailable.");
    }
    if (action === "loginUser") {
      if (typeof payload.result?.token !== "string" || !/^[0-9a-f]{64}$/.test(payload.result.token)) {
        throw new Error("The collection portal returned an invalid session.");
      }
      token = payload.result.token;
      return { status: "success", user: payload.result.user };
    }
    return payload.result;
  }

  window.collectionRequest = request;
  window.collectionLogout = async () => {
    try {
      if (token) await request("logout");
    } finally {
      token = "";
    }
  };

  window.setCollectionMarkup = (node, markup) => {
    node.innerHTML = DOMPurify.sanitize(markup, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: ["form", "style", "template"],
      FORBID_ATTR: ["href", "src", "srcset", "action", "formaction"]
    });
  };
  window.collectionAttribute = value => String(value ?? "").replace(/[&<>"']/g, character =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]
  );
})();
