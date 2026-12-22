---
title: "Asset Management – Functionality Report"
subtitle: "Local UPYOG deployment · City: Vasai (tenant pg.citya)"
---

## 1. Roles

| Role | Purpose |
|---|---|
| Asset Administrator | Manages users and roles; sees every application, report, dashboard and monitor. |
| Asset Initiator | Registers and edits asset applications. |
| Asset Verifier | Verifies or rejects submitted applications. |
| Asset Approver | Gives final approval; runs depreciation, disposal and maintenance. |
| Asset Field Officer *(created by us)* | Raises assets in the field; same menu as the Initiator. |

## 2. Users

| User | Role | Password |
|---|---|---|
| ASSETADMIN | Asset Administrator | eGov@123 |
| ASSETINITIATOR | Asset Initiator | eGov@123 |
| ASSETVERIFIER | Asset Verifier | eGov@123 |
| ASSETAPPROVER | Asset Approver | eGov@123 |

Local test passwords only. An administrator can create more users and roles from the Users and Roles page.

## 3. Functionalities

**Asset lifecycle**

- **Add Asset** – 8-step registration form with details, address, documents and cost.
- **Approval workflow** – Initiated → Verified → Approved, with reject and resubmit.
- **Edit and resubmit** – Rejected applications can be corrected and sent again.
- **My Asset Applications** – Searchable list; administrators see all assets in serial order.
- **Inbox** – Latest initiated, verified and approved applications, newest first.
- **Stage labels** – The Actions column shows Pending verification, Pending approval, Approved or Rejected.

**Asset operations**

- **Depreciation** – Rate-based yearly depreciation with current book value.
- **Disposal** – Record disposal of an asset.
- **Repair and maintenance** – Schedule and track maintenance, with status.
- **QR code sheet** – Printable QR codes for assets.

**Reporting and monitoring**

- **Asset Dashboard** – Totals, cost, book value and status counts on the home page.
- **Asset Monitor** – Live list of asset status and maintenance state, with filters.
- **Reports** – Application, State-wise, Disposal, Maintenance, Count, Land, Building, Plant and Machinery, Depreciation and Valuation reports (tables; PDF/Excel download).

**Administration and access**

- **Users and Roles** – Own sidebar section: create users, assign roles, reset passwords, disable users, create roles.
- **Temporary passwords** – Shown once; users change their own password from the profile menu.
- **Disabled users** – Cannot sign in; their open sessions end.
- **Role-based menus** – Each role sees and can do only what its permissions allow.

**Interface**

- **City and language** – Vasai everywhere; English and Hindi.
- **Home page** – Welcome page with Add Asset, Inbox, dashboard and monitor.
- **Usability fixes** – Plain-language messages, scrollable wide tables, and a Take Action menu that opens in view.

## 4. Notes

- The Asset Allocator role and its assignment features were removed.
- Depreciation rates for some categories are local assumptions.
- The report Download button saves a picture of the table as a PDF. It is not a formal per-asset report.
- The Certificate action has no PDF service behind it locally.
