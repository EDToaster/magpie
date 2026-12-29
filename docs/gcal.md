# Calendar: private iCal subscriptions and Google OAuth

The private `gcal` feature shows ongoing and upcoming events in start order, including recurring instances and all-day events. Morning and evening use synthetic agendas; live previews hide events. Guest and shared audiences cannot use this module.

## Personal and Work in Studio

In private household mode, set `MAGPIE_CALENDAR_ORIGIN` to the canonical HTTPS origin (no path or trailing slash), and `MAGPIE_CALENDAR_RESIDENT` to the resident slot (`alex` or `sam`). Use an absolute `MAGPIE_DB` in a private, writable directory outside the web root. Restart Magpie. Preserve Host, Origin, cookies and WebSocket upgrades at the proxy. Keep callback query strings out of access logs.

### Subscribe to an iCal link

1. From a trusted terminal as the service user, run `node server/calendar/pair.mjs /path/to/database-directory/calendar/<resident-slot>`. In Studio, select the resident and open Calendar accounts. Enter the single-use pairing code within ten minutes. Management access lasts 30 minutes; display access lasts 90 days.
2. Select **iCal subscriptions → Add link**. Choose Personal or Work, optionally add a nickname, paste a private subscription address and select Subscribe. This needs no Google OAuth client. Only use calendars you are authorized to store and display on this server. Do not publish the calendar or share the secret link. For Google calendars, see [Google's read-only iCal instructions](https://support.google.com/calendar/answer/37648).
3. Check the updated time. Remove a subscription with its trash button; removing it does not invalidate the original address. Reset the address at the provider if disclosed. To rotate a link, subscribe to the replacement first, verify it, then remove the old link.

The server validates the feed before saving the URL in the encrypted calendar store. Only labels, opaque IDs and refresh status go back to Studio. The server checks up to six feeds on startup and every ten minutes, including when no mirror is connected. It keeps the next 128 occurrences per feed within 180 days in memory. Recurrences, exclusions, moved meetings, all-day events and time zones are handled before merging by UID and start time. A failed refresh is retried automatically. Marked private or confidential events show Busy, including duplicate copies.

The default allowed origin is the Google Calendar iCal endpoint on `calendar.google.com`. For another trusted provider, set `MAGPIE_ICAL_HOSTS` to a comma-separated list of exact operator-approved public DNS hostnames and restart. Use only dedicated calendar hosts, never internal services. Requests use HTTPS on port 443, do not follow redirects and accept at most 16 MiB per feed. A webcal link is upgraded to HTTPS. Raw calendars, URL paths and upstream errors must not be logged.

### Optional Google OAuth

1. In your [Google Cloud project](https://console.developers.google.com/apis/library), enable Calendar API. For two accounts from different domains choose External and, while testing, add both as test users. Create a [Web application client](https://console.developers.google.com/auth/clients) and register the exact origin plus `/auth/google/callback`. Download its JSON file. Never send it via chat or include it in the repository.
2. As the service user run `node server/calendar/pair.mjs /path/to/database-directory/calendar/<resident-slot>`. On the chosen resident in Studio, open Calendar accounts and enter the single-use code within ten minutes. The browser can manage connections for 30 minutes and display the agenda for 90 days. Re-pair to renew. Forget this browser revokes both permissions for that browser.
3. Select the Web client JSON in Studio. The file is parsed locally; the client details go to the private server over HTTPS. Connect Personal and Work separately using [Google's offline authorization flow](https://developers.google.com/identity/protocols/oauth2/web-server). Grant both [read-only scopes](https://developers.google.com/workspace/calendar/api/auth): calendar events and the subscribed calendar list. The primary calendar is selected by default. Choose up to six calendars per account. Reconnect to refresh the list. An employer may restrict [third-party app access](https://support.google.com/a/answer/7281227?fl=1).
4. The first successful connection adds an agenda if the profile has room and no calendar module. If you already have a disabled calendar, enable it in Modules. Google returns [short-lived refresh tokens for External apps in Testing](https://developers.google.com/identity/protocols/oauth2/); plan for reauthorization after seven days in this mode.

Unpaired browsers, other residents and public views receive no live calendar tiles. Anyone using a paired browser can switch to the selected resident and see event titles. General layout editing is still available on the trusted network. Private and confidential events show Busy. An unavailable source leaves the rest of the agenda visible with a Partial label. Disconnect removes the local grant and refreshes the display; revoke access separately in Google Account settings.

The server stores encrypted account grants and device records in the private calendar directory beside the database. Its local key lives there too: protect the entire directory and backups as secrets. This does not protect against host compromise. Changing residents requires a new private calendar directory; do not reuse a different resident's grants.

## Legacy environment-only setup

Without the paired Studio integration, the provider uses the original single-account configuration. This mode does not protect the agenda with browser pairing.

1. Enable the Google Calendar API in your Google Cloud project. Configure OAuth consent and create an OAuth client for your operator-managed authorization flow.
2. Have each resident separately authorize that client for offline access with only the `https://www.googleapis.com/auth/calendar.events.readonly` scope. Use a trusted OAuth client with the registered redirect URI to exchange each consent code for a refresh token.
3. Supply `MAGPIE_GCAL_CLIENT_ID` and `MAGPIE_GCAL_CLIENT_SECRET` to the server process through your service's secret manager. Set `MAGPIE_GCAL_ALEX_REFRESH_TOKEN` or `MAGPIE_GCAL_SAM_REFRESH_TOKEN` for each consenting resident. Never reuse another resident's token.
4. Optionally set `MAGPIE_GCAL_ALEX_CALENDAR_ID` or `MAGPIE_GCAL_SAM_CALENDAR_ID` to a single calendar that resident can read. Each defaults to `primary`. Restart the server after changing bindings.
5. Enable Google Calendar in the resident's profile and select live mode. Set `limit` (1–6, default 3) and `hourCycle` (12 or 24, default 12). Smaller variants fit fewer rows. Later dates use month-day prefixes in the display time zone.

Keep credentials and calendar IDs out of profile JSON, browser environment variables, logs and source control. Anyone viewing an active resident's display can see event titles. To disconnect, remove the resident binding, restart the server to clear cached data and revoke the app's grant in Google Account settings.

## Diagnostics

“Calendar not connected” means the server lacks a complete binding. “No upcoming events” means Google returned no displayable events. For authorization failures, verify the OAuth client and reauthorize the affected resident. For event retrieval failures, check API enablement, calendar permissions, calendar ID and network access.

The provider requests a five-minute refresh and a fifteen-minute expiry. Token refresh and event retrieval share an eight-second deadline and honor host cancellation. Errors never substitute demo events. Run `npx vitest run tests/gcal.test.ts` to exercise mocked responses without real credentials or network access.
