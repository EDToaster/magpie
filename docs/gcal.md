# Google Calendar

The private `gcal` feature shows ongoing and upcoming events in start order, including recurring instances and all-day events. Morning and evening use synthetic agendas; live previews hide events. Guest and shared audiences cannot use this module.

## Operator setup

1. Enable the Google Calendar API in your Google Cloud project. Configure OAuth consent and create an OAuth client for your operator-managed authorization flow.
2. Have each resident separately authorize that client for offline access with only the `https://www.googleapis.com/auth/calendar.events.readonly` scope. Use a trusted OAuth client with the registered redirect URI to exchange each consent code for a refresh token. Magpie does not host a sign-in or callback endpoint.
3. Supply `MAGPIE_GCAL_CLIENT_ID` and `MAGPIE_GCAL_CLIENT_SECRET` to the server process through your service's secret manager. Set `MAGPIE_GCAL_ALEX_REFRESH_TOKEN` or `MAGPIE_GCAL_SAM_REFRESH_TOKEN` for each consenting resident. Never reuse another resident's token.
4. Optionally set `MAGPIE_GCAL_ALEX_CALENDAR_ID` or `MAGPIE_GCAL_SAM_CALENDAR_ID` to a single calendar that resident can read. Each defaults to `primary`. Restart the server after changing bindings.
5. Enable Google Calendar in the resident's profile and select live mode. Set `limit` (1–6, default 3) and `hourCycle` (12 or 24, default 12). Smaller variants fit fewer rows. Later dates use month-day prefixes in the display time zone.

Keep credentials and calendar IDs out of profile JSON, browser environment variables, logs and source control. Anyone viewing an active resident's display can see event titles. To disconnect, remove the resident binding, restart the server to clear cached data and revoke the app's grant in Google Account settings.

## Diagnostics

“Calendar not connected” means the server lacks a complete binding. “No upcoming events” means Google returned no displayable events. For authorization failures, verify the OAuth client and reauthorize the affected resident. For event retrieval failures, check API enablement, calendar permissions, calendar ID and network access.

The provider requests a five-minute refresh and a fifteen-minute expiry. Token refresh and event retrieval share an eight-second deadline and honor host cancellation. Errors never substitute demo events. Run `npx vitest run tests/gcal.test.ts` to exercise mocked responses without real credentials or network access.
