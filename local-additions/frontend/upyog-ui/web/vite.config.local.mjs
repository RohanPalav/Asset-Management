// LOCAL WRAPPER of vite.config.js (original untouched). Differences: (1) path.basename instead of split("/") so workspace aliases work on Windows, (2) dev port 3001.
/**
 * ========================= VITE CONFIG EXPLANATION =========================
 *
 * This configuration is designed for a monorepo setup where multiple internal
 * packages (modules, libraries, react-components) are built first using:
 *
 *      yarn build
 *
 * and then served using:
 *
 *      yarn start
 *
 * IMPORTANT:
 * - This setup ensures proper aliasing of internal workspace packages and avoids
 *   dependency duplication issues (like multiple React instances).
 *
 * ---------------------------------------------------------------------------
 * 1. IMPORTS & SETUP
 * ---------------------------------------------------------------------------
 * - defineConfig: Helps with better typing and IntelliSense.
 * - loadEnv: Loads environment variables based on mode.
 * - react plugin: Enables React Fast Refresh + JSX support.
 * - path/fs: Used for resolving file paths and reading package.json files.
 * - fileURLToPath: Required because Vite config runs in ES module mode.
 *
 * __dirname is manually recreated because ES modules don't provide it by default.
 *
 * ---------------------------------------------------------------------------
 * 2. ENVIRONMENT VARIABLES
 * ---------------------------------------------------------------------------
 * - Loads all env variables using loadEnv().
 * - Supports REACT_APP_* variables (kept for compatibility with CRA-style apps).
 *
 * proxyTarget:
 *   - API base URL (default: NIUA staging server).
 *
 * assetsTarget:
 *   - Used specifically for asset endpoints (can differ from API).
 *
 * ---------------------------------------------------------------------------
 * 3. API PROXY CONFIGURATION
 * ---------------------------------------------------------------------------
 * - apiPaths array contains all backend service routes.
 * - Each path is proxied to the backend server to avoid CORS issues.
 *
 * Example:
 *   /user → https://niuatt.niua.in/user
 *
 * - `/pb-egov-assets` is separately proxied to assetsTarget.
 *
 * ---------------------------------------------------------------------------
 * 4. MONOREPO PACKAGE ALIASING (CRITICAL PART)
 * ---------------------------------------------------------------------------
 * packagesRoot → points to ../packages directory.
 *
 * getAliases():
 *   - Dynamically scans all workspace packages.
 *   - Reads each package.json.
 *   - Maps package name → entry file (main or src/index.js).
 *
 * Why this matters:
 * - Allows importing internal packages like:
 *      import Something from "@upyog/digit-ui-react-components";
 * - Prevents Vite from resolving them from node_modules.
 * - Ensures local development uses latest source/build.
 *
 * It scans:
 *   - packages/modules/* (multiple packages)
 *   - packages/libraries (single package)
 *   - packages/react-components (single package)
 *
 * ---------------------------------------------------------------------------
 * 5. BASE CONFIGURATION
 * ---------------------------------------------------------------------------
 * base:
 *   - Production: "/upyog-ui/" (important for deployment path)
 *   - Dev: "/" (local server root)
 *
 * define:
 *   - Injects process.env variables so existing code doesn't break.
 *
 * ---------------------------------------------------------------------------
 * 6. MODULE RESOLUTION
 * ---------------------------------------------------------------------------
 * resolve.alias:
 *   - Uses dynamically generated aliases for workspace packages.
 *
 * dedupe:
 *   - Ensures only ONE instance of React & React DOM is used.
 *   - Prevents errors like:
 *       "Invalid hook call"
 *
 * ---------------------------------------------------------------------------
 * 7. ESBUILD CONFIGURATION
 * ---------------------------------------------------------------------------
 * - Treats ALL `.js` files as JSX.
 *
 * Why:
 *   - Some workspace packages use JSX inside `.js` files.
 *   - Prevents syntax errors during build.
 *
 * ---------------------------------------------------------------------------
 * 8. DEV SERVER CONFIGURATION
 * ---------------------------------------------------------------------------
 * port: 3000
 *
 * proxy:
 *   - Applies API proxy rules defined earlier.
 *
 * fs.allow:
 *   - Allows Vite to access files outside current directory (monorepo support).
 *
 * watch:
 *   - Enables file watching across workspace packages.
 *   - Uses polling (important for Linux/WSL/Docker environments).
 *
 * hmr:
 *   - Enables Hot Module Replacement.
 *
 * ---------------------------------------------------------------------------
 * 9. BUILD CONFIGURATION
 * ---------------------------------------------------------------------------
 * outDir:
 *   - Output directory is "build" (instead of default "dist").
 *
 * sourcemap:
 *   - Disabled for production optimization.
 *
 * rollupOptions.manualChunks:
 *   - Separates vendor libraries into a separate chunk.
 *
 * Benefit:
 *   - Better caching
 *   - Faster load times
 *
 * ---------------------------------------------------------------------------
 * 10. DEPENDENCY OPTIMIZATION (VERY IMPORTANT)
 * ---------------------------------------------------------------------------
 * optimizeDeps.include:
 *   - Forces Vite to pre-bundle core dependencies.
 *
 * optimizeDeps.exclude:
 *   - EXCLUDES all workspace packages (moduleAliases).
 *
 * WHY THIS IS CRITICAL:
 *   - Prevents Vite from pre-bundling internal packages.
 *   - Avoids stale builds and duplication issues.
 *   - Ensures live changes in monorepo are reflected immediately.
 *
 * ---------------------------------------------------------------------------
 * SUMMARY
 * ---------------------------------------------------------------------------
 * This config:
 * ✔ Supports monorepo architecture
 * ✔ Dynamically resolves internal packages
 * ✔ Prevents duplicate React issues
 * ✔ Enables smooth HMR across packages
 * ✔ Uses proxy to handle backend APIs
 * ✔ Maintains CRA compatibility via process.env
 *
 * ---------------------------------------------------------------------------
 */

import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { apiPaths } from "./setupProxy";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename); // local wrapper lives in web/, same as the original


export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const isProd = mode === "production";

  const proxyTarget = env.REACT_APP_PROXY_API || "https://upyog.niua.org";
  const assetsTarget = env.REACT_APP_PROXY_ASSETS || proxyTarget;


  const packagesRoot = path.resolve(__dirname, "micro-ui-internals/packages");


  function getAliases() {
    const aliases = {};

    const rootPackageJsonPath = path.join(__dirname, "package.json");
    const rootPackageJson = JSON.parse(fs.readFileSync(rootPackageJsonPath, "utf-8"));
    const workspaces = rootPackageJson.workspaces || [];

    /**
     * Build a set of active workspace package names from the root package.json.
     * Only packages listed here will be aliased to local source.
     * Packages absent from this list resolve from node_modules (NPM).
     *
     * Example:
     *   "micro-ui-internals/packages/modules/ads" → "ads"
     *   "micro-ui-internals/packages/libraries"   → "libraries"
     */
    const activeWorkspaces = new Set(
      workspaces.map(ws => ws.split("/").pop())
    );

    /**
     * Registers a Vite alias for a package if and only if it is listed
     * in the root workspaces[]. This ensures:
     *   - In workspace  → Vite resolves from local src/ (live changes, HMR)
     *   - Not in workspace → No alias registered → Vite resolves from node_modules (NPM)
     *
     * Entry point priority: package.json "main" field → fallback to src/index.js
     */
    function register(pkgDir) {
      const pkgJsonPath = path.join(pkgDir, "package.json");
      if (!fs.existsSync(pkgJsonPath)) return;

      const { name, main } = JSON.parse(fs.readFileSync(pkgJsonPath, "utf-8"));
      if (!name) return;

      const packageName = path.basename(pkgDir);
      if (!activeWorkspaces.has(packageName)) return;

      const entry = main
        ? path.join(pkgDir, main)
        : path.join(pkgDir, "src", "index.js");

      if (fs.existsSync(entry)) {
        aliases[name] = entry;
      }
    }

    /**
     * Scan all feature modules under packages/modules/*.
     * Each subdirectory is treated as a potential workspace package.
     */
    const modulesDir = path.join(packagesRoot, "modules");
    if (fs.existsSync(modulesDir)) {
      fs.readdirSync(modulesDir)
        .map(pkg => path.join(modulesDir, pkg))
        .filter(pkgDir => fs.statSync(pkgDir).isDirectory())
        .forEach(register);
    }

    /**
     * Shared infrastructure packages — libraries and react-components.
     * These follow the exact same workspace rule as feature modules.
     * Add to workspaces[] to develop locally, remove to consume from NPM.
     */
    const sharedPackages = [
      path.join(packagesRoot, "libraries"),
      path.join(packagesRoot, "react-components"),
      path.join(packagesRoot, "css"),
    ];

    sharedPackages.filter(pkgDir => fs.existsSync(pkgDir)).forEach(register);

    return aliases;
  }


  const moduleAliases = getAliases();

  const proxy = {};
  apiPaths.forEach((path) => {
    proxy[path] = { target: proxyTarget, changeOrigin: true };
  });
  proxy["/egov-idgen"] = { target: proxyTarget, changeOrigin: true };
  proxy["/local-admin"] = { target: proxyTarget, changeOrigin: true }; // local admin console API (gateway stand-in) // local: the Add Asset form reserves its asset id
  proxy["/pb-egov-assets"] = { target: assetsTarget, changeOrigin: true };
  proxy["/pg-egov-assets"] = { target: assetsTarget, changeOrigin: true };

  return {
    plugins: [
      react(),
      {
        name: "serve-public-assets",
        configureServer(server) {
          const publicDir = path.resolve(__dirname, "public");
          server.middlewares.use((req, res, next) => {
            const rawUrl = req.originalUrl || req.url;
            let reqPath = rawUrl.split("?")[0];
            if (reqPath.startsWith("/upyog-ui/")) {
              reqPath = reqPath.slice("/upyog-ui".length);
            }
            const filePath = path.join(publicDir, reqPath);
            if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
              const ext = path.extname(filePath).toLowerCase();
              const mimeTypes = {
                ".png": "image/png",
                ".jpg": "image/jpeg",
                ".jpeg": "image/jpeg",
                ".svg": "image/svg+xml",
                ".gif": "image/gif",
                ".webp": "image/webp",
                ".ico": "image/x-icon",
                ".pdf": "application/pdf",
                ".js": "application/javascript",
                ".json": "application/json",
              };
              res.setHeader("Content-Type", mimeTypes[ext] || "application/octet-stream");
              res.statusCode = 200;
              return fs.createReadStream(filePath).pipe(res);
            }
            next();
          });
        },
      },
      // LOCAL PATCH (no upstream file is edited): the Repair & Maintenance form only accepts letters/digits/spaces in its
      // free-text fields, so "Oil filter, air filter" cannot be entered. Widen that one pattern, only in that one file.
      {
        name: "local-asset-maintenance-text-patch",
        enforce: "pre",
        transform(code, id) {
          if (!id.replace(/\\/g, "/").endsWith("/modules/assetv2/src/pageComponents/AssetMaintenance.js")) return null;
          const from = "/^[a-zA-Z\\s]*$/.test(val)";
          const to = "/^[a-zA-Z0-9\\s.,;:'\"()\\-\\/&%#@!+_]*$/.test(val)";
          return { code: code.split(from).join(to), map: null };
        },
      },
      // LOCAL PATCH (no upstream file is edited): adds the local Asset Dashboard route to the assetv2 employee router.
      {
        name: "local-asset-dashboard-route",
        enforce: "pre",
        transform(code, id) {
          if (!id.replace(/\\/g, "/").endsWith("/modules/assetv2/src/pages/employee/index.js")) return null;
          const marker = '<Route path= "assetservice/report/*"';
          if (!code.includes(marker)) return null;
          const imp = 'import LocalAssetDashboard from "./LocalAssetDashboard";\nimport LocalAssetMonitor from "./LocalAssetMonitor";\n';
          const route = '<Route path= "assetservice/dashboard" element={<PrivateRoute><LocalAssetDashboard /></PrivateRoute>} />\n            <Route path= "assetservice/monitor" element={<PrivateRoute><LocalAssetMonitor /></PrivateRoute>} />\n            ';
          return { code: imp + code.replace(marker, route + marker), map: null };
        },
      },
      // LOCAL PATCH: home page keeps only the Asset Management card (other module cards are not part of this local setup).
      {
        name: "local-home-asset-card-only",
        enforce: "pre",
        transform(code, id) {
          if (!id.replace(/\\/g, "/").endsWith("/modules/core/src/components/EmployeeDashboard.js")) return null;
          const from = "const allAvailableModules = Array.from(effectiveModulesMap.values());";
          if (!code.includes(from)) return null;
          let c = code.replace(from, "const allAvailableModules = Array.from(effectiveModulesMap.values()).filter((m) => /asset/i.test(m.code));");
          const rep = (a, b) => { c = c.split(a).join(b); };
          c = c.replace(/const \{ t \} = useTranslation\(\);(\s*)const navigate = Digit\.Hooks\.useCustomNavigate\(\);/, "const { t, i18n } = useTranslation();$1const navigate = Digit.Hooks.useCustomNavigate();");
          rep('today.toLocaleDateString("en-GB"', 'today.toLocaleDateString(i18n?.language === "hi_IN" ? "hi-IN" : "en-GB"');
          rep('Welcome, {userName}', '{t("HOME_WELCOME")}, {userName}');
          rep('{userRole} — {dateStr} · shift 09:30–17:30', '{dateStr}');
          rep('>PINNED SERVICES & WORKSPACES<', '>{t("HOME_PINNED_SERVICES")}<');
          rep('`Showing 4 of ${renderedCardCount || allAvailableModules.length} services`', '`${t("HOME_SERVICES")}: ${renderedCardCount || allAvailableModules.length}`');
          rep('`All ${renderedCardCount || allAvailableModules.length} active services`', '`${t("HOME_SERVICES")}: ${renderedCardCount || allAvailableModules.length}`');
          return { code: c, map: null };
        },
      },
      // LOCAL PATCH: login heading/buttons were translated once in a parent that does not re-render on language change,
      // so they stayed English after choosing Hindi. Look the three labels up directly inside the login component.
      {
        name: "local-login-labels",
        enforce: "pre",
        transform(code, id) {
          if (!id.replace(/\\/g, "/").endsWith("/modules/core/src/pages/employee/Login/login.js")) return null;
          let c = code;
          c = c.split('getLocalized(propsConfig?.texts?.header, "Login")').join('getLocalized("CORE_COMMON_LOGIN", "Login")');
          c = c.split('getLocalized(propsConfig?.texts?.submitButtonLabel, "Continue")').join('getLocalized("CORE_COMMON_CONTINUE", "Continue")');
          c = c.split('getLocalized(propsConfig?.texts?.secondaryButtonLabel, "Forgot Password?")').join('getLocalized("CORE_COMMON_FORGOT_PASSWORD", "Forgot Password?")');
          c = c.split('<div className="login-divider">OR</div>').join('<div className="login-divider">{getLocalized("CORE_OR", "OR")}</div>');
          return { code: c, map: null };
        },
      },
      // LOCAL PATCH: no Punjabi labels exist in this local setup (the login page already hides it); hide it in the top-bar switcher too.
      {
        name: "local-language-list",
        enforce: "pre",
        transform(code, id) {
          if (!id.replace(/\\/g, "/").endsWith("/modules/core/src/components/ChangeLanguage.js")) return null;
          const from = "const { languages, stateInfo } = storeData || {};";
          if (!code.includes(from)) return null;
          return { code: code.replace(from, "const { languages: _allLangs, stateInfo } = storeData || {};\n  const languages = (_allLangs || []).filter((l) => !String(l?.value || '').toLowerCase().startsWith('pa') && !String(l?.value || '').toLowerCase().startsWith('pn'));"), map: null };
        },
      },
      // LOCAL PATCH (Add Asset form, no upstream file edited): (1) the asset id is reserved from idgen when the form opens and shown
      // read-only (the backend copy uses it on submit); (2) City shows its name; (3) Service-category physical fields only appear
      // for the categories they apply to (road fields no longer show for street lights, water, etc.).
      {
        name: "local-asset-form-patch",
        enforce: "pre",
        transform(code, id) {
          if (!id.replace(/\\/g, "/").endsWith("/modules/assetv2/src/pageComponents/AssetAllDetails.js")) return null;
          if (code.includes("LocalAddAssetForm")) return null; // already replaced by local-asset-form-v2
          let c = code;
          const must = (re, rep) => { if (!re.test(c)) { console.warn("[local-asset-form-patch] anchor not found:", re); return; } c = c.replace(re, rep); };
          // (1) reserve + show asset id
          must(/(const cities = allCities\?\.filter\(\(city\) => city\.code === tenantId\);)/, `$1
  const _isCreateFlow = !formData?.assetDetails?.assetId || !!formData?.assetDetails?.reservedAssetNo;
  const [reservedAssetNo, setReservedAssetNo] = useState(formData?.assetDetails?.reservedAssetNo || null);
  const _reserveOnce = React.useRef(false);
  useEffect(() => {
    if (!_isCreateFlow || reservedAssetNo || _reserveOnce.current || !tenantId) return;
    _reserveOnce.current = true;
    const token = Digit.UserService.getUser()?.access_token;
    fetch("/egov-idgen/id/_generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "auth-token": token },
      body: JSON.stringify({
        RequestInfo: { apiId: "Rainmaker", ver: "1.0", ts: Date.now(), authToken: token, msgId: "assetid|en_IN" },
        idRequests: [{ idName: "asset.applicationNo", tenantId, format: "PG-[CITY.CODE]-[cy:yyyy]-A-[SEQ_EG_ASSET_ID]" }],
      }),
    }).then((r) => r.json()).then((j) => { const nid = j?.idResponses?.[0]?.id; if (nid) setReservedAssetNo(nid); }).catch(() => {});
  }, [tenantId]);
  useEffect(() => {
    if (!reservedAssetNo) return;
    const letter = (assettype?.code || "").trim().charAt(0);
    const shown = letter ? reservedAssetNo.replace("A", letter) : reservedAssetNo.replace("-A-", "-?-");
    setAssetDetails((p) => (p.assetId === shown && p.reservedAssetNo === reservedAssetNo ? p : { ...p, assetId: shown, reservedAssetNo }));
  }, [reservedAssetNo, assettype?.code]);`);
          must(/readOnly=\{row\.isReadOnly\}(\s+)disable=\{row\.disable\}(\s+)placeholder=\{row\.name === "assetId"/, 'readOnly={row.isReadOnly || row.name === "assetId"}$1disable={row.disable || row.name === "assetId"}$2placeholder={row.name === "assetId"');
          // (2) city name
          must(/option=\{allCities\}(\s+)optionKey="code"/, 'option={(cities || []).map((ct) => ({ ...ct, i18nKey: "TENANT_TENANTS_" + String(ct.code).replace(".", "_").toUpperCase() }))}$1optionKey="i18nKey"');
          // (3) service physical fields by category
          must(/(\n\s*const isFormValid = useMemo)/, `
  const _SVC = {
    roadType: ["ROAD_INFRASTRUCTURE"], numOfFootpath: ["ROAD_INFRASTRUCTURE"], numOfPedastrianCross: ["ROAD_INFRASTRUCTURE"],
    numOfBusStop: ["ROAD_INFRASTRUCTURE"], numOfMetroStation: ["ROAD_INFRASTRUCTURE"], lengthOfCycletrack: ["ROAD_INFRASTRUCTURE"],
    totalLength: ["ROAD_INFRASTRUCTURE", "DRAINS_INCLUDING_UNDERGROUND_DRAINS_DETAILS", "WATER_WORK_DISTRIBUTION", "IRRIGATION"],
    drainageLength: ["ROAD_INFRASTRUCTURE", "DRAINS_INCLUDING_UNDERGROUND_DRAINS_DETAILS"],
  };
  if (assettype?.code === "SERVICE") {
    formJson = formJson.filter((f) => !_SVC[f.name] || _SVC[f.name].includes(assetsubtype?.code));
  }
  { const _seenF = new Set(); formJson = formJson.filter((f) => { const k = f.group + "|" + f.name; if (_seenF.has(k)) return false; _seenF.add(k); return true; }); }
$1`);
          return { code: c, map: null };
        },
      },
      // LOCAL PATCH: the Add Asset page is served by the re-organised 8-step form (components/LocalAddAssetForm.js).
      // The stock AssetAllDetails.js is not edited; its module is replaced by a one-line re-export.
      {
        name: "local-asset-form-v2",
        enforce: "pre",
        transform(code, id) {
          if (!id.replace(/\\/g, "/").endsWith("/modules/assetv2/src/pageComponents/AssetAllDetails.js")) return null;
          return { code: 'import LocalAddAssetForm from "../components/LocalAddAssetForm";\nexport default LocalAddAssetForm;\n', map: null };
        },
      },
      // LOCAL PATCH: the create page hands the new form a direct "submit" (same mutation, same Assetdata mapper as the stock
      // check page) so the review + submit happen inside the form instead of on a second page.
      {
        name: "local-asset-create-final-submit",
        enforce: "pre",
        transform(code, id) {
          const p = id.replace(/\\/g, "/");
          if (p.endsWith("/modules/assetv2/src/pages/employee/TestApplication/Create/index.js")) {
            let c = code;
            const a = "  function handleSelect(key, data, skipStep, index, isAddMultiple = false) {";
            const b = "onSelect={handleSelect} onSkip={handleSkip}";
            if (!c.includes(a) || !c.includes(b)) { console.warn("[local-asset-create-final-submit] anchor not found"); return null; }
            c = c.replace(a, `  const handleFinalSubmit = (data, cb) => {
    setParams(data);
    const formdata = Assetdata(data);
    formdata.Asset.tenantId = tenantId;
    mutation.mutate(formdata, {
      onSuccess: () => {
        if (cb && cb.onSuccess) cb.onSuccess();
        clearParams();
        queryClient.invalidateQueries("AST_CREATE");
        navigate("acknowledgement", { replace: true });
      },
      onError: (e) => { if (cb && cb.onError) cb.onError(e); },
    });
  };

` + a);
            c = c.replace(b, "onSelect={handleSelect} onFinalSubmit={handleFinalSubmit} onSkip={handleSkip}");
            return { code: c, map: null };
          }
          if (p.endsWith("/modules/assetv2/src/utils/index.js")) {
            let c = code;
            const a = "originalBookValue: data?.assetDetails?.bookValue,";
            if (!c.includes(a)) { console.warn("[local-asset-create-final-submit] Assetdata anchor not found"); return null; }
            c = c.replace(a, "originalBookValue: data?.assetDetails?.originalBookValue ?? data?.assetDetails?.bookValue,");
            c = c.replace('    "lifeOfAsset" \n', '    "lifeOfAsset",\n    "originalBookValue"\n');
            return { code: c, map: null };
          }
          return null;
        },
      },
      // LOCAL PATCH: register the new home-page block (asset card + dashboard + monitor) with the assetv2 module.
      {
        name: "local-asset-home-register",
        enforce: "pre",
        transform(code, id) {
          if (!id.replace(/\\/g, "/").endsWith("/modules/assetv2/src/Module.js")) return null;
          if (!code.includes("export const ASSETV2Components = {")) return null;
          let c = 'import LocalAssetHome from "./components/LocalAssetHome";\n' + code;
          c = c.replace("export const ASSETV2Components = {", "export const ASSETV2Components = {\n  LocalAssetHome,");
          return { code: c, map: null };
        },
      },
      // LOCAL PATCH: the home page shows the single asset block (card + dashboard + monitor) instead of the per-module cards,
      // and the "Services & Workspaces" counter header is hidden (see local-login-layout-css for the CSS).
      {
        name: "local-home-asset-block",
        enforce: "pre",
        transform(code, id) {
          if (!id.replace(/\\/g, "/").endsWith("/modules/core/src/components/EmployeeDashboard.js")) return null;
          const re = /\{allAvailableModules\.map\(\(\{ code \}\) => \{\s*const Card = [^;]+;\s*return <Card key=\{code\} \/>;\s*\}\)\}/;
          if (!re.test(code)) { console.warn("[local-home-asset-block] anchor not found"); return null; }
          return { code: code.replace(re, '{(() => { const Home = Digit.ComponentRegistryService.getComponent("LocalAssetHome"); return Home ? <Home /> : null; })()}'), map: null };
        },
      },
      // LOCAL ADDITION: Users and Roles console route for Asset Administrators.
      {
        name: "local-admin-console-route",
        enforce: "pre",
        transform(code, id) {
          if (!id.replace(/\\/g, "/").endsWith("/modules/assetv2/src/pages/employee/index.js")) return null;
          const marker = '<Route path= "assetservice/report/*"';
          if (!code.includes(marker) || code.includes("LocalAdminConsole")) return null;
          const imp = 'import LocalAdminConsole from "./LocalAdminConsole";\n';
          const route = '<Route path= "assetservice/admin-console" element={<PrivateRoute><LocalAdminConsole /></PrivateRoute>} />\n            ';
          return { code: imp + code.replace(marker, route + marker), map: null };
        },
      },
      // LOCAL PATCH: any ASSET_* role (including roles an administrator creates) counts as asset access (stock list was 3 fixed roles).
      {
        name: "local-asset-access-roles",
        enforce: "pre",
        transform(code, id) {
          if (!id.replace(/\\/g, "/").endsWith("/libraries/src/utils/index.js")) return null;
          const from = "const ASSET_ACCESS = userRoles?.filter((role) => assetRoles?.includes(role));";
          if (!code.includes(from)) { console.warn("[local-asset-access-roles] anchor not found"); return null; }
          return { code: code.replace(from, 'const ASSET_ACCESS = userRoles?.filter((role) => assetRoles?.includes(role) || /^ASSET_/.test(role));'), map: null };
        },
      },
      // LOCAL PATCH: Asset Administrators see every application when they open "My Asset Applications" (others keep the stock search-first behaviour).
      {
        name: "local-asset-search-all-for-admin",
        enforce: "pre",
        transform(code, id) {
          const f = id.replace(/\\/g, "/");
          if (f.endsWith("/modules/assetv2/src/pages/employee/SearchApp.js")) {
            const a = "const [payload, setPayload] = useState({})";
            if (!code.includes(a)) { console.warn("[local-asset-search-all-for-admin] SearchApp anchor not found"); return null; }
            let c = code.replace(a, 'const isAdm = Digit.UserService.hasAccess(["ASSET_ADMINISTRATOR"]);\n    const allPayload = isAdm ? { fromDate: Date.UTC(2000, 0, 1), toDate: Date.UTC(2100, 0, 1) } : {};\n    const [payload, setPayload] = useState(allPayload)');
            c = c.replace(/const onClear = \(\) => \{\s*setPayload\(\{\}\);/, "const onClear = () => {\n        setPayload(allPayload);");
            return { code: c, map: null };
          }
          if (f.endsWith("/modules/assetv2/src/components/SearchApplication.js")) {
            const a = "fromDate.setDate(todaydate.getDate() - 7);";
            if (!code.includes(a)) { console.warn("[local-asset-search-all-for-admin] SearchApplication anchor not found"); return null; }
            return { code: code.replace(a, 'if (Digit.UserService.hasAccess(["ASSET_ADMINISTRATOR"])) { fromDate.setFullYear(2000, 0, 1); } else { fromDate.setDate(todaydate.getDate() - 7); }'), map: null };
          }
          return null;
        },
      },
      // LOCAL PATCH: the Asset Allocator role is removed, so the Assign / Return actions and the Assignment sections are hidden,
      // and the "Actions" column names the workflow stage (Pending verification / Pending approval / Approved / Rejected).
      {
        name: "local-asset-no-allocator",
        enforce: "pre",
        transform(code, id) {
          const f = id.replace(/\\/g, "/");
          if (f.endsWith("/libraries/src/services/molecules/ASSET/Search.js")) {
            const re = /(\n\s*\];\s*\n\s*\},\s*\n\s*applicationDetails: async)/;
            if (!re.test(code)) { console.warn("[local-asset-no-allocator] Search.js anchor not found"); return null; }
            return { code: code.replace(re, '\n    ].filter((sec) => sec && sec.title !== "AST_ASSIGNABLE" && sec.title !== "AST_ALLOCATION_DETAILS");\n  },\n  applicationDetails: async'), map: null };
          }
          if (f.endsWith("/modules/assetv2/src/components/SearchApplication.js")) {
            let c = code;
            const a1 = /actionDetail &&\s+actionDetail\.map\(/;
            if (!a1.test(c)) { console.warn("[local-asset-no-allocator] SearchApplication map anchor not found"); return null; }
            c = c.replace(a1, 'actionDetail &&\n      actionDetail.filter((o) => o.code !== "AST_ASSIGN" && o.code !== "AST_RETURN").map(');
            const a2 = 't("AST_SHOULD_BE_APPROVED_FIRST")';
            if (!c.includes(a2)) { console.warn("[local-asset-no-allocator] stage label anchor not found"); return null; }
            c = c.replace(a2, '(row?.original?.status === "VERIFIED" ? t("AST_STAGE_PENDING_APPROVAL") : row?.original?.status === "REJECTED" ? t("AST_STAGE_REJECTED") : t("AST_STAGE_PENDING_VERIFICATION"))');
            const a3 = '<SubmitBar label={t("WF_TAKE_ACTION")} onSubmit={toggleMenu} />';
            if (!c.includes(a3)) { console.warn("[local-asset-no-allocator] take-action anchor not found"); return null; }
            c = c.replace(a3, '<div style={{ fontWeight: 700, color: "#166534", marginBottom: 6 }}>{t("AST_STAGE_APPROVED")}</div>' + a3);
            // Take Action menu: open as a floating panel next to the button (flips upward near the bottom of the window) instead of
            // being pushed below the table, and close it when the page scrolls.
            const b1 = /const \[isMenuOpen, setIsMenuOpen\] = useState\(false\);/;
            const b2 = /const toggleMenu = \(\) => \{\s*setIsMenuOpen\(\(prev\) => !prev\);\s*\};/;
            const b3 = '<div className="assetv2-search-application-container-padding">';
            if (!b1.test(c) || !b2.test(c) || !c.includes(b3)) { console.warn("[local-asset-no-allocator] menu anchors not found"); return { code: c, map: null }; }
            c = c.replace(b1, 'const [isMenuOpen, setIsMenuOpen] = useState(false);\n        const [menuPos, setMenuPos] = useState({});');
            c = c.replace(b2, 'const toggleMenu = () => {\n          const r = menuRef.current && menuRef.current.getBoundingClientRect();\n          if (r) { const up = window.innerHeight - r.bottom < 260; setMenuPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - 230)), top: up ? "auto" : r.bottom + 4, bottom: up ? window.innerHeight - r.top + 4 : "auto" }); }\n          setIsMenuOpen((prev) => !prev);\n        };\n        React.useEffect(() => { const h = () => setIsMenuOpen(false); window.addEventListener("scroll", h, true); return () => window.removeEventListener("scroll", h, true); }, []);');
            c = c.replace(b3, '<div className="assetv2-search-application-container-padding" style={{ position: "fixed", ...menuPos, minWidth: 210, maxHeight: "60vh", overflowY: "auto", boxShadow: "0 6px 20px rgba(0,0,0,.18)", borderRadius: 8, zIndex: 2000 }}>');
            return { code: c, map: null };
          }
          if (f.endsWith("/modules/assetv2/src/config/inbox-table-config.js")) {
            const re = /row\?\.original\?\.searchData\?\.status==="APPROVED" \?[\s\S]*?t\('AST_SHOULD_BE_APPROVED_FIRST'\)\s*\}/;
            if (!re.test(code)) { console.warn("[local-asset-no-allocator] inbox config anchor not found"); return null; }
            return { code: code.replace(re, '(row?.original?.searchData?.status === "APPROVED" ? t("AST_STAGE_APPROVED") : row?.original?.searchData?.status === "VERIFIED" ? t("AST_STAGE_PENDING_APPROVAL") : row?.original?.searchData?.status === "REJECTED" ? t("AST_STAGE_REJECTED") : t("AST_STAGE_PENDING_VERIFICATION"))}'), map: null };
          }
          return null;
        },
      },
      // LOCAL CSS: wide result tables (asset applications) scroll sideways inside their box instead of being cut off, and long unbroken text wraps.
      {
        name: "local-wide-table-scroll",
        transformIndexHtml() {
          return [{ tag: "style", injectTo: "head", children: "html body .ground-container div:has(> table),html body .ground-container div:has(> span > table){overflow-x:auto !important;max-width:100% !important;-webkit-overflow-scrolling:touch}html body .ground-container table{min-width:760px}html body .ground-container table td,html body .ground-container table th{overflow-wrap:break-word}html body .ground-container table td:last-child,html body .ground-container table th:last-child{min-width:150px}" }];
        },
      },
      // LOCAL PATCH: only Vasai (pg.citya) can be chosen on the login page.
      {
        name: "local-login-city-filter",
        enforce: "pre",
        transform(code, id) {
          if (!id.replace(/\\/g, "/").endsWith("/modules/core/src/pages/employee/Login/login.js")) return null;
          const from = "const { data: cities, isLoading } = Digit.Hooks.useTenants();";
          if (!code.includes(from)) return null;
          return { code: code.replace(from, "const { data: _allCities, isLoading } = Digit.Hooks.useTenants();\n  const cities = (_allCities || []).filter((c) => c.code === 'pg.citya');"), map: null };
        },
      },
      // LOCAL CSS: login card heading was pulled up under the card edge (negative margin + fixed height); let the card size itself.
      {
        name: "local-login-layout-css",
        transformIndexHtml() {
          return [{ tag: "script", injectTo: "head-prepend", children: "try{if(localStorage.getItem('localLabelsVersion')!=='10'){Object.keys(localStorage).filter(function(k){return k.indexOf('Digit.Locale')===0}).forEach(function(k){localStorage.removeItem(k)});localStorage.setItem('localLabelsVersion','10')}}catch(e){}" }, { tag: "style", injectTo: "head", children: "html body .login-shell.login-shell--employee{overflow-y:auto !important;overflow-x:hidden !important}html body .login-shell.login-shell--employee .login-app-container{height:auto !important;min-height:0 !important;max-height:none !important;overflow:visible !important;margin-top:3vh !important;margin-bottom:3vh !important;padding-top:34px !important}html body .login-shell.login-shell--employee .login-panel__content{margin-top:0 !important}.pinned-services-header{display:none !important}div:has(> .back-btn2){gap:12px !important;margin-left:12px !important}html body div.back-btn2.back-btn2.back-btn2{display:inline-flex !important;align-items:center !important;gap:2px !important;background:#f4eef6 !important;border:1px solid #e0cfe4 !important;border-radius:18px !important;padding:6px 16px 6px 8px !important;margin:0 !important;height:auto !important;min-height:0 !important;cursor:pointer !important}html body div.back-btn2.back-btn2.back-btn2:hover{background:#e9dbed !important}html body div.back-btn2.back-btn2.back-btn2 svg{fill:#5a1166 !important;width:20px !important;height:20px !important}html body div.back-btn2.back-btn2.back-btn2 p{margin:0 !important;color:#5a1166 !important;font-weight:600 !important;font-size:15px !important;line-height:1 !important}.assetv2-index-spacing{display:none !important}ol.bread-crumb{margin:0 !important;padding:0 !important;display:flex;align-items:center}ol.bread-crumb .bread-crumb--item{margin:0 !important;display:inline-flex;align-items:center}ol.bread-crumb .bread-crumb--item a{color:#5a1166 !important;font-weight:600;font-size:15px;text-decoration:none;padding:5px 14px;border-radius:18px;border:1px solid #e0cfe4;background:#fff}ol.bread-crumb .bread-crumb--item a:hover{background:#f4eef6}" }];
        },
      },
    ],

    root: __dirname,

    cacheDir: path.resolve(__dirname, "node_modules/.vite"),

    base: "/upyog-ui/",

    define: {
      "process.env": JSON.stringify({
        ...env,
        NODE_ENV: mode,
      }),
    },

    resolve: {
      alias: moduleAliases,
      preserveSymlinks: true,
      dedupe: ["react", "react-dom", "@tanstack/react-query", "react-router-dom", "i18next", "react-i18next", "@nudmcdgnpm/digit-ui-react-components"],
    },

    esbuild: {
      loader: "jsx",
      include: /.*\.js$/,
      exclude: /node_modules/,
    },

    server: {
      port: 3001, host: "127.0.0.1",
      proxy,
      fs: {
        allow: [".."],
      },
      watch: {
        usePolling: true,
        interval: 300,
        include: [
          path.resolve(__dirname, "micro-ui-internals/packages/**"),
          path.resolve(__dirname, "src/**"),
        ],
        awaitWriteFinish: {
          stabilityThreshold: 100,
          pollInterval: 100,
        },
      },
      hmr: true,
    },

    build: {
      outDir: "build",
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks: {
            vendor: ["react", "react-dom", "react-router-dom"],
          },
        },
      },
    },


    optimizeDeps: {
      include: ["react", "react-dom", "react-router-dom", "@tanstack/react-query", "i18next", "react-i18next"],
      exclude: Object.keys(moduleAliases), // prevents double-bundling of local workspace packages
      esbuildOptions: {
        loader: { ".js": "jsx" },
      },
    },
  };
});
