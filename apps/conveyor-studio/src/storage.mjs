const ROOT_KEY = "lisen-conveyor-studio:draft:v1" +
  (import.meta.env.BASE_URL === "/" ? "" : ":" + import.meta.env.BASE_URL);
// Product-site templates must not replace the user's ordinary workspace draft.
const query = new URLSearchParams(location.search);
const template = query.get("template") || query.get("draftTemplate");
const DRAFT_KEY = ["starter", "sorting", "pallet", "empty"].includes(template)
  ? ROOT_KEY + ":template:" + template : ROOT_KEY;
const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export function readDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveDraft(project) {
  const draft = { savedAt: new Date().toISOString(), project };
  localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  return draft.savedAt;
}

export function clearDraft() {
  localStorage.removeItem(DRAFT_KEY);
}

export function downloadFile(
  name,
  content,
  type = "application/json;charset=utf-8",
) {
  const blob =
    content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_");
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readJsonFile(file) {
  if (!file) throw new Error("请选择一个 JSON 文件。");
  if (file.size > MAX_IMPORT_BYTES)
    throw new Error("文件超过 2 MB，请使用项目或目录 JSON 文件。");
  let value;
  try {
    value = JSON.parse(await file.text());
  } catch {
    throw new Error("文件不是有效的 JSON，请检查导出文件是否完整。");
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("文件内容必须是一个项目或目录对象。");
  return value;
}

export function projectFingerprint(project) {
  const { version, createdAt, updatedAt, ...content } = project;
  return JSON.stringify(content);
}
