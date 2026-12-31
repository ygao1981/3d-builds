let csrfToken = null;

export class ApiError extends Error {
  constructor(message, status = 0, code = "NETWORK_ERROR") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function setCsrfToken(token) {
  csrfToken = token || null;
}

export async function request(path, { method = "GET", body, signal } = {}) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (csrfToken && method !== "GET") headers["X-CSRF-Token"] = csrfToken;
  let response;
  try {
    response = await fetch(`${import.meta.env.BASE_URL}api${path}`, {
      method,
      headers,
      credentials: "same-origin",
      cache: "no-store",
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal,
    });
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new ApiError(
      "暂时无法连接项目服务。本机草稿仍可编辑，请确认服务已启动后重试。",
    );
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(
      "项目服务未返回有效数据，请确认访问的是应用服务地址。",
      response.status,
    );
  }
  if (!response.ok) {
    throw new ApiError(
      data.error?.message || `请求失败（${response.status}），请重试。`,
      response.status,
      data.error?.code,
    );
  }
  return data;
}

export const api = {
  session: () => request("/session"),
  catalog: () => request("/catalog"),
  login: (body, setup = false) =>
    request(setup ? "/setup" : "/login", { method: "POST", body }),
  logout: () => request("/logout", { method: "POST", body: {} }),
  projects: () => request("/projects"),
  project: (id) => request(`/projects/${encodeURIComponent(id)}`),
  createProject: (project) =>
    request("/projects", { method: "POST", body: { project } }),
  updateProject: (project, expectedVersion) =>
    request(`/projects/${encodeURIComponent(project.id)}`, {
      method: "PUT",
      body: { project, expectedVersion },
    }),
  deleteProject: (id, expectedVersion) =>
    request(`/projects/${encodeURIComponent(id)}`, {
      method: "DELETE",
      body: { expectedVersion },
    }),
  quotes: () => request("/quotes"),
  quote: (id) => request(`/quotes/${encodeURIComponent(id)}`),
  freezeQuote: (project, expectedCatalogVersion) =>
    request("/quotes", { method: "POST", body: { project, expectedCatalogVersion } }),
  saveCatalog: (catalog, expectedVersion) =>
    request("/catalog", { method: "PUT", body: { catalog, expectedVersion } }),
};
