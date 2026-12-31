export function normalizeBasePath(value = "/") {
  if (value === "/") return "/";
  if (typeof value !== "string" || !/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\/?$/.test(value))
    throw new Error("STUDIO_BASE_PATH 必须为站内绝对路径，各段仅含字母、数字、下划线或短横线。");
  return value.endsWith("/") ? value : value + "/";
}
