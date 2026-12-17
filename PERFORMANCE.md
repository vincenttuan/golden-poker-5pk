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

## Backend request-budget changes (initial local measurements)

This section records initial local evidence, prepared while the deployed backend
was version 10. Cloud tests were paused after the shared owner's daily URL Fetch
quota error; the later bounded release checks are recorded below. A successful
doGet cannot demonstrate game-command availability.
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

## Quota reduction release, 2026-12-18

148 local tests pass (`node --test tests/*.test.mjs`). The quota tests model RTDB
null/empty-node removal and object-key sorting; projection equality compares
structure, not raw JSON text. Projection caches allow only the three derived
paths, carry a 60-second expiry and a conservative 30,000 UTF-16-unit limit.
After 412, that store always reads the network even if another invocation
repopulates the shared cache with an old ETag. Account data is never cached.

Exact attempted URL Fetch counts (failed requests count too):

| Operation | Warm projection cache | Cold/no cache |
| --- | ---: | ---: |
| Deal / draw / collect, each | 6 | 9 |
| Already committed duplicate, projections current | 2 | 5 |
| Existing unchanged init, projections current | 2 | 5 |
| Lost account PUT reply | 3 | 3 |
| Retry that committed operation, repairing projections | 5 | 8 |
| Three account CAS conflicts, then stop | 7 | 7 |
| Known daily cooldown | 0 | 0 |
| Invalid/expired/wrong-project JWT claims | 0 | 0 |

Each valid command normally reads Properties twice: GAME_ENABLED and the daily
breaker timestamp. Shuffle/guess additionally reads DRAW_SECRET once per fresh
execution; it is only memoized in that execution. A confirmed daily exhaustion
adds one Properties write. Requests rejected during cooldown do not rewrite or
extend the timestamp. Normal warm action uses three Cache gets, three puts and
three removes. Cache failure falls back to nine URL Fetch attempts, three Cache
gets, six attempted puts and three removes; money safety is unchanged.

Only Google's exact English daily messages and the observed Traditional Chinese
`單日叫用下列服務的次數過多：urlfetch。` open the breaker. Short-time throttles,
HTTP 429, other-service quotas and transport failures never propagate owner-wide
daily exhaustion. A valid-looking token still requires Google identity lookup;
untrusted JWT claims are used only for early rejection, never authorization.

The five-minute pause is an earliest retry time, not Google's reset time. Each
backend stores its own observed breaker; the three sites share advisory browser
backoff through the unchanged arcade-quota module. No automatic POST occurs at
expiry. Already-running concurrent requests can each encounter the quota once;
there is no claim of a global server-side owner lock. If Properties writes fail,
the current invocation still stops and returns the typed signal, but subsequent
devices may attempt again. Browser storage failure likewise limits sharing to
that guard's memory. No per-game 18,000-call budget is treated as shared capacity.

If canonical state commits before a projection hits quota, the response remains
`ok:true,state` with a separate `quota` notice. Ambiguous failures preserve the
original command ID, and realtime receipts may settle it during cooldown.

Frontend changes can be cherry-picked independently onto v2.5.1: first observed
or unchanged profile loads make zero Apps Script POSTs. A changed profile or
explicit repair can sync, with failed attempts held for five minutes; ordinary
game commands still publish server-verified identity. New-account initialization
remains necessary. No account balance, token or permission is cached by this logic.

Before backend release: run `verifyQuotaPureRuntime()` in the editor. It uses
only synthetic in-memory records and HMAC/UUID operations; local VM counters
prove zero URL Fetch, Properties and Cache calls. It covers normalization,
typed quota classification, HMAC ranges and a synthetic debit/replay. It is not
a cloud quota-availability test. Do not run the old broad verifyBackendRuntime.

After the coordinator confirms availability and gives the deployment window,
`verifyQuotaIsolatedCas()` performs five URL Fetch calls under a unique backendChecks path:
GET ETag, conditional PUT synthetic data, stale-ETag PUT (must be 412), GET verify
normalized data and current ETag, conditional PUT null for cleanup. Stop on the
first failure; a cleanup failure must be reported rather than retried in a loop.
Local tests inject quota failure at each of the five steps and prove immediate
stop with no retry or additional cleanup calls. The happy path uses one
Properties read, no Properties writes, and no Cache calls.
This establishes owner database access/CAS/serialization only, not authenticated
gameplay timing or load capacity. Production deployment and an authenticated
endpoint check are separate from that database check. Local preparation made no
live requests, real player actions, rule changes, new scopes, triggers or transfer
enablement changes.

### Recorded release verification (Asia/Taipei)

Fixed backend source: commit cdd8ed98aa8a9d4c31a6935a12af0e719b4456e4;
Code.gs SHA-256 (UTF-8 LF git blob):
`a41eeb88cfc717cd622405f814c6b867339006fcfc9a9f4bde9a0b136dc32be8`.
The coordinated owner IAB deployment reported:

- 00:37:42: pure runtime verified; zero URL Fetch/Properties/Cache calls, once.
- 00:38:04: isolated CAS verified; five URL Fetch calls, one Properties read,
  synthetic fixture cleaned, once.
- 00:39: existing Apps Script deployment updated to version 11. Manifest,
  scopes, rules and flags unchanged; no real player actions.

A single formal GET subsequently returned
`{"service":"golden-5pk-secure-game","version":2,"quotaVersion":1}`.
This identifies the new backend, not a successful authenticated transaction or
a daily quota reset. No additional runtime, human gameplay or multiplayer load
test was run. The frontend remains v2.5.2, already verified at commit 14f657d.

Quota reference requested by the user:
https://developers.google.com/apps-script/guides/services/quotas?hl=zh-tw
