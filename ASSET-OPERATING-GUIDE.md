# Asset Management - how to operate it (local copy)

## 0. Start / stop
- Start everything (PowerShell): `& "D:\SAAVI\Asset Management\runtime\start-all.ps1"` then wait 2-3 minutes (Java services are slow).
- Open: http://127.0.0.1:3001/upyog-ui/employee/user/login  (first page load after a start takes ~20-60 s).
- Stop everything: `& "D:\SAAVI\Asset Management\runtime\stop-all.ps1"` (stops services, gateway, UI and the docker containers; data is kept).
- If a page says "Something went wrong" or the city list is empty, a service has probably died: re-run start-all (it is safe) and log in again.

## 1. Log in
City: **New Delhi** (tenant pg.citya). Password for every user: `eGov@123`.

| User | Role | Use it for |
|---|---|---|
| ASSETADMIN | all roles | doing the whole walkthrough yourself |
| ASSETINITIATOR | Initiator | create/edit assets, "My Assets" |
| ASSETVERIFIER | Verifier | verify or reject |
| ASSETAPPROVER | Approver | approve, depreciation, dispose, maintenance, reports, dashboard, monitor |

## 1b. Where things are (addresses start with http://127.0.0.1:3001/upyog-ui/employee/)
| Screen | Address |
|---|---|
| New Asset form | assetv2/assetservice/new-assets |
| My Assets (assets you created) | assetv2/assetservice/my-asset |
| Inbox (work waiting for you) | the Inbox item in the sidebar |
| Asset details | assetv2/assetservice/applicationsearch/application-details/<application number> |
| Dispose | assetv2/assetservice/dispose-assets/<application number> |
| Repair and Maintenance | assetv2/assetservice/maintenance-assets/<application number> |
| Asset Dashboard / Asset Monitor | assetv2/assetservice/dashboard , assetv2/assetservice/monitor |
| Reports | sidebar: Asset Management > Reports |

## 2. The life of an asset (start to end)
1. **Create** (Initiator): New Asset -> pick Parent Category (Land, Building, Service, Other in the form) and Category -> fill the category fields -> upload documents -> Submit. You get an application number like `PG-1013-2026-B-000034`. Status: Initiated.
2. **Verify** (Verifier): open the application from Inbox -> Take Action -> Verify (or Reject with a comment).
   - If rejected: the Initiator edits and re-submits, and it goes back to Verify.
3. **Approve** (Approver): Inbox -> open -> Approve. Status: Approved. The asset is now live in the registry.
4. **Use it** (from My Assets row -> Take Action, or the addresses above):
   - **Repair and Maintenance** (Approver): record date, type, cycle, vendor, documents. Next maintenance date is stored.
   - **Depreciation** (Approver): process it; the value written down and new book value appear on the details page.
5. **End of life - Dispose** (Approver): enter disposal details. The asset shows as Disposed.

## 3. Watching and reporting (Approver / Admin)
- **Asset Monitor** (Dashboard > Asset Monitor): live board, always on, refreshes every 10 s; filters for In Use, Repaired, Overdue, Due Soon.
- **Asset Dashboard** (Dashboard > Asset Dashboard): totals and charts.
- **Reports** (Asset Management > Reports): 11 reports (9 UPYOG + Depreciation and Valuation, which are local additions).

## 4. Things to know
- "My Assets" only lists assets created by the logged-in user, and needs a search value (use the From/To date).
- There is no Allocator role any more (removed on 2026-12-21). Assigning / returning assets is no longer offered in the screens.
- Admin: **My Asset Applications** lists every application in serial order; other users see only their own. **Inbox** lists applications that are initiated, verified or approved, newest first. The Actions column shows the stage: Pending verification, Pending approval, Approved, or Rejected.
- Clicking an action your role does not have shows "Something went wrong" (the server refused it).
- Some depreciation rates are my assumptions (flagged "LOCAL ASSUMED").
- The sidebar now shows only Home, Asset Management, Dashboard and Edit Profile, and Home shows only the Asset Management card. The language switch (English / Hindi) is at the top right; login has it too.
- If login fails with 'Invalid username or password' for a correct password right after a start, the `enc` service started before the database: run `& "D:\SAAVI\Asset Management\runtime\start-services.ps1" -Only enc,hrms,inbox`.

## Managing users and roles (Asset Administrator)
Sign in as an Asset Administrator, open Home, click **Users and Roles**. Users tab: add a user (a temporary password is generated if you leave it empty; it is shown once), change roles, reset a password, disable or enable. Roles tab: create a new `ASSET_...` role by copying the permissions of an existing role; the page warns that mdms and accesscontrol restart (about 2 minutes) before the new role's menu appears. Disabled users cannot sign in and their open sessions end. Users change their own password from the profile menu.
