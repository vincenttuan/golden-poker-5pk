# Rolling usage advisory — v2.5.3

This branch adds integration for the shared owner-only `ArcadeUsage` library.
The backend was deployed as Apps Script version 12 on 2026-12-18 at 17:56
Asia/Taipei. The manifest pins the integration project's owner-only
library version 1 with development mode disabled. No new scopes,
rules, transfer flags, polling service or per-game usage database is introduced.

Each doPost execution collects timestamped attempts immediately before the real
UrlFetch call, after the existing daily circuit check. Successful identity
lookup supplies only the verified Google provider rawId for attribution. Its
lookup is included; failed authentication is not assigned to an untrusted claim.
Counters are invocation-local and flushed once after all game/projection work,
before response serialization. Actual repeated requests count again, even when
the monetary command is a duplicate. Editor diagnostics and health GETs do not
report player activity.

The library supplies the exact rolling-24-hour threshold using its newest 1,000
timestamps; 5PK does not implement a separate counter. Missing identity/library,
report exceptions and malformed output return `usage.status=unavailable` without
replacing a successful state, the original error or the pending command. Only
the documented aggregate fields leave the server; rawId never enters account,
ranking, monitor, browser payload or logs in this adapter.

Realtime receipt acknowledgements remain immediate. An already-dispatched HTTP
request may finish in the background up to its original 12-second deadline to
deliver usage; there is no replacement POST or deadline extension. Late replies
cannot change state or the next pending command. A receipt obtained while token
retrieval is pending prevents that now-unnecessary POST. Disposal/auth changes
suppress old notices; notice callback failures do not affect gameplay.

The unchanged shared `arcade-usage.js` renders below the cabinet, outside the
cards and controls. The Firebase Google provider UID namespaces advisory browser
storage only. The callback also verifies the current service and account before
delivery. Auth changes refresh the view. Threshold warnings do not disable any
game controls; estimated expiry means awaiting the next normal response, not a
known global reset. No background request is scheduled at expiry.

Local tests cover actual attempt totals (init 10, warm action 6, duplicate 2),
conflicts and failures, missing/unverified subjects, no additional fetch calls,
report/notice failures, same-session late HTTP, later-command protection,
original deadline, account changes and shared notice/storage behavior.
These are synthetic tests, not a live player load test or historical backfill.

`verifyUsageLibraryRuntime(runId,count)` is an editor-only adapter for the shared
`recordDiagnosticUsage` API. A coordinator-supplied synthetic run ID and count
are required; running it without them does nothing and errors before services.
It uses the library's separate diagnostic namespace and zero URL Fetch calls.
Do not execute until the pinned library and a cross-game probe are coordinated.

The editor-selectable `verifyUsageShared300()` consumer always contributes 300
attempts to run `usage-integration-20261218-1750-v1`. Do not run it until the
coordinator confirms Mary's preceding +600 succeeded; the expected combined
result is 900 without a threshold warning. The shared notice
container has no `hidden` attribute; only the module's inner box controls display.
The synchronized shared UI also preserves memory-only warnings on same-account
refresh, including their original estimated expiry.

## Coordinated draft verification, 2026-12-18

The owner IAB operator saved the Code.gs and manifest from fixed candidate
`f894cf3ac67797e847d737cb63a164b42ba9d582` and verified the editor's copied source
against that commit. Existing OAuth scopes, Web App access and execution identity
were unchanged. At 17:53:47 Asia/Taipei, the single `verifyUsageShared300()` run
returned `verified:true`, `count:900`, `warning:false`, `urlFetchCalls:0`,
`syntheticOnly:true`, and `playerDataModified:false`.

This is a shared-library diagnostic result, not a player transaction. Do not
repeat it. At this checkpoint the production deployment remained version 11;
release awaits the final 7PK contribution and the coordinated deployment update.

## Production update

After the coordinated release gate, the same endpoint was updated to version 12
at 17:56 using the fixed `f894cf3` source and manifest. OAuth scopes, access and
execution identity remain unchanged. A single static GET returned
`{"service":"golden-5pk-secure-game","version":2,"quotaVersion":1,"usageVersion":1}`.
No diagnostic was repeated and no real player hand, daily reward or sign-out
was performed. The marker confirms deployed capabilities, not an authenticated
gameplay or load test. The frontend release is v2.5.3 with refreshed module keys.
