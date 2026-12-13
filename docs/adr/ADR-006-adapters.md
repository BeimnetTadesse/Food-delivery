# ADR-006: Reach every external provider through an adapter with a local simulated mode

- **Status:** accepted
- **Date:** 2026-12-13
- **Deciders:** Beimnet Tadesse, Bezawit Taye
- **Standard:** ISO/IEC/IEEE 42010:2022 · format MADR
- **Relates to:** FR-11, FR-13, NFR-12, NFR-15; risk R4

## Context and problem statement

The baseline implementation reaches three third-party services directly:
Razorpay for payment, Cloudinary for image hosting, and an SMTP account for
one-time codes. A fourth, Firebase, provided Google sign-in. Each needs
credentials, each can rate-limit or fail, and each requires the venue's
internet to be working during a defense.

Risk R4 in the proposal rates this Medium probability, Medium impact, and
prescribes "adapter interfaces with deterministic local mock/stub modes". This
ADR records how that was done and what was dropped.

## Decision drivers

- The system must run and demonstrate with no third-party credentials (NFR-12)
- No mandatory cost (NFR-15)
- A failed sandbox during the defense must not stop the demonstration (R4)
- The real provider must still be reachable, so the sandbox path can be shown
  to work when it does

## Considered options

1. **Call the providers directly**, as the baseline does, and accept the risk.
2. **Adapters with a simulated mode**, selected by environment variable.
3. **Remove the features** that need external providers.

## Decision outcome

Chosen: **option 2**, with a fourth provider removed outright.

| Concern | Adapter | Default mode | Real mode |
| --- | --- | --- | --- |
| Payment | `shared/payment.js` | `mock` — issues an order id, reports capture | `razorpay` with test keys |
| Notification | `shared/notify.js` | `console` — the code is written to the service log | `smtp` |
| Image storage | `shared/storage.js` | `local` — written under `public/uploads` and served by the gateway | `cloudinary` |
| Routing | `tracking-dispatch/osrm.js` | self-hosted OSRM, Haversine on failure | see ADR-005 |

Each adapter exports the same two or three functions in both modes, so no
controller knows which is active. The real client is loaded by dynamic import
inside the branch that needs it, so the default path requires neither the SDK
nor any key.

**Firebase was removed rather than adapted.** Google sign-in is not in the
scope agreed in proposal §4.1, it is the only dependency that cannot be
meaningfully simulated — an OAuth popup against a real identity provider is
either real or absent — and email-and-password registration already satisfies
FR-01. Removing it deleted a configuration file, a package and two buttons.

## Consequences

**Good**

- `docker compose up` with a freshly copied `.env.example` produces a fully
  working system. No account, no key, no card.
- The demonstration cannot be broken by a third party's outage or quota.
- The OTP path is easier to demonstrate in console mode than by email: the code
  appears in the service log on screen, which shows the mechanism rather than
  hiding it inside a mailbox.
- `wiring.test.js` asserts that both the payment and notification adapters work
  with no configuration present.

**Accepted costs**

- The default payment path is simulated, not a real sandbox. Proposal §4.2
  says checkout uses "official sandbox modes", so this is a deviation: the
  Razorpay path exists and needs only test keys in `.env`, but the default is a
  mock. **The report must state which mode was used in the demonstration.**
- Locally stored images are lost if the container's volume is discarded, and
  are not served from a CDN. Irrelevant at this scale.
- Console-mode OTP means the delivery channel itself is never exercised. The
  OTP generation, expiry and single-use logic are exercised; the transport is
  not.
- Mock modes can drift from real provider behaviour. Mitigated by keeping both
  paths behind one interface, so a difference shows up as a compile-time shape
  mismatch rather than a runtime surprise.

**Follow-up**

- Before the defense, decide and record whether to demonstrate with Razorpay
  test keys or with the mock, and say so in the report either way.

## Pros and cons of the other options

### Call the providers directly
- Good: no abstraction, the real behaviour always.
- Bad: four credentials to distribute among four students, and the demo
  depends on the venue's network and four third parties. This is precisely the
  risk R4 describes.

### Remove the features
- Good: least work.
- Bad: payment and OTP handoff are named in-scope deliverables (FR-11, FR-13)
  and in the general objective. Dropping them would fail the scope, not
  simplify it.
