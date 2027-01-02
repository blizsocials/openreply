import { prisma } from "@/lib/db/client";
import { hasEnv, refreshOnWeb } from "@/lib/connect/refresh-on-web";
import { googleTokenRequest } from "@/lib/connect/youtube";
import { requireEnv } from "@/lib/env";
import { decryptToken, encryptToken } from "@/lib/meta/oauth";
import { readDriveVideoUrl } from "@/lib/schedule/drive-link";

/**
 * Video storage in the agency's own Google Drive. The tool asks only for
 * drive.file: it can see and change the files it made itself and nothing else
 * in the Drive.
 */

export const DRIVE_PLATFORM = "gdrive";
/** Marks a Drive sign-in inside the shared Google callback (its address is already registered with Google). */
export const DRIVE_STATE = "gdrive";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const API = "https://www.googleapis.com/drive/v3";
const FOLDER = "application/vnd.google-apps.folder";
const ROOT_NAME = "Blizsocials Automations videos";

export function driveAuthUrl(redirectUri: string, state: string) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", requireEnv("GOOGLE_CLIENT_ID"));
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", DRIVE_SCOPE);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent select_account");
  url.searchParams.set("state", state);
  return url.toString();
}

async function drive<T>(token: string, path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(`Google Drive: ${data.error?.message ?? res.status}`);
  return data;
}

/** Saves the Drive approved on Google's page. One Drive per workspace: a new one replaces the old for new uploads. */
export async function saveDriveConnection(workspaceId: string, code: string, redirectUri: string) {
  const t = await googleTokenRequest({ code, redirect_uri: redirectUri, grant_type: "authorization_code" });
  if (!t.scope?.split(" ").includes(DRIVE_SCOPE)) throw new Error("Google Drive access was not ticked. Connect again and tick the box.");
  const { user } = await drive<{ user: { emailAddress: string; permissionId: string } }>(t.access_token, "/about?fields=user(emailAddress,permissionId)");
  const data = {
    name: user.emailAddress,
    accessToken: encryptToken(t.access_token),
    expiresAt: new Date(Date.now() + t.expires_in * 1000),
    ...(t.refresh_token ? { refreshToken: encryptToken(t.refresh_token) } : {}),
  };
  await prisma.socialConnection.upsert({
    where: { workspaceId_platform_externalId: { workspaceId, platform: DRIVE_PLATFORM, externalId: user.permissionId } },
    update: data,
    create: { ...data, workspaceId, platform: DRIVE_PLATFORM, externalId: user.permissionId },
  });
}

/** The Drive new uploads go to: the newest one connected. */
export function driveConnection(workspaceId: string) {
  return prisma.socialConnection.findFirst({ where: { workspaceId, platform: DRIVE_PLATFORM }, orderBy: { createdAt: "desc" }, select: { id: true, name: true } });
}

/** Passes already fetched, so a busy moment does not ask the database for each video. */
const passes = new Map<string, { token: string; expires: number }>();

/** @param life how much longer the pass must stay good, in milliseconds. */
export async function driveAccessToken(connectionId: string, life = 120_000): Promise<string> {
  const held = passes.get(connectionId);
  if (held && held.expires > Date.now() + life) return held.token;
  const c = await prisma.socialConnection.findUnique({ where: { id: connectionId } });
  if (!c || c.platform !== DRIVE_PLATFORM) throw new Error("Google Drive is no longer connected");
  if (c.expiresAt && c.expiresAt.getTime() > Date.now() + life) {
    const token = decryptToken(c.accessToken);
    passes.set(connectionId, { token, expires: c.expiresAt.getTime() });
    return token;
  }
  if (!c.refreshToken) throw new Error("Google Drive needs connecting again in Settings");
  if (!hasEnv("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET")) {
    await refreshOnWeb(c.id);
    const fresh = await prisma.socialConnection.findUnique({ where: { id: c.id } });
    return decryptToken(fresh!.accessToken);
  }
  const t = await googleTokenRequest({ refresh_token: decryptToken(c.refreshToken), grant_type: "refresh_token" });
  await prisma.socialConnection.update({
    where: { id: c.id },
    data: { accessToken: encryptToken(t.access_token), expiresAt: new Date(Date.now() + t.expires_in * 1000) },
  });
  passes.set(connectionId, { token: t.access_token, expires: Date.now() + t.expires_in * 1000 });
  return t.access_token;
}

async function folder(token: string, name: string, parent: string): Promise<string> {
  const safe = name.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const q = `name='${safe}' and mimeType='${FOLDER}' and '${parent}' in parents and trashed=false`;
  const found = await drive<{ files: { id: string }[] }>(token, `/files?${new URLSearchParams({ q, fields: "files(id)", pageSize: "1", orderBy: "createdTime" })}`);
  if (found.files[0]) return found.files[0].id;
  return (await drive<{ id: string }>(token, "/files?fields=id", { method: "POST", body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }) })).id;
}

/**
 * Opens an upload the browser finishes by itself, straight to Google. The
 * address stays good for a week, so a dropped upload carries on where it
 * stopped. The file id is chosen first so the result can always be checked.
 */
export async function startDriveUpload(connectionId: string, file: { name: string; type: string; size: number; client: string }, origin: string) {
  const token = await driveAccessToken(connectionId);
  const parent = await folder(token, file.client, await folder(token, ROOT_NAME, "root"));
  const { ids } = await drive<{ ids: string[] }>(token, "/files/generateIds?count=1&space=drive");
  const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": file.type,
      "X-Upload-Content-Length": String(file.size),
      // Lets the browser on this address send the file to Google directly.
      Origin: origin,
    },
    body: JSON.stringify({ id: ids[0], name: file.name, parents: [parent] }),
  });
  const uploadUrl = res.headers.get("location");
  if (!res.ok || !uploadUrl) {
    const text = await res.text().catch(() => "");
    throw new Error(/storageQuotaExceeded/.test(text) ? "Google Drive is full. Free some space, then try again." : `Google Drive could not start the upload (${res.status})`);
  }
  return { fileId: ids[0], uploadUrl };
}

export async function driveFile(connectionId: string, fileId: string) {
  const token = await driveAccessToken(connectionId);
  const res = await fetch(`${API}/files/${encodeURIComponent(fileId)}?fields=size,mimeType,trashed`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Google Drive answered ${res.status}`);
  const f = (await res.json()) as { size?: string; mimeType: string; trashed?: boolean };
  return f.trashed || !f.size ? null : { size: Number(f.size), mimeType: f.mimeType };
}

/** The file's bytes, or part of them when a range is asked for. */
export async function openDriveFile(connectionId: string, fileId: string, range?: string | null): Promise<Response> {
  const token = await driveAccessToken(connectionId);
  return fetch(`${API}/files/${encodeURIComponent(fileId)}?alt=media`, { headers: { Authorization: `Bearer ${token}`, ...(range ? { Range: range } : {}) } });
}

/**
 * Reads a post's video wherever it is kept. Drive videos come straight from
 * Google, so the worker never pulls them through the web app.
 */
export function openVideo(videoUrl: string): Promise<Response> {
  const own = readDriveVideoUrl(videoUrl);
  return own ? openDriveFile(own.connectionId, own.fileId) : fetch(videoUrl);
}

/** True when a post's video can still be read. */
export async function videoReachable(videoUrl: string): Promise<boolean> {
  const own = readDriveVideoUrl(videoUrl);
  if (own) return !!(await driveFile(own.connectionId, own.fileId).catch(() => null));
  const head = await fetch(videoUrl, { method: "HEAD" }).catch(() => null);
  return !!head?.ok;
}

/** Deletes a finished video for good, so it stops using Drive space. */
export async function deleteDriveVideo(connectionId: string, fileId: string) {
  const res = await fetch(`${API}/files/${encodeURIComponent(fileId)}`, { method: "DELETE", headers: { Authorization: `Bearer ${await driveAccessToken(connectionId)}` } });
  if (!res.ok && res.status !== 404) throw new Error(`Google Drive could not delete the video (${res.status})`);
}

/** The videos this tool put in Drive. It cannot see anything else there. */
export async function listDriveVideos(connectionId: string) {
  const token = await driveAccessToken(connectionId), all: { id: string; name: string; size?: string; createdTime: string }[] = [];
  let page = "";
  do {
    const p = await drive<{ files: typeof all; nextPageToken?: string }>(token, `/files?${new URLSearchParams({ q: "mimeType contains 'video/' and trashed=false", fields: "nextPageToken,files(id,name,size,createdTime)", pageSize: "1000", ...(page ? { pageToken: page } : {}) })}`);
    all.push(...p.files); page = p.nextPageToken ?? "";
  } while (page);
  return all;
}

export type DriveSpace = { used: number; limit: number | null; percent: number | null };

export async function driveSpace(connectionId: string): Promise<DriveSpace> {
  const { storageQuota: q } = await drive<{ storageQuota: { usage?: string; limit?: string } }>(await driveAccessToken(connectionId), "/about?fields=storageQuota(usage,limit)");
  const used = Number(q.usage ?? 0);
  const limit = q.limit ? Number(q.limit) : null;
  return { used, limit, percent: limit ? Math.round((used / limit) * 100) : null };
}
