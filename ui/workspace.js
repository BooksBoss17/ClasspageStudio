"use strict";

async function api(url, body, extra = {}) {
  const opt = { ...extra };
  if (body !== undefined) {
    opt.method = "POST";
    opt.body =
      typeof body === "string" || body instanceof Blob
        ? body
        : JSON.stringify(body);
    opt.headers = {
      ...(body instanceof Blob ? {} : { "Content-Type": "application/json" }),
      ...opt.headers,
    };
  }
  const res = await fetch(url, opt);
  const data = await res.json();
  if (!res.ok) {
    const err = Error(data.error || res.statusText);
    err.status = res.status;
    throw err;
  }
  return data;
}
async function workspaceLogin() {
  const params = new URLSearchParams(location.hash.slice(1)),
    token = params.get("access");
  if (token) {
    await api(
      "/api/login",
      {},
      { headers: { Authorization: "Bearer " + token } },
    );
    history.replaceState(null, "", location.pathname + location.search);
  }
}

function workspaceURL(id) {
  const url = new URL("/", location.origin);
  if (new URLSearchParams(location.search).has("desktop"))
    url.searchParams.set("desktop", "1");
  if (id) url.searchParams.set("deck", id);
  return url;
}

// UI open reuses a working copy. Explicit programmatic imports can still create a new deck.
async function openWorkspaceFile(file) {
  const headers = { "X-Studio-Open": "1" };
  if (/\.(html|htmlppt)$/i.test(file.name))
    return api(
      "/api/import-html",
      { name: file.name, html: await file.text() },
      { headers },
    );
  return api("/api/import-ppt", file, {
    headers: { ...headers, "X-Filename": encodeURIComponent(file.name) },
  });
}
