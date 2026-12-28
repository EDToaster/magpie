import { createHash } from "node:crypto";
import { z } from "zod";
import { request } from "../../modules/gcal/provider";
import type { Account } from "./vault";

const scopes = ["calendar.events.readonly", "calendar.calendarlist.readonly"].map(
  (s) => "https://www.googleapis.com/auth/" + s,
);
type Client = { client_id: string; client_secret: string };
export function authorization(client: Client, redirect: string, state: string, verifier: string) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: client.client_id,
    redirect_uri: redirect,
    response_type: "code",
    scope: scopes.join(" "),
    access_type: "offline",
    prompt: "select_account consent",
    state,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  }).toString();
  return url.href;
}
const grants = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  scope: z.string(),
});
const list = z.object({
  items: z.array(
    z.object({
      id: z.string().min(1),
      primary: z.boolean().optional(),
      summary: z.string().optional(),
      summaryOverride: z.string().optional(),
    }),
  ),
  nextPageToken: z.string().optional(),
});
export async function authorize(
  client: Client,
  redirect: string,
  code: string,
  verifier: string,
): Promise<Account> {
  const signal = AbortSignal.timeout(15000);
  const grant = await request(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      signal,
      body: new URLSearchParams({
        ...client,
        redirect_uri: redirect,
        code,
        code_verifier: verifier,
        grant_type: "authorization_code",
      }),
    },
    grants,
    "Authorization failed",
  );
  if (!scopes.every((s) => grant.scope.split(" ").includes(s)))
    throw Error("Missing read permission");
  const calendars: Account["calendars"] = [];
  let primary = "";
  let page = "";
  do {
    const url = new URL("https://www.googleapis.com/calendar/v3/users/me/calendarList");
    url.search = new URLSearchParams({
      minAccessRole: "reader",
      maxResults: "250",
      fields: "nextPageToken,items(id,primary,summary,summaryOverride)",
      ...(page ? { pageToken: page } : {}),
    }).toString();
    const result = await request(
      url,
      { signal, headers: { Authorization: "Bearer " + grant.access_token } },
      list,
      "Calendar list unavailable",
    );
    for (const item of result.items) {
      if (item.primary) primary = item.id;
      calendars.push({
        id: item.id,
        name: (item.summaryOverride || item.summary || "Calendar").slice(0, 120),
      });
    }
    page = result.nextPageToken ?? "";
  } while (page && calendars.length < 1000);
  if (!primary) throw Error("No primary calendar");
  return { primary, refresh_token: grant.refresh_token, calendars, selected: [primary] };
}
