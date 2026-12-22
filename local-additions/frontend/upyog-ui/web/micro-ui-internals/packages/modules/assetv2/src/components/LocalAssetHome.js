// LOCAL ADDITION (not part of upstream UPYOG). The Asset Management block of the employee home page:
//  - an Asset Management card with its own "Add Asset" button (replaces the small "Add" link of the stock card),
//  - for users who may see the asset reports (ASSET_APPROVER, which the admin also has): the Asset Dashboard and the Asset Monitor,
//    shown on the home page itself (they used to be separate pages under a sidebar "Dashboard" group).
// Registered as "LocalAssetHome" through the local Vite wrapper; the home page renders it instead of the module cards.
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import LocalAssetDashboard from "../pages/employee/LocalAssetDashboard";
import LocalAssetMonitor from "../pages/employee/LocalAssetMonitor";

const btn = (primary) => ({
  border: primary ? "none" : "1.5px solid #1d4ed8",
  background: primary ? "#1d4ed8" : "#fff",
  color: primary ? "#fff" : "#1d4ed8",
  borderRadius: 8,
  padding: primary ? "11px 22px" : "9px 18px",
  fontWeight: 700,
  fontSize: 14,
  cursor: "pointer",
  whiteSpace: "nowrap",
});

const LocalAssetHome = () => {
  const { t } = useTranslation();
  const navigate = Digit.Hooks.useCustomNavigate();
  const [total, setTotal] = useState("-");
  const { data, isFetching, isSuccess } = Digit.Hooks.useNewInboxGeneral({
    tenantId: Digit.ULBService.getCurrentTenantId(),
    ModuleCode: "ASSET",
    filters: { limit: 10, offset: 0, services: ["asset-create"] },
    config: {
      select: (d) => ({ totalCount: d?.totalCount, nearingSlaCount: d?.nearingSlaCount }),
      enabled: Digit.Utils.assetAccess(),
    },
  });
  useEffect(() => {
    if (!isFetching && isSuccess) setTotal(data?.totalCount ?? 0);
  }, [isFetching]);

  if (!Digit.Utils.assetAccess()) return null;
  const canAdd = Digit.UserService.hasAccess(["ASSET_INITIATOR"]);
  const canSeeDashboard = Digit.UserService.hasAccess(["ASSET_APPROVER"]);
  const go = (p) => navigate(`/upyog-ui/employee/assetv2/assetservice/${p}`);

  return (
    <div style={{ gridColumn: "1 / -1", width: "100%" }}>
      <div style={{ background: "#fff", borderRadius: 12, boxShadow: "0 1px 6px rgba(0,0,0,.14)", overflow: "hidden", marginBottom: 20 }}>
        <div style={{ background: "linear-gradient(90deg,#1e40af,#2563eb)", color: "#fff", padding: "18px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{t("ASSET_MCD")}</div>
            <div style={{ fontSize: 13, opacity: 0.9 }}>{t("AST_HOME_SUBTITLE")}</div>
          </div>
          {canAdd ? (
            <button type="button" onClick={() => go("new-assets")} style={{ ...btn(true), background: "#fff", color: "#1e40af" }}>
              + {t("AST_HOME_ADD_ASSET")}
            </button>
          ) : null}
        </div>
        <div style={{ padding: "18px 24px", display: "flex", alignItems: "center", flexWrap: "wrap", gap: 18 }}>
          <div onClick={() => go("inbox")} style={{ cursor: "pointer", background: "#eef2ff", borderRadius: 10, padding: "10px 22px", textAlign: "center", minWidth: 120 }}>
            <div style={{ fontSize: 28, fontWeight: 800, color: "#1e40af" }}>{total}</div>
            <div style={{ fontSize: 12, color: "#374151" }}>{t("AST_HOME_IN_INBOX")}</div>
          </div>
          <button type="button" onClick={() => go("inbox")} style={btn(false)}>{t("Inbox")}</button>
          <button type="button" onClick={() => go("my-asset")} style={btn(false)}>{t("MY_ASSET_APPLICATION")}</button>
          {Digit.UserService.hasAccess(["ASSET_ADMINISTRATOR"]) ? <button type="button" onClick={() => go("admin-console")} style={btn(false)}>{t("AST_ADMIN_CONSOLE_HEADER")}</button> : null}
        </div>
      </div>

      {canSeeDashboard ? (
        <>
          <div style={{ background: "#fff", borderRadius: 12, boxShadow: "0 1px 6px rgba(0,0,0,.14)", marginBottom: 20 }}>
            <LocalAssetDashboard />
          </div>
          <div style={{ background: "#fff", borderRadius: 12, boxShadow: "0 1px 6px rgba(0,0,0,.14)", marginBottom: 20 }}>
            <LocalAssetMonitor />
          </div>
        </>
      ) : null}
    </div>
  );
};

export default LocalAssetHome;
