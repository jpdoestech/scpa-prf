# UI v2 verification — 2026-12-18

## Tooling and results
Local `PUBLIC_DEMO=true npm run build` succeeded. The
`tests/ui-audit.py` regression suite used headless Chromium, local synthetic
demo accounts, and no production database. It asserts document width does not
exceed the layout viewport at 320×568, 375×812, 390×844, 430×932,
768×1024, 820×1180, 1024×768, 1280×800, 1440×900, 1920×1080,
and landscape 844×390.

Tested screens: My requests (light and dark), guided request, full request,
request detail, Supervisor inbox, Supervisor review, coordinator landing,
agency team leader landing, agency supervisor landing, HRD landing, and print
preview. All 12 screen/state combinations passed those 11 width assertions
(132 checks). The synthetic flows passed mobile filter apply/reset, theme
change, guided required field validation, review summary, opt-in private
draft save, values retained in full form, request submission confirmation,
required reason on Return, approval confirmation and updated approval history.
No uncaught page errors in this suite. Mobile and desktop request list and
mobile form were visually inspected.

## Release boundary
The demo intentionally does not expose authenticated System Admin,
agency-admin/staff workforce, employee history, account-view or protected
production settings. Those screens share the new theme and shell but were not
individually exercised. Verify them with an authorized staging/test account,
including dark mode and long records, before production release. Physical
iPhone XS/Chrome and Android keyboard behavior, Safari, VoiceOver, actual
paper output, production RLS/routing, Sheets integration and push permission
flows are not established by this test. No live production records were touched.
Do not claim full device, accessibility or business-rule acceptance from these
width and synthetic workflow checks.

## Follow-up scope
This release uses existing role landing screens and counts, in-app notification
counts, scoped search, and existing employee/admin modules. A separate global
cross-module search, new custom dashboard metrics, native push delivery,
personalized landing/notification preferences, custom column sorting and
visibility require further authorization-aware design and testing. They are not
silently simulated. Retain the current approval-first landing and default
newest-first server order until those changes are explicitly verified.

## Focus-border hotfix — 2026-12-18

Reported on iPhone Chrome: the request search showed overlapping outlines and
vertical lines because the globally styled input and its parent both drew focus.
The shared CSS now uses single focus ownership, inset text-field outlines,
theme-aware focus/error colors and independent keyboard-only button indicators.
Searchable selection no longer focuses the neighboring clear/submit button.

`CHROMIUM_PATH=/tmp/chromium python tests/focus-audit.py` passed at all 11
viewport sizes in both Light and Dark (22 screen/theme combinations) using
synthetic shared-component markup and the actual searchable selector module,
with emulated touch, keyboard selection and validation checks. The production
build configuration was not used for tests. The previous 132 width checks and
demo workflows also passed again. Real iOS keyboard/VoiceOver and authenticated
admin/workforce screen verification remain device/staging acceptance checks.

## Visual consistency and sticky guide follow-up

Shared surface, field, heading, status and settings tokens applied across the
application shell. Preferences grouped into Display and Request preferences;
no changes to preference persistence or request/approval business rules.
Guided progress displays the current step out of four, sticks at the top when
scrolling, and releases on short or keyboard-open viewports.

Production build passed; synthetic UI audit passed 132 responsive screen checks
and guided progress/scroll/short-viewport assertions at 320, 390 and 430px,
including step 4 and existing workflows. All 22 focus viewport/theme checks
passed again. Visual review used local desktop and phone screenshots with demo
data; physical iOS/Android, live authenticated roles and production deployment
remain unverified.

## Follow-up audit — recommendations 1–10 (2026-12-19)
The already merged v2 and focus/sticky branch are the baseline. Shared original
Strellas tokens, navigation, cards, guided editing, approval timeline and
decisions, adaptive tables, theme and density were retained. New additions:
scoped approval summary, accessible request finder with workspace shortcuts,
stable allowlisted server ordering, optional desktop date column, private
in-memory per-list restoration, user-selected permitted landing, manual and
opt-out background list refresh, and corrected tagged agency notification
navigation. No migrations, new grants, mutation contracts, printing changes or
new framework dependencies.

| Recommendation | Audit disposition |
|---|---|
| 1 Enterprise minimalism | Shared theme/surface/focus rules retained |
| 2 Mobile navigation | Role-based labeled adaptive shell retained |
| 3 Role dashboards | Existing summary and real approval count; no fabricated staffing metrics |
| 4 Cards / inbox | Stable server ordering, list restoration, refresh, optional desktop requested-date column |
| 5 Guided form | Existing four steps, sticky guide, draft and validation retained |
| 6 Visual approval tracking | Existing actual events and next actor retained |
| 7 Mobile approval | Existing decision, reason and confirmation rules retained |
| 8 Desktop / tablet | Adaptive table/cards and existing split record detail retained |
| 9 Appearance | Existing preferences plus optional authorized landing, refresh and date visibility |
| 10 Modern task assistance | Existing drafts, skeletons, sheets, notices, keyboard shortcuts; finder across permitted request scopes, scoped navigation and in-app counts |

Global directory record search, arbitrary column visibility/sorting, distinct
custom analytics and true server-initiated background push are not implemented.
They require further scoped data contracts and staging/device QA; no fabricated
or local notification service is presented as push. In-app notifications remain
available while the portal is open. No production data was modified.

Local demo build and expanded Playwright suite passed 14 screen/state groups ×
11 viewport sizes (154 width checks), including finder results and grouped
settings, stable demo ordering, list restoration, scoped finder, desktop date
visibility versus complete mobile cards, guided progress, draft/submit,
approval reason/confirmation and print preview. The demo cannot prove live
PostgREST ordering or authenticated administration/employee/RLS behavior;
staging and physical iOS/Android acceptance remain required.

### Recommendation 10 follow-up (2026-12-19)

Added permission-scoped directory finder, optional desktop columns and shortcuts, scoped workspace insights, and opt-in device notifications. Demo browser regression covers the new controls on 11 viewport sizes. Service-worker test verifies generic content and safe root navigation. Isolated PostgreSQL test exercises service-only table/RPC access, subscription ownership, branch/department restrictions, leasing and session removal. Live push delivery, Deno runtime, authenticated real-account directory and physical iOS/Android acceptance remain staging checks; no production migration or schedule was run from this audit.

### Pre-merge staging regression (2026-12-19)

Isolated PostgreSQL/PGlite replayed all 53 application migrations against synthetic
accounts; Auth, Storage and Cron infrastructure were stubbed. Actual RPC and RLS
checks passed for directory projections, role/branch isolation, submission,
return, resubmission, officer/supervisor/HRD decisions, stale versions, mandatory
reasons, PRF numbering, scoped push and session cleanup. A failing regression
exposed a missed alert when a previously read coordinator request was resubmitted
to an assigned officer; the new push eligibility predicate now includes current
assigned pending officers, without changing request or approval mutations.

Device settings now allow local unsubscribe when the push backend is unavailable;
server cleanup is explicitly reported as unconfirmed if it fails. Account/route
changes during notification permission and subscription are checked. The compiled
worker contract test covers authentication, session validation, malformed input,
provider restrictions, ownership, generic content, retry and removal. This is
a mocked network/Deno test, not real provider delivery.

Reproduce with `node tests/push-worker-audit.mjs`,
`PGLITE_MODULE=/path/to/pglite/dist/index.js node tests/staging-audit.mjs` and
`PGLITE_MODULE=/path/to/pglite/dist/index.js node tests/push-audit.mjs`.
No production data, migrations, scheduler or secrets were changed.
The protected Vercel preview and an isolated hosted Supabase staging project
must still be verified with authorized synthetic users. Do not use production
as staging; verify deployment, Auth, PostgREST, actual push worker invocation,
provider delivery/revocation and physical iOS/Android before merge.
