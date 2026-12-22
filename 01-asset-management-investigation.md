# UPYOG Asset Management — Phase 1 Investigation

Investigated: 2026-12-17, against `upyog/UPYOG` `master` @ `539cc52` (2026-12-16), plus the two sibling repos
`upyog/upyog-configs` and `upyog/upyog-mdms-data`.
Method: blobless/shallow probe clone of the tree (no full download), raw file reads of the relevant files, grep over the
real source. Nothing was installed, started, or modified on your machine. Probe files live only in the Claude scratchpad.

Legend: **[V]** verified in source · **[R]** recommendation · **[?]** not verified (stated explicitly)

---

## 0. Headline findings

1. **Asset Management is NOT only in the UPYOG repo.** Three repos are involved:
   | Repo | What Asset needs from it |
   |---|---|
   | `upyog/UPYOG` | Backend (2 services), frontend, shared Java libs, core services |
   | `upyog/upyog-configs` | **Persister YAMLs** for asset (`configs/egov-persister/asset-*.yml`) — without these nothing is ever written to the DB |
   | `upyog/upyog-mdms-data` | **MDMS masters** (`ASSET` and `ASSETV2` modules), role/action data |
2. **There are two backend services, not one.** `asset-services` (assets, assignment, disposal, maintenance) and
   `asset-calculator` (depreciation). Both are Spring Boot 3.2.2 / Java 17. [V]
3. **Writes are asynchronous through Kafka → egov-persister.** asset-services only *reads* the DB directly; every
   create/update is pushed to a Kafka topic and the persister performs the INSERT/UPDATE. Without persister + Kafka you
   can start the app and search, but nothing can be saved. [V]
4. **Workflow is only wired into asset create/update.** Disposal, maintenance and assignment do **not** call the workflow
   service (the README's "disposal approval workflows" is not implemented in asset-services). [V]
5. **The workflow definition (`asset-create`) is not in any of the three public repos** (grep of all content). It has to be
   found elsewhere or authored. This is the biggest open risk. [V that it's absent; ? where it lives]
6. **Your machine: default `java` is JDK 25** (`JAVA_HOME` = jdk-25.0.2). JDK 17 *is* installed
   (`C:\Program Files\Eclipse Adoptium\jdk-17.0.21.10002-hotspot`). The build must use 17 — Lombok 1.18.32 + Spring Boot
   3.2.2 will not compile reliably on 25. **Maven is not installed** and the repo has no Maven Wrapper.
7. **Your Pet Registration stack is running right now** (21 containers). It holds ports 5432, 8080, 8081, 8094, 9000,
   9092, 8087, 8280, 8284, 9100 and 3000, and Windows reports only ~1.9 GB free RAM. Asset needs its own ports (below) and
   realistically needs the Pet stack stopped (not deleted) while Asset runs.

---

## Deliverable 1 — Repository structure (verified paths)

### Backend
```
municipal-services/asset-services/          (port 8098, context /asset-services)   86 Java files
  pom.xml                                   Spring Boot 3.2.2, Java 17, v2.0.0
  src/main/resources/application.properties
  src/main/resources/asset-services-contract.yml        (OpenAPI contract)
  src/main/resources/Postman_collection/Asset-Service.postman_collection.json
  src/main/resources/db/migration/main/*.sql            11 Flyway scripts (path in README: confirmed)
  src/main/resources/db/{Dockerfile,migrate.sh}         standalone migration image
  README.md  LOCALSETUP.md  CHANGELOG.md
  src/main/java/org/egov/asset/
    web/controllers/   AssetControllerV1, AssetDisposalController, AssetMaintenanceController
    service/           AssetService, AssetDisposeService, AssetMaintenanceService, EnrichmentService,
                       WorkflowService, AssetCalculationClient
    repository/        AssetRepository, AssetDisposeRepository, AssetMaintenanceRepository, IdGenRepository,
                       ServiceRequestRepository (+ querybuilder/, rowmapper/)  -> plain JdbcTemplate
    kafka/             Producer (used), Consumer (empty stub)
    util/              MdmsUtil, MDMSValidator, AssetValidator, AssetUtil, IdgenUtil, ...
    web/models/        Asset, AssetAssignment, Address, Document, Workflow, disposal/, maintenance/, calcontract/, workflow/

municipal-services/asset-calculator/        (port 8077, context /asset-calculator)  depreciation
  pom.xml  application.properties  db/migration/main/db/*.sql (2 scripts)
  src/main/java/org/egov/asset/calculator/
    web/controllers/CalculatorController      /v1/depreciation/_calculate , /v1/depreciation/{assetId}/details
    config/DepreciationScheduler              @Scheduled cron "0 0 0 * * ?" (midnight, all configured tenants)
    services/ProcessDepreciation(V2), CalculationService, MDMSService
    repository/        JPA repos (Spring Data) + MdmsDataRepository (native SQL on eg_mdms_data)
```

### Shared Java libraries (consumed as Maven artifacts)
Both poms depend on `org.egov.services:tracer:2.9.0-SNAPSHOT`, `org.egov.services:digit-models:1.0.0-SNAPSHOT`
(asset-services only) and `org.egov:mdms-client:2.9.0-SNAPSHOT`, resolved from
`https://upyog-nexus.niua.org/nexus/...`. Nexus answered HTTP 200 and lists those versions [V]; actual jar download is
[?] until Maven runs. Sources exist in-repo as a fallback:
```
core-services/libraries/tracer/        core-services/libraries/digit-models/        core-services/libraries/mdms-client/
```
There is **no parent POM** in the UPYOG repo for these services — `spring-boot-starter-parent:3.2.2` is the parent, so
the backends build independently. [V]

### Frontend — two candidates
| | `frontend/upyog-ui` **[R: use this]** | `frontend/micro-ui` |
|---|---|---|
| Stack | React 19.2, Vite 6, React Router 6, Node ≥ 22, yarn workspaces | React 17, webpack/brunch, Node ≥ 14 |
| Asset modules | `modules/asset` (69 files) **and** `modules/assetv2` (72 files) | `modules/asset` (69 files) only, workspace list doesn't even include it |
| Registered in app | `web/src/App.js` imports `ASSETModule` and `ASSETV2Module`; `ASSETV2` in `enabledModules` | consumes published npm `@upyog/upyog-ui-module-asset@3.0.0` |
| Size | 2,876 files total | 2,475 files total |

Asset-specific frontend files in `frontend/upyog-ui/web/micro-ui-internals/packages/`:
```
modules/asset/            ASSET module (Module.js, pages/employee/*, pageComponents/*, config/Create/*, components/inbox/*)
modules/assetv2/          ASSETV2 = same module + pageComponents/AssetAllDetails.js (single-page "all details" form)
libraries/src/hooks/asset/            15 hooks (useAssetCreateAPI, useMaintenanceAPI, useReturnAPI, ...)
libraries/src/services/elements/ASSET.js              API client
libraries/src/services/atoms/urls.js                  the `asset:` URL table (lines ~229-244)
libraries/src/services/molecules/ASSET/{Search,ApplicationUpdateActionsASSET}.js
modules/core, modules/common, modules/templates/ApplicationDetails   shared shell, login, application-details template
react-components/ css/                                shared UI kit + styles
web/src/{App.js,ComponentRegistry.js,index.js}  web/vite.config.js  web/setupProxy.js  web/public/globalConfigs.js
```
**Which screens exist** (routes in `modules/asset/src/pages/employee/index.js`) [V]: inbox, new asset (create), edit,
application details, assign, return, maintenance (+edit), dispose, my-assets/search, report, process-depreciation
response, plus `EnhancedReport` pages (`rainmaker-asset` reports). Roles used by the UI: `ASSET_INITIATOR`,
`ASSET_VERIFIER`, `ASSET_APPROVER` (more exist in MDMS: `ASSET_ADMINISTRATOR`, `ASSET_ALLOCATOR`, `ASSET_REPORT_VIEWER`,
`ASSET_DASHBOARD_VIEWER`).

### Configuration repos
```
upyog-configs/configs/egov-persister/asset-persister.yml      topics: save/update-asset-assetdetails, update-assetstatus-insystem, assignment
upyog-configs/configs/egov-persister/asset-disposal.yml       save/update-asset-disposal
upyog-configs/configs/egov-persister/asset-maintenance.yml    save/update-asset-maintenance
upyog-configs/configs/egov-persister/asset-calculator.yml     save/update-depreciation
upyog-configs/configs/pdf-service/{data,format}-config/asset-report.json, configs/reports/config/rainmaker-asset-reports.yml  (reports; optional)
upyog-mdms-data/data/pg/asset-services-masters/*.json         module "ASSET"   (backend validates against this)
upyog-mdms-data/data/pg/asset-service-v2/*.json               module "ASSETV2" (assetv2 UI reads this)
upyog-mdms-data/data/default/ASSET/*.json                     older/default masters
upyog-mdms-data/data/pg/ACCESSCONTROL-{ROLES,ROLEACTIONS,ACTIONS-TEST}/   asset roles + /asset-services/* action URLs
```

---

## Deliverable 2 — Architecture (as implemented)

```
 Browser ── upyog-ui (Vite :3000) ── proxy ──► Gateway (zuul)  ──► asset-services :8098/asset-services
                                                   │  (auth token → egov-user, role→action → egov-accesscontrol)
                                                   │
   asset-services ──sync REST──► egov-mdms (mdms-v2)      validate ASSET masters (AssetClassification/ParentCategory/Category/SubCategory)
                  ──sync REST──► egov-idgen               applicationNo  PG-[CITY.CODE]-[cy:yyyy]-A-[SEQ_EG_ASSET_ID]
                  ──sync REST──► egov-workflow-v2         /egov-wf/process/_transition   (asset create/update only)
                  ──sync REST──► asset-calculator :8077   depreciation calculate / list
                  ──JDBC (read)─► PostgreSQL              search queries run directly
                  ──Kafka (write)► topics ─► egov-persister ─► PostgreSQL     (INSERT/UPDATE per asset-*.yml)

   asset-calculator ─JPA/JDBC─► PostgreSQL  (reads eg_asset_assetdetails; reads eg_mdms_data WHERE schemacode='ASSET.DepreciationRates')
                    ─Kafka────► save-depreciation / update-depreciation ─► egov-persister ─► eg_asset_depreciation_details
                    ─cron────► nightly at 00:00 for tenants in depreciation.process.tenant.ids (default placeholders pg.citya…pg.citye)
   Frontend also uses (not the asset backend): filestore (document upload), localization, inbox, hrms (assignees), location/boundary, pdf-service.
```

**Backend calls out to (verified by `@Value`/usage grep):** MDMS, IDGen, Workflow, Asset-Calculator, Kafka, Postgres.
**Backend does *not* call:** user, HRMS, localization, filestore, url-shortener, Redis, Elasticsearch. The `egov.user.*`,
`egov.hrms.*`, `egov.localization.*`, `egov.url.shortner.*` properties exist, but `UserUtil` and `UrlShortenerUtil` are
dead code (no references). Filestore IDs are just strings stored in `eg_asset_document`. Redis/Elasticsearch are not in
either pom → don't install them for Asset itself. (Redis may still be required by *core services* such as gateway/user — [?] per service.)

### Actual API surface [V — from `@RequestMapping`]
Context path `/asset-services`:
| Method/Path | Notes |
|---|---|
| POST `/v1/assets/_create` `_update` `_search` | create/update call MDMS + (create) IDGen + Workflow, then Kafka |
| POST `/v1/assets/assignment/_create` `_update` `_search` | no workflow; Kafka → persister |
| POST `/v1/disposal/_create` `_update` `_search` | no workflow; on `disposalDate` it also updates the asset's status/usage via topic `update-assetstatus-insystem` |
| POST `/maintenance/v1/_create` `_update` `_search` | no workflow; updates asset status |
| POST `/v1/assets/depreciation/_process`, `/v1/assets/depreciation/list` | proxied to asset-calculator |
| Swagger | `/asset-services/swagger-ui.html`, `/v3/api-docs` |

Context `/asset-calculator`: POST `/v1/depreciation/_calculate`, GET `/v1/depreciation/{assetId}/details`.

**README discrepancies:** the "older" `/asset-services/api/v1/_create|_update|_search` and `/asset-assignment/api/v1/...`
endpoints do **not exist** in the code (only 3 controllers). Table names: README says `eg_asset_maintenance_details`;
real table is `eg_asset_maintenance`. Real tables: `eg_asset_assetdetails, eg_asset_document, eg_asset_addressDetails,
eg_asset_auditdetails, eg_asset_assignmentdetails, eg_asset_assignment_history, eg_asset_disposal_details,
eg_asset_disposal_documents, eg_asset_maintenance, eg_asset_maintenance_documents` + sequence `SEQ_EG_ASSET_ID`;
calculator adds `eg_asset_depreciation_details`. The frontend `urls.js` matches the real controllers.

### Lifecycle as implemented
| Step | Implemented? | How |
|---|---|---|
| Register | Yes | `_create`: reject state-level tenant (needs `pg.city`), MDMS validate, IDGen applicationNo, workflow `_transition`, Kafka save |
| Verify/approve | Yes, **externally defined** | status comes from the workflow response; business service name used by UI is `asset-create`; roles INITIATOR/VERIFIER/APPROVER. Definition not found in repos |
| Search/view | Yes | `_search` requires tenantId; with no other filter returns only assets created by the caller |
| Assign / return | Yes | assignment create/update, history table; no workflow |
| Maintenance | Yes | create/update/search, updates asset status (e.g. REPAIRED); no workflow |
| Disposal | Yes, **no approval workflow** | create/update/search; sets asset DISPOSED. README claim of approval workflow is not backed by code |
| Depreciation | Yes | manual via `_process` + nightly scheduler; rates from MDMS `ASSET.DepreciationRates` read **directly from the `eg_mdms_data` table** (so mdms-v2 must share the same DB, or the table must be seeded by hand) |

---

## Deliverable 3 — Dependency map

| # | Dependency | Purpose for Asset | Class | Local install? | Docker? | Remote OK? | Mockable? | If missing |
|---|---|---|---|---|---|---|---|---|
| 1 | **PostgreSQL** | Asset tables, Flyway, calculator JPA, mdms table | 1 Required to start | via Docker | Yes (`postgres:15`) | No (own data) | No | App won't start |
| 2 | **Kafka** (+Zookeeper) | Write path to persister | 1/2 (start tolerates it [?]; **writes need it**) | via Docker | Yes | Not realistically | Could be bypassed only by changing code (don't) | Nothing is saved |
| 3 | **egov-persister** + asset YAMLs | Executes the INSERT/UPDATE for each topic | 2 | build/Docker | Yes (image from `core-services/egov-persister`) | No | No | Create "succeeds", DB stays empty |
| 4 | **MDMS** (`mdms-v2` and/or `egov-mdms-service`) + `ASSET` data | Validate classification/category on create/update; FE dropdowns; calculator rates | 2 | build/Docker | Yes | Yes (UAT) | Static JSON possible, but it's a code path change | Create/update fail ("MDMS DATA ERROR") |
| 5 | **egov-idgen** | applicationNo, needs `SEQ_EG_ASSET_ID` **in the DB idgen is connected to** | 2 | Docker | Yes | Yes | Hard | Create fails |
| 6 | **egov-workflow-v2** + `asset-create` business service | State machine for create/update | 2 | Docker | Yes | Yes | Not without removing business logic (don't) | Create/update fail |
| 7 | **asset-calculator** | Depreciation | 4 (feature) | Maven build, own service | Yes | — | — | `depreciation/*` errors; rest of asset works |
| 8 | **egov-user + egov-accesscontrol + gateway(zuul)** | Login, token validation, role→URL authorization for the UI | 3 (UI) — **not needed for direct API tests** (RequestInfo is trusted by the backend) | build/Docker | Yes | Yes (UAT login) | Only by hand-built RequestInfo (API-only) | UI can't log in |
| 9 | **egov-filestore** (+MinIO) | Document upload in the UI | 4 | Docker | Yes | Yes | Skip docs | Uploads fail |
| 10 | **egov-localization** | UI label translations | 3 | Docker | Yes | Yes | — | Raw message keys shown |
| 11 | **egov-hrms** | Workflow assignee/employee lookups in UI | 4 | Docker | Yes | Yes | — | Assignee dropdowns empty |
| 12 | **egov-location / tenant / common-masters (MDMS)** | City list, boundary | 3 | Docker | Yes | Yes | — | City/locality pickers empty |
| 13 | **inbox service** | Asset inbox screen | 4 | Docker | Yes | Yes | — | Inbox empty (search screens still work) |
| 14 | pdf-service, egov-searcher, reports | Report/PDF pages | 5 optional | — | — | — | — | Those pages fail |
| — | Redis, Elasticsearch | **Not referenced by asset code** | Not needed for Asset | — | — | — | — | — |
| — | Node 22+, yarn 1.22 | Frontend build (**have Node v24.22.2, yarn 1.22.22**) | 3 | installed | — | — | — | — |
| — | JDK 17, Maven 3.9+ | Backend build (**JDK 17 present but not default; Maven absent**) | 1 | install Maven only | Alt: build inside `maven:3.9-eclipse-temurin-17` container | — | — | — |

### The three run options
| | A. Fully local | B. Hybrid | C. Local + mocks |
|---|---|---|---|
| What runs locally | asset-services, calculator, Postgres, Kafka, persister, mdms, idgen, workflow, user, accesscontrol, gateway, localization, filestore+MinIO, location, hrms, inbox, UI | UI (+ optionally asset-services/calculator) ; everything else is UAT `niuatt.niua.in` | asset + selected stubs |
| Containers/JVMs | ~15–18 | 1–6 | 6–10 |
| RAM (rough, **[R] estimate**) | 9–12 GB — very tight on 16 GB, Pet stack must be stopped | 1–4 GB | 4–7 GB |
| Setup complexity | High (every core service must be built/imaged; core service configs live partly outside the repos) | Low–medium | Medium, but mocks = divergence |
| Fidelity | Highest | UAT-dependent: **needs a UAT employee login and asset-services deployed there [?]** (the UI default `REACT_APP_PROXY_API` is `https://niuatt.niua.in`) | Business logic partially bypassed |
| Suitability | Best for "understand original impl" if hardware allows | Best first milestone: see the original UI working quickly | Only for isolated API experiments |

**[R] Staged plan:** (1) Stage-1 UI against UAT to see the original screens → (2) Stage-2 local backend core
(Postgres + Kafka + persister + mdms + idgen + workflow + asset-services + calculator), exercising APIs with Postman using
a hand-built RequestInfo → (3) Stage-3 add user/accesscontrol/gateway/localization/filestore so the *local* UI logs in.
Pet's already-working images/configs are a useful *reference* for how those core services were wired, but per your
instruction I won't reuse them; Asset gets its own copies.

---

## Deliverable 4 — Selective extraction (commands NOT yet run — review first)

Git here is 2.56, so partial clone + sparse checkout are supported. Run in PowerShell. Nothing below touches
`D:\SAAVI\Pet Registration`.

**Step 1 — project folder & the main repo (blobless, shallow, nothing checked out yet)**
Run from `D:\SAAVI\Asset Management`. Downloads only commit/tree metadata (a few MB).
```powershell
git clone --filter=blob:none --no-checkout --depth 1 https://github.com/upyog/UPYOG.git upyog-src
cd upyog-src
git sparse-checkout init --cone
```

**Step 2 — Stage-1 set: both backends, shared libs (fallback source), the whole upyog-ui frontend**
Downloads file contents only for these folders (≈ 3,300 files; most are the frontend).
```powershell
git sparse-checkout set municipal-services/asset-services municipal-services/asset-calculator core-services/libraries/tracer core-services/libraries/digit-models core-services/libraries/mdms-client frontend/upyog-ui
git checkout master
```
Why the whole `frontend/upyog-ui` and not just the asset module: `web/src/App.js` statically imports ~30 modules, and
`web/package.json` workspaces list them all, so removing folders breaks the build. Trimming is a *later* experiment [?].

**Step 3 — config repos (small; sparse, same style)**
```powershell
cd "D:\SAAVI\Asset Management"
git clone --filter=blob:none --no-checkout --depth 1 https://github.com/upyog/upyog-configs.git upyog-configs
cd upyog-configs; git sparse-checkout init --cone; git sparse-checkout set configs/egov-persister configs/reports configs/pdf-service; git checkout master
cd ..
git clone --filter=blob:none --no-checkout --depth 1 https://github.com/upyog/upyog-mdms-data.git upyog-mdms-data
cd upyog-mdms-data; git sparse-checkout init --cone; git sparse-checkout set data/pg/asset-services-masters data/pg/asset-service-v2 data/pg/ACCESSCONTROL-ROLES data/pg/ACCESSCONTROL-ROLEACTIONS data/pg/ACCESSCONTROL-ACTIONS-TEST data/pg/Workflow data/pg/tenant data/pg/common-masters; git checkout master
```
(`persister` YAMLs are only 4 asset files + others in that dir; take the directory so the persister can load a folder.)

**Step 4 (later, only when you reach Stage 2/3) — widen the same checkout**
```powershell
cd "D:\SAAVI\Asset Management\upyog-src"
git sparse-checkout add core-services/egov-persister core-services/mdms-v2 core-services/egov-idgen core-services/egov-workflow-v2
git sparse-checkout add core-services/egov-user core-services/egov-accesscontrol core-services/gateway core-services/egov-localization core-services/egov-filestore core-services/egov-location business-services/egov-hrms municipal-services/inbox
```
`git sparse-checkout list` shows the current set; `git sparse-checkout set <only-these>` shrinks it again.
**Is sparse checkout sufficient?** Yes for source. Two things it can't give you: (a) the `*-SNAPSHOT` jars, which come
from Nexus at Maven time (fallback: build the three libs from `core-services/libraries` with `mvn install`), and (b)
the `asset-create` workflow JSON and core-service runtime configs that aren't in these repos.

---

## Deliverable 5/6 (preview only — detailed guide comes in Phase 2)

Isolation plan, all new names:
| Resource | Asset value | Why different |
|---|---|---|
| Project dir | `D:\SAAVI\Asset Management\` | — |
| Compose project | `upyog-asset` (containers `upyog-asset-*`, volumes `upyog-asset_*`, network `upyog-asset_default`) | Pet is `upyog-pet` |
| Postgres | host **5433**, DB `upyog_asset` | Pet uses 5432 |
| Kafka | host **9093** | Pet uses 9092 |
| asset-services / calculator | 8098 / 8077 | free today |
| UI | `vite --port 3001` | 3000 is taken (port is hard-coded in vite.config) |
| Shared & fine to reuse | JDK 17, Docker Desktop, Node/yarn, the `~/.m2` jar cache (read-only cache, contains tracer/mdms-client from earlier) | tools, not project state |

Install needed: **Maven only** (or build in a `maven:3.9-eclipse-temurin-17` container, avoiding any host install). Set
`JAVA_HOME` to the 17 folder *per-shell*, don't change the machine default (other tools may rely on 25).

## Deliverable 7 — verification checklist (outline)
Backend up (`/asset-services/v3/api-docs`) → Flyway tables exist (`eg_asset_*`) → MDMS returns `ASSET` masters → create
returns `PG-...-A-...` number and the row appears *after* the persister consumes → search → assign → maintenance →
dispose → `depreciation/_process` + `/list` → workflow state visible → UI login → UI create/search/assign/dispose.
Full commands in Phase 2.

## Deliverable 8 — target local layout
```
D:\SAAVI\Asset Management\
  01-asset-management-investigation.md
  upyog-src\                 (sparse clone of UPYOG)
  upyog-configs\             (sparse)
  upyog-mdms-data\           (sparse)
  runtime\                   (docker-compose.yml, .env, persister config mount, seed scripts — authored by us)
  logs\
```

---

## Open items / things I could not verify
1. Where the `asset-create` workflow BusinessService JSON lives (not in UPYOG, upyog-configs, upyog-mdms-data). Options: UPYOG-Setup-DevOps repo [?], NIUA UAT export, or derive from UI states in `ApplicationDetails.js` and author it.
2. Whether asset-services starts cleanly with Kafka down [?]; whether Nexus serves the actual `2.9.0-SNAPSHOT` jars [?].
3. Whether `niuatt.niua.in` has asset-services + ASSET masters deployed and whether you have an employee login there [?].
4. Runtime wiring/config of core services (gateway routes, user/accesscontrol DB seed, Redis need) — Stage 3 work.
5. Whether assetv2 UI payloads are fully compatible with the asset-services model (same endpoints, ASSETV2 MDMS vs ASSET MDMS validation) [?].
6. `asset-calculator` has stale properties (`egov.asset.context.path=asset-service/v1/`) — probably unused; confirm when running.
