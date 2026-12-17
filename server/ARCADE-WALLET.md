# 5PK wallet adapter v1

`npm run build:wallet` produces `server/arcade-wallet-bundle.js`, a self-contained
`const ArcadeWallet5PK` IIFE for the Small Mary transfer coordinator. It exposes
`validate(record,direction,transfer,now)`, `plan(record,transfer,direction,now)` and
`projections(record,profile)`. The adapter does not authenticate, fetch, write or
create accounts. The coordinator owns verified identities, preflight suspension
checks, immutable journals, source-before-target ordering, ETag CAS and recovery.

Outgoing transfers require `ready`, zero uncollected winnings, the exact source
revision and enough credits. Incoming transfers preserve every game field except
credits and can arrive during a hand. Credits plus the current uncollected prize
must remain a safe integer. Amounts must be integers from 1 to 100000.

Permanent receipts live under `arcadeTransfers.outgoing/incoming[id]`; they are
checked before current revision, phase and balance. A repeated request with a
different immutable fingerprint fails. Names and timestamps are server-owned
display fields; retries retain the original receipt. No short audit/ack eviction
removes a monetary receipt. Lookup is O(1); full account CAS serialization grows
with permanent transfer history. This is not a claim of constant-size storage.

Each plan updates credits, account revision, public snapshot, permanent receipt
and monitor audit in one proposed record. Only CAS acceptance commits it. A
conflict requires rereading and replanning, never a blind write. Projections use
their existing revision fields and must be published with stale-write protection.

Monitor accounting:

`credits = baseline + collected - spent + daily + transferIn - transferOut`

Transfers do not alter gameNet or manufacture past history. Missing counters on
older monitors default to zero. Legacy baseline provenance remains visible.
Normal game actions retain both counters and all permanent transfer receipts.

Apps Script version 10 includes compatible ordinary game accounting. The
editor-only `markArcadeWalletCompatible` sets `serviceStatus.arcadeWalletVersion`
to 1 after the deployed runtime checks pass, preserving existing service flags.
This marker does not enable the central transfer API or publish a frontend entry.
The browser cannot write accounts, monetary receipts or monitoring projections.

Validation uses synthetic accounts, frozen inputs, simulated lost replies/CAS
conflicts, long-lived replay, source conservation and bundle isolation. Cloud
checks use isolated backendChecks or memory fixtures, not player balances.
