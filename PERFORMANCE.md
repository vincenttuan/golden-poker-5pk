# v2.5.1 connection recovery (2026-12-17, Asia/Taipei)

Baseline production: commit `16dca6c`, frontend v2.5.0, Apps Script version 10.
The unpublished v2.6 transfer UI remains on a separate local branch. This patch
does not enable transfers, background workers, new scopes or database permissions.

## Observations

Three independent read-only HTTPS requests from the development host:

| Endpoint | Initial sample (ms) | Repeat sample (ms) |
| --- | --- | --- |
| GitHub Pages HTML | 285 / 191 / 159 | 500 / 184 / 178 |
| Public Firebase service status | 278 / 133 / 121 | 210 / 113 / 115 |
| Firebase database SDK CDN | 129 / 80 / 72 | 155 / 54 / 50 |
| Apps Script doGet including redirect | 1589 / 1305 / 1084 | 1652 / 1315 / 1377 |

These are not authenticated hand timings, a confirmed cold-start measurement,
or a multiplayer load test. The unchanged backend health request remains slower
than static/CDN/database reads. The release does not claim to eliminate platform
latency. Production browser inspection restored the existing account and game
without an action and showed no console errors.

## Changes and measured behavior

- Start SDK imports concurrently. Shared auth waits for the 5PK primary session;
  slow secondary sessions remain explicitly loading/error and do not block play.
- Initial account/status subscriptions have a 12-second deadline and a single
  fallback read for each unresolved path after 2.5 seconds. Healthy startup adds
  no fallback reads. A late snapshot can recover the displayed state; manual
  reconnect recreates listeners while keeping the original pending request.
- When a command's HTTP response and realtime event are delayed, read its public
  receipt once after 3 seconds. Only the matching server receipt confirms it.
  No speculative balance, new request ID, or automatic write retry is introduced.
- Command deadline is 12 seconds (previously 20). Abort the browser request after
  completion/timeout, retaining an ambiguous command for safe same-ID retry.
  A token obtained after timeout cannot dispatch a late write.
- Cache only successful profile-sync metadata for the same UID/name/avatar for
  six hours. Normal commands still authenticate and repair projections. No score,
  permission, token or game result is trusted from this cache.
- Add explicit reconnect feedback and require an authoritative snapshot before
  enabling play. Initial static HTML shows loading instead of obsolete demo credit.

Controlled synthetic comparison, same 150ms delayed HTTP reply:

| Scenario | Before | After |
| --- | --- | --- |
| Command acknowledgement | 166ms | 15ms via matching receipt |
| Two consecutive loads, profile POSTs | 2 | 1 |
| No initial live event, SDK read available | Still waiting at 107ms | Loaded at 14ms |

The synthetic probe/fallback delay was 5ms to keep tests fast; production delays
are 3s/2.5s. These numbers must not be presented as live gameplay speedups.

Validation: 121 local unit tests, plus 19 shared-auth tests. Includes no-receipt
timeout, original-ID retention, abort, token delay, late state recovery, unchanged
profile reuse, failed-sync retry and no added healthy-path database reads. Local
browser smoke check confirmed automatic signed-out login dialog, disabled play,
v2.5.1 and no transfer entry or console errors. No player bets or transfers were
performed. Backend version 10 and existing authorization rules remain unchanged.
