# Reusable UI/UX feature catalog

Use these named patterns in future projects; preserve task-specific rules and adapt
rather than copying a screen wholesale.

| Feature name | Implementation reference | Acceptance criterion |
|---|---|---|
| Semantic theme / design tokens | web/styles.css, web/ux.js | Light/dark/system preference, readable contrast and independent paper output |
| Adaptive application shell | renderFrame, .frame, .nav | Role-based labeled phone tabs; tablet rail; desktop sidebar |
| Role-based workspace | goList, openApproverWorkspace, openAdmin, openWorkforce | Direct access to authorized primary task and real summary counts |
| Responsive records / cards | renderList, .request-table | One server data page, full mobile card and accessible desktop table |
| Compact search and filtering | listView, search-select.js | No horizontal overflow, debounce, persistent list return state |
| Guided and full form | setupRequestSteps, formView | Same form values and validation; step navigation and review |
| Sticky guided progress | setupRequestSteps, .request-step-header | Visible step count and progress on scroll; static on keyboard/short viewport; no lost form values |
| Grouped settings / clean surfaces | openSettings, styles.css | Original Strellas palette, related settings grouped, clear control labels, safe-area layout |
| Private draft continuity | scheduleDraftSave, saveDraft, listDrafts | Opt-in autosave with optimistic version and visible failures |
| Approval progress / decision | detailView, decision-form | Actual events and next actor; unchanged confirmation and validation |
| Shared overlays | optionDialog, popupNotice, search-select.js | Native modal focus, keyboard-aware positioning, dismissible feedback |
| Loading placeholders | refreshList, .list-skeleton | Existing results remain while refreshing; accessible loading status |
| PWA installation | pwa.js, sw.js | No private data service-worker caching; existing update/logout guards |
| Paper export | print.js, print-pdf.js | A4 and Letter remain independent of interface theme |
| Accessibility / focus | styles.css, UI_UX_STANDARDS.md | Single visible focus owner; no nested or unrelated borders; touch/keyboard, light/dark and validation regression |
| Request register controls | openRequestListChoices, requestSorts, dashboard | One-tap mobile status, scope and sort choices with stable sorting before pagination |
| Session-scoped list state | rememberList, goList | Per-list filter/search/sort/page/scroll; cleared on account transition; no private browser storage |
| Scoped finder | openWorkspaceFinder | Account menu and Ctrl/Cmd+K, authorized navigation, limited results, existing dirty-form guard |
| Live list refresh | refreshList, refresh preference | Manual refresh; opt-out background refresh; retains existing records on failure; focused controls protected |
| Loading and confirmations | loadingPanel, showButtonProgress, optionDialog | Contextual loading while reading, explicit pending action with duplicate prevention while writing, and inline retry feedback |
| User-selected landing | ux.landing, start | Approval-first default; fallback when chosen destination unavailable |
| In-app approval notification center | refreshApprovalCount, notifications | Actual pending count, agency notification opens tagged transactions; not background push |

## Scoped directory finder and personal workspace insights

Find uses the current navigation's authorized modules and bounded existing directory RPCs. Results show permitted names/labels only and take users to a filtered directory or authorized PRF detail. List shortcuts, desktop column visibility, sort and insights layout are optional. Counts are exact for the current authorized workspace, independent of pagination and list filters. No private data is placed in preferences.

## Optional device notifications

Use a dedicated opt-in setting, generic lock-screen content, a clear unsupported/unconfigured state, and explicit disable. Never request permission on initial load. Device subscriptions expire, are bound to a verified active session and are not valid in account view. Server checks current permissions and sends no PRF payload. Keep all in-app notifications available independently.

## Print timeline layout

Keep the Wrapped PRF event title, timestamp and actor together with a small
inline gap. Wrap long metadata directly underneath the event at the same
indent and keep event notes below it. Use the shared print renderer for preview,
PDF, PNG and clipboard. Keep the Original template layout separate.

## Viewport-safe anchored disclosures

Use `setupAnchoredMenus` in `web/anchored-menu.js` for profile, Tools, mobile
Filters and Sort, and the Notifications bell. Use native `details` and shared
menu surfaces and rows. Clamp fixed placement to the visual
viewport and safe areas, choose the side with suitable vertical room, and
scroll within the menu. Keep the native summary and the original actions.
Run `python tests/menu-audit.py` for geometry and reachability regression.
