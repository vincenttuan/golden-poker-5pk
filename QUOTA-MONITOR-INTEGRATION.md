# 5PK quota monitor consumer candidate

Not deployed. Based on production `0c3f654` (v2.5.3 / Apps Script 12).
The owner-only Library dependency remains pinned to version 1 until the coordinator
publishes and supplies the new immutable version. This candidate must not be
released with the old dependency.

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

172 tests passed, including anonymous failures, three recognized daily-error
spellings, cooldown suppression, failed reporting, CAS/projection counts,
malformed input, existing player notices and the isolated diagnostic adapter.
All checks used local mocks, not real players or cloud endpoints.

## Pending coordinated release

1. Pin the coordinator-supplied published Library version; do not guess it.
2. Add the assigned run ID and fixed 300-attempt editor wrapper. Current helper
   `verifyQuotaMonitorRuntime(runId, count)` has no default and does nothing
   without valid explicit input. It calls `recordDiagnosticQuota` once and uses
   its returned summary, avoiding a second Properties summary read.
3. Run once only in the assigned cloud window after Mary's 600. Expect the 5PK
   diagnostic game count 300 and shared total 900. No URL Fetch or player changes.
   Fail closed on unavailable/reused diagnostic results; do not automatically retry.
4. Deploy only after coordinated verification; update release evidence then.

The production main and unpublished transfer work remain unchanged.
