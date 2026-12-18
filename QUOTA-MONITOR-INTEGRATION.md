# 5PK quota monitor consumer release

Deployed to the existing endpoint as Apps Script 13 at 2026-12-18 18:29
Asia/Taipei. Player UI remains v2.5.3. Based on prior production `0c3f654`.
The owner-only Library dependency is pinned to published version 3, development
mode false, per `arcade-lobby/server/quota-monitor-deployment.json` (source
`1c93007`, published 2026-12-18 18:22 Asia/Taipei). Version 2 was superseded
before consumer release. Fixed deployed backend source is `670311e`.

## Reporting

Each `doPost` reports once, in its existing finally block, only when actual
UrlFetch attempts occurred. Missing or unverified Google subjects are null and
belong only to owner aggregates; player responses remain `usage: unavailable`.
Only a caught, recognized Google daily URL Fetch exception sets
`quotaExhausted: true`. Zero-attempt cooldown, generic network failures, HTTP 429,
short-time throttling and client-provided fields cannot create that observation.

Actual attempt counts remain unchanged: init 10, warm ordinary command 6,
warm duplicate 2. Failed calls, CAS conflicts and projection attempts are counted.
Aggregation adds no URL Fetch; Library Properties costs are separate and governed
by the shared contract. Library failures preserve game success, original errors
and existing receipts. No aggregate information is returned to players.

Editor maintenance outside `doPost` and other owner scripts are not metered by
this consumer; totals are recorded-use estimates, never Google's true remaining
quota or reset time. No UI, security rules, scopes, transfers or game flags change.

## Local verification

173 tests passed, including anonymous failures, three recognized daily-error
spellings, cooldown suppression, failed reporting, CAS/projection counts,
malformed input, existing player notices, exclusion of `aggregateRecorded` and
aggregate totals from player responses, and the isolated diagnostic adapter.
All checks used local mocks, not real players or cloud endpoints.

## Coordinated release evidence

1. Library version 3 is pinned; existing OAuth scopes and deployment identity
   remain unchanged. The static `doGet` marker is `quotaMonitorVersion: 1`.
2. Fixed editor wrapper `verifyQuotaMonitorShared300` uses assigned run ID
   `quota-monitor-20261218-1822-v3`. The underlying helper
   `verifyQuotaMonitorRuntime(runId, count)` has no default and does nothing
   without valid explicit input. It calls `recordDiagnosticQuota` once and uses
   its returned summary, avoiding a second Properties summary read.
3. The coordinator ran this wrapper exactly once after Mary's 600 at 18:27:08:
   5PK count 300, shared total 900, status partial, completeWindow false,
   actualRemaining null, referenceRemaining null, verified true, URL Fetch 0,
   playerDataModified false. Do not rerun this diagnostic.
4. Coordinator confirmed the fixed Code.gs copyback and unchanged scopes/access/
   owner identity, then updated the same deployment to version 13 at 18:29.
5. A single formal health GET returned quotaMonitorVersion 1, usageVersion 1,
   quotaVersion 1 and service version 2. This static marker proves deployed
   source identity, not transaction availability. No player load or gameplay
   runtime was performed for this release.

The verified candidate is approved for a fast-forward main/Pages release.
Unpublished transfer work remains untouched; no player UI assets changed.
