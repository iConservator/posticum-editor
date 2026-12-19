import { invoke } from "@tauri-apps/api/core";

/** Усе спілкування з GitHub іде через Rust: токен лишається в сховищі ключів системи. */

export type Config = { ready: boolean; install_url: string };
export type DeviceCode = { device_code: string; user_code: string; verification_uri: string; expires_in: number; interval: number };
export type Poll =
  | { status: "pending" }
  | { status: "slow_down"; interval: number }
  | { status: "done"; login: string }
  | { status: "expired" }
  | { status: "denied" };

export const config = () => invoke<Config>("config");
export const deviceStart = () => invoke<DeviceCode>("device_start");
export const devicePoll = (deviceCode: string) => invoke<Poll>("device_poll", { deviceCode });
export const session = () => invoke<string | null>("session");
export const signOut = () => invoke<void>("sign_out");

const api = <T,>(method: string, path: string, body?: unknown) => invoke<T>("api", { method, path, body: body ?? null });
const raw = (path: string) => invoke<ArrayBuffer>("api_raw", { path });

/** Шлях у репозиторії для адреси API: кожна частина кодується окремо. */
export const encodePath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

export type Repo = { full_name: string; default_branch: string; private: boolean; html_url: string };
export type TreeItem = { path: string; type: "blob" | "tree"; sha: string };

/** Репозиторії, до яких користувач дав доступ застосунку (встановлення GitHub App). */
export async function repositories(): Promise<Repo[]> {
  const { installations } = await api<{ installations: { id: number }[] }>("GET", "/user/installations?per_page=100");
  const lists = await Promise.all(
    installations.map((i) => api<{ repositories: Repo[] }>("GET", `/user/installations/${i.id}/repositories?per_page=100`)),
  );
  return lists.flatMap((l) => l.repositories).sort((a, b) => a.full_name.localeCompare(b.full_name));
}

export async function tree(repo: Repo): Promise<TreeItem[]> {
  const res = await api<{ tree: TreeItem[]; truncated: boolean }>(
    "GET",
    `/repos/${repo.full_name}/git/trees/${encodeURIComponent(repo.default_branch)}?recursive=1`,
  );
  return res.tree;
}

const decoder = new TextDecoder();
const fromBase64 = (b64: string) => decoder.decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
const toBase64 = (text: string) => {
  let s = "";
  for (const byte of new TextEncoder().encode(text)) s += String.fromCharCode(byte);
  return btoa(s);
};

export async function readFile(repo: Repo, path: string): Promise<{ text: string; sha: string }> {
  const res = await api<{ content: string; sha: string }>(
    "GET",
    `/repos/${repo.full_name}/contents/${encodePath(path)}?ref=${encodeURIComponent(repo.default_branch)}`,
  );
  return { text: fromBase64(res.content), sha: res.sha };
}

/** Один коміт у гілку за замовчуванням. sha: версія, яку редагували; без неї створюється новий файл. */
export async function writeFile(repo: Repo, path: string, text: string, message: string, sha?: string): Promise<string> {
  const res = await api<{ content: { sha: string } }>("PUT", `/repos/${repo.full_name}/contents/${encodePath(path)}`, {
    message,
    content: toBase64(text),
    branch: repo.default_branch,
    ...(sha && { sha }),
  });
  return res.content.sha;
}

export async function readBytes(repo: Repo, path: string): Promise<ArrayBuffer> {
  return raw(`/repos/${repo.full_name}/contents/${encodePath(path)}?ref=${encodeURIComponent(repo.default_branch)}`);
}
