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

export type Repo = {
  full_name: string;
  name: string;
  default_branch: string;
  private: boolean;
  html_url: string;
  description: string | null;
  pushed_at: string | null;
  owner: { login: string; avatar_url: string; type?: "User" | "Organization" };
  /** Права поточного користувача в репозиторії. */
  permissions?: { admin: boolean; maintain?: boolean; push: boolean; triage?: boolean; pull: boolean };
};

export type User = { login: string; name: string | null; avatar_url: string; html_url: string };
export type Collaborator = { login: string; avatar_url: string; html_url: string; role_name: string };

/** Профіль користувача, від імені якого працює програма. */
export const me = () => api<User>("GET", "/user");

/** Люди з доступом до репозиторію. Потрібні права на запис; без них GitHub відмовляє. */
export const collaborators = (repo: Repo) =>
  api<Collaborator[]>("GET", `/repos/${repo.full_name}/collaborators?per_page=100`);

/** Дозвіл, який GitHub приймає під час запрошення чи зміни ролі. */
export type Permission = "pull" | "triage" | "push" | "maintain" | "admin";
export type Invitation = { id: number; invitee: { login: string; avatar_url: string; html_url: string } | null; permissions: string; created_at: string };
export type Installation = { id: number; html_url: string; account: { login: string }; permissions: Record<string, string> };

/** Профіль за логіном; null, якщо такого користувача немає. */
export const findUser = (login: string) =>
  api<User>("GET", `/users/${encodeURIComponent(login)}`).catch((e) => (/404/.test(String(e)) ? null : Promise.reject(e)));

/** Запрошує людину або змінює роль наявного учасника. */
export const setCollaborator = (repo: Repo, login: string, permission: Permission) =>
  api<Invitation | null>("PUT", `/repos/${repo.full_name}/collaborators/${encodeURIComponent(login)}`, { permission });
export const removeCollaborator = (repo: Repo, login: string) =>
  api<null>("DELETE", `/repos/${repo.full_name}/collaborators/${encodeURIComponent(login)}`);
export const invitations = (repo: Repo) => api<Invitation[]>("GET", `/repos/${repo.full_name}/invitations?per_page=100`);
export const updateInvitation = (repo: Repo, id: number, permissions: Permission) =>
  api<Invitation>("PATCH", `/repos/${repo.full_name}/invitations/${id}`, { permissions });
export const cancelInvitation = (repo: Repo, id: number) => api<null>("DELETE", `/repos/${repo.full_name}/invitations/${id}`);

/** Встановлення застосунку для власника репозиторію: з нього видно, які дозволи дав власник. */
export async function installationFor(repo: Repo): Promise<Installation | null> {
  const { installations } = await api<{ installations: Installation[] }>("GET", "/user/installations?per_page=100");
  return installations.find((i) => i.account.login.toLowerCase() === repo.owner.login.toLowerCase()) ?? null;
}

export type TreeItem = { path: string; type: "blob" | "tree"; sha: string; mode?: string };

/** Репозиторії, до яких користувач дав доступ застосунку (встановлення GitHub App). */
export async function repositories(): Promise<Repo[]> {
  const { installations } = await api<{ installations: { id: number }[] }>("GET", "/user/installations?per_page=100");
  const lists = await Promise.all(
    installations.map((i) => api<{ repositories: Repo[] }>("GET", `/user/installations/${i.id}/repositories?per_page=100`)),
  );
  return lists.flatMap((l) => l.repositories).sort((a, b) => a.full_name.localeCompare(b.full_name));
}

export async function tree(repo: Repo, at = repo.default_branch): Promise<TreeItem[]> {
  const res = await api<{ tree: TreeItem[]; truncated: boolean }>("GET", `/repos/${repo.full_name}/git/trees/${encodeURIComponent(at)}?recursive=1`);
  return res.tree;
}

const decoder = new TextDecoder();
const fromBase64 = (b64: string) => decoder.decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

export async function readFile(repo: Repo, path: string): Promise<{ text: string; sha: string }> {
  const res = await api<{ content: string; sha: string }>(
    "GET",
    `/repos/${repo.full_name}/contents/${encodePath(path)}?ref=${encodeURIComponent(repo.default_branch)}`,
  );
  return { text: fromBase64(res.content), sha: res.sha };
}

/** Зміна для коміту. base: версія файлу, яку редагували; null означає новий файл. */
export type Change = { path: string; text: string; base: string | null };

/** Файли, які тим часом змінилися на GitHub. items: свіже дерево, з якого видно нові версії. */
export class Conflict extends Error {
  constructor(
    public paths: string[],
    public items: TreeItem[],
  ) {
    super(`На GitHub уже інша версія: ${paths.join(", ")}`);
  }
}

/**
 * Публікує всі зміни одним комітом у гілку за замовчуванням: або всі файли разом, або жоден.
 * Повертає дерево репозиторію після коміту.
 */
export async function commitFiles(repo: Repo, changes: Change[], message: string): Promise<TreeItem[]> {
  const git = `/repos/${repo.full_name}/git`;
  const branch = `heads/${encodePath(repo.default_branch)}`;
  for (let attempt = 1; ; attempt++) {
    const head = await api<{ object: { sha: string } }>("GET", `${git}/ref/${branch}`);
    const parent = await api<{ tree: { sha: string } }>("GET", `${git}/commits/${head.object.sha}`);
    const now = await tree(repo, parent.tree.sha);
    const files = new Map(now.map((i) => [i.path, i]));

    const changed = changes.filter((c) => (files.get(c.path)?.sha ?? null) !== c.base).map((c) => c.path);
    if (changed.length) throw new Conflict(changed, now);

    const next = await api<{ sha: string }>("POST", `${git}/trees`, {
      base_tree: parent.tree.sha,
      tree: changes.map((c) => ({ path: c.path, mode: files.get(c.path)?.mode ?? "100644", type: "blob", content: c.text })),
    });
    // Дерево читаємо до перенесення гілки: після нього помилка мережі вже не має виглядати як невдала публікація.
    const items = await tree(repo, next.sha);
    const commit = await api<{ sha: string }>("POST", `${git}/commits`, { message, tree: next.sha, parents: [head.object.sha] });
    try {
      await api("PATCH", `${git}/refs/${branch}`, { sha: commit.sha, force: false });
      return items;
    } catch (e) {
      // Хтось встиг закомітити між читанням і записом: починаємо зі свіжого стану.
      if (attempt >= 3 || !/fast.?forward/i.test(String(e))) throw e;
    }
  }
}

/** Файл із байтами (фото) одним комітом. sha потрібен, лише коли файл замінюється. */
export async function writeBytes(repo: Repo, path: string, bytes: ArrayBuffer, message: string, sha?: string): Promise<string> {
  let s = "";
  const view = new Uint8Array(bytes);
  for (let i = 0; i < view.length; i += 0x8000) s += String.fromCharCode(...view.subarray(i, i + 0x8000));
  const res = await api<{ content: { sha: string } }>("PUT", `/repos/${repo.full_name}/contents/${encodePath(path)}`, {
    message,
    content: btoa(s),
    branch: repo.default_branch,
    ...(sha && { sha }),
  });
  return res.content.sha;
}

export async function readBytes(repo: Repo, path: string): Promise<ArrayBuffer> {
  return raw(`/repos/${repo.full_name}/contents/${encodePath(path)}?ref=${encodeURIComponent(repo.default_branch)}`);
}
