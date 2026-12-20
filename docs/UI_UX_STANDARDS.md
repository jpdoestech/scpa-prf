# Strellas PRF — mobile-first UI/UX standards

## Product direction
The Strellas Personnel Requisition Portal is a task-first enterprise workspace;
approximately 80% of users use mobile devices. Prefer a clean, original,
green-accented interface over a desktop screen shrunk to fit. Use the self-hosted
Manrope font, semantic surfaces, subtle borders, one clear action, consistent
line icons, and no decorative clutter. Do not copy another proprietary UI.

## Clean visual system
- Use the Strellas green accent, neutral canvas, softly rounded surface groups,
  restrained semantic borders, and a consistent title/label/value hierarchy.
  Apply the shared tokens to every module; avoid one-off colors, shadows,
  decorative badges or nested card outlines. Use original icons and layouts.
- Group related preferences and list items into panels with subtle dividers;
  use clear labels, visible selected values and generous touch targets.
- Guided forms show the current step, total count and segmented progress.
  Keep the guide sticky at the top during normal scrolling and reserve
  scroll clearance for focused fields. Release stickiness on short viewports
  and while the keyboard is open so the form remains usable. Preserve the
  full-form alternative, existing validation, and draft/submit actions.

## Reusable patterns
See [the UI/UX pattern catalog](ui-ux/PATTERNS.md) for implementation references.
Apply these rules to all future screens, including account and agency workspaces.

- Start at 320px. Audit 320, 375, 390, 430, 768, 820, 1024, 1280, 1440, 1920
  CSS pixels and phone landscape / short viewport. Use adaptive layout, not device
  detection. Keep common tasks available at every size. No document overflow.
- On phones use permission-aware, labeled bottom navigation and record cards
  from the same dataset as accessible desktop tables. Keep targets at least
  44px and input text at least 16px. Reserve safe-area space and avoid floating
  controls overlapping actions or pagination. Use a compact tablet rail and
  desktop sidebar; do not require a second navigation step for pending approvals.
- Default appearance is Light; users may explicitly select Light, Dark, System.
  Compact/Comfortable density and Guided/Full request editor are independent
  browser preferences. Never force dark or system mode. Theme paper output
  remains independent from the interface.
- Use one visible focus indicator per interactive control. Compound search and
  searchable selectors paint a single inset 2px outline on the rounded field
  only when their text input owns focus; suppress that input’s internal outline.
  Directory search owns its own outline, not the surrounding results list.
  Never paint an ancestor and its child simultaneously or outline an entire
  card/table row when a nested button or checkbox has focus. Keep a separate
  keyboard indicator on a directly focused clear, toggle, close or action button.
- After choosing a searchable option, retain keyboard focus on the selected
  field or dismiss the touch keyboard without moving focus; do not
  automatically focus Clear, Close, or Submit. Preserve Tab order, Escape,
  native validation and dialog focus restoration. Static headings/status
  regions may receive programmatic focus without a decorative border.
- Use a shared, contrast-aware focus token in Light and Dark themes and show
  invalid fields with the error token. Do not suppress keyboard focus globally.
  Touch interactions must not leave persistent hover backgrounds or duplicate
  focus lines. File picker and visually hidden radio inputs use their visible
  proxy as the single keyboard indicator. Support visible labels, screen reader
  announcements, reduced motion and native zoom.
- Use existing searchable selectors and native fixed/date controls. Preserve
  underlying selected values, validation, keyboard navigation, and search
  dismissal. Unselected free text is not a valid directory value.
- Keep editors focused, with related sections and actions reachable above the
  keyboard. Guided forms must retain the same underlying controls and payload;
  all required fields must validate even when a step is hidden. Offer full form.
  Preserve edits and protect from accidental discard and duplicate submission.
- Autosave is opt-in, private, uses the existing server draft/version contract,
  never writes production request data to local storage, and never silently
  submits. Show saved/error state. Drafts expire after 30 days.
- Keep search visible, filters compact, active status visible, and paging below
  records in normal flow. Use server paging, debounce search, abort stale
  requests, preserve search/filter/page/scroll when returning from details.
- Use real data for summary counts and approval badges. No fabricated metrics.
  Keep current workflow stage, next actor and dated audit history visible.
  Approval buttons must use existing authorization, version checks, decision
  validation, and explicit confirmations. Reasons remain mandatory where required.
- Use shared native dialogs, popovers and notices; trap/restore focus and prevent
  duplicate mutations. Do not confirm harmless search or navigation.
- Describe the specific operation while data loads or a transaction is pending.
  Use skeleton rows for an empty list and keep existing results visible during
  refresh. Make confirmation actions explicit, keep Cancel reachable, and show
  save errors inside the dialog so users can retry.
- Put in-app Notifications beside the account avatar as an accessible bell with
  the current count. Keep Device notifications in the account menu for opt-in.
- Reserve translucent surfaces for the mobile navigation and nearby controls.
  Keep forms, record content and confirmation text on solid surfaces. Maintain
  the selected state and contrast in Dark mode and with reduced transparency.
- Super Admin manages Users and settings; request work remains through Use
  another account, enforcing Read/Edit mode. Keep branch/department scope, roles,
  routing, delegation, skip/override, staffing, employee history, print/export,
  Google Sheets sync and Supabase rules unchanged. Never infer permissions from
  appearance. Existing requests retain assigned route. HRD inherits department
  coverage from assigned branches. Philippine time applies to dates/history.
- Preserve A4/Letter templates, paper inset, configured wordmark and status
  watermark; no visual redesign of the printed PRF without explicit approval.

## Regression and release
Use the seven repository standards and existing UI/UX Pro Max and UI Styling
skills only where applicable. Prefer existing vanilla components over framework
migration. Test with synthetic fixtures; do not mutate production for QA.
For every form and dialog verify first/last fields, numeric/date controls,
long names, textarea caret, onscreen keyboard, orientation, validation, save,
cancel and input retention. The physical iPhone XS Chrome keyboard regression
remains mandatory for device acceptance. Emulation is not a physical-device test.
Run the focus regression suite on all viewport sizes; check the actual focused
element, ancestor/child outline exclusivity, inset outline geometry, keyboard
Tab/Shift+Tab, touch selection and clear, default/invalid state, dialog restore,
and Light/Dark variants. Test actual iOS Safari/Chrome with its keyboard open.
Check loading/empty/error, read-only and role restrictions, long pagination
values, return focus, dark/light appearance, print and offline behavior. Record
actual viewport, role, screen, result and untested cases. Commit descriptive
changes, push only verified work, and report deployment separately.

## Approved design direction (recommendations 1–10)
Maintain mobile-first enterprise minimalism, role-based navigation and
workspaces, adaptive request cards/registers, guided/full request creation,
real approval progress, accessible decisions, responsive desktop/tablet
layouts, user-selected appearance, and modern task assistance.

- **Scoped finder:** The account menu and Ctrl/Cmd+K open Find across workspaces.
  Keep one search field for the current register.
  Destination actions come from current authorized navigation; request searches
  use the existing scoped query for each authorized request list. Never query
  unrestricted tables or cache results, and never bypass a dirty-form guard.
  Search results are grouped and limited, with full search in the list.
- **Register sorting and state:** apply allowlisted stable sort to the entire
  authorized result set before pagination; keep the newest-first default.
  Restore per-list filter/search/sort/page/scroll in memory during the current
  account session. Clear state on sign-out, role change and account-view restart.
  Do not persist search terms, record IDs or private data in browser preferences.
  On phones, open status, transaction scope and sort choices directly in sheets.
  A tap applies the choice and closes the sheet. Use labeled icon controls with
  44-pixel targets beside the register search.
- **Mobile return and scrolling:** Use an accessible Back arrow for in-app
  navigation and a centered Up arrow for long pages. Leave edge gestures to the
  browser and operating system.
- **Personalization:** optional landing workspace must be authorized and the
  automatic approval-first default remains. Optional requested-date column
  visibility applies only to wide adaptive tables; cards keep all details.
- **Refresh / notifications:** show actual scoped counts, explicit manual refresh
  and opt-out periodic refresh while the list is visible. Do not replace focused
  controls or interfere with dialogs; retain results if background refresh fails.
  Clicking agency notification must open the tagged transaction view. No native
  push claims unless authenticated subscription ownership, server delivery,
  permission, revocation, logout cleanup and device acceptance are verified.
- **Future additions:** distinguish functional search of records from navigation
  to a workspace. Adding cross-module directory result search, arbitrary
  column/sort options, personalized notification delivery or server push must
  reuse authorization, use privacy-safe bounded queries, and carry dedicated QA.

### Recommendation 10 — advanced workflow assistance

- Extend Find to authorized client/agency accounts and employee/staffing directories using their existing scoped, paginated RPCs. Project only permitted display fields; directory hits open the filtered directory. Do not cache or persist search terms or results.
- Allow optional branch, requested and needed dates to be hidden in wide adaptive tables only; preserve mobile card details and action/status columns. Extra sort keys must be allowlisted. List shortcuts and insights layout are browser preferences, not permissions.
- Request insights must use exact server counts across the same authorized workspace, not the visible page. Disclose when counts are unavailable and that list filters do not apply.
- Device alerts are opt-in per authenticated device, expire after 30 days and contain no employee, request, branch or approval information on the lock screen. Never subscribe while impersonating an account. Sign-out disables local subscription; server validates active session and current scope before each delivery. Do not make browser push a requirement for approvals.
- A successful build is not a device acceptance test. Verify installed iOS, Android, desktop, shared device sign-out, denied permissions, account view and branch/department restricted staging accounts before enabling delivery in production. See SUPABASE-SETUP.md.

### Viewport-safe anchored menus
Profile, administration, mobile Filters and Sort, and Notifications use the
same anchored menu pattern. Disclosures must stay within both horizontal edges
of the visible viewport, including safe-area insets. Fit below or above the
trigger according to available space; constrain height and allow internal
vertical scrolling so the final action remains reachable on short screens.
Reposition when the visual viewport or window changes; close if the trigger
leaves the visible area. Wrap long names and labels; never hide actions or
rely on document scroll-width alone (negative left overflow can go undetected).
Preserve native summary semantics, outside dismissal, Escape and focus
restoration. Filter and sort selections apply on one tap and close their menu.
Test open menus in each role/header variant, Light/Dark, phone
portrait and landscape, tablet/desktop, and while resizing.
