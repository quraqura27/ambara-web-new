# Airline departure tracking

The worker reads Ambara's active shipment records and their first flight legs.
A linked MAWB document can supply missing booking fields. When the booked date
is unavailable, a unique carrier date for the same flight and origin can be
used if it is consistent with the shipment creation date. Invalid MAWBs are
excluded from provider lookups.
Qatar Cargo uses its public tracking form, SriLankan (603) uses iCargo, and
MASkargo uses its public shipment tracking page.

## Read-only validation

With Node 22.18 or later and the existing `NETLIFY_DATABASE_URL` or
`NETLIFY_DATABASE_URL_UNPOOLED` supplied through the environment, run:

```sh
node scripts/airline-tracking/run.ts
```

This reports candidate counts, with no carrier calls or inserts. Use a
read-only database role for initial validation.

## Staging worker

Apply migrations 022 and 023 using the existing migration runner on an isolated staging
database. The runner needs Python with Playwright and an installed Chromium,
which can be selected with `AMBARA_CHROMIUM_PATH`. Invoke the following from a
server-side scheduler after confirming each provider's allowed cadence:

```sh
node scripts/airline-tracking/run.ts --record
```

To run a single staged lookup, add `--mawb=<canonical-mawb>`.

The default minimum interval is 15 minutes per MAWB. Set
`AMBARA_TRACKING_INTERVAL_MINUTES` to increase it for slower providers or use
10 minutes where permitted. Upstream failures pause checks for the carrier for
at least two hours and honor longer Retry-After values. A carrier lock prevents
overlapping lookups. The runtime writes only to the airline tracking history.
No schedule is enabled by this change.

The history stores departure observations per lookup. A full-piece departure
on the booked flight stops polling. Repeated entries do not get summed.
Partial counts and other flights on the booked date flag possible splits or
flight changes. A departure report after the listed schedule flags a possible
delay, since airline posting can lag. Failed checks are marked stale in the
worker output. These signals are for triage and do not change shipment status.
