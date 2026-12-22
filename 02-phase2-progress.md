# Phase 2 - COMPLETED STATE (2026-12-17)

## Run it
    powershell -File "D:\SAAVI\Asset Management\runtime\start-all.ps1"      # ~2-3 min to be fully up
    http://127.0.0.1:3001/upyog-ui/employee/user/login   -> city "New Delhi", user ASSETADMIN, password in runtime\seed\local-users.md
    powershell -File "D:\SAAVI\Asset Management\runtime\stop-all.ps1"
API regression: runtime\test-asset-flow.ps1

## What runs
Docker (project upyog-asset): postgres 5433, kafka 9093, redis 6379 (egov-user hard-codes 6379), minio 9002/9101.
JVMs (JDK17): mdms 8094, persister 8082, idgen 8088, workflow 8280, asset-services 8098, asset-calculator 8077, enc 1234,
accesscontrol 8091, localization 8087, filestore 8083, location 8085, user 8081.
Node: gateway stand-in 8100 (runtime\gateway\gateway.js), original UPYOG UI (vite) 3001.

## Verified in this session
- login through the original employee login page (oauth token from egov-user, roles from DB)
- sidebar menu built from official ACCESSCONTROL role-actions (ASSET_* roles) via egov-accesscontrol
- gateway access-control check: real asset endpoints allowed, unknown ones 403; no token 401
- assetv2 "Applications" search lists assets; application-details shows workflow timeline and the VERIFY/REJECT/SUBMIT actions
- assetv2 "new asset" form renders; Financial Year dropdown filled from MDMS
- API lifecycle (test-asset-flow.ps1): create, search, VERIFY, APPROVE, assignment, maintenance, depreciation (calculator), disposal
- filestore upload + presigned URL through the gateway (MinIO bucket egov-rainmaker-1 created manually - recreate if volume is wiped:
  curl.exe --aws-sigv4 "aws:amz:us-east-1:s3" --user minioadmin:minioadmin -X PUT http://localhost:9002/egov-rainmaker-1)

## NOT verified / known gaps
- Completing a full "new asset" form submission and the Take-Action -> VERIFY click in the browser (backend equivalents pass)
- Reports menu items (need egov report service + reports YAMLs - not started); Inbox needs egov-hrms + inbox service (not started)
- Localization is GENERATED placeholder English text (runtime\seed\gen_localization.py); some dynamic keys still show raw (e.g. AST_STATUS_INITIATED)
- /v1/assets/depreciation/list via asset-services fails (upstream response-parse defect); calculator endpoint works
- asset-create workflow is a reconstruction; official definition not public
- Gateway is a stand-in (no zuul rate limits/tenant checks); mdms-v2 is NOT running (UI hits MDMS v1; mdms-v2 admin actions will 404)

## Changes inside the UI tree (additive only, no existing file modified)
- web\vite.config.local.mjs (copy of vite.config.js: Windows-safe alias scan + port 3001)
- node_modules\react-hook-form pinned to 7.51.5 (yarn resolved 7.93 which breaks register("offset",0) in asset search); old copy kept as react-hook-form.7.93.0.bak

## Update: UI actions verified (item 1)

- **HRMS added** (port 8099, `egov-hrms-2.0.0.jar`, built with the extra `pom-local.xml`; original `pom.xml` untouched). The Take Action modal needs `POST /egov-hrms/employees/_search`; without HRMS it got 502 and silently did nothing. HRMS needs `state.level.tenant.id=pg` (default `default` fails its startup user lookup) and the `hrms-employee-persister` config. It is now in `start-services.ps1` and `start-all.ps1`.
- **Gateway fix:** multipart uploads send the token in an `auth-token` header; the stand-in gateway now reads it (filestore uploads were 401 before).
- **Verified in the browser as ASSETADMIN:** new-asset form with 3 document uploads -> `PG-1013-2026-S-000011` created; Take Action VERIFY -> status VERIFIED; APPROVE -> status APPROVED; workflow rows INITIATE, VERIFY, APPROVE in `eg_wf_processinstance_v2`.
- **Upstream defect observed:** an update on an asset with no documents makes the persister insert an empty `eg_asset_document` row (`documentid` null, not-null violation) and the status change is lost (`PG-1013-2026-S-000010` stayed INITIATED). Not patched; assets created with documents work.

## Update: Reports (item 2)

- **Report service** is `core-services/report` (added to the sparse checkout; it was not extracted earlier). Built with `pom-local.xml` (same 2.9.0-DIGIT `services-common` swap as HRMS; original `pom.xml` untouched). Runs on 8093, context `/report`; gateway route `/report` added. In `start-services.ps1` / `start-all.ps1`.
- It reads the official `rainmaker-asset-reports.yml` (copied unmodified to `runtime/config/report/`) through a one-line locations file (`reportFileLocations.txt`) because the upstream default fetches a list from GitHub.
- **Verified:** all 9 asset reports return 200 via the gateway (Application, ULB-wise, Assignment, Disposal, Maintenance, Count, Land, Building, Plants&Machinery; the last three are empty because no such assets exist). Asset Count Report renders in the browser with live data (IT 7, SERVICE 2).
- **Caveat:** the sidebar "Reports" links point to `/employee/asset/<Report>` (the old `asset` module), but this UI build enables only `ASSETV2`, so those links land on Home. The reports open at `/employee/report/rainmaker-asset/<ReportName>`. Not changed (source untouched).

## Update: Inbox (item 3)

- Asset Inbox needs two more services than expected: **inbox** (`municipal-services/inbox`, port 8097, route `/inbox`) and **egov-searcher** (`core-services/egov-searcher`, port 8095), which runs the SQL in the official `configs/egov-searcher/inboxassetsearch.yaml` (copied unmodified to `runtime/config/searcher/`). Both built with `pom-local.xml` (2.9.0-DIGIT services-common); original poms untouched. Both are in `start-services.ps1` / `start-all.ps1`.
- Overrides in `runtime/config/inbox/inbox-local.properties`: inbox's default `asset-create` mapping points at port 8099 (HRMS here), so it is overridden to asset-services on 8098. Elasticsearch is not needed for this Inbox.
- **Upstream quirk:** at first start inbox creates its INTERNAL_MICROSERVICE_USER if missing, then reads the empty search result and fails; the first start always fails and the second works. Here I created the user once through egov-user, so it now starts normally.
- **Verified in the browser:** Asset Inbox lists assets with pending workflow state (S-000010, I-000003); approved S-000011 is not listed.

## Update: mdms-v2 (item 4)

- **mdms-v2 now runs** (`core-services/mdms-v2`, port 8288, context `/mdms-v2`; built with `pom-local.xml`, two small libraries fetched from Maven Central). It shares the `upyog_asset` database: its `eg_mdms_data` DDL is identical to the table already created for the calculator, and Flyway (`flyway_mdmsv2`) added the schema-definition, audit and theme tables. Writes go Kafka -> persister using the official `mdms-persister.yml` (copied to `runtime/config/persister/`). Gateway `/mdms-v2` now routes to 8288 (was the file-based service).
- **Reconstruction (disclosed):** upstream ships no schema definitions, so `runtime/seed/load-mdms-v2.py` generates permissive schemas (`x-unique` on the natural key) for every ASSET and ASSETV2 master of the working data copy and loads the records through the real v2 API. 48 masters, 750 records in total including the 46 earlier depreciation rows.
- **Verified:** `/mdms-v2/v1/_search` returns the same counts as the file-based service for 45 of 48 masters; the other 3 (`assetSubCategory`) differ by one row because the source file contains an exact duplicate row, dropped by the loader.
- **Not switched:** asset-services, workflow and the calculator still read MDMS from the file-based service (8094); I did not re-run the lifecycle against mdms-v2. The data is there if you want to repoint them (`egov.mdms.host` and `egov.mdms.search.endpoint=mdms-v2/v1/_search`).

## Update: asset-services and calculator now use mdms-v2

- `start-services.ps1`: `asset` and `calculator` read MDMS from `http://localhost:8288/mdms-v2/v1/_search` (the upstream default). Set `$env:ASSET_MDMS='v1'` before starting to fall back to the file-based service.
- Everything else stays on the file-based MDMS (8094) on purpose: workflow, idgen, accesscontrol, location, user, HRMS, enc, report, searcher, inbox need tenants, IdFormat, role-actions, boundaries and similar data that was not loaded into mdms-v2.
- **Verified:** after restarting both, `test-asset-flow.ps1` passes every step (create, search, VERIFY, APPROVE, assignment, maintenance, depreciation via calculator, disposal) except the known upstream asset-services depreciation-list defect. asset-services log shows 10 calls to mdms-v2 and 0 to the file-based service.
- The browser UI still fetches its dropdown masters from the file-based service through the gateway (`/egov-mdms-service`); this was not changed.

## Update: labels (item 5)

- **Official UPYOG translation text is not in the public repos** (only an upload template and code), so labels remain generated stand-ins, not official wording. What changed is coverage and accuracy:
  - the generator (`runtime/seed/gen_localization.py`) now scans the whole UI source (v1 missed shared components such as `VIEW_TIMELINE`, `AST_LIFE_OF_ASSET` etc.): 2,090 -> 7,663 keys, loaded for `rainmaker-common`, `rainmaker-pg`, `rainmaker-asset`;
  - dynamic keys are filled with the real names from the MDMS data: departments (`COMMON_MASTERS_DEPARTMENT_*`, e.g. DEPT_3 = Health & Sanitation), categories, source finance (AST_AMRUT = AMRUT Grants), document types, designations;
  - workflow keys come from the reconstructed workflow: `AST_STATUS_*`, `WF_asset-create_*`, `WF_*_APPLICATION`, `MODULE_ASSET-CREATE`; label strings found inside the MDMS files themselves (655) are included.
- **Reload procedure:** delete rows with `createdby=1` in those modules, load the generated SQL, delete the Redis keys `messages` and `computedMessages`, restart localization, clear `Digit.Locale*` in the browser. (A full Redis flush also deletes login sessions; avoid it.)
- **Verified in the browser** (details, inbox, new-asset form): no raw keys left. Placeholder wording remains in places, e.g. "Response Create Label", "Name Error Message", "Mycity Code Label"; replacing those needs the official text.

## Update: depreciation list via asset-services (item 6)

- **Cause (confirmed):** asset-calculator returns `DepreciationDetail.createdAt/updatedAt` as epoch milliseconds (`Long`); asset-services declares the same fields as `LocalDateTime`, and Jackson refuses a raw number for it ("raw timestamp ... not allowed for LocalDateTime"). It is a contract mismatch between two upstream modules; the calculator's own endpoint always worked.
- **Fix without touching UPYOG source:** a small local add-on, `runtime/plugins/asset-epoch-fix` (new files, not part of UPYOG). It is a Spring bean post-processor in package `org.egov.asset.localfix` (inside asset-services' existing component scan) that registers a `LocalDateTime` deserializer on the service's ObjectMapper and on the Jackson converters of its RestTemplate. A raw epoch-millisecond number is accepted; every other input goes to the standard deserializer. `start-services.ps1` launches only the `asset` entry through Spring Boot's `PropertiesLauncher` with `loader.path` pointing at the add-on jar.
- **Verified:** `test-asset-flow.ps1` now passes all 17 steps with 0 failures, including `depreciation list (via asset-services)`; the list returns the 3 depreciation periods. `createdAt` is shown in the service's configured time zone (UTC), which is the same instant as the IST time.
- To remove the add-on: delete `loaderPath=...` from the `asset` entry in `start-services.ps1`; the defect then returns.

## Update: remaining checks (item 7)

**1. Reconstructed workflow.** No official `asset-create` business-service definition exists in any of the three repos (searched the full remote trees). I compared `runtime/seed/asset-create-workflow.json` with everything the code and UI reference: states INITIATED/VERIFIED/REJECTED/APPROVED, actions VERIFY/REJECT/SUBMIT/APPROVE and the official role-actions for ASSET_INITIATOR/VERIFIER/APPROVER all match. The code also declares CANCEL/CANCELLED constants, but nothing uses them. Residual uncertainty: which role may perform which action, and any extra states, are my reconstruction, not upstream content.

**2. Calculator scheduler (`scheduler.cron`, default midnight).** Verified it fires and runs per tenant (pg.citya..citye) with no errors; to test I ran it with a once-a-minute cron (`$env:CALC_CRON='0 * * * * ?'` before `start-services.ps1`; now back to the default). **Upstream defect found:** the scheduled (non-legacy) path is internally inconsistent about the purchase-date unit. The anniversary filter reads it with `Instant.ofEpochMilli` (milliseconds), while the rate lookup multiplies it by 1000 (so expects seconds). asset-services stores it in seconds. With seconds the filter matches the wrong day (1970-based), with milliseconds the rate lookup finds no rate ("Index 0 out of bounds"). So the scheduler cannot depreciate a UI-created asset. The manual `_process` (legacy) path works and is what the test script uses. I temporarily changed the purchase date of test asset S-000011 for this and restored it (1748736000). Not patched.

**3. Old `asset` module.** This UI build enables only `ASSETV2` (`src/App.js`). The official role-actions send 11 of the 14 ASSET menu entries (all reports, My Assets, New Asset) to `/employee/asset/...`, which this build does not route: they land on Home. Same functionality is reachable through `assetv2` (home card, inbox) and the reports at `/employee/report/rainmaker-asset/<Name>`. Enabling the old module would mean editing `App.js` (not done).

**4. Citizen side.** Does not exist upstream: `asset` and `assetv2` `Module.js` both return `<CitizenApp />` but never define or import it. Nothing to run.

## Update: scheduler unit bug fixed (local patched copy)

- **Fix:** `runtime/plugins/asset-calculator-patched` is a working copy of the asset-calculator module (`pom.xml` + `src`, see its `PATCH-NOTE.txt`), not UPYOG source. One change in `ProcessDepreciationV2.java`: the two `Instant.ofEpochMilli(asset.getPurchaseDate())` calls in the scheduled (anniversary) path became `Instant.ofEpochSecond(...)`, because the purchase date is stored in seconds (the legacy path and the rate lookup already assume that). Its pom pins `tracer` to `2.9.0-20260120.122845-8` because the local Maven metadata otherwise resolves a snapshot that was never downloaded.
- `start-services.ps1` now starts the patched calculator jar; `$env:CALC_ORIGINAL=1` before starting uses the untouched original jar (bug returns). `$env:CALC_CRON` still overrides the schedule for testing.
- **Verified:** with the cron set to every minute and test asset S-000011's purchase date temporarily set to 18 Dec 2025, the run matched the anniversary (1 of 12 assets), found rate 15% SLM, and wrote the row (2025-12-18 to 2026-12-18, depreciation 18,000, book value 102,000). The asset's purchase date, book value (120,000) and depreciation rows were then restored; schedule is back to the default midnight. `test-asset-flow.ps1`: 17 PASS, 0 FAIL.
- Not changed: how the scheduler treats a purchase day that already passed this year (it only fires on the exact anniversary day; assets missed on that day are not caught up). That is upstream behaviour.

## Update: label wording improved

- **Curated wording:** `runtime/seed/labels-overrides.py` holds about 420 hand-written English labels, messages, tooltips and button texts for the login page, home cards, sidebar, new-asset form, details page, inbox/search, maintenance, assignment, disposal and result screens. It also has a spelling-repair table (e.g. Depriciation, Pedastrian, Recipt, Disposel) applied to every remaining generated label.
- `gen_localization.py` now applies the overrides first and the repairs second, and deletes its own earlier rows (`createdby=1`) before inserting, so re-running it replaces the wording. Load with `localization-generated.sql`, then delete the Redis keys `messages` and `computedMessages`, restart localization, and clear `Digit.Locale.*` from the browser's localStorage (the UI caches labels there).
- **Verified in the browser:** login page, home cards, new-asset form, application details, and the inbox read as plain English. The wording is mine, not official UPYOG text.
- **Not changed (upstream UI behaviour):** the details page's "Assignment" section shows the "no disposal data" text because the UI code uses that key; "Last Maintenance Date" appears twice because the form lists it twice; other modules' sidebar entries (Fire NOC, ULB Information, Universal Collection) keep their own names.

## Update: second label review (remaining screens)

Opened in the browser and read every label on: Assign, Repair and Maintenance, Dispose, Return, Edit Asset, My Asset Applications, Take Action menu (Approve / Reject), Asset Count Report, and the sidebar Asset Management menu. All read as plain English except one raw key on the maintenance form (`AST_IS_LIFE_OF__ASSET_AFFECTED`, plus its tooltip), now reworded and reloaded.
Also found: localization, hrms, inbox and calculator had stopped overnight; restarted them. The sidebar report links still go to `/employee/asset/...` (old module, not enabled), so they land on Home; use `/employee/report/rainmaker-asset/<ReportName>` instead.

## Update: sidebar report links fixed (data only)

The Asset menu links come from the access-control actions in our MDMS working copy (`runtime/mdms-data/pg/ACCESSCONTROL-ACTIONS-TEST/actions-test.json`, backup `.bak-before-link-fix`). I repointed 11 `navigationURL`s: the 9 reports now go to `/employee/report/rainmaker-asset/<Name>`, New Asset to `/employee/assetv2/assetservice/new-assets`, My Assets to `/employee/assetv2/assetservice/my-asset`. No UI source changed. mdms and accesscontrol were restarted; the browser's cached menu was cleared. Verified: clicking "Asset Disposal Report" in the sidebar opens the report. Remaining cosmetic: the report page title shows the raw report name (e.g. "AssetDisposalReport").

## Update: other modules' sidebar entries hidden (reversible)

Sidebar entries of modules with no backend here (Complaints, Property Tax, Dashboard, Building Plan Stakeholder, Fire NOC, Finance, etc.) opened "Something Went Wrong". In the MDMS working copy `runtime/mdms-data/pg/ACCESSCONTROL-ACTIONS-TEST/actions-test.json` I set `enabled:false` (and `_hiddenLocally:true`) on 358 menu-marker entries (`url` = url/card/digit-ui-card/quickAction) that are not Asset. API permissions and role mappings were not touched, so no authorization changes. Ids are in `hidden-menu-ids.txt`.
- **Restore:** copy `actions-test.json.bak-before-menu-hide` over `actions-test.json` (or filter on `_hiddenLocally`), restart mdms + accesscontrol, clear the browser's cached menu.
- **Verified:** sidebar now shows only Home and Asset Management (reports, inbox, new asset, my assets); lifecycle test 17 PASS / 0 FAIL.
- **Later "delete completely":** remove the entries listed in `hidden-menu-ids.txt` from the file.
- Home cards for Documents/Events/Public Messages come from the UI's engagement module and are not hidden (they have no backend here either).

## Update: menu hiding narrowed to Complaints only

On request, the earlier broad hide was reverted: `actions-test.json` was restored from `actions-test.json.bak-before-menu-hide` (which keeps the report-link fix) and only the 12 Complaints (PGR) menu entries were disabled (`enabled:false`, `_hiddenLocally:true`; ids in `hidden-menu-ids.txt`). Building Plan Stakeholder, Dashboard, Property Tax, Fire NOC, ULB Information and Universal Collection are visible again (they have no backend here, so they will error if opened). Restore Complaints by setting those entries back to `enabled:true`, or copy the backup over the file.

## Update: Digital Asset Registry pass (clean slate + role users)

- **Cleanup:** deleted all 16 earlier test assets and everything attached to them (documents, address, assignments, maintenance, disposal, depreciation, audit rows, 45 workflow rows). Only `ASSETADMIN` is a user I had created; the other `eg_user` rows (ap.public, ids 1-71, 156) come from the upstream seed database and were left alone. `INTERNAL_MICROSERVICE_USER` (needed by inbox) was kept.
- **New users** (`runtime/seed/local-users.md`): ASSETINITIATOR, ASSETVERIFIER, ASSETAPPROVER, ASSETALLOCATOR.
- **Scripts:** `test-registry-roles.ps1` (create assets per category as INITIATOR, VERIFY, APPROVE; switches `-Extra`, `-RoleCheck`, `-RejectFlow`, `-Resume`) and `test-registry-lifecycle.ps1` (depreciation, assign, return, dispose, search). All calls go through the gateway with RBAC on.
- **Data kept (14 approved assets):** Land x2, Building x3, Plants & Machinery, Service x3, IT x2, Vehicle, Other x3 (one disposed, one assigned then returned).
- **Role separation verified:** initiator cannot VERIFY ("INVALID ROLE"), verifier cannot APPROVE before VERIFY ("INVALID ACTION"), initiator cannot APPROVE, allocator is blocked by the gateway from search/workflow (403), approver cannot re-approve. Reject flow: VERIFIER REJECT -> INITIATOR edits (name, cost) + SUBMIT -> VERIFY -> APPROVE; the edit persisted.
- **Official role mapping found:** depreciation/disposal/maintenance are APPROVER-only; assign/return are ALLOCATOR-only; "My Assets" lists only assets created by the logged-in user. The UI shows "Something went wrong" (403) when a role clicks an action it lacks.
- **Depreciation:** works for categories that have a rate (IT 20%, Road/Service 6.66%, Water 10%, Public Facilities 15%). Land correctly produces no rows. It fails with DEPRECIATION_DATA_ERROR for categories whose rate is null in the official master (Office Buildings, Road Roller, LMV, Furnitures, Vehicles, Office Equipments): upstream data gap, not patched. Only 9 of 46 rate rows have a number.
- **UI category list:** the classification mapping the UI form uses contains only LAND, BUILDING, SERVICE and OTHER parents; IT, VEHICLE and PLANTS_MACHINERY exist in the master and the backend accepts them (created via API) but are not offered by that mapping. Not checked in the form itself.
- **Seen:** the details page's assignment table shows return/transfer dates the other way round to what was sent (UI column order).

## Update: assumed depreciation rates (LOCAL, clearly marked)

- **What:** `runtime/seed/assumed-depreciation-rates.py` (+ generated `assumed-depreciation-rates.sql`) fills the `ASSET.DepreciationRates` rows that had no rate and adds rows for categories missing from the rate master (OFFICE_BUILDINGS, ROAD_ROLLER, VEHICLES). 35 categories, SLM only. **These numbers are my assumptions, not UPYOG data**: buildings 5%, drains/electricity/irrigation/lakes/landfill/solid work/athletic fields 6.66%, plants & machinery / misc & other equipment / furniture 10%, office equipment and all vehicle classes 15%, IT accessories/servers/networking/storage devices 20%. Official numbers left untouched: IT 20, Public Facilities 15, Public Lighting 15, Water 10, Road 6.66, software 20.
- **Marking:** each filled/added row has `localAssumption: true` and a description "LOCAL ASSUMED RATE (SLM %) - not official UPYOG data" in the data (find them with `data->>'localAssumption'='true'`). In the UI the depreciation table's rate column header now reads "Rate % (some categories use LOCAL ASSUMED rates)". The UI cannot flag individual rows without a code change (the method field must stay exactly "SLM").
- **Also changed (affects official rows):** every row's `todate` was extended from 2025-12-31 to 2100-01-01. The official validity ended 2025-12-31, so any asset bought in 2026 or later found no rate at all.
- Applied to the mdms-v2 table (`eg_mdms_data`, read by the calculator) and to the working-copy JSON files (`asset-service-v2`, `asset-services-masters`; rewritten by script, no backup of the old formatting).
- **Verified:** depreciation now succeeds for all 14 assets (12 rows; the 2 Land assets correctly produce none). Example in the browser: Road Roller 2,750,000 -> depreciation 275,000 at 10%, book value 2,475,000.

## Update: Maintenance Scheduling & Tracking (first pass)

- **Script:** `runtime/test-maintenance.ps1` (through the gateway, RBAC on): uploads 3 docs, creates 5 maintenance records as APPROVER (IT laptop, road roller, staff car, office building, road stretch; mixed warranty/AMC/NA, preventive/corrective, monthly..yearly cycles), searches (APPROVER + INITIATOR), edits one record (cost 85000 -> 91000), checks the DB, and checks that INITIATOR cannot create (gateway AccessDenied). All PASS.
- **UI submit verified** (as ASSETAPPROVER, building B-000028 Community Hall): form fields, 3 uploads, submit -> record saved. The details page lists the record (date, vendor, warranty, cost, cycle). `AssetMaintenanceReport` (report service) returns all records.
- **Upstream defects found (source NOT changed):**
  1. **Creating maintenance marks the asset as DISPOSED_AND_SOLD.** `AssetMaintenanceService.createMaintenance` calls `updateAssetStatusAndUsage(asset, null, maintenance.getAssetMaintenanceStatus())`; with a null status it falls to the `else` branch (DISPOSED_AND_SOLD, status -1). The UI form never sends `assetMaintenanceStatus`, so every maintenance saved from the UI disposes the asset. Reproduced in the UI and by API. My test script sends `assetMaintenanceStatus=REPAIRED` (asset becomes REPAIRED / 1). The assets damaged by the first test runs and the UI test were repaired by SQL (IN_USE / 1).
  2. The UI's **Cost of Maintenance field is commented out** in `AssetMaintenance.js`, so UI records have no cost.
  3. Free-text fields reject commas/punctuation (pattern letters, digits, spaces).
  4. UI submit saved the record twice (effect runs twice under the Vite dev server's StrictMode; probably dev-only, not confirmed on a production build). The duplicate was deleted.
  5. Maintenance document column on the details page is empty.
- Labels added for the maintenance response page (`ES_MAINTENANCE_RESPONSE_MAINTENANCE_*`).
- Test records kept: 5 scripted + 1 UI (B-000028).

## Update: asset-services working-copy patch (maintenance no longer disposes the asset)

- **Patched copy:** `runtime/plugins/asset-services-patched/` (pom.xml + src, NOT part of UPYOG; see its `PATCH-NOTE.txt`). One change in `AssetMaintenanceService.createMaintenance`: `updateAssetStatusAndUsage` is called only when `assetMaintenanceStatus` is non-blank. If a status is sent (e.g. REPAIRED) behaviour is unchanged. pom also pins tracer `2.9.0-20260120.122845-8` (same as the calculator copy) so the offline build resolves.
- **Wiring:** `start-services.ps1` uses the patched jar for `asset`; `$env:ASSET_ORIGINAL=1` selects the original jar. Original source under `upyog-src` untouched.
- **Verified:** after restarting asset-services (by PID), a maintenance create with no status on B-000033 saved the record and the asset stayed IN_USE / 1 (before: DISPOSED_AND_SOLD / -1).
- Maintenance test record added for B-000033 ("Patch verification - no status sent").

## Update: maintenance gaps 2 and 3 (gap 1, the commented-out cost field, deliberately left as is)

- **Gap 2 (punctuation rejected):** fixed with a Vite plugin in the local wrapper `upyog-src/frontend/upyog-ui/web/vite.config.local.mjs` (backup `vite.config.local.mjs.bak-before-ui-patch`). It rewrites one regex, only when `modules/assetv2/src/pageComponents/AssetMaintenance.js` is loaded: `[a-zA-Z\s]` -> letters, digits, spaces and `. , ; : ' " ( ) - / & % # @ ! + _`. No upstream file is edited. Verified in the browser: text with commas, brackets, %, #, & no longer produces pattern errors (only required-field errors remained for unfilled fields). The Vite dev server was restarted. Still not shown: an error message next to a rejected field (the form only shows it after a field is "touched").
- **Gap 3 (maintenance document column "empty") had two causes, neither in the maintenance code:**
  1. My readings of "empty" were wrong for the icons: the column renders one PDF icon per file (3 links, text is blank by design).
  2. Clicking an icon failed: the UI calls `GET /filestore/v1/files/url` with no token, and my gateway stand-in answered 401. Fix: `/filestore/v1/files/url` added to the gateway's open-endpoint list (`runtime/gateway/gateway.js`), like `/filestore/v1/files/id` already was. **Assumption/deviation:** I believe the real DIGIT gateway leaves this open too, but I have not verified it; the endpoint only returns a time-limited MinIO link for a known file id.
  3. My test scripts uploaded files under tenant `pg.citya`, but the UI looks files up under state tenant `pg`, so they came back empty. The 19 `pg.citya` rows in `eg_filestoremap` were changed to `pg`, and `test-maintenance.ps1` / `test-registry-roles.ps1` now upload with `tenantId=pg` (as the UI does). This also fixes viewing the registry documents of the earlier test assets.
- Verified: clicking a maintenance document icon now opens a MinIO file link.
- Known remaining edge: a maintenance record with exactly ONE document renders blank (the column code only handles 2+ files). The form requires 3 files, so UI records are not affected.

## Update: Data Analytics & Reporting (first pass)

- **Inventory:** the module ships 9 reports in the report service (`rainmaker-asset-reports.yml`): Application, Application ULB-wise (menu: "Asset State Wise"), Assignment, Disposal, Maintenance, Count, Land, Building, Plants & Machinery. The menu "Dashboard" (DSS) has no backend here and is separate. `runtime/test-reports.ps1` runs every report through the gateway (RBAC on) and compares row counts with the DB.
- **Upstream bug found and fixed (local config copy only):** `AssetCountReport` failed with "bad SQL grammar" because its date filters used a column `created_time` that does not exist on `eg_asset_assetdetails` (it is `createdtime`). Fixed in `runtime/config/report/rainmaker-asset-reports.yml` (`AND a.createdtime`); backup `.bak-before-count-fix`. The upstream copy under `upyog-configs` is untouched.
- **Result:** all 9 reports return rows matching the database (14 applications, 7 maintenance, 12 depreciation, etc.) as ASSETAPPROVER, and render in the UI (checked Count, Application, Maintenance, Land, Disposal).
- **Access (official mapping, not changed):** every asset report action is mapped to `ASSET_APPROVER` only. `ASSET_REPORT_VIEWER` (given to ASSETALLOCATOR) has no report action mapped, so the allocator gets AccessDenied on all reports. Admin sees them because it holds ASSET_APPROVER.
- **Two reports ADDED locally (not part of UPYOG):** `AssetDepreciationReport` (per asset depreciation periods, rate, method, value, book value) and `AssetValuationReport` (approved assets by department: count, original cost, current book value, value written down). Added to the local report config (backup `.bak-before-new-reports`), to the access-control working copy (action ids 9101-9106, flagged `_localAddition`; backups `.bak-before-new-reports`) and mapped to `ASSET_APPROVER`. They show in Asset Management > Reports. Depreciation rates in them include my local assumed rates (see the assumed-rates update).
- **Cosmetic, not fixed:** report page titles show the raw report name (e.g. "AssetCountReport").

## Update: old Dashboard removed from the sidebar, Asset Dashboard added

- **Hidden (not deleted):** 32 DSS / National Dashboard menu entries (SURE Dashboard, Property Tax, Tradelicense, PGR, Overview, Water Sewerage, W&S, OBPS, Firenoc, mCollect, Birth and Death, all NatDashboard.*, the dashboard home cards) set `enabled:false` with `_hiddenLocally` / `_hiddenReason` in `actions-test.json`; permissions untouched. Reason: the DSS pages need the `dashboard-analytics` service + Elasticsearch, which are not part of this setup, and none of them is about assets. Backups: `*.bak-before-dashboard-swap` (menu + role actions).
- **New Asset Dashboard (local addition, not UPYOG):** menu `Dashboard > Asset Dashboard` (action id 9107, flagged `_localAddition`, mapped to ASSET_APPROVER like the reports it reads). Page: `modules/assetv2/src/pages/employee/LocalAssetDashboard.js` (new additive file). Route `/employee/assetv2/assetservice/dashboard` is injected by a second plugin in `vite.config.local.mjs` (backup `.bak-before-dashboard`); no upstream file edited. It reads 7 asset reports through the gateway (so the RBAC applies) and shows: total assets, original cost, book value, value written down, maintenance count/cost, assignments, disposals, depreciation total; bars for assets and cost by parent category, cost by department, depreciation by category, applications by status, maintenance cost by type; recent maintenance table. Labels `AST_DASH_*` added.
- **Verified in the browser** as ASSETAPPROVER: sidebar Dashboard now has only "Asset Dashboard"; figures match the reports (14 assets, 7,51,58,500 cost, 12 depreciation entries, 7 maintenance records).
- **Limits:** approver/admin only (report access); figures are for the current data, no date filter; "applications by status" is the workflow status (all APPROVED in test data), not in-use/disposed usage.

## Update: Real-Time Monitoring (Asset Monitor)

- **Scope decision:** the module has no sensors/IoT/location feed, so "real time" here = a live board of data the system already holds, refreshed by polling every 10 seconds. It shows, for every approved asset: usage status (In Use / Repaired / Disposed), who holds it (current assignment), last and next maintenance date, cycle, warranty, a computed maintenance state (Overdue = next date passed, Due Soon = within 30 days, Scheduled, No Schedule, Disposed), book value. Filter chips with counts, Pause/Resume/Refresh, last-updated time, and a "changes seen since you opened the page" feed (client-side diff of consecutive polls, rows flash on change).
- **Backend:** new report `AssetMonitorReport` (LOCAL ADDITION) in the local report config (backup `.bak-before-monitor`), reading `eg_asset_assetdetails` with the latest assignment and latest maintenance per asset. Menu `Dashboard > Asset Monitor` (action ids 9108-9110, flagged `_localAddition`, ASSET_APPROVER, backups `.bak-before-monitor`).
- **UI:** new additive file `modules/assetv2/src/pages/employee/LocalAssetMonitor.js`; route `/employee/assetv2/assetservice/monitor` injected by the same Vite plugin as the dashboard (backup `vite.config.local.mjs.bak-before-monitor`). Labels `AST_MON_*`.
- **Verified:** with the page open as ASSETAPPROVER, a maintenance record created through the API on I-000027 appeared in the feed within ~10 s (usage IN_USE -> REPAIRED, state NO_SCHEDULE -> DUE_SOON, next date set). Test record kept ("Live monitor demo").
- **Limits:** polling not push; approver/admin only (report access); no physical location/GPS or usage telemetry exists in the module; "Repaired" stays on an asset after maintenance (nothing in the module sets it back to In Use). Assignment changes were not exercised in the live test (the report reads them; the earlier assign/return test is verified separately).
- **Ops note:** several JVMs (mdms, accesscontrol, localization, hrms, report, inbox, asset, calculator), the gateway and the UI had stopped overnight; restarted all by script. Browser sessions had to be logged in again.

## Update: UI polish pass (login, language, home, sidebar, logout, monitor)

- **Logout dialog:** wording fixed ("Are you sure you want to log out?" / Cancel / Yes, Log Out).
- **Login:** city names are now real (New Delhi, Kolkata, Chennai, Mumbai, Bengaluru; others were already named) in `tenants.json` (backup `.bak-before-names`); heading no longer clipped (injected CSS, Vite plugin `local-login-layout-css`); the heading, Continue, Forgot Password and OR were stuck in English after switching language (parent component does not re-render) - fixed by plugin `local-login-labels`. Note: the list still contains a "State" entry (the state-level tenant), which cannot log in.
- **Language:** a real Hindi (hi_IN) label set now exists (`runtime/seed/labels-hindi.py`, ~370 hand-written entries: login, sidebar, home, asset forms, dashboard, monitor, logout). Keys not translated fall back to the English wording, so no raw keys show. Master data names (categories, departments, report column names, some placeholders such as "Select") are still English. Punjabi hidden from the top-bar switcher (no Punjabi labels exist). My Hindi wording is my own, not official UPYOG text - worth a review by a Hindi speaker.
- **Home:** only the Asset Management card (plugin `local-home-asset-card-only`; also removed the fake "shift 09:30-17:30" text and the wrong "4 of 1 services" counter).
- **Sidebar (all users):** only Home, Asset Management, Dashboard, Edit Profile. Disabled in `actions-test.json` (backup `.bak-before-sidebar-trim`): Property Tax, FIRE-NOC, Universal Collection/Receipts, ULB Information, Building Plan Stakeholder (26 menu entries flagged `_hiddenLocally`). Complaints was hidden earlier.
- **Asset Monitor:** Pause/Resume removed; the board always runs live. Status badges are translated.
- Vite wrapper backup: `vite.config.local.mjs.bak-before-polish`. gen_localization.py now also emits hi_IN.

## Update: Add Asset form fixes (2026-12-21)

- **Locality:** the dropdown showed raw keys because no labels existed for the 1,112 boundary entries; `gen_localization.py` now generates `PG_CITYA_<hierarchy>_<code>` labels from `mdms-data/pg/citya/egov-location/boundary-data.json`. NOTE: this boundary data is the stock sample set (Punjab/Jalandhar localities such as "Preet Nagar"), not New Delhi localities - the names are readable now but the list is still sample data.
- **City:** was disabled and showed the code; now shows the name (New Delhi). It stays read-only on purpose: an asset is created in the logged-in user's city.
- **Asset ID:** reserved from idgen (`asset.applicationNo`) when the form opens (create flow only), shown read-only as soon as a parent category is picked (the letter in the middle is the category's first letter, exactly as the backend does it). Backend (patched asset-services copy, `EnrichmentService.setIdgenIds`) uses `additionalDetails.reservedAssetNo` if it has the idgen shape and is not already used, otherwise generates a new one. Abandoned forms skip a number. Vite proxy `/egov-idgen` added. Test: `runtime/test-asset-id-reservation.ps1` (PASS: saved number equals the one shown; a reused id is not duplicated; 2 test laptops created, kept).
- **Physical characteristics (Service):** road type, footpaths, bus stops, metro stations, cycle track, total/drainage length were attached to the whole Service parent category (upstream behaviour). They now show only for the categories they apply to (road fields: Road Infrastructure; total length also drains/water/irrigation; drainage length also drains). Street lights / public lighting show only the maintenance dates. Duplicate "Last Maintenance Date" field removed.
- **Help text:** the (i) tooltips had no real text; wrote guidance for ~55 fields (purchase cost, acquisition cost, book value = purchase + acquisition, etc.), English + Hindi for the main ones. The form still has MDMS-driven fields I have not individually checked.
- Vite plugin `local-asset-form-patch` (backup `vite.config.local.mjs.bak-before-polish` predates it).

## Update: Vasai + home page consolidation (2026-12-21)

- **City is now Vasai everywhere.** Tenant code stays `pg.citya` (renaming the code would break every user, role, asset and workflow row); its display name is "Vasai" (tenants.json, English + Hindi label, header, form City field, addresses of the 16 existing assets updated). The login page lists only Vasai (Vite plugin `local-login-city-filter`). All five users (ASSETADMIN, INITIATOR, VERIFIER, APPROVER, ALLOCATOR) log in unchanged.
- **Localities:** the sample Punjab boundary data was replaced with Vasai-Virar localities (5 zones, 8 wards, 40 localities, pincodes 401201-401305) in `mdms-data/pg/citya/egov-location/boundary-data.json` (backup `.bak-before-vasai`). NOTE: these names/pincodes are my approximation of Vasai-Virar areas, not an official ward list - replace the file with the corporation's real list when you have it. Old assets keep the locality text they were saved with.
- **Home page:** one Asset Management block (`assetv2/src/components/LocalAssetHome.js`) with a "+ Add Asset" button (opens the Add Asset form), in-inbox count, Inbox and My Asset Applications buttons, then the Asset Dashboard and the Asset Monitor below it. The dashboard/monitor parts show only for users holding ASSET_APPROVER (the admin and the approver). The sidebar "Dashboard" group is removed (menu entries 9107/9108 hidden, backup `actions-test.json.bak-before-home-dashboard`). The old routes `/assetservice/dashboard` and `/monitor` still exist but are no longer linked.
- Test: `test-asset-id-reservation.ps1` PASS. Browser label cache version bumped to 7.

## Add Asset form redesign (8 steps)

**What:** The stock `AssetAllDetails.js` is replaced (via Vite plugin `local-asset-form-v2`; upstream file untouched) by `assetv2/src/components/LocalAddAssetForm.js`: Basic Information, Location, Acquisition, Financial, Physical Characteristics (dynamic per category from MDMS `AssetParentCategoryFields`), Maintenance, Documents, Review and Submit. `*` = mandatory, `(Optional)` otherwise; per-field validation; conditional fields by category / acquisition mode; Edit buttons on review; browser-local Save Draft.
**Wiring:** plugin `local-asset-create-final-submit` adds `handleFinalSubmit` to `Create/index.js` (same `Assetdata()` -> `useAssetCreateAPI` -> workflow INITIATE path, so approval flow is unchanged) and makes `Assetdata` send `originalBookValue` from the form (falls back to bookValue).
**MDMS:** added Document types OWNER.WORKORDER and OWNER.OWNERSHIPDOC (both optional) in `asset-services-masters` and `asset-service-v2` `Documents.json` (backups `.bak-before-addform-v2`). mdms restart required.
**Labels:** ~156 keys (`AST_F_*`, document labels) English + Hindi, `localLabelsVersion` = 8. Generator: `runtime/seed/mk-addasset-labels.py`.
**Verified (browser, ASSETADMIN, desktop + mobile width):** all 8 steps render, mandatory/format/date-order validation, ward -> locality -> pincode, category-dependent fields (Building), invoice upload, review, submit. Saved asset applicationno == ID shown; purchasecost/acquisitioncost/originalbookvalue/bookvalue correct; workflow INITIATE/INITIATED; Application Details page opens with the new asset.
**Not verified:** other categories' physical fields (Land, IT, Vehicle, Service, P&M, Other), DONATED/GIFTED paths, draft restore, ASSETINITIATOR login on the new form, multi-file upload, Edit-asset page with new assets, Hindi rendering.
**Backend gaps (stored only in `additionalDetails`, not searchable/reportable):** ward, vendor name, current condition, maintenance frequency/remarks, last/next maintenance. No draft state exists in workflow `asset-create`, so Save Draft is local to the browser. First-class support needs new Asset model fields, persister columns + migration, and report updates.
**Upstream latent bug:** MDMS fields with no `group` (IT brand/manufacturer, Vehicle registration/engine/chassis/parking, Service protection length) were never rendered by the stock form; now shown.
**Hidden/dropped:** Book/Page reference (sent ""), estimate construction date, cost of construction, sub-sub category (all redundant/unused).

### Add Asset form: follow-up verification (same day)
Verified in browser: step-5 fields render correctly for Land, Plants & Machinery, Service, IT, Vehicle, Other (Other has none); Donated mode makes cost optional and stores 0; Save Draft -> reload -> Restore returns to the saved step; ASSETINITIATOR can open and submit (Vehicle/Donated, no documents) -> INITIATED, `registrationNumber` (previously never rendered) and `ward` saved in additionalDetails. Fixed: raw label "isitFenced" now "Is the land fenced?" and unlabeled MDMS fields get a camelCase->words fallback. Note: asset IDs are reserved when the form opens, so unsubmitted forms leave gaps in the sequence (e.g. 52-53).
Still untested: Hindi rendering of the form, multi-file upload in one slot, Edit-asset page with new assets.

## Admin console, allocator home, labels and navigation polish (2026-12-21)

**Local additions (not upstream UPYOG):**
- `runtime/gateway/local-admin.js` (loaded by the gateway stand-in): `/local-admin/users/_search|_create|_update|_reset-password`, `/local-admin/roles/_search|_create`. Callers need `ASSET_ADMINISTRATOR` or `SUPERUSER`.
- UI: `assetv2/.../LocalAdminConsole.js` at `.../assetservice/admin-console` (button "Users and Roles" on the admin home and in the Asset Management sidebar menu). English only.
- Temporary passwords: generated (8-15 chars, one of `@#%`) or typed by the admin. An admin reset is written straight into `eg_user` as a bcrypt hash because egov-user has no admin set-password API. There is no forced change at first login; the user changes it from Edit Profile / Change password.
- Self-service password change: stock `/user/password/_update` returns 200 but does not save (it looks the user up by a decrypted username). The gateway handles that call itself (`changeOwnPassword`).
- Disabled users: egov-user ignores `active` at login. The gateway now (a) refuses `/user/oauth/token` for `active=false` accounts, (b) rejects tokens of disabled users (token cache 8 s), (c) disabling or re-roling another user deletes that user's tokens from Redis (only theirs).
- New roles: code must start `ASSET_`; permissions are copied from an existing asset role (not the administrator). Writes `roles.json`, `roleactions.json`, `local-custom-roles.json` (timestamped `.bak-` copies) and restarts mdms + accesscontrol (about 2 minutes).
- Any `ASSET_*` role now counts as asset access in the UI (`local-asset-access-roles` plugin).

**Fixes:** Allocator now has My Assets, asset search, inbox and workflow actions (roleactions) plus the report links; Admin "Asset Applications" loads all applications on open (from 2000-01-01); workflow toast / response labels (`ES_asset-create_*_UPDATE_SUCCESS`, `ES_ASSET_RESPONSE_EDIT_*`) added in English and Hindi; Back / Home are pill buttons; stepper columns share one height so the underlines line up. UI dev server now starts with a 3 GB Node heap (it ran out of memory at 2 GB).

**Test records left in the local DB:** users ASSETTESTA, ASSETTESTB, MEERAP (all disabled), custom role `ASSET_FIELD_OFFICER`, assets `PG-1013-2026-B-000051` and `PG-1013-2026-V-000054`.

## Allocator role removed; all-applications list; inbox (2026-12-21)
- **ASSET_ALLOCATOR removed:** deleted from `roles.json` and `roleactions.json` (backups kept), from user-role rows in the DB, from the admin console's role list and from the label generator. User ASSETALLOCATOR is disabled (kept only so old audit rows still resolve). mdms and accesscontrol restarted.
- **Hidden in the UI (plugin `local-asset-no-allocator`):** the "Assignment" and "Allocation details" sections on the application page, Assign / Return in the Take Action menu, the dashboard "Assignments" tile and the monitor "Assigned" filter. The asset-services assignment endpoints still exist in the backend; they are simply not reachable from any screen or role.
- **Actions column:** now says Pending verification / Pending approval / Approved / Rejected by the application's stage (the old text said "Pending approval" for everything not yet approved). Approved rows also keep the Take Action menu (certificate, depreciation, maintenance, dispose).
- **Admin "My Asset Applications" shows everything:** the stock search returns only the caller's own applications when no filter is given. Local patch in `runtime/plugins/asset-services-patched` (AssetService.search): an ASSET_ADMINISTRATOR / SUPERUSER gets all. Results are ranked by the serial number at the end of the application number, ascending (AssetQueryBuilder). Jar rebuilt. Non-admins still see only their own.
- **Inbox:** the stock inbox only lists items waiting for the caller. `runtime/gateway/local-inbox.js` (called from the gateway) adds APPROVED applications and sorts initiated / verified / approved newest first (approved ones are ordered by application date because the asset record has no approval time).
- **Known, not new:** `PG-1013-2026-B-000033` (an old test record saved with a different additional-details format) shows "Something Went Wrong" on its details page.

## Status mismatch fix and Take Action menu (2026-12-21)
- **Cause of "Approved on the page, Pending verification in the list" (PG-1013-2026-S-000057):** assets saved without any document come back from search with one placeholder document made of nulls. When the approver's update sent that back, the persister's insert into `eg_asset_document` failed (documentid NOT NULL) and rolled back the whole asset update, including the new status, while the workflow had already moved on. The page reads the workflow state, the list reads the asset table.
- **Fix:** the gateway drops empty placeholder documents from asset `_create` / `_update` requests (`gateway.js`). Verified end to end: a document-less asset (PG-1013-2026-I-000038) was verified and approved through the gateway and the asset table followed each step.
- **Repair:** S-000057 set to APPROVED (usage IN_USE, approval date 0, as the other approved assets). A full comparison of every asset against its latest workflow state found no other mismatch. Book value for S-000057 was left as entered (the other approved assets show a recalculated value, which a normal approval step would have produced).
- **Take Action menu:** now a floating panel next to the button that opens upward near the bottom of the window and closes on scroll.
- Test side effect: PG-1013-2026-I-000038 is now APPROVED.

## Department text and wide table (2026-12-21, later)
- **Department showing as a long code (PG-1013-2026-S-000063):** the stock Edit page pre-fills the department as `COMMON_MASTERS_DEPARTMENT_<code>` and saves that text if the user leaves the field untouched, so the stored department became `COMMON_MASTERS_DEPARTMENT_DEPT_1`; the list then looked up a label for a doubled key and printed the raw text, which also made the table too wide. Fix: the gateway strips that prefix from `Asset.department` on asset create/update; the one affected row was corrected to `DEPT_1`. All 22 assets now hold plain `DEPT_n` codes.
- **Table wider than the page:** result tables now scroll sideways inside their box (`local-wide-table-scroll` CSS), so the Actions column is always reachable.

- **Users and Roles** is now its own sidebar entry (action 9120 path `UsersAndRoles`, no longer under Asset Management).
