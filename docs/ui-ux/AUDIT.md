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
