# Client Personnel Requisition System

Client Officer/Agent accounts can submit personnel requests from a phone or desktop. Agency Coordinators and Agency Supervisors can submit directly or on behalf of assigned Officer/Agents. Requesters can see the next approver and the dated decision history. The PRF print button fills a copy of the supplied form for A4 or Letter.

## Try the sample

Open the packaged `Demo.html` in a modern browser. Use **Demo role** to switch between Officer/Agent, Agency Coordinator, Agency Supervisor, Supervisor Approver, and HRD Approver. Sample activity stays in that browser. The demo has no production connections.

From the source checkout, use Node 22 and run:

```sh
npm ci
PUBLIC_DEMO=true npm run dev
```

Open http://127.0.0.1:4173. Set `PUBLIC_DEMO=true` only for sample builds.

## Install the portal

Open **App settings** from sign-in or the account menu to install the Strellas Personnel Requisition Portal. The installed shortcut is named **Strellas PRF** and opens the same HTTPS portal at its root. On iPhone or iPad, use Safari’s **Share → Add to Home Screen**. On a supported desktop or Android browser, use **Install app** or the browser’s installation menu.

App settings displays the running build and checks whether the portal host is reachable. Save or discard edits before choosing **Reload and update**. A disconnected launch shows a generic reconnect screen. An open editor keeps its edits in memory. After 15 minutes of inactivity while disconnected, the portal hides the workspace until it can recheck account access. Requests, drafts, exports, and approvals continue to use the existing authenticated Supabase workflow. The service worker can cache only fingerprinted public script chunks. The portal uses its existing in-app approval counts and history for notifications.

## Searchable dropdowns

Use the shared `data-search-select` control for searchable directories. Choosing an option by touch, mouse, or keyboard closes the list and locks the displayed value. The **×** button beside the selection clears it and returns focus to the search field. Only a chosen option is saved. Keep fixed-choice dropdowns native.

## PRF interface conventions

- Use the repository’s **UI/UX Pro Max** skill for workflow, responsive layout, and usability checks. Use **UI Styling** for shared button variants, status badges, form spacing, dialog focus, and CSS tokens. Follow `AGENTS.md` and build on the existing JavaScript components and stylesheet.
- Use the Approval inbox as the reference for the portal’s visual style. Use compact controls with softly rounded corners, green-tinted secondary actions, consistent line icons, and light dividers between rows. Reserve solid green for primary actions. Use a one-line account label on desktop and show the full name in the account menu.
- Keep one primary action per form. Group related inputs in clearly titled panels and let the layout reflow without changing reading or keyboard order.
- Keep labels visible, touch targets at least 44px, and phone inputs at 16px. Use native controls for fixed choices and dates. Return focus to the launcher when dismissing a dialog and to the field when adding and selecting an option. Confirm before discarding unsaved edits.
- Confirm sign-in, sign-out, record and setting changes, review decisions, and print, download, or copy actions in the shared alert dialog. Cancel restores focus and keeps any edits.
- Verify new layouts at 320px and 390px, then tablet and desktop widths. Exercise keyboard focus, long labels, validation, and the complete form flow with test data.

## Approval and paper defaults

**Date needed** requires a **From** date. Leave **To** blank for a single date. If provided, **To** must be on or after **From**.

- The super admin assigns branches to Supervisors, HRD approvers, Officer/Agent accounts, and Coordinators. Supervisors and HRD can update Officer/Agent branch membership within their own branches.
- Under **Users → Agency users → Add agency requester**, the super admin can create Agency Coordinators and Agency Supervisors, assign branches and Officer/Agents, and choose whether linked requests require Officer/Agent approval. On a new request, an agency requester can select zero, one, or several Officer/Agents in the selected branch. Every Officer/Agent in the branch receives an in-app notification. When the step is required, any one of the selected Officer/Agents can approve. A selected Officer/Agent can enable automatic approval under **Settings**.
- If no Officer/Agent is selected or the selected accounts have different approvers, the PRF goes to the branch’s designated Supervisor Approver and HRD Approver. Where a branch has several eligible approvers for a stage, a default must be designated for that stage. Multiple selected Officer/Agents are printed using their unique account codes. Super admins can edit the generated code in **Manage account**.
- **Approval inbox → All branch requests** lets Supervisor Approvers and HRD Approvers browse requests in their assigned branches at any stage. Assignment and override permissions still control who can act.
- Super admins can use **Users → Manage account → Delete account** to remove a user’s Supabase sign-in, PRF profile, and avatar. Super-admin accounts and accounts linked to PRF history are protected from this action.
- **Users → Manage PRF records** lets super admins delete selected PRFs or all matches for a day, month, or year by Manila submission date. Deletion removes the matched PRFs, their history, and queued sync entries. Copies already exported to files or Google Sheets are separate.
- Super admins use **Users → Print templates** to enable the **Original PRF**, **Wrapped PRF**, or both. The Original PRF is the default. When both are enabled, users choose a layout in **Print/Export PRF** before printing, downloading, or copying. The super admin can toggle **Show CLIENT wordmark** and **Show status watermark** for both templates. **Show CLIENT wordmark** starts off and **Show status watermark** starts on. Both apply to the preview, printouts, PDF and PNG downloads, and copied images.
- In **Users → Manage account**, open **Assigned branches**, **Assigned supervisors**, or **Assigned HRD approvers** to select multiple entries. A request goes to the assigned approvers eligible for its branch. Any one Supervisor can complete the first stage and any one HRD approver can complete the second. The timeline records who acted. Where a staff assignment has no eligible approver, the app uses the branch default or its sole eligible approver.
- In **New request**, select the **Branch**, **Position title**, and **Assigned area / store**. Staff with active PRF access can add missing positions and areas. Approval routing for personal requests follows the requester’s staff profile.
- Only super admins can manage branches under **Users → Request options**. Super admins, supervisors, and HRD can rename, deactivate, reactivate, or delete position titles and assigned areas under **Request options**. On phones, use the row’s **Actions** button. Confirm changes before saving. Inactive entries are hidden from dropdown choices. Existing requests keep their saved values, and branches with staff or approvers assigned can be deactivated.
- Returning or disapproving requires a reason. Resubmission restarts at the Officer/Agent step when required and starts at Supervisor review otherwise. The request keeps its decision history. A disapproval closes the request. New requests receive their PRF number at final approval. Request lists show the newest submissions first. New PRFs submitted by an HRD user are approved and numbered immediately, with a system approval entry in the timeline.
- Super Admin can enable new requests separately for Supervisors and HRD under **Users → Tools → Request permissions**. Both roles start in **Approval inbox**. **My requests** appears only when submissions are enabled for their role. Existing requests remain available for review and permitted revisions. If there is no other eligible Supervisor in the selected branch, a Supervisor’s own PRF goes directly to HRD for approval.
- Super admins can enable **Allow approval override** per Supervisor or HRD account under **Users**. An enabled approver can use **Eligible for override** in the **Approval inbox** to approve an urgent assigned PRF within their branch scope. An override records the approving role, the skipped step, and the required reason in the timeline.
- Decisions are recorded in Philippine time in the interface and spreadsheet. The database stores timezone-aware timestamps. The schedule, assignment, and requisition type follow the PRF. Salary, allowance, and qualifications are optional.
- Open **Print/Export PRF** to choose the enabled template and paper size. Use **Print**, **Download** as PDF or PNG, or **Copy image**. On Chrome for iPhone, you can also use **Share → Print** while the preview is open. For printing, select the same paper size, use 100% scale, and turn off browser headers and footers if shown. The form has a built-in 14 mm inset and includes approval times, the request timeline, the system-generated notice, and a Manila timestamp.
- The spreadsheet contains a summary row per submission, resubmission, approval, return, and disapproval. Approval comments, replacement details, qualifications, salary, and allowance remain in Supabase.

## Agency staffing and employee history

- The client super admin opens **Users → Agency users** to create Agency Admins and assign branches. Agency Admins can create and manage Agency Staff with branches in their scope.
- In **Users → Client users**, the Super Admin can enable **Allow client user management** for an individual Supervisor or HRD approver. They can then create Officer/Agent accounts and manage existing Officer/Agent and agency requester accounts within their own branches. Only Super Admin can create Agency Coordinator or Agency Supervisor accounts.
- **Employees → Employee access** lets the super admin set role defaults and user overrides for employee fields, history, and staffing actions. The birthday field and substitution requests start off for client roles. User overrides replace the selected role defaults within the user's assigned branches.
- Agency users can add employees or import a CSV in batches of up to 200 records. First and last name are required. Legacy PRF numbers can be stored without a linked request. Activate an employee before deploying them.
- The staffing queue shows pending PRFs for private pooling and approved PRFs for deployment. Assign employees by slot against the approved headcount. Authorized client users can ask the agency for substitution or relief in **Request details**.
- Tap a deployed employee's name in **Request details** to open **Employee history**. Agency users and the client super admin can see private remarks within their access scope. An authorized agency user can share a remark with the client from the history modal or when recording it. Client history and field access still apply after sharing.

## Set up Supabase

1. Create a Supabase project and link the checkout with the Supabase CLI. Run `supabase db push` to apply the migration. Alternatively, run the migration in the project's SQL Editor.
2. Enable email sign-in and disable public sign-ups. The PRF super administrator creates every account with email and password. See the [production setup guide](SUPABASE-SETUP.md).
3. Adapt `supabase/provision-example.sql` to create branches, enable staff, and configure the routing. Creating a Supabase Auth account and adding an active `staff` row are both required. To remove access, set `staff.active = false`. Existing requests keep their assigned approvers and require a deliberate reassignment if an approver leaves.

Requesters follow updates in **My requests**. Officer/Agent accounts with delegated requests, Supervisors, and HRD check **Approval inbox** for requests awaiting a decision. The browser only reads requests and timelines it is allowed to see. PostgreSQL functions validate mutations, enforce stage order, and record a delivery item in the same transaction as the action.

From **My requests**, open a pending PRF and select **Edit request** before either the Supervisor or HRD approves it. Saving records an edit in the timeline and sends delegated PRFs back through Officer/Agent review when required.

When a requester resubmits a returned PRF, the timeline shows the **From** and **To** values for each changed field. The same history appears in the print and export preview.

The **Approval inbox** badge counts requests currently awaiting your decision, across all inbox views. Use the separate status filter to find requests assigned to you at either review stage or with an Approved, Returned, or Disapproved outcome. Open the profile menu and choose **Settings** to switch between **Compact** (the default) and **Comfortable**. The setting is shared across Approval inbox, My requests, and Users in the current browser. Request lists also remember the page size.

Open **My account** from your profile button to update your display name, profile picture, or password. Password changes require your current password. The sign-in email is displayed for reference.

## Deploy the frontend

Push the source to your GitHub repository. Import the repository into Vercel. The supplied configuration runs the build and serves the static `dist` directory.

| Frontend environment variable | Value |
| --- | --- |
| `PUBLIC_SUPABASE_URL` | Your HTTPS Supabase project URL |
| `PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Your Supabase publishable key or legacy anon key |

For GitHub Pages as a second frontend, select **GitHub Actions** in the repository’s Pages settings. Create repository Actions variables with the same names and run **Deploy PRF to GitHub Pages**. Both hosts use the same Supabase data. [Vercel project configuration](https://vercel.com/docs/project-configuration) · [GitHub Pages custom workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)

## Optional Sheets sync

1. Create a restricted spreadsheet and a blank tab named **PRF Transactions**. Enable the Google Sheets API for your Google Cloud project and share the spreadsheet with your Google Cloud service account as an Editor. Use filter views or report formulas in another tab. The integration owns row order and positions in the transaction tab. [Google service account authorization](https://developers.google.com/identity/protocols/oauth2/service-account) · [Google Sheets batch writes](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/batchUpdate)
2. Store the following values as **Supabase Edge Function secrets**. Keep all private keys out of the frontend, GitHub repository, and chat.

   | Secret | Value |
   | --- | --- |
   | `GOOGLE_SERVICE_ACCOUNT_JSON` | Contents of the service account credentials JSON |
   | `GOOGLE_SPREADSHEET_ID` | Target spreadsheet ID |
   | `GOOGLE_SHEET_TAB` | Optional override for the transaction tab |
   | `PRF_SYNC_SECRET` | Random secret of at least 32 characters for the worker |

3. Deploy the worker with `supabase functions deploy sync-prf`. Add the Supabase project URL as `prf_project_url` and the same worker secret as `prf_sync_secret` in Supabase Vault. Run `supabase/schedule.sql` in the SQL Editor. Cron starts one worker per minute. [Supabase scheduling](https://supabase.com/docs/guides/functions/schedule-functions)
4. Submit a test request, return and resubmit it, then approve with the supervisor and HRD accounts. Check the PRF, timeline, and transaction sheet before inviting the whole company. Recent worker failures appear in `public.delivery_queue.last_error` for the database administrator.

The worker writes each event to a fixed row based on the event ID and retries failed deliveries. A Sheets outage can delay spreadsheet writes while request submissions and approvals continue.

### Super Admin account view

Open the account menu and select **Use another account**. Sessions start in **Read mode** and expire after 15 minutes. Switch to **Edit mode** to use the selected account's workflow permissions. Changes affect live records and follow the selected account's branch and role rules. The request timeline records that account, and the separate account-view audit records the Super Admin, selected account, mode and write operations. **Exit account view** returns to Super Admin. Credentials and personal profile controls stay outside account view.

## Mobile-first v2 interface

The portal retains the existing JavaScript, Supabase permissions, PRF workflow
and paper templates. Settings allow Light/Dark/System appearance, list density,
adaptive or always-card request lists, guided/full forms, and opt-in private
draft autosave. Phone filters open in a bottom sheet; the desktop detail
workspace can show the current authorized page beside the selected request.
See [UI/UX standards](docs/UI_UX_STANDARDS.md) and the
[reusable pattern catalog](docs/ui-ux/PATTERNS.md).

To run the synthetic UI smoke audit (requires Python Playwright and Chromium):

```sh
PUBLIC_DEMO=true npm run build
python tests/ui-audit.py
```

Set `CHROMIUM_PATH` to an installed Chromium executable as needed. Never run
this test against a production build. See [audit scope](docs/ui-ux/AUDIT.md).
