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

## Follow-up verification for PR #3

Compared the branch with main and incorporated the separate Wrapped timeline
release from main. The Wrapped template places timestamps and actor names
beside their event title when they fit, with a continuation below for long
metadata. This preserves the compact Letter layout without separating related
readings across the page. Removed a duplicate mobile quick-action rule and
limited Insights in Totals only mode to a single workspace query.

| Check | Result |
|---|---|
| Responsive demo and shared controls | 195 screen/width checks and 26 focus/theme checks. Light and Dark were exercised. Browser widths were 320, 360, 375, 390, 414, 430, 768, 820, 1024, 1280, 1440, 1920, and 844 in landscape. |
| Browser workflows | Scoped finder, list sorting/filtering and state restoration, preferences, guided form and focus, draft and submission, Supervisor review, role landings, and print/export passed with fictional records. Keyboard geometry was simulated. |
| Print | Local Wrapped Letter download was one 612 × 792 pt page. Wrapped A4 PNG passed. The separate production timeline release was verified against an existing authorized PRF at a 375 × 812 viewport. Its downloaded Letter PDF was one page. |
| Database | Replayed all 53 application migrations using isolated PGlite. Supabase Auth, Storage, and Cron infrastructure were stubbed. Actual authorization and application SQL covered branch/department reads, protected fields, pending decisions, return and resubmission, disapproval, override authorization, HRD auto-approval, numbering, workforce deployment, overlapping slots, and substitution. |
| Notifications | SQL eligibility, session expiry/removal, subscription ownership, lease and scoping checks passed. The worker audit passed with mocked network and runtime dependencies. |

Docker and Supabase CLI were unavailable. Hosted Supabase Auth, PostgREST and
Edge Function behavior, provider delivery and removal, real iOS/Android
keyboard and assistive technology, Sheets delivery, and physical paper are
separate acceptance checks. Authenticated System Admin and workforce browser
screens still require a walk-through with isolated test accounts. No synthetic
transaction was written to production, and no production migration ran.

### Protected PWA preview

Vercel Authentication protects the build version endpoint and static scripts in
Preview. The uncached version check now sends the same-origin hosting cookie.
The worker retries an allowlisted script with the original browser request if
the anonymous fetch redirects or is denied. Only anonymous script responses
can enter Cache Storage.

Run `python tests/pwa-preview-audit.py` after building with `PUBLIC_DEMO=true`.
The local 375 × 812 Chromium test reproduces the authenticated preview with a
synthetic cookie and checks Online status before and after service worker
control. It also checks that protected responses stay out of Cache Storage.
Physical Safari, Home Screen enrollment, and Apple push delivery are separate
acceptance checks.

### Mobile controls and transaction feedback

The 13-size demo audit covers direct filter and sort choices, scoped search,
the account-area notification bell, icon-only Back and scroll-to-top controls,
confirmation cancellation and pending PDF export. The focus audit covers Light
and Dark modes at the same sizes. `tests/session-ui-audit.py` uses mocked Auth
to exercise Sign in and Sign out at 375 × 812 with deliberately delayed
responses. The script header lists the local mock build settings.

### Account and administration disclosure menus

The shared account menu serves HRD, Supervisor, Officer/Agent, agency and
other signed-in roles; its contents remain permission-dependent. The former
right-aligned absolute panel could extend outside the left viewport edge when
the header contains an avatar plus notification and sign-out controls.

`tests/menu-audit.py` checks the production stylesheet and positioning module
with synthetic officer/approver (notification bell), agency and account-view
headers, including long names and the Users > Tools menu. Local Chromium:
14 viewport sizes (320–1920 CSS px, including two landscape sizes), both
themes, 84 configurations and 168 disclosure openings passed. It checks all
four panel boundaries, horizontal overflow, the final action's hit target,
native close toggles and repositioning after resize. The existing 13-width
demo UI audit passed, including HRD and Supervisor routes, guided/full forms,
approval confirmation, print preview and PDF/PNG export. The focus audit
passed at all 13 widths in both themes. The demo build passed. Tests do not
authenticate against production or write live records; physical iOS Safari
and authenticated preview checks remain release acceptance steps.

### Signed-in role UI regression (2026-12-20)

PR #4's app, stylesheet and positioning module matched the GitHub branch
blob hashes. `tests/account-ui-audit.py` builds for a fictional HTTPS host
and intercepts Auth and data requests locally. All ten role fixtures passed:
Recruitment Officer, Supervisor, HRD, Agency Coordinator, Team Leader,
Agency Supervisor, Other staff, Agency Admin, Agency Staff, and Super Admin.
It tests the real signed-in account menu, 9 viewport dimensions from 320px
to 1920px including landscape, both themes, Escape/focus restoration, menu
geometry and last-item reachability, Settings, My account and available
navigation. Super Admin Tools receives the same geometry checks. Data
fixtures are empty; the earlier demo audit covers populated requests,
approval confirmations, guided/full forms and exports. Mocked roles do not
verify hosted authorization or actual user permissions. No application
changes were necessary in this follow-up.

GitHub's Vercel bot reported the original PR preview Ready. The protected
preview requires Vercel authentication; hosted signed-in role checks and
physical iPhone Safari/Chrome remain pending. No production mutation or
changes to deployment protection were performed.

### Backup, deployment and rollback

- Before the release, record the current production commit, Vercel deployment,
  and database migration version. Export the project database to protected
  storage and verify restoration in isolation. Account for Auth and Storage
  separately, and capture the Sheets integration and job configuration without
  copying secrets into the repository.
- Confirm a protected preview uses an isolated Supabase project or local test
  stack before signing in with fictional accounts. Keep Sheets pointed to a
  test tab and notifications scoped to test devices. Run all audit scripts and
  the hosted and physical acceptance checks above.
- Obtain explicit approval before merging or applying production migrations.
  A merge that includes changes under Supabase triggers the existing
  production migration workflow. Verify the approved migration and frontend
  deployment, and keep the optional push schedule disabled until real delivery
  and unsubscribe are verified.
- If the release fails, disable the push schedule first if it was enabled.
  Restore the previous Vercel deployment when database compatibility permits.
  For schema or data issues, preserve new writes and use an approved forward
  repair or restore plan. Do not rewrite migration history or restore over live
  data as a first response.
