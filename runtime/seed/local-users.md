# Local test users (Asset stack only - not for any real system)

| user | password | uuid | roles |
|---|---|---|---|
| ASSETADMIN | eGov@123 | 8886ed01-0c24-4d80-858e-ebc9b6660901 | EMPLOYEE, ASSET_INITIATOR/VERIFIER/APPROVER/ADMINISTRATOR/REPORT_VIEWER/DASHBOARD_VIEWER (tenant pg.citya) |


## Role-separation test users (tenant pg.citya, password eGov@123, created via user service `_createnovalidate`)

| user | roles | can do (official role-action mapping) |
|---|---|---|
| ASSETINITIATOR | EMPLOYEE, ASSET_INITIATOR | create/edit asset (INITIATE, SUBMIT), search, "My Assets" (only assets they created) |
| ASSETVERIFIER | EMPLOYEE, ASSET_VERIFIER | VERIFY / REJECT, search |
| ASSETAPPROVER | EMPLOYEE, ASSET_APPROVER | APPROVE / REJECT, depreciation process, disposal, maintenance, search |
| ASSETALLOCATOR | (disabled 2026-12-21: Allocator role removed) | - |
