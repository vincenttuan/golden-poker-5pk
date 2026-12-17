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

## Unreleased backend request-budget draft

This section describes a local draft, not the deployed v2.5.1 backend. No cloud
tests or deployment were run after the shared owner's daily URL Fetch quota error
was reported. A successful doGet cannot demonstrate game-command availability.
Official quotas are per user and reset 24 hours after the first request:
https://developers.google.com/apps-script/guides/services/quotas

Local VM tests show each normal deal/draw/collect uses 9 external requests with
the cache absent and 6 with warm projection ETags (27 versus 18 for three actions).
Only leaderboard, bounded audit and monitor projection values/ETags enter a
60-second cache. Every write still uses If-Match. A cache conflict invalidates the
entry and retries the normal bounded authoritative read/CAS; eviction, bad cache,
cache failure and ambiguous write response fall back safely. All account reads,
authentication, private cards, monetary receipts and balance decisions stay out
of the cache. Derived projections deleted out-of-band can remain absent until
cache expiry and the next repair action; cache persistence is never guaranteed.

Only the projection work **after** canonical commit is reduced. Auth lookup,
authoritative account read and conditional account write still precede receipt
acknowledgement. Thus this does not claim a one-third improvement in user-visible
latency. It lowers backend occupancy and quota demand, including HTTP completion.

Shuffle generation now consumes all eight 32-bit words per SHA-256 HMAC digest
from a fresh operation-specific secret-keyed stream. The deterministic local
comparison used 7 HMAC evaluations and 2 UUID calls versus 51 and 102. Fisher-Yates
and rejection sampling remain; tests force rejected words and verify fresh seeds
and 52 unique cards. No random stream state is shared across hands or cached.

128 tests pass, including warm/cold request counts, stale cross-service ETags,
cache loss, malformed cache, lost write replies, duplicate authentication and
unbiased range rejection. Actual Apps Script latency, cold starts, CacheService
cost and multiplayer behavior remain unmeasured for this draft.
