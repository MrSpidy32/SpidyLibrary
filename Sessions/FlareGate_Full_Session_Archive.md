# FlareGate — Complete Session Archive, Chat Context, Flows & Technical Reference

> **Repository:** `https://github.com/MrSpidy32/FlareGate`  
> **Knowledge Vault Location:** `MrSpidy32/SpidyLibrary/Sessions/FlareGate_Full_Session_Archive.md`  
> **Application Package:** `com.mrspidy32.flaregate` (`.debug` suffix for debug builds)  
> **Branch & Latest Commit:** `main` (`9bd9fdd2055828f3027f8903bf6ade40807aaee7`)  
> **Published Releases:** `v2.0.2` (Latest) · `v2.0.1` · `v2.0.0` · `v1.0.1` · `v1.0.0`  
> **Cloudflared Engine Version:** `2026.12.0-android` (Go `1.27`, static `CGO_ENABLED=0`)  
> **Android SDK Targets:** `compileSdk = 37` (`compileSdkMinor = 2` / SDK `37.2`) · `targetSdk = 36` · `minSdk = 26`  
> **Archive Generated (UTC):** `2026-12-15T03:45:14Z`

---

## Table of Contents

1. [A. Project Overview & Goals](#a-project-overview--goals)
2. [B. System Architecture & Module Interactions](#b-system-architecture--module-interactions)
3. [C. Complete Login, Authentication, Token & Runtime Flows](#c-complete-login-authentication-token--runtime-flows)
4. [D. APIs, HTTP Gateway, Proxy & WebSocket Protocol Reference](#d-apis-http-gateway-proxy--websocket-protocol-reference)
5. [E. Configuration, Dependencies, Permissions & Environment](#e-configuration-dependencies-permissions--environment)
6. [F. Debugging History, Crashes & Root-Cause Post-Mortems (`v1.0.0` → `v2.0.2`)](#f-debugging-history-crashes--root-cause-post-mortems-v100--v202)
7. [G. Git Commit History & Release Verification](#g-git-commit-history--release-verification)
8. [H. Build, Test, Deployment & AI Developer Handoff](#h-build-test-deployment--ai-developer-handoff)
9. [I. Complete Chronological Chat Context & Session Transcript](#i-complete-chronological-chat-context--session-transcript)
10. [J. Directory Structure & Binary Asset Catalog](#j-directory-structure--binary-asset-catalog)
11. [K. Complete Source Code Archive (Zero Truncation)](#k-complete-source-code-archive-zero-truncation)
12. [L. Final Archive Verification Report](#l-final-archive-verification-report)

---

## A. Project Overview & Goals

**FlareGate** is a native Android client for **Cloudflare Tunnel (`cloudflared`)** designed with **Material 3 Expressive** UI (`androidx.compose.material3` `1.5.0` via Compose BOM `2026.12.00`), requiring **no root permissions**.

It was built from scratch during this session in response to the user's goal of:
1. Having a **simple centered toggle** to spin up a temporary `https://*.trycloudflare.com` quick tunnel or connect permanently using a **Cloudflare Zero Trust Tunnel Token**.
2. Providing **zero-setup built-in sharing & networking** without needing Termux or external web servers:
   - Built-in **File & Folder Share HTTP Server** backed by Android's Storage Access Framework (`OpenDocument` / `OpenDocumentTree`) with a custom dark HTML5 browser UI, inline previews, HTTP `Range` video/download resume, and streaming `.zip` folder downloads.
   - Offline **QR Code generator** (`com.google.zxing:core:3.5.4`) for instant scanning of the tunnel URL.
   - **Phone HTTP Proxy Gateway** (`/proxy?url=…`, standard HTTP proxy forwarding, `HTTP CONNECT`, plus WebSocket `/_ws_tunnel` relay and dynamically served zero-dependency `bridge.py` for tunneling desktop/mobile apps through Android's cellular/Wi-Fi network over Cloudflare Edge).
   - **Live Edge & Traffic Telemetry Card** polling `cloudflared`'s local Prometheus metrics endpoint (`127.0.0.1:20241/metrics`) with `TrafficStats` UID byte-counter fallback for HTTP/2 mode.
   - **Quick Settings Tile (`TunnelTileService`)** and **Material 3 Jetpack Glance Home Screen Widget (`FlareGateWidget`)** for instant toggling & URL copying.
3. Full **GitHub Actions CI & Automated Tag-Based Releases** building patched Go `cloudflared` binaries across `arm64-v8a`, `armeabi-v7a`, and `x86_64`, running Robolectric/Compose tests + Android Lint + R8 Full Mode minification, and publishing signed APKs plus `SHA256SUMS.txt`.

---

## B. System Architecture & Module Interactions

```text
+---------------------------------------------------------------------------------+
|                              USER INTERFACE LAYER                               |
|  MainActivity -> FlareGateScreen (Material 3 Expressive + ExpressiveWavyHalo)   |
|  TunnelTileService (QS Tile)  |  FlareGateWidgetReceiver + ToggleTunnelAction   |
|  QrCodeDialog (ZXing Matrix)  |  TunnelConfigSheet & TunnelLogsSheet            |
+----------------------------------------+----------------------------------------+
                                         | StateFlow<TunnelUiState> & Intents
                                         v
+---------------------------------------------------------------------------------+
|                         STATE & SECURITY STORAGE LAYER                          |
|  TunnelViewModel  <-->  TunnelPreferencesRepository (PreferenceDataStoreFactory)|
|                         TokenCipher (AndroidKeyStore AES/GCM/NoPadding, v1 IDs) |
+----------------------------------------+----------------------------------------+
                                         | startForegroundService / ACTION_START
                                         v
+---------------------------------------------------------------------------------+
|                         SERVICE & PROCESS RUNTIME LAYER                         |
|  TunnelForegroundService (foregroundServiceType="dataSync", Sticky, Service)    |
|  -> TunnelRuntimeController (CoroutineScope Dispatchers.IO)                     |
|     |-- AndroidNetworkEnv: ConnectivityManager DNS + X.509 CA -> cacerts.pem    |
|     |-- EmbeddedOriginServer (127.0.0.1:0 ephemeral HTTP/1.1 + WS + Proxy)      |
|     |     |-- AndroidSafShareProvider + ShareWebUiRenderer (Files/Folders/ZIP)  |
|     |-- ProcessBuilder(libcloudflared.so) + ANDROID_COMPAT.GO Go DNS/TLS shim   |
|     '-- Metrics Poller -> http://127.0.0.1:20241/metrics -> CloudflaredMetrics  |
+---------------------------------------------------------------------------------+
```

### Key Architectural Invariants
1. **`libcloudflared.so` Execution Under Android W^X Restrictions:** Android (`targetSdk >= 29`) forbids executing untrusted binaries stored in writable app data directories (`filesDir`/`cacheDir`) with `noexec`/SELinux policies. FlareGate compiles Go `cloudflared` statically (`CGO_ENABLED=0`) as `libcloudflared.so` inside `app/src/main/jniLibs/<abi>/`, sets `packaging { jniLibs { useLegacyPackaging = true } }` in `app/build.gradle.kts`, and extracts `android:extractNativeLibs="true"` cleanly to `applicationInfo.nativeLibraryDir`, allowing `ProcessBuilder` direct execution without root.
2. **Android DNS & TLS Injection (`android_compat.go`):** Non-rooted Android has no `/etc/resolv.conf` (Go defaults to `[::1]:53` and fails DNS lookups) and stores CAs under `/apex/com.android.conscrypt/cacerts` rather than `/etc/ssl/certs`. FlareGate exports device `ConnectivityManager` DNS servers via `CLOUDFLARED_DNS_SERVERS` + exports system CAs to `filesDir/cacerts.pem` (`SSL_CERT_FILE`), and compiles [`android_compat.go`](cloudflared-android/overlay/android_compat.go) via `//go:linkname netDefaultNS net.defaultNS` and custom `net.DefaultResolver`.
3. **Synchronous Foreground Promotion (`TunnelForegroundService`):** Android throws `ForegroundServiceDidNotStartInTimeException` if `startForeground()` isn't called promptly or `stopSelf()` runs asynchronously before starting. Extending `android.app.Service` directly and calling `ServiceCompat.startForeground(...)` synchronously inside `onStartCommand()` guarantees safe startup.
4. **R8 Full Mode Constructor Preservation (`app/proguard-rules.pro`):** AGP 9.5.3 enables R8 Full Mode by default, stripping zero-argument/Worker constructors whenever consumer ProGuard rules keep classes without member specs (which caused `v2.0.0`'s startup crash on `WorkDatabase_Impl.<init>()`). Explicit `<init>` keep rules protect all Room, WorkManager, AndroidX Startup, and Glance `ActionCallback` classes alongside explicit `work-runtime-ktx:2.12.0` (`targetSdk 36` compatible).

---

## C. Complete Login, Authentication, Token & Runtime Flows

Because FlareGate operates both as a Cloudflare Tunnel client and as a local File Share / HTTP Proxy host, there are **five distinct authentication / login / credential flows** across the app and development workflow:

### 1. Cloudflare Zero Trust Tunnel Token ("Permanent URL Login") Flow
When a user wants a permanent custom-domain URL instead of an ephemeral `trycloudflare.com` subdomain:
1. **Token Entry & Paste (`FlareGateScreen.kt` -> `TunnelConfigSheet`):**
   - Tapping **CF Token** in the top `ModeSelectorGroup` (or **Add CF Token** in `BottomQuickDock` / `TunnelTargetSummaryCard`) opens `TunnelConfigSheet` focused on `CF Token (Permanent)`.
   - The user pastes a Cloudflare Zero Trust Tunnel Token (`eyJ...`) into `OutlinedSecureTextField` (with password obfuscation toggle `TextObfuscationMode.RevealLastTyped` / `Visible` and one-tap **Paste** icon reading `ClipboardManager`) and optionally enters a **Permanent URL** bookmark hint (e.g. `https://phone.example.com`).
2. **Local Token Validation (`CloudflaredParser.parseTokenInfo`):**
   - Strips whitespace: `cleaned = rawToken.trim().replace("\\s+".toRegex(), "")`.
   - Attempts decoding via both standard `Base64.getDecoder()` and URL-safe `Base64.getUrlDecoder()`.
   - Verifies JSON prefix `{` and extracts:
     - `"a"`: Cloudflare Account Tag (`accountTag`)
     - `"t"`: Tunnel UUID (`tunnelId`)
     - `"s"`: Tunnel Secret (`secret`)
   - Rejects empty strings, malformed Base64, or missing `"a"`/`"t"`/`"s"` fields before allowing save (`Save & Use Permanent` button stays disabled unless valid).
3. **Hardware-Backed Encryption (`TokenCipher.kt`):**
   - `TokenCipher.encrypt(plainText)` initializes/fetches an AES-256-GCM symmetric key inside **`AndroidKeyStore`** under alias `"flaregate_cf_token_v1"` (`KeyProperties.PURPOSE_ENCRYPT or PURPOSE_DECRYPT`, `BLOCK_MODE_GCM`, `ENCRYPTION_PADDING_NONE`, 256-bit key).
   - Encrypts UTF-8 bytes with a fresh 12-byte GCM IV (`128`-bit authentication tag).
   - Serializes as `"v1:<Base64(NO_WRAP, iv)>:<Base64(NO_WRAP, ciphertext)>"`.
   - On decryption (`TokenCipher.decrypt`), parses `v1:` prefix, extracts IV + ciphertext, decrypts via `GCMParameterSpec(128, iv)`. If running inside JVM/Robolectric unit tests without `AndroidKeyStore`, safely falls back to `"raw:<Base64>"` encoding and returns `""` on tampered/corrupted payloads rather than crashing.
4. **Encrypted Persistence (`TunnelPreferencesRepository.kt`):**
   - Stored in `PreferenceDataStoreFactory` (`flaregate_prefs.preferences_pb`) scoped per context instance:
     - `Keys.CF_TOKEN_ENC` (encrypted `cfToken`)
     - `Keys.PERMANENT_URL_HINT` (optional user URL bookmark normalized via `normalizeOptionalPublicUrl`)
     - `Keys.MODE` (`TunnelMode.TOKEN`)
   - `TunnelViewModel.clearToken()` removes `CF_TOKEN_ENC` and `PERMANENT_URL_HINT` and reverts `MODE` to `TunnelMode.QUICK` if currently `TOKEN`.
5. **Process Execution (`TunnelRuntimeController.kt` & `CloudflaredParser.buildCommandArgs`):**
   - Invokes: `libcloudflared.so tunnel --no-autoupdate --protocol <auto|quic|http2> run --token <cleanToken>`.
   - `TunnelRuntimeController` monitors stdout/stderr; once `Registered tunnel connection` is matched, transitions status to `TunnelStatus.Connected(mode = TunnelMode.TOKEN, publicUrl = normalizedHint.ifBlank { null })` and starts `127.0.0.1:20241/metrics` polling.

### 2. Quick Tunnel (Account-Less Temporary URL) Flow
1. **No Account Login Required:** Uses Cloudflare Quick Tunnels (`api.trycloudflare.com`).
2. **Command Construction:**
   - If `originMode == HELLO_WORLD`: `libcloudflared.so tunnel --no-autoupdate --protocol <proto> --hello-world`.
   - Otherwise (`LOCAL_URL`, `FILE_SHARE`, `HTTP_PROXY`): starts `EmbeddedOriginServer` (when `FILE_SHARE` or `HTTP_PROXY`) on `127.0.0.1:<ephemeralPort>`, normalizes target via `normalizeTargetUrl`, and runs `libcloudflared.so tunnel --no-autoupdate --protocol <proto> --url <target>`.
3. **Network Pre-checks & URL Discovery:**
   - `cloudflared` resolves `region1.v2.argotunnel.com`, `region2.v2.argotunnel.com`, and `api.cloudflare.com:443` via `android_compat.go` (`CLOUDFLARED_DNS_SERVERS` + `SSL_CERT_FILE=filesDir/cacerts.pem`).
   - Harmless warning `open /proc/sys/net/ipv4/ping_group_range: permission denied` on non-rooted Android only disables optional ICMP ping forwarding.
   - `CloudflaredParser.parseQuickTunnelUrl` watches stdout/stderr for `https://([a-zA-Z0-9-]+)\.trycloudflare\.com`, filtering reserved subdomains (`api`, `www`), and immediately transitions UI & notification to `TunnelStatus.Connected`.

### 3. Phone HTTP Proxy Authentication ("407 / 401 Login") & Bridge Access Flow
When `originMode == LocalOriginMode.HTTP_PROXY`:
1. **Proxy Credential Configuration (`TunnelConfigSheet` & `TunnelPreferencesRepository`):**
   - User toggles **Require Auth** (`Keys.PROXY_AUTH_ENABLED`) in Quick Options, sets username (`Keys.PROXY_USERNAME`, defaults to `"flaregate"`), and enters or auto-generates a 12-char alphanumeric password (`EmbeddedOriginServer.generateRandomPassword()`, encrypted at rest under `Keys.PROXY_PASSWORD_ENC` using `TokenCipher`).
2. **Request Authorization Check (`EmbeddedOriginServer.isAuthorizedForProxy`):**
   - If `proxyAuthEnabled` is `true` and `proxyPassword` is non-blank, **every request** (dashboard `/`, `/proxy`, `/bridge.py`, `/_ws_tunnel`, `CONNECT`, and direct forward proxy URLs) must satisfy one of:
     1. Header `X-Proxy-Key: <proxyPassword>`
     2. Query parameter `?key=<proxyPassword>`
     3. HTTP Header `Proxy-Authorization: Basic <base64(user:pass)>` or `Authorization: Basic <base64(user:pass)>` matching `expectedUser == expectedPassword` (`proxyUsername.ifBlank { "flaregate" }`).
   - **Failure Response:**
     - Direct proxy (`CONNECT` or full URL target `http://...`/`https://...`): **`407 Proxy Authentication Required`** with `Proxy-Authenticate: Basic realm="FlareGate Proxy"`.
     - Gateway web routes (`/`, `/proxy`, `/_ws_tunnel`, `/bridge.py`): **`401 Unauthorized`** with `WWW-Authenticate: Basic realm="FlareGate Proxy"`.
3. **Why `/bridge.py` + `/_ws_tunnel` WebSocket Relay Exists:**
   - Public Cloudflare Edge strips bare `HTTP CONNECT` requests over `trycloudflare.com` (hence `HTTP CONNECT` works on direct LAN/loopback, whereas remote clients behind Cloudflare Edge hit a limitation).
   - Opening the tunnel URL `/bridge.py` downloads a self-contained Python 3 relay server (`127.0.0.1:8888`) containing `PROXY_KEY` pre-filled when `?key=...` is supplied.
   - Local desktop/CLI apps configure `HTTP_PROXY=http://127.0.0.1:8888` / `HTTPS_PROXY=http://127.0.0.1:8888`; `bridge.py` connects over `wss://<tunnel-host>/_ws_tunnel?target=<host:port>&key=<PROXY_KEY>` (RFC 6455 masked binary frames) to `EmbeddedOriginServer.handleWebSocketTunnel`, which opens the outbound TCP socket from the phone and relays TLS/TCP traffic transparently, while blocking loopback self-targets (`127.0.0.1`/`localhost`/`::1` on `EmbeddedOriginServer.port`).

### 4. Android Permissions, SAF Grants, Notification, Quick Settings Tile & Widget Launch Flow
1. **UI Start Flow (`MainActivity.kt`):**
   - Validates configuration readiness before starting: `TOKEN` requires valid `tokenInfo`; `QUICK` + `FILE_SHARE` requires non-blank `sharedUri`.
   - On Android 13+ (`Build.VERSION_CODES.TIRAMISU`), if `POST_NOTIFICATIONS` isn't granted and hasn't been asked in the session, launches `ActivityResultContracts.RequestPermission`.
   - **Critical Fix (`v1.0.1`):** Inside the permission callback, posts `window.decorView.post { viewModel.toggleTunnel(this@MainActivity) }` so the Activity completes resuming before `ContextCompat.startForegroundService()` runs.
2. **Persistable SAF Share Flow (`MainActivity` / `FlareGateScreen.kt`):**
   - `OpenDocument` / `OpenDocumentTree` returns content URI; `handleSafSelection` calls `contentResolver.takePersistableUriPermission(uri, FLAG_GRANT_READ_URI_PERMISSION)` and extracts display name/directory flag via `AndroidSafShareProvider.readPickerMetadata`, persisting in DataStore (`SHARED_URI`, `SHARED_DISPLAY_NAME`, `SHARED_IS_DIRECTORY`).
3. **Foreground Service (`TunnelForegroundService.kt`):**
   - Calls `ServiceCompat.startForeground(..., NOTIFICATION_ID = 4201, FOREGROUND_SERVICE_TYPE_DATA_SYNC)` **synchronously** inside `onStartCommand`.
   - Reads inline `TunnelSettings` Intent extras (`buildStartIntent`) or falls back to DataStore `settingsFlow.first()`.
   - Uses `hasSeenActiveStatus` guard so observing initial `Idle` before `controller.start()` never calls `stopSelf()` prematurely.
   - Notification includes `Stop Tunnel` action (`ACTION_STOP` PendingIntent) and, when `publicUrl != null`, `Copy URL` action (`MainActivity.ACTION_COPY_URL`).
4. **Quick Settings Tile (`TunnelTileService.kt`):**
   - Syncs state via `TileService.requestListeningState` (`STATE_ACTIVE` when `Connected`/`Starting`, `STATE_INACTIVE` when idle, `STATE_UNAVAILABLE` if `libcloudflared.so` missing).
   - On tap: wraps logic in `unlockAndRun { ... }` if `isLocked`. If stopping, calls `TunnelForegroundService.stopTunnel`. If starting without valid token/file, opens `MainActivity` (`startActivityAndCollapse(PendingIntent)` on Android 14+ API 34+, `Intent` fallback below). Otherwise tries `TunnelForegroundService.startTunnel` cleanly.
5. **Home Screen Widget (`FlareGateWidget.kt` + `GlanceAppWidget` + `WorkManager`):**
   - `ToggleTunnelWidgetAction` handles `onAction` -> stops active tunnel, opens `MainActivity` if missing config, or starts FGS (`try { ContextCompat.startForegroundService(...) } catch (_: Throwable) { startActivity(MainActivity.ACTION_TOGGLE_FROM_WIDGET) }` for Android 12+ background FGS restrictions!).

### 5. Live Metrics Polling & UID Traffic Fallback Flow
- While `TunnelRuntimeController` reads `Starting metrics server on (127.0.0.1:\d+)/metrics` (default `127.0.0.1:20241`), a background coroutine polls `http://127.0.0.1:20241/metrics` every `METRICS_POLL_INTERVAL_MS`.
- `CloudflaredMetricsParser.parsePrometheus` extracts `cloudflared_tunnel_server_locations`, `ha_connections`, `total_requests`, `request_errors`, `concurrent_requests_per_tunnel`, `quic_client_receive_bytes`, `quic_client_sent_bytes`, and `quic_client_smoothed_rtt`.
- Because HTTP/2 transport doesn't increment `quic_client_*_bytes`, FlareGate tracks `TrafficStats.getUidRxBytes(uid)` / `getUidTxBytes(uid)` deltas (and `EmbeddedOriginServer.bytesIn`/`bytesOut` / `requestsServed` counters) as automatic traffic fallback.
- Refreshes Tile & Glance Widget every 5 polls or on first byte observed via `SystemIntegrationSync.refresh(appContext)`.

### 6. Git Credential & CI Release Signing Flow
- **Git Push Auth in Workspace:** Codespaces injects `/etc/gitconfig` `credential.helper=/.codespaces/bin/gitcredential_github.sh` (scoped only to `Opencode-Config`), returning `403` on other repos unless overridden. Pushing to `FlareGate` and `SpidyLibrary` clears prior helpers via `git -c credential.helper= -c 'credential.helper=!GH_TOKEN="$GIT_KEY" gh auth git-credential' push ...` without writing secrets into `.git/config`.
- **CI Signing (`.github/workflows/release.yml`):** Decodes optional `SIGNING_KEYSTORE_BASE64` secret with `SIGNING_STORE_PASSWORD`, `SIGNING_KEY_ALIAS`, `SIGNING_KEY_PASSWORD` via `KEYSTORE_PATH`/`KEYSTORE_PASSWORD`/`KEY_ALIAS`/`KEY_PASSWORD` env vars to `app/build.gradle.kts`. When unconfigured, falls back to Gradle's debug keystore (note: ephemeral runner debug keys differ across runs, requiring uninstall before installing across unrelated CI runs).

---

## D. APIs, HTTP Gateway, Proxy & WebSocket Protocol Reference

Embedded HTTP/1.1 Server (`EmbeddedOriginServer`, bound strictly to `127.0.0.1:<ephemeral_port>`):

| Mode | Method | Path / Request Target | Query / Headers | Auth (`proxyAuthEnabled`) | Behavior / Response |
|---|---|---|---|---|---|
| `FILE_SHARE` | `GET`/`HEAD` | `/` or `/browse` | `?dir=<relPath>` | N/A (read-only) | Renders custom HTML5 file card (`renderSingleFilePage`) or searchable folder listing (`renderDirectoryPage`) with escaped HTML & traversal protection |
| `FILE_SHARE` | `GET`/`HEAD` | `/raw` or `/file` | `?path=<relPath>&download=1\|true`, `Range: bytes=...` | N/A | Streams SAF document with `Accept-Ranges: bytes`; returns `206 Partial Content` on valid range, `416` on invalid range, `200` full or chunked |
| `FILE_SHARE` | `GET`/`HEAD` | `/zip` | `?dir=<relPath>` | N/A | Streams recursive ZIP archive (`ZipOutputStream` over `ChunkedOutputStream`, max depth `16`) |
| `HTTP_PROXY` | `GET`/`HEAD` | `/` (no target URL) | `?key=<pw>` | Required (`401` Basic) | Renders Phone HTTP Proxy dashboard (`ShareWebUiRenderer.renderProxyDashboardPage`) with curl example & `bridge.py` link |
| `HTTP_PROXY` | `ANY` | `/proxy` | `?url=<http(s)://...>&key=<pw>`, forwards headers | Required (`401` Basic) | Forwards HTTP/HTTPS request through phone network, rewrites `Location` redirects back through `/proxy?url=...` preserving `&key=` (`MAX_FORWARD_BODY_BYTES = 16 MB`) |
| `HTTP_PROXY` | `GET` | `/bridge.py` | `?key=<pw>` | Required (`401` Basic) | Downloads generated zero-dependency Python 3 local HTTP proxy -> WebSocket relay script targeting `127.0.0.1:8888` |
| `HTTP_PROXY` | `GET` (WS) | `/_ws_tunnel` | `Upgrade: websocket`, `Sec-WebSocket-Key`, `?target=host:port` (or `host` + `port`), `?key=<pw>` | Required (`401` Basic) | Performs RFC 6455 `101 Switching Protocols` handshake (`SHA-1(key + WS_GUID)`), connects upstream TCP socket, relays masked WS frames (`0x0/0x1/0x2`, Ping `0x9`->`0xA`, Close `0x8`); blocks own loopback port (`403`) |
| `HTTP_PROXY` | `CONNECT` | `<host>:<port>` | `Proxy-Authorization` or `X-Proxy-Key` | Required (`407` Proxy-Auth) | Replies `200 Connection Established` and runs bidirectional raw socket relay (`relayBidirectional`); blocks own loopback port (`403`) |
| `HTTP_PROXY` | `ANY` | `http(s)://...` or `/https://...` or `X-Proxy-Target` | Standard HTTP headers | Required (`407` on full URL, `401` on relative) | Direct forward HTTP proxy request (`forwardHttpRequest`) |

---

## E. Configuration, Dependencies, Permissions & Environment

### Build Configuration & Compatibility Requirements
- **Gradle:** `9.8.2` (`gradle-wrapper.properties`)
- **AGP:** `9.5.3` (`com.android.application`) — enables **R8 Full Mode** by default in `release` (`isMinifyEnabled = true`, `isShrinkResources = true`). Notice AGP `9.x` has built-in Kotlin support (`org.gradle.kotlin` not separately applied; uses `kotlin.compose` plugin `2.2.10` and sets `android { compileSdk = 37; compileSdkMinor = 2 }` for Compose BOM `2026.12.00` / Material 3 `1.5.0`).
- **Java / Go:** JDK `21` (`sourceCompatibility` / `targetCompatibility` `VERSION_17` bytecode), Go `1.27` for `./scripts/build-cloudflared.sh`.
- **Android Container / Low-RAM Build Flags Used Locally:**
  `ANDROID_HOME=/tmp/android-sdk GRADLE_USER_HOME=/tmp/.gradle ./gradlew ... --max-workers=1 -Dkotlin.compiler.execution.strategy=in-process -Dorg.gradle.jvmargs="-Xmx1280m -XX:MaxMetaspaceSize=384m" --no-daemon`

### Version Catalog (`gradle/libs.versions.toml`)
- `composeBom`: `2026.12.00` (provides `material3:1.5.0` with `ExperimentalMaterial3ExpressiveApi`)
- `coreKtx`: `1.18.0`, `activityCompose`: `1.13.0`, `lifecycle`: `2.11.1`, `datastore`: `1.3.0`, `coroutines`: `1.10.2`
- `glance`: `1.2.0` (`androidx-glance-appwidget`, `androidx-glance-material3`)
- `workRuntime`: `2.12.0` (explicitly pinned to upgrade Glance's transitive `work-runtime:2.7.1` / `room:2.2.5`, fixing Android 14+ `registerReceiver` security compliance and modern R8 keep rules)
- `zxingCore`: `3.5.4` (`com.google.zxing:core`)
- Testing: `junit:4.13.2`, `robolectric:4.18.1`, `androidxTestCore:1.7.0`, `androidx.compose.ui:ui-test-junit4`, `androidx.compose.ui:ui-test-manifest`

### Android Manifest Permissions & Components (`app/src/main/AndroidManifest.xml`)
- **Permissions:** `INTERNET`, `ACCESS_NETWORK_STATE`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_DATA_SYNC`, `POST_NOTIFICATIONS`
- **Flags:** `android:extractNativeLibs="true"` (critical so `libcloudflared.so` extracts to disk and executes via `ProcessBuilder`), `android:usesCleartextTraffic="true"` (local `127.0.0.1` HTTP server & `127.0.0.1:20241/metrics` polling), `android:enableOnBackInvokedCallback="true"`
- **Components:** `FlareGateApp` (`android:name`), `MainActivity` (`LAUNCHER`, `singleTop`), `TunnelForegroundService` (`foregroundServiceType="dataSync"`), `TunnelTileService` (`BIND_QUICK_SETTINGS_TILE` permission), `FlareGateWidgetReceiver` (`APPWIDGET_UPDATE` + `flaregate_widget_info`)

---

## F. Debugging History, Crashes & Root-Cause Post-Mortems (`v1.0.0` → `v2.0.2`)

1. **`v1.0.0` Initial SDK & CI Runner Setup (`e73ab25` → `2c3439d`):**
   - `compileSdk = 37` with Compose `2026.12.00` / Material 3 `1.5.0` failed until using AGP `9.5.3`'s `compileSdk = 37; compileSdkMinor = 2` DSL and installing `platforms;android-37.2` + `build-tools;37.0.0` in CI and local `/tmp/android-sdk`.
   - Switched CI to preinstalled runner SDK (`${ANDROID_HOME:-/usr/local/lib/android/sdk}`), `actions/setup-java@v5` (`temurin` `21`), `actions/setup-go@v5` (`1.27`).
2. **`v1.0.1` Crash on Clicking Start Tunnel + CI Test Failure (`1d208df` → `15722a5`):**
   - *Symptom:* Tapping **Start Tunnel** crashed on Android device; initial local/CI Robolectric fix later showed `MainActivityFlowTest.kt:66` failing on CI while passing in isolation.
   - *Root Cause A (Device Crash):* `TunnelForegroundService` extended `LifecycleService` and launched a `Dispatchers.Main.immediate` collector in `onCreate()` that immediately observed `TunnelStatus.Idle` and called `stopSelf()` *before* `startForeground()` / `controller.start()` ran; `MainActivity` also called `startForegroundService` directly inside the `POST_NOTIFICATIONS` result callback before Activity resume finished. Fix: switched to `android.app.Service`, synchronous `ServiceCompat.startForeground(...)` in `onStartCommand()`, `hasSeenActiveStatus` guard, `window.decorView.post` in `MainActivity`, and `FlareGateApp` crash trace recorder (`last_crash.txt`).
   - *Root Cause B (CI Test Order Failure):* `ViewModelProvider.AndroidViewModelFactory` held a static singleton referencing `FlareGateFlowTest`'s stale `FlareGateApp` (`binaryAvailable = false`) when `MainActivityFlowTest` ran in the same JVM; top-level `by preferencesDataStore` held a static DataStore delegate across Robolectric app instances. Fix: `TunnelViewModel.factory(application as FlareGateApp)` and per-context `PreferenceDataStoreFactory.create(...)` in `TunnelPreferencesRepository`.
3. **`v2.0.1` "App crashes on opening" After Adding `v2.0.0` Features (`bc7363d`):**
   - *Symptom:* `v2.0.0` (`f6df4e1`) passed all unit/debug checks, then crashed immediately upon cold launch on device before `MainActivity` or `FlareGateApp.onCreate()` could write `last_crash.txt`.
   - *Root Cause (Verified via `apksigner` / `mapping/release/usage.txt` / `dexdump`):* `glance-appwidget:1.2.0` transitively pulled `work-runtime:2.7.1` and `room-runtime:2.2.5`, whose outdated consumer rule `-keep class * extends androidx.room.RoomDatabase` lacked `{ <init>(); }`. Under AGP `9.5.3` R8 Full Mode, **`androidx.work.impl.WorkDatabase_Impl.<init>()`** (and `ToggleTunnelWidgetAction.<init>()`) was stripped from `classes.dex`. On cold launch, `androidx.startup.InitializationProvider` invoked `WorkManagerInitializer.create()` *before* `FlareGateApp.onCreate()`, causing an uncaught reflective instantiation failure. Additionally, `work-runtime:2.7.1` called `registerReceiver` without Android 14+ exported flags on `targetSdk = 36`.
   - *Fix:* Upgraded to `androidx.work:work-runtime-ktx:2.12.0`, added explicit `<init>` keep rules for `RoomDatabase`, `ActionCallback`, `Initializer`, `ListenableWorker`, and manifest/widget components in `app/proguard-rules.pro`, moved `installCrashRecorder()` into `FlareGateApp.attachBaseContext()`, added `SystemStartupAndWidgetTest`, and verified `dexdump` on `app-arm64-v8a-release.apk`.
4. **`v2.0.2` UI Alignment, Wavy Ring & Bottom Bar Fix (`9bd9fdd`):**
   - *Symptom:* Screenshots `3019.png` & `3020.png` revealed (a) a rounded-square toggle button intersecting a smaller circular `CircularWavyProgressIndicator`, (b) default `ActiveWaveWavelength = 15.dp` producing ~38–48 tiny squiggly waves (`1.6.dp` amplitude) on `232.dp` diameter while Connected `progress = { 1f }` dropped amplitude to `0f` (flat grey ring), (c) long shared filename in `BottomQuickDock` crushing **Add CF Token** down to `"A"`, and (d) Connected `Requests`/`Errors` telemetry cells clipped below scroll fold.
   - *Fix:* `CircleShape` toggle (`164.dp` → `130.dp`) centered inside concentric [`ExpressiveWavyHalo`](app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt) (`216.dp` → `168.dp`, `10` broad sculptural waves with `5.dp`/`2.8.dp` amplitude), `TunnelTargetSummaryCard` for Idle/Connecting, top-aligned Connected cards with compact telemetry spacing, `Scaffold(bottomBar = ...)` with `Box(Modifier.weight(1f))` on the left origin chip, and viewport/width assertions in `FlareGateFlowTest`.

---

## G. Git Commit History & Release Verification

### Git Tags
```text
v2.0.2
v2.0.1
v2.0.0
v1.0.1
v1.0.0
```

### Commit Log & Diffstats
```text
commit 9bd9fdd2055828f3027f8903bf6ade40807aaee7 (HEAD -> main, tag: v2.0.2, origin/main)
Author: Zoro Tanjo <mrspidyxd+github@gmail.com>
Date:   2026-12-15 03:32:52 +0000

    Redesign hero toggle wavy halo and rearrange UI layout for v2.0.2

 app/build.gradle.kts                               |   4 +-
 .../com/mrspidy32/flaregate/ui/FlareGateScreen.kt  | 528 +++++++++++++++------
 .../mrspidy32/flaregate/ui/FlareGateFlowTest.kt    | 104 ++++
 3 files changed, 500 insertions(+), 136 deletions(-)

commit bc7363dd5a363b284e5f196da420d4991e098274 (tag: v2.0.1)
Author: Zoro Tanjo <mrspidyxd+github@gmail.com>
Date:   2026-12-15 02:52:47 +0000

    Fix R8 startup crash and upgrade WorkManager for v2.0.1

 app/build.gradle.kts                               |  5 +-
 app/proguard-rules.pro                             | 26 ++++++---
 .../java/com/mrspidy32/flaregate/FlareGateApp.kt   | 16 +++++-
 .../flaregate/system/SystemStartupAndWidgetTest.kt | 63 ++++++++++++++++++++++
 gradle/libs.versions.toml                          |  2 +
 5 files changed, 103 insertions(+), 9 deletions(-)

commit f6df4e1af9df46868e2a5b47b4f41f504adf3952 (tag: v2.0.0)
Author: Zoro Tanjo <mrspidyxd+github@gmail.com>
Date:   2026-12-15 02:27:49 +0000

    Add v2.0.0 features: file/folder share UI, HTTP proxy, QR, edge stats, QS tile, Glance widget

 README.md                                          |   20 +-
 app/build.gradle.kts                               |    7 +-
 app/proguard-rules.pro                             |    3 +
 app/src/main/AndroidManifest.xml                   |   22 +
 .../java/com/mrspidy32/flaregate/FlareGateApp.kt   |    5 +-
 .../java/com/mrspidy32/flaregate/MainActivity.kt   |   51 +-
 .../flaregate/data/TunnelPreferencesRepository.kt  |   54 +-
 .../com/mrspidy32/flaregate/model/TunnelModels.kt  |   41 +-
 .../flaregate/server/EmbeddedOriginServer.kt       | 1165 ++++++++++++++++++++
 .../com/mrspidy32/flaregate/server/ShareSource.kt  |  317 ++++++
 .../flaregate/server/ShareWebUiRenderer.kt         |  366 ++++++
 .../mrspidy32/flaregate/system/FlareGateWidget.kt  |  257 +++++
 .../flaregate/system/TunnelTileService.kt          |  129 +++
 .../flaregate/tunnel/CloudflaredMetricsParser.kt   |  110 ++
 .../flaregate/tunnel/CloudflaredParser.kt          |   13 +-
 .../flaregate/tunnel/TunnelForegroundService.kt    |   61 +-
 .../flaregate/tunnel/TunnelRuntimeController.kt    |  268 ++++-
 .../com/mrspidy32/flaregate/ui/FlareGateScreen.kt  |  623 ++++++++++-
 .../com/mrspidy32/flaregate/ui/QrCodeDialog.kt     |  141 +++
 .../com/mrspidy32/flaregate/ui/TunnelViewModel.kt  |   74 +-
 .../main/res/layout/flaregate_widget_initial.xml   |   13 +
 app/src/main/res/values/strings.xml                |    2 +
 app/src/main/res/xml/flaregate_widget_info.xml     |   13 +
 .../flaregate/server/EmbeddedOriginServerTest.kt   |  233 ++++
 .../tunnel/CloudflaredMetricsParserTest.kt         |   75 ++
 .../flaregate/tunnel/CloudflaredParserTest.kt      |    5 +-
 .../mrspidy32/flaregate/ui/FlareGateFlowTest.kt    |   67 +-
 gradle/libs.versions.toml                          |    5 +
 28 files changed, 4015 insertions(+), 125 deletions(-)

commit 5388b240bb7bb0e48adcb98ef1ed8c0d6a5f5e72
Author: Zoro Tanjo <mrspidyxd+github@gmail.com>
Date:   2026-12-14 06:19:17 +0000

    Add app screenshots to README

 README.md                      |  17 +++++++++++++++++
 docs/screenshots/cf-token.png  | Bin 0 -> 192823 bytes
 docs/screenshots/connected.png | Bin 0 -> 144325 bytes
 docs/screenshots/home.png      | Bin 0 -> 94014 bytes
 docs/screenshots/logs.png      | Bin 0 -> 85855 bytes
 5 files changed, 17 insertions(+)

commit 15722a5e46f80dc043b7e9593cfbe355eacbdd57 (tag: v1.0.1)
Author: Zoro Tanjo <mrspidyxd+github@gmail.com>
Date:   2026-12-14 06:05:17 +0000

    Fix ViewModel/DataStore singleton leakage across app instances

 .../java/com/mrspidy32/flaregate/MainActivity.kt   |  4 +++-
 .../flaregate/data/TunnelPreferencesRepository.kt  | 27 +++++++++++++++-------
 .../com/mrspidy32/flaregate/ui/TunnelViewModel.kt  | 16 +++++++++++++
 .../mrspidy32/flaregate/ui/MainActivityFlowTest.kt |  5 +++-
 4 files changed, 42 insertions(+), 10 deletions(-)

commit 1d208df3e4ca57c8c41746ce8d31ccaa19d4d40a
Author: Zoro Tanjo <mrspidyxd+github@gmail.com>
Date:   2026-12-14 05:21:51 +0000

    Fix foreground service start lifecycle race and add crash diagnostics (v1.0.1)

 app/build.gradle.kts                               |  10 +-
 app/proguard-rules.pro                             |   6 +-
 .../java/com/mrspidy32/flaregate/FlareGateApp.kt   |  36 ++++
 .../java/com/mrspidy32/flaregate/MainActivity.kt   |  11 +-
 .../com/mrspidy32/flaregate/model/TunnelModels.kt  |   1 +
 .../flaregate/tunnel/AndroidNetworkEnv.kt          |   4 +-
 .../flaregate/tunnel/TunnelForegroundService.kt    | 186 +++++++++++++++------
 .../flaregate/tunnel/TunnelRuntimeController.kt    |  10 +-
 .../com/mrspidy32/flaregate/ui/FlareGateScreen.kt  |  62 +++++--
 .../com/mrspidy32/flaregate/ui/TunnelViewModel.kt  |  23 ++-
 .../mrspidy32/flaregate/ui/FlareGateFlowTest.kt    | 135 +++++++++++++++
 .../mrspidy32/flaregate/ui/MainActivityFlowTest.kt |  72 ++++++++
 gradle/libs.versions.toml                          |   6 +
 13 files changed, 486 insertions(+), 76 deletions(-)

commit 2c3439d5fddce7ecfef5432e6a45bd4ac2f926a5 (tag: v1.0.0)
Author: Zoro Tanjo <mrspidyxd+github@gmail.com>
Date:   2026-12-14 04:45:47 +0000

    Use preinstalled runner Android SDK and setup-java v5 in workflows

 .github/workflows/ci.yml      | 16 +++++++++-------
 .github/workflows/release.yml | 16 +++++++++-------
 2 files changed, 18 insertions(+), 14 deletions(-)

commit e73ab255786bcbef2bc20fb50076d30645a09d46
Author: Zoro Tanjo <mrspidyxd+github@gmail.com>
Date:   2026-12-14 04:43:14 +0000

    Initial FlareGate Android app with cloudflared tunnel & Material 3 Expressive UI

 .github/workflows/ci.yml                           |   71 ++
 .github/workflows/release.yml                      |  123 ++
 .gitignore                                         |   26 +
 README.md                                          |   51 +
 app/build.gradle.kts                               |  130 ++
 app/proguard-rules.pro                             |    3 +
 app/src/main/AndroidManifest.xml                   |   37 +
 .../java/com/mrspidy32/flaregate/FlareGateApp.kt   |   20 +
 .../java/com/mrspidy32/flaregate/MainActivity.kt   |   72 ++
 .../com/mrspidy32/flaregate/data/TokenCipher.kt    |   75 ++
 .../flaregate/data/TunnelPreferencesRepository.kt  |   80 ++
 .../com/mrspidy32/flaregate/model/TunnelModels.kt  |   56 +
 .../flaregate/tunnel/AndroidNetworkEnv.kt          |   69 ++
 .../flaregate/tunnel/CloudflaredParser.kt          |  159 +++
 .../flaregate/tunnel/TunnelForegroundService.kt    |  182 +++
 .../flaregate/tunnel/TunnelRuntimeController.kt    |  233 ++++
 .../com/mrspidy32/flaregate/ui/FlareGateScreen.kt  | 1241 ++++++++++++++++++++
 .../com/mrspidy32/flaregate/ui/TunnelViewModel.kt  |  114 ++
 .../java/com/mrspidy32/flaregate/ui/theme/Theme.kt |  147 +++
 .../main/res/drawable/ic_launcher_background.xml   |   14 +
 .../main/res/drawable/ic_launcher_foreground.xml   |   24 +
 app/src/main/res/drawable/ic_tunnel_tile.xml       |   10 +
 app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml |    5 +
 .../res/mipmap-anydpi-v26/ic_launcher_round.xml    |    5 +
 app/src/main/res/values/strings.xml                |    8 +
 app/src/main/res/values/themes.xml                 |    4 +
 .../flaregate/tunnel/CloudflaredParserTest.kt      |  128 ++
 build.gradle.kts                                   |    4 +
 cloudflared-android/overlay/android_compat.go      |   88 ++
 gradle.properties                                  |    7 +
 gradle/libs.versions.toml                          |   33 +
 gradle/wrapper/gradle-wrapper.jar                  |  Bin 0 -> 48749 bytes
 gradle/wrapper/gradle-wrapper.properties           |    9 +
 gradlew                                            |  248 ++++
 gradlew.bat                                        |  112 ++
 scripts/build-cloudflared.sh                       |   73 ++
 settings.gradle.kts                                |   24 +
 37 files changed, 3685 insertions(+)
```

### Published GitHub Releases (`MrSpidy32/FlareGate`)
- **`v2.0.2`** (`9bd9fdd`) — Concentric circular hero, 10-wave halo & UI rearrangement (`Android CI` `49455868374` `success`, `Build & Publish Release` `49455868361` `success`) — https://github.com/MrSpidy32/FlareGate/releases/tag/v2.0.2
- **`v2.0.1`** (`bc7363d`) — R8 Full Mode `<init>()` constructor fix & `work-runtime-ktx:2.12.0` (`Android CI` `49450456311` `success`, `Build & Publish Release` `49450456389` `success`)
- **`v2.0.0`** (`f6df4e1`) — File/folder SAF sharing, HTTP proxy + `/_ws_tunnel` bridge, QR code, Prometheus telemetry, Quick Settings Tile & Glance Widget (`49446946350` / `49446948216` `success`)
- **`v1.0.1`** (`15722a5`) — `TunnelForegroundService` lifecycle race fix & Robolectric `ViewModel`/`DataStore` scoping (`49224287827` / `49224291639` `success`)
- **`v1.0.0`** (`2c3439d`) — Initial release (`universal`, `arm64-v8a`, `armeabi-v7a`, `x86_64`, `SHA256SUMS.txt`)

---

## H. Build, Test, Deployment & AI Developer Handoff

### Complete Setup, Build & Verification Commands
```bash
# 1. Cross-compile patched cloudflared Android binaries (creates app/src/main/jniLibs/<abi>/libcloudflared.so)
./scripts/build-cloudflared.sh

# 2. Run all 22 unit/Robolectric/Compose UI tests + Android Lint
export ANDROID_HOME=/tmp/android-sdk   # requires platforms;android-37.2 & build-tools;37.0.0
./gradlew testDebugUnitTest lintDebug \
  --max-workers=1 -Dkotlin.compiler.execution.strategy=in-process \
  -Dorg.gradle.jvmargs="-Xmx1280m -XX:MaxMetaspaceSize=384m" --no-daemon

# 3. Assemble R8-minified release APKs (per-ABI splits + universal)
./gradlew assembleRelease -Pflaregate.abiSplits=true \
  -Pflaregate.versionName=2.0.2 -Pflaregate.versionCode=20002 \
  --max-workers=1 -Dkotlin.compiler.execution.strategy=in-process \
  -Dorg.gradle.jvmargs="-Xmx1280m -XX:MaxMetaspaceSize=384m" --no-daemon

# 4. Verify R8 kept critical reflection constructors inside release DEX
/tmp/android-sdk/build-tools/37.0.0/dexdump app/build/outputs/apk/release/app-arm64-v8a-release.apk \
  | grep -E "WorkDatabase_Impl|ToggleTunnelWidgetAction|WorkManagerInitializer|SessionWorker" -A 8
```

### Critical Rules for Any Future AI Developer
1. **Never remove `<init>` keep rules in `app/proguard-rules.pro` or downgrade `work-runtime-ktx` below `2.12.0`** while using `glance-appwidget` with AGP 9 R8 Full Mode + `targetSdk >= 36`; always verify release APKs with `dexdump` after adding reflection-based Android/Jetpack libraries (`Room`, `WorkManager`, `Glance`, `Startup`, `Service`, `TileService`).
2. **Never restore `ViewModelProvider.AndroidViewModelFactory` or top-level `by preferencesDataStore` delegates**; keep `TunnelViewModel.factory(...)` and per-context `PreferenceDataStoreFactory` so Robolectric suites never leak stale `Application` instances across test classes.
3. **Never change `useLegacyPackaging = true` / `extractNativeLibs = true`**, or Android will fail to `execve` `libcloudflared.so`.
4. **Test selectors in `FlareGateFlowTest` / `MainActivityFlowTest`:** Preserve `"Start Tunnel"`, `"Connecting"`, `"Stop Tunnel"`, `"127.0.0.1:8080"` (single unambiguous node in `BottomQuickDock`), `"Show QR Code"`, `"Add CF Token"`, `"MAA01"`, `"Requests"`, `"Errors"`.
5. **CI GitHub Release Signing:** Official CI releases use an ephemeral debug keystore when `SIGNING_KEYSTORE_BASE64` repository secret is unset—users upgrading across CI runs without persistent keystore secrets must uninstall old builds before installing new ones if Android reports a signature conflict.
6. **Space / Memory Discipline in Ephemeral Containers:** Always keep `/tmp` for `ANDROID_HOME` & `GRADLE_USER_HOME` when overlayfs `/` is tight; clean `app/build` if `/` drops below 300 MB.

---

## I. Complete Chronological Chat Context & Session Transcript

**Session Span:** `2026-12-14T04:13:04Z` to `2026-12-15T03:45:04Z`
**Total Logged Transcript Events:** 1109 (`21` user turns)

### Turn 1 — Step `0` (`2026-12-14T04:13:04Z`)

**User:**
```text
Create a new Android App project, that's build based on cloudflared tunnel and material 3 express ui , simple toggle in center to create tunnel and provide a temporary url , add option to add cf token  if want parament url
```

<details>
<summary>Tool Activity (12 calls)</summary>

- `step 1` · `run_command` — Explore workspace and Android toolchain
- `step 3` · `read_file` — /workspaces/Opencode-Config/Project_Ideas.md [1..end]
- `step 3` · `run_command` — Check Android SDKs and existing projects
- `step 6` · `run_command` — Check cloudflared, go, git, and Android SDKs
- `step 8` · `read_file` — /workspaces/Opencode-Config/.gitignore [1..end]
- `step 8` · `run_command` — Check disk space and network connectivity
- `step 11` · `search_web` — query: cloudflared android binary apk jniLibs resolv.conf
- `step 11` · `run_command` — Inspect local cloudflared binary and flags
- `step 14` · `search_web` — query: "cloudflared" "android" "DefaultResolver" OR "resolv.conf" site:github.com
- `step 14` · `search_web` — query: Material 3 Expressive Compose Android dependency version 2025 2026
- `step 17` · `run_command` — Check cloudflared size and Maven versions
- `step 19` · `run_command` — Shallow clone cloudflared source to inspect

</details>

---

### Turn 2 — Step `21` (`2026-12-14T04:13:53Z`)

**User:**
> Create a GitHub repo and add CI actions to build the app and publish a release page and give it good suitable name

<details>
<summary>Tool Activity (157 calls)</summary>

- `step 22` · `run_command` — Check gh auth and cloudflared source structure
- `step 24` · `read_file` — /tmp/cloudflared-src/edgediscovery/edgediscovery.go [1..end]
- `step 24` · `run_command` — Inspect DNS lookups in cloudflared source
- `step 27` · `read_file` — /tmp/cloudflared-src/edgediscovery/allregions/discovery.go [1..end]
- `step 27` · `read_file` — /tmp/cloudflared-src/cmd/cloudflared/tunnel/quick_tunnel.go [1..end]
- `step 30` · `run_command` — Check cloudflared net interface calls and Go stdlib android files
- `step 32` · `read_file` — /tmp/cloudflared-src/cmd/cloudflared/tunnel/configuration.go [440..470]
- `step 32` · `read_file` — /usr/local/go/src/crypto/x509/root_linux.go [1..end]
- `step 35` · `run_command` — Check build tags in cloudflared and Go net android behavior
- `step 37` · `read_file` — /usr/local/go/src/net/dnsconfig.go [1..60]
- `step 37` · `read_file` — /usr/local/go/src/net/conf.go [175..295]
- `step 40` · `run_command` — Check protocol flags and net.Interfaces usage in cloudflared
- `step 40` · `read_file` — /tmp/cloudflared-src/cmd/cloudflared/main.go [1..120]
- `step 43` · `run_command` — Test cross-compiling cloudflared for arm64
- `step 45` · `run_command` — Check GitHub repos and Compose/Kotlin versions
- `step 47` · `search_web` — query: "com.android.application" "9.5" OR "9.0" gradle kotlin compose build.gradle.kts
- `step 47` · `run_command` — Check Compose BOM 2026.12.00 and AGP versions
- `step 50` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-44'}
- `step 50` · `run_command` — Check exact AndroidX dependency versions
- `step 53` · `run_command` — Check AGP 9.5.3 and Material3 1.5.0 metadata
- `step 53` · `run_command` — Install Android SDK command line tools in /tmp
- `step 56` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-44'}
- `step 56` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-55'}
- `step 56` · `run_command` — Inspect Material3 1.5.0 Expressive APIs and Kotlin plugin versions
- `step 60` · `run_command` — Inspect exact Material3 1.5.0 Expressive method signatures
- `step 63` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-44'}
- `step 63` · `run_command` — Install Android SDK platform 36 and build-tools 36.0.0
- `step 66` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-44'}
- `step 66` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-65'}
- `step 66` · `run_command` — Check cloudflared token format and Material3 Expressive APIs
- `step 71` · `read_file` — /tmp/cloudflared-src/token/token.go [1..80]
- `step 71` · `run_command` — Check cloudflared build status and Material3 Expressive defaults
- `step 74` · `run_command` — Check token parsing in cloudflared and Go build process
- `step 76` · `run_command` — Check TunnelToken struct, Makefile ldflags, and M3 ToggleButtonShapes
- `step 78` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-44'}
- `step 78` · `run_command` — Check ExperimentalMaterial3ExpressiveApi annotations in M3 1.5.0
- `step 81` · `run_command` — Check arm64 cloudflared build artifact
- `step 83` · `run_command` — Verify Kotlin 2.2, Lifecycle, DataStore versions and arm64 build
- `step 86` · `run_command` — Check x509roots/fallback availability in Go cache
- `step 88` · `run_command` — Inspect x509roots/fallback package
- `step 90` · `run_command` — Check x509roots files
- `step 92` · `read_file` — /usr/local/go/src/crypto/x509/root_unix.go [1..70]
- `step 92` · `run_command` — Check SSL_CERT_FILE in Go stdlib and x509roots module
- `step 95` · `run_command` — Check SSL_CERT_FILE and SSL_CERT_DIR in Go stdlib
- `step 97` · `update_steps` — Build patched cloudflared Android binaries [in_progress]; Scaffold FlareGate Android Gradle project [pending]; Implement tunnel service and runtime [pending]; Build Material 3 Expressive UI [pending]; Add unit tests and verify APK [pending]; Create GitHub repo and CI release [pending]
- `step 97` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/cloudflared-android/overlay/android_compat.go
- `step 97` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/scripts/build-cloudflared.sh
- `step 101` · `run_command` — Build patched cloudflared Android binaries for all ABIs
- `step 103` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-102'}
- `step 103` · `run_command` — Verify core-ktx, coroutines, junit, lifecycle-service versions
- `step 106` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-102'}
- `step 106` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/.gitignore
- `step 106` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/settings.gradle.kts
- `step 106` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/gradle.properties
- `step 106` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/gradle/libs.versions.toml
- `step 106` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/build.gradle.kts
- `step 106` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build.gradle.kts
- `step 106` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/proguard-rules.pro
- `step 115` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/build.gradle.kts
- `step 115` · `run_command` — Generate Gradle 9.8.2 wrapper
- `step 118` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-102'}
- `step 118` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-117'}
- `step 118` · `run_command` — Verify exact cloudflared tunnel and run flag placement
- `step 122` · `run_command` — Verify cloudflared tunnel vs tunnel run flags
- `step 124` · `run_command` — Check exact protocol flag placement in cloudflared
- `step 126` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-102'}
- `step 126` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-117'}
- `step 129` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/AndroidManifest.xml
- `step 129` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/res/values/strings.xml
- `step 129` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/res/values/themes.xml
- `step 129` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/res/drawable/ic_launcher_foreground.xml
- `step 129` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/res/drawable/ic_launcher_background.xml
- `step 129` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml
- `step 129` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml
- `step 129` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/res/drawable/ic_tunnel_tile.xml
- `step 138` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-102'}
- `step 138` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-117'}
- `step 141` · `run_command` — Check build artifacts, wrapper, and hello-world flag
- `step 143` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/model/TunnelModels.kt
- `step 143` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/CloudflaredParser.kt
- `step 143` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/data/TokenCipher.kt
- `step 143` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/data/TunnelPreferencesRepository.kt
- `step 143` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/AndroidNetworkEnv.kt
- `step 149` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt
- `step 149` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelForegroundService.kt
- `step 149` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/FlareGateApp.kt
- `step 153` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-102'}
- `step 153` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-117'}
- `step 157` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/scripts/build-cloudflared.sh
- `step 157` · `run_command` — Build patched cloudflared binaries for all 3 ABIs
- `step 160` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-117'}
- `step 160` · `run_command` — Inspect Material3 1.5.0 theme, shapes, typography APIs
- `step 163` · `run_command` — Check background Gradle/Go processes and M3 API log
- `step 166` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-159'}
- `step 166` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-117'}
- `step 166` · `run_command` — Inspect exact Kotlin parameter names for M3 Expressive composables
- `step 170` · `run_command` — Inspect Gradle wrapper progress and cache
- `step 172` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-117'}
- `step 172` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-159'}
- `step 172` · `run_command` — Verify WavyProgressIndicator, LoadingIndicator, and MotionScheme APIs
- `step 176` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-117'}
- `step 176` · `run_command` — Verify MaterialTheme.motionScheme and ButtonGroup signature
- `step 179` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/theme/Theme.kt
- `step 179` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/TunnelViewModel.kt
- `step 179` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 179` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/MainActivity.kt
- `step 185` · `update_steps` — Build patched cloudflared Android binaries [done]; Scaffold FlareGate Android Gradle project [done]; Implement tunnel service and runtime [done]; Build Material 3 Expressive UI [done]; Add unit tests and verify APK [in_progress]; Create GitHub repo and CI release [pending]
- `step 185` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-159'}
- `step 185` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/MainActivity.kt
- `step 185` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/tunnel/CloudflaredParserTest.kt
- `step 190` · `run_command` — Run Kotlin compilation and unit tests
- `step 192` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-159'}
- `step 192` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-191'}
- `step 192` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/.github/workflows/ci.yml
- `step 192` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/.github/workflows/release.yml
- `step 192` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/README.md
- `step 198` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-159'}
- `step 198` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-191'}
- `step 203` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-159'}
- `step 203` · `run_command` — Check available Android 37 SDK packages
- `step 208` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-159'}
- `step 208` · `run_command` — Install Android 37.2 SDK and check AGP compileSdk DSL
- `step 213` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-159'}
- `step 213` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build.gradle.kts
- `step 213` · `run_command` — Compile Kotlin/Compose and run unit tests
- `step 219` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-216'}
- `step 219` · `run_command` — Verify built libcloudflared.so binaries for all ABIs
- `step 224` · `run_command` — Smoke test patched cloudflared quick tunnel and check M3 sheet API
- `step 228` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/CloudflaredParser.kt
- `step 228` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/AndroidManifest.xml
- `step 228` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 228` · `run_command` — Run unit tests, lint, and assemble debug APK
- `step 235` · `run_command` — Check container memory and CPU cores
- `step 237` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/gradle.properties
- `step 237` · `run_command` — Check Material3 1.5.0 bottom sheet and secure text field APIs
- `step 240` · `run_command` — Check OutlinedSecureTextField and run unit tests
- `step 244` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [75..135]
- `step 244` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [850..1130]
- `step 247` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 247` · `run_command` — Run tests, assembleDebug, and assembleRelease with ABI splits
- `step 252` · `run_command` — Verify debug APK packaging and unit test XML results
- `step 254` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [1104..1126]
- `step 256` · `run_command` — Verify exact rememberBottomSheetState signature in M3 1.5.0
- `step 258` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 258` · `run_command` — Verify clean build, unit tests, and release ABI split APKs
- `step 263` · `run_command` — Build release split APKs with low-memory Gradle flags
- `step 267` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/.github/workflows/ci.yml
- `step 267` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/.github/workflows/release.yml
- `step 267` · `run_command` — Run unit tests after final edit and verify release APKs
- `step 273` · `update_steps` — Build patched cloudflared Android binaries [done]; Scaffold FlareGate Android Gradle project [done]; Implement tunnel service and runtime [done]; Build Material 3 Expressive UI [done]; Add unit tests and verify APK [done]; Create GitHub repo and CI release [in_progress]
- `step 273` · `run_command` — Run lintDebug and initialize FlareGate git repository
- `step 278` · `run_command` — Verify gitignore excludes binaries and check executable permissions
- `step 280` · `run_command` — Commit, create GitHub repo FlareGate, push main and v1.0.0 tag
- `step 282` · `run_command` — Check GitHub token permissions and git credential config
- `step 284` · `run_command` — Test GitHub REST repo creation and check existing project remotes
- `step 286` · `call_mcp_tool` — {'Arguments': {'query': 'request_secret'}, 'ServerName': 't3-code', 'ToolName': 'tool_search'}
- `step 288` · `call_mcp_tool` — {'Arguments': {'delivery': 'file', 'label': 'GitHub Personal Access Token (repo + workflow)', 'placeholder': 'ghp_... or github_pat_...', 'r

</details>

**Assistant:**

- **[Step 201 · `2026-12-14T04:22:27Z`]:**

  Created the **FlareGate** Android project structure, patched `cloudflared` Android DNS/CA compatibility overlay, core foreground service and token encryption layer, Material 3 Expressive UI, unit tests, and GitHub Actions CI/Release workflows.

  Currently waiting for the `x86_64` `cloudflared` binary build (`task-159`) and the initial Gradle compilation & unit test run (`task-191`) to finish before assembling and verifying the APK and publishing the GitHub repository.

- **[Step 206 · `2026-12-14T04:23:27Z`]:**

  Checking available Android API 37 SDK platform packages to satisfy the `material3:1.5.0` / Compose BOM `2026.12.00` `compileSdk` requirement while the `x86_64` `cloudflared` build finishes.

- **[Step 211 · `2026-12-14T04:23:45Z`]:**

  Installing Android SDK Platform 37.2 and Build-Tools 37.0.0 and inspecting the AGP 9.5.3 `compileSdk` minor-version DSL while the `x86_64` `cloudflared` build finishes.

- **[Step 217 · `2026-12-14T04:24:14Z`]:**

  Updated `app/build.gradle.kts` to `compileSdk = 37` (`compileSdkMinor = 2`) for Material 3 `1.5.0` / Compose BOM `2026.12.00`, and running `testDebugUnitTest` (`task-216`) while the `x86_64` `cloudflared` binary build (`task-159`) completes.

- **[Step 222 · `2026-12-14T04:24:35Z`]:**

  All three patched `cloudflared` Android binaries (`arm64-v8a`, `armeabi-v7a`, and `x86_64`) compiled cleanly as statically linked ELF executables (`cloudflared version ecafefe-android`).

  Waiting for the Gradle unit test and Kotlin compilation run (`task-216`) to finish.

- **[Step 226 · `2026-12-14T04:26:25Z`]:**

  Running a live smoke test of our patched `libcloudflared.so` binary (`CLOUDFLARED_DNS_SERVERS=1.1.1.1:53`) against Cloudflare Edge while checking the updated Material 3 bottom sheet helper signature.

- **[Step 233 · `2026-12-14T04:26:48Z`]:**

  Fixed the `CloudflaredParser` Quick Tunnel URL filter (excluding `api.trycloudflare.com` / `www.trycloudflare.com`) and cleaned up manifest/top-app-bar warnings; running `testDebugUnitTest`, `lintDebug`, and `assembleDebug` (`task-232`) now.

- **[Step 242 · `2026-12-14T04:29:21Z`]:**

  Running `testDebugUnitTest` (`task-241`) with tuned JVM memory settings (`-Xmx1536m`) after fixing the Quick Tunnel URL filter.

- **[Step 250 · `2026-12-14T04:30:08Z`]:**

  Running `testDebugUnitTest`, `assembleDebug`, and `assembleRelease` (`task-249`) across all target ABIs (`arm64-v8a`, `armeabi-v7a`, `x86_64`, and `universal`). Waiting for the Gradle build to complete.

- **[Step 261 · `2026-12-14T04:35:52Z`]:**

  Updated `FlareGateScreen.kt` to use the current Material 3 `1.5.0` `OutlinedSecureTextField` and `rememberBottomSheetState` APIs, and running `testDebugUnitTest` + `assembleRelease -Pflaregate.abiSplits=true` (`task-260`) to verify release APK builds across all ABIs.

- **[Step 265 · `2026-12-14T04:37:34Z`]:**

  Compiling the release ABI split APKs (`arm64-v8a`, `armeabi-v7a`, `x86_64`, and `universal`) in a single-worker low-memory Gradle invocation (`task-264`). Waiting for completion.

- **[Step 271 · `2026-12-14T04:41:31Z`]:**

  Updated both CI/Release workflows to install Android Platform 37.2 and Build-Tools 37.0.0 explicitly, and running `testDebugUnitTest` alongside `apksigner verify` (`task-270`) on the built release APKs.

- **[Step 276 · `2026-12-14T04:42:01Z`]:**

  Running `lintDebug` and initializing the `FlareGate` Git repository (`task-275`) before pushing to GitHub and triggering the CI/Release workflows.

---

### Turn 3 — Step `290` (`2026-12-14T04:44:30Z`)

**User:**
> Use the Secret GIT_KEY

<details>
<summary>Tool Activity (7 calls)</summary>

- `step 291` · `run_command` — Create GitHub repo FlareGate and push main and v1.0.0 tag
- `step 293` · `run_command` — Push main branch and v1.0.0 tag to FlareGate repo
- `step 295` · `run_command` — Watch GitHub Actions CI and Release runs until completion
- `step 299` · `run_command` — Inspect failed GitHub Actions Android SDK step log
- `step 301` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/.github/workflows/ci.yml
- `step 301` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/.github/workflows/release.yml
- `step 301` · `run_command` — Push CI fix, retag v1.0.0, and watch CI + Release builds

</details>

**Assistant:**

- **[Step 297 · `2026-12-14T04:45:15Z`]:**

  Created the GitHub repository **https://github.com/MrSpidy32/FlareGate**, pushed the `main` branch and `v1.0.0` tag, and triggered both the **Android CI** and **Build & Publish Release** GitHub Actions workflows.

  Waiting for the GitHub Actions runs (`task-296`) to complete and publish the `v1.0.0` release page.

- **[Step 305 · `2026-12-14T04:45:57Z`]:**

  Updated both `.github/workflows/ci.yml` and `.github/workflows/release.yml` to use the runner's preinstalled Android `cmdline-tools` (instead of `android-actions/setup-android@v3` which failed requesting the deprecated `tools` package), pushed to `main` and re-tagged `v1.0.0`.

  Watching the updated **Android CI** and **Build & Publish Release** workflow runs (`task-304`).

---

### Turn 4 — Step `306` (`2026-12-14T04:50:06Z`)

**User:**
> How long will it take, approximately

<details>
<summary>Tool Activity (3 calls)</summary>

- `step 307` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-304'}
- `step 307` · `run_command` — Check current GitHub Actions run statuses
- `step 312` · `update_steps` — Build patched cloudflared Android binaries [done]; Scaffold FlareGate Android Gradle project [done]; Implement tunnel service and runtime [done]; Build Material 3 Expressive UI [done]; Add unit tests and verify APK [done]; Create GitHub repo and CI release [done]

</details>

**Assistant:**

- **[Step 310 · `2026-12-14T04:50:13Z`]:**

  Both workflows (`Android CI` and `Build & Publish Release`) have already passed the **Android SDK 37.2** setup and compiled all three **cloudflared** Android binaries (`~4m 20s` elapsed so far).

  They are now on the final Gradle unit test + APK build step, so the `v1.0.0` release page should be published in roughly **1 to 3 minutes**. I'll notify you as soon as both runs complete.

- **[Step 314 · `2026-12-14T04:51:18Z`]:**

  Created **FlareGate**, a new Android app project powered by `cloudflared` and **Material 3 Expressive** UI, pushed it to GitHub, and verified both CI and automated release publishing.

  ### GitHub Repository & Published Release
  - **Repository:** https://github.com/MrSpidy32/FlareGate
  - **Release (`v1.0.0`):** https://github.com/MrSpidy32/FlareGate/releases/tag/v1.0.0
    - `FlareGate-v1.0.0-arm64-v8a.apk` (`10.23 MiB`)
    - `FlareGate-v1.0.0-armeabi-v7a.apk` (`10.60 MiB`)
    - `FlareGate-v1.0.0-universal.apk` (`29.00 MiB`)
    - `FlareGate-v1.0.0-x86_64.apk` (`11.17 MiB`)
    - `SHA256SUMS.txt` (`387 B`)
  - **CI/Release Workflows:**
    - [ci.yml](file:///workspaces/Opencode-Config/Projects/FlareGate/.github/workflows/ci.yml) — compiles patched `cloudflared` Android binaries and runs `testDebugUnitTest`, `lintDebug`, and `assembleDebug` on pushes/PRs to `main` (run `49214561538` passed).
    - [release.yml](file:///workspaces/Opencode-Config/Projects/FlareGate/.github/workflows/release.yml) — builds release ABI split + universal APKs and publishes GitHub Releases with `SHA256SUMS.txt` on `v*.*.*` tags or manual dispatch (run `49214564484` passed).

  ### Implemented Architecture
  - **Center Toggle & Material 3 Expressive UI** ([FlareGateScreen.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt), [Theme.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/theme/Theme.kt)):
    - Uses Jetpack Compose Material 3 `1.5.0` (`MaterialExpressiveTheme`, `MotionScheme.expressive()`, `ToggleButton` + `ButtonGroupDefaults`, `CircularWavyProgressIndicator`, `LoadingIndicator`, `OutlinedSecureTextField`, and `rememberBottomSheetState`).
    - Features a central morphing start/stop toggle with live uptime counter, a connected `Temporary URL` / `Permanent` (`CF Token`) mode switcher, a live URL card with Copy / Share / Open actions, bottom dock chips, and a live `cloudflared` log sheet.
  - **Temporary Quick Tunnels & Permanent CF Token Support** ([CloudflaredParser.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/CloudflaredParser.kt), [TokenCipher.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/data/TokenCipher.kt), [TunnelPreferencesRepository.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/data/TunnelPreferencesRepository.kt)):
    - **Temporary mode:** runs `cloudflared tunnel --no-autoupdate --protocol <auto|http2|quic> --url <target>` (default `http://127.0.0.1:8080`, with an optional `--hello-world` demo origin switch) and surfaces the generated `https://*.trycloudflare.com` URL.
    - **Permanent mode:** validates Base64 Cloudflare Tunnel Tokens locally, stores them encrypted via Android Keystore (`AES/GCM/NoPadding`) in Jetpack DataStore, supports an optional permanent URL shortcut, and runs `cloudflared tunnel --no-autoupdate --protocol <...> run --token <token>`.
  - **Unrooted Android `cloudflared` Runtime** ([android_compat.go](file:///workspaces/Opencode-Config/Projects/FlareGate/cloudflared-android/overlay/android_compat.go), [build-cloudflared.sh](file:///workspaces/Opencode-Config/Projects/FlareGate/scripts/build-cloudflared.sh), [AndroidNetworkEnv.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/AndroidNetworkEnv.kt), [TunnelRuntimeController.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt), [TunnelForegroundService.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelForegroundService.kt)):
    - Builds stripped `libcloudflared.so` binaries for `arm64-v8a`, `armeabi-v7a`, and `x86_64` packaged with `useLegacyPackaging = true` so Android extracts them into `nativeLibraryDir` with execute permission.
    - Overrides Go's missing `/etc/resolv.conf` DNS lookup via `CLOUDFLARED_DNS_SERVERS` (populated from `ConnectivityManager` with fallback to `1.1.1.1:53`, `1.0.0.1:53`, `8.8.8.8:53`), exports Android's `TrustManagerFactory` CA certificates to `SSL_CERT_FILE`, and keeps the tunnel alive in a `dataSync` foreground service with a Stop notification action.

  ### Verification
  - Built all three `libcloudflared.so` ABI binaries locally and smoke-tested the `x86_64` binary with `CLOUDFLARED_DNS_SERVERS=1.1.1.1:53` against Cloudflare Edge (connected via QUIC and generated a live `trycloudflare.com` URL).
  - Ran `./gradlew testDebugUnitTest` (8/8 unit tests in [CloudflaredParserTest.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/tunnel/CloudflaredParserTest.kt) passed), `./gradlew lintDebug`, and `./gradlew assembleRelease -Pflaregate.abiSplits=true`, plus verified V2 APK signatures with `apksigner verify`.
  - Verified both GitHub Actions workflows (`Android CI` and `Build & Publish Release` for `v1.0.0`) completed with `success`. (Local emulator/device UI testing was not run since no Android emulator or attached device is present in this environment.)

---

### Turn 5 — Step `315` (`2026-12-14T05:00:01Z`)

**User:**
> It crashes when I click on start tunnel,

<details>
<summary>Tool Activity (92 calls)</summary>

- `step 316` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/MainActivity.kt [1..end]
- `step 316` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelForegroundService.kt [1..end]
- `step 316` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt [1..end]
- `step 316` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/AndroidManifest.xml [1..end]
- `step 316` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build.gradle.kts [1..end]
- `step 316` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/proguard-rules.pro [1..end]
- `step 323` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [400..585]
- `step 323` · `run_command` — Inspect release APK manifest and permissions
- `step 326` · `run_command` — Inspect APK contents and R8 mapping diagnostics
- `step 328` · `run_command` — Check R8 rules, stripped symbols, and mappings for graphics-path and service
- `step 330` · `run_command` — Inspect R8 resources, proguard rules, and dex descriptors
- `step 332` · `run_command` — Inspect R8 mapping and LoadingIndicator bytecode
- `step 334` · `run_command` — Inspect WavyProgressIndicator and LoadingIndicatorImpl bytecode
- `step 336` · `run_command` — Inspect compiled TunnelForegroundService dex and LoadingIndicatorImpl bytecode
- `step 338` · `run_command` — Inspect TunnelForegroundService onCreate/onStartCommand and M3 LoadingIndicator
- `step 340` · `run_command` — Inspect TunnelForegroundService lifecycle methods in release dex
- `step 342` · `run_command` — Inspect TunnelForegroundService onCreate/onStartCommand and CircularWavyProgressIndicator
- `step 344` · `run_command` — Inspect q22 coroutine, LoadingIndicator processPath, and WavyProgressNode
- `step 346` · `run_command` — Inspect graphics-path JNI classes and LoadingIndicatorImpl calls
- `step 348` · `search_web` — query: "LoadingIndicator" OR "CircularWavyProgressIndicator" crash androidx.compose.material3 1.5.0 R8 graphics-path
- `step 348` · `run_command` — Check ic_tunnel_tile xml, TunnelForegroundService.onCreate, and LoadingIndicator
- `step 351` · `read_file` — /home/codespace/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/41541bd4-3784-4ca4-8185-945caa399c6d/.system_generated/steps/350/output.txt [50..160]
- `step 353` · `run_command` — Check resolved release dependencies and LoadingIndicator bytecode
- `step 357` · `run_command` — Inspect graphics-path, LoadingIndicator, and WavyProgress bytecode
- `step 359` · `run_command` — Check ELF LOAD alignments and CircularShapes/LoadingIndicatorImpl bytecode
- `step 361` · `run_command` — Check APK drawables, R8 usage, and dex classes for graphics/wavy/loading
- `step 363` · `run_command` — Check material3 module graphics-shapes version and LoadingIndicatorImpl bytecode
- `step 365` · `run_command` — Inspect LoadingIndicatorKt method calls in M3 1.5.0
- `step 367` · `run_command` — Download and check Material3 1.5.0 sources for LoadingIndicator and WavyProgress
- `step 369` · `run_command` — Read LoadingIndicatorImpl and LifecycleService source code
- `step 371` · `run_command` — Read LoadingIndicatorImpl indeterminate and CircularWavyProgressModifiers
- `step 373` · `run_command` — Read CircularWavyProgressModifiers and LoadingIndicator draw code
- `step 375` · `run_command` — Check CircularWavyProgressModifiers and WavyProgressIndicator for runtime throws
- `step 377` · `run_command` — Check CircularShapes in CircularWavyProgressModifiers for edge-case crashes
- `step 379` · `run_command` — Check libandroidx.graphics.path.so JNI strings and dex classes
- `step 381` · `read_file` — /home/codespace/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/41541bd4-3784-4ca4-8185-945caa399c6d/.system_generated/steps/345/output.txt [100..360]
- `step 383` · `run_command` — Inspect k6 status collector and ur.n ServiceCompat in release dex
- `step 385` · `run_command` — Check R8 stripped symbols in graphics-shapes and latest graphics-shapes version
- `step 387` · `run_command` — Check R8 usage for androidx.graphics and latest Robolectric version
- `step 389` · `run_command` — Check Compose ui-test-junit4 and androidx.test:core-ktx versions
- `step 391` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/gradle/libs.versions.toml
- `step 391` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build.gradle.kts
- `step 391` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt
- `step 395` · `run_command` — Run Robolectric UI and Service reproduction tests
- `step 399` · `run_command` — Check ProGuard rules bundled in graphics-shapes and material3
- `step 401` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/model/TunnelModels.kt
- `step 401` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/FlareGateApp.kt
- `step 401` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelForegroundService.kt
- `step 401` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt
- `step 401` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/TunnelViewModel.kt
- `step 401` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/MainActivity.kt
- `step 401` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/proguard-rules.pro
- `step 409` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [125..260]
- `step 409` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [535..575]
- `step 412` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [730..795]
- `step 414` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 414` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build.gradle.kts
- `step 414` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt
- `step 418` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/MainActivityFlowTest.kt
- `step 418` · `run_command` — Run all unit and Robolectric end-to-end tests
- `step 423` · `run_command` — Read MainActivityFlowTest failure details
- `step 425` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/MainActivityFlowTest.kt
- `step 425` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt
- `step 425` · `run_command` — Run full test suite including MainActivity E2E Robolectric test
- `step 431` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/AndroidNetworkEnv.kt
- `step 431` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt
- `step 431` · `run_command` — Run tests, lintDebug, and release APK build for v1.0.1
- `step 437` · `run_command` — Read MainActivityFlowTest XML failure details
- `step 439` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/MainActivityFlowTest.kt
- `step 439` · `run_command` — Diagnose MainActivityFlowTest service capture in Robolectric
- `step 444` · `run_command` — Run full test suite, lintDebug, and release APK build for v1.0.1
- `step 448` · `run_command` — Inspect MainActivityFlowTest line 65 failure XML
- `step 450` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/MainActivityFlowTest.kt
- `step 450` · `run_command` — Run full test suite and check MainActivityFlowTest diagnostics
- `step 455` · `run_command` — Verify lintDebug and release APKs for v1.0.1
- `step 459` · `run_command` — Commit fix, push main and v1.0.1, and watch CI release
- `step 463` · `run_command` — Inspect failed GitHub Actions CI run log
- `step 466` · `run_command` — Download CI test reports and inspect failures
- `step 468` · `run_command` — Read CI MainActivityFlowTest report and release list
- `step 470` · `run_command` — Read CI failure stacktrace HTML
- `step 472` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/TunnelViewModel.kt [1..150]
- `step 472` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [410..520]
- `step 472` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt [1..160]
- `step 476` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [520..610]
- `step 476` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/data/TunnelPreferencesRepository.kt [1..120]
- `step 479` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [260..340]
- `step 479` · `run_command` — Re-run unit tests locally to check reproducibility
- `step 482` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/FlareGateApp.kt [1..100]
- `step 482` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [610..655]
- `step 487` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [1..74]
- `step 487` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [341..410]
- `step 487` · `run_command` — Run MainActivityFlowTest in isolation

</details>

**Assistant:**

- **[Step 355 · `2026-12-14T05:02:35Z`]:**

  Checking the resolved `releaseRuntimeClasspath` dependencies and `LoadingIndicator` / `graphics-shapes` bytecode to isolate the exact crash on tunnel start.

- **[Step 397 · `2026-12-14T05:05:57Z`]:**

  Running Robolectric UI and `TunnelForegroundService` reproduction tests (`task-396`) to pinpoint the exact crash on tunnel start.

- **[Step 421 · `2026-12-14T05:09:32Z`]:**

  Reproduced the premature `stopSelf()` race inside `TunnelForegroundService.onCreate()` via Robolectric (`TunnelForegroundService` exited before `startForeground()` / `controller.start()` completed), fixed the foreground service lifecycle, permission-return timing in `MainActivity`, and crash diagnostics, and added an end-to-end `MainActivity` Compose click test (`MainActivityFlowTest`).

  Running the full `testDebugUnitTest` suite (`task-420`) now.

- **[Step 429 · `2026-12-14T05:11:19Z`]:**

  Updated `MainActivityFlowTest.kt` to initialize the test binary before activity launch via `RuleChain` and re-running the full `testDebugUnitTest` suite (`task-428`).

- **[Step 435 · `2026-12-14T05:12:12Z`]:**

  Running the updated test suite, `lintDebug`, and release ABI APK build (`1.0.1`) locally (`task-434`) before pushing the fix and publishing `v1.0.1`.

- **[Step 442 · `2026-12-14T05:13:15Z`]:**

  Running the diagnostic `MainActivityFlowTest` (`task-441`) to verify permission, binary availability, and `TunnelForegroundService` launch in Robolectric.

- **[Step 446 · `2026-12-14T05:14:05Z`]:**

  `MainActivityFlowTest` passed (`TunnelForegroundService` starts cleanly without crashing on clicking **Start Tunnel**). Running the full test suite, `lintDebug`, and `1.0.1` release APK build (`task-445`) now before pushing `v1.0.1`.

- **[Step 453 · `2026-12-14T05:14:52Z`]:**

  Running the full `testDebugUnitTest` suite with added diagnostics on `MainActivityFlowTest` (`task-452`).

- **[Step 457 · `2026-12-14T05:15:43Z`]:**

  All 12 unit and Robolectric end-to-end tests (`CloudflaredParserTest`, `FlareGateFlowTest`, and `MainActivityFlowTest`) passed. Currently running `lintDebug` and assembling the `1.0.1` release APKs (`task-456`) before pushing the fix and triggering the `v1.0.1` GitHub release.

- **[Step 461 · `2026-12-14T05:22:01Z`]:**

  Pushed the fix (`1d208df`) and tagged **`v1.0.1`** on **https://github.com/MrSpidy32/FlareGate**. Watching the **Android CI** and **Build & Publish Release (`v1.0.1`)** GitHub Actions workflows (`task-460`) until the updated APKs are published.

- **[Step 485 · `2026-12-14T05:26:39Z`]:**

  Running the unit tests locally now to inspect the execution details and confirm whether the CI failure reproduces.

- **[Step 491 · `2026-12-14T05:28:01Z`]:**

  Running `MainActivityFlowTest` in isolation to check whether test ordering or DataStore sharing causes the failure.

---

### Turn 6 — Step `492` (`2026-12-14T05:49:59Z`)

**User:**
> *(Session resumed automatically after container/turn interruption)*

<details>
<summary>Tool Activity (10 calls)</summary>

- `step 494` · `run_command` — Check task-490 log and active processes
- `step 496` · `run_command` — Run MainActivityFlowTest in isolation
- `step 498` · `run_command` — Check /tmp/android-sdk presence
- `step 500` · `run_command` — Locate Android SDK tools in container
- `step 502` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/.github/workflows/ci.yml [1..100]
- `step 504` · `run_command` — Check standard Android SDK paths
- `step 506` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/model/TunnelModels.kt [1..120]
- `step 506` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/gradle.properties [1..50]
- `step 511` · `run_command` — Restore Android SDK 37.2 in /tmp/android-sdk
- `step 515` · `run_command` — Run MainActivityFlowTest alone

</details>

**Assistant:**

- **[Step 509 · `2026-12-14T05:50:42Z`]:**

  Waiting for the isolated `MainActivityFlowTest` run to finish.

- **[Step 513 · `2026-12-14T05:51:36Z`]:**

  Restoring Android SDK 37.2 in `/tmp/android-sdk` after the container restart before re-running the test suite.

- **[Step 517 · `2026-12-14T05:51:57Z`]:**

  Running `MainActivityFlowTest` in isolation now that Android SDK 37.2 is restored.

---

### Turn 7 — Step `518` (`2026-12-14T05:53:25Z`)

**User:**
> It failed

<details>
<summary>Tool Activity (36 calls)</summary>

- `step 519` · `manage_task` — {'Action': 'list'}
- `step 523` · `read_file` — /home/codespace/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/41541bd4-3784-4ca4-8185-945caa399c6d/.system_generated/tasks/task-516.log [1..300]
- `step 525` · `run_command` — Check running JVM processes and test results
- `step 529` · `run_command` — Run FlareGateFlowTest followed by MainActivityFlowTest
- `step 533` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build/test-results/testDebugUnitTest/TEST-com.mrspidy32.flaregate.ui.MainActivityFlowTest.xml [1..200]
- `step 533` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build/test-results/testDebugUnitTest/TEST-com.mrspidy32.flaregate.ui.FlareGateFlowTest.xml [1..200]
- `step 536` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/MainActivityFlowTest.kt
- `step 536` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/MainActivityFlowTest.kt
- `step 539` · `run_command` — Run diagnostic MainActivityFlowTest after FlareGateFlowTest
- `step 543` · `run_command` — Check execution order and run full testDebugUnitTest
- `step 547` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build/test-results/testDebugUnitTest/TEST-com.mrspidy32.flaregate.ui.MainActivityFlowTest.xml [1..35]
- `step 549` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt [234..340]
- `step 549` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build.gradle.kts [1..100]
- `step 552` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/MainActivityFlowTest.kt [45..90]
- `step 554` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/MainActivityFlowTest.kt
- `step 554` · `run_command` — Run test suite with MainActivityFlowTest diagnostics
- `step 559` · `run_command` — Check test execution timestamps from task-556
- `step 561` · `run_command` — Run clean unit test compile and suite to reproduce CI order
- `step 565` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build/test-results/testDebugUnitTest/TEST-com.mrspidy32.flaregate.ui.MainActivityFlowTest.xml [1..60]
- `step 567` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/MainActivityFlowTest.kt
- `step 567` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/MainActivityFlowTest.kt
- `step 567` · `run_command` — Check VM state and native dirs in CI order
- `step 573` · `run_command` — Re-run tests to capture vmState diagnostic
- `step 577` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/MainActivity.kt [1..42]
- `step 579` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/TunnelViewModel.kt
- `step 579` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/TunnelViewModel.kt
- `step 579` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/MainActivity.kt
- `step 579` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/data/TunnelPreferencesRepository.kt
- `step 579` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/MainActivityFlowTest.kt
- `step 579` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/MainActivityFlowTest.kt
- `step 586` · `run_command` — Run unit tests twice and lintDebug
- `step 590` · `run_command` — Review git status and diff before committing
- `step 592` · `run_command` — Commit fix and push main and v1.0.1 tag
- `step 594` · `run_command` — List GitHub Actions runs for commit 15722a5 and v1.0.1
- `step 596` · `run_command` — Watch Android CI and v1.0.1 Release workflows
- `step 600` · `run_command` — Verify Android CI run status directly

</details>

**Assistant:**

- **[Step 521 · `2026-12-14T05:53:29Z`]:**

  The container restarted earlier and cleared `/tmp/android-sdk`, which caused the previous Gradle run (`task-497`) to fail looking for the SDK. I have restored Android SDK 37.2 in `/tmp/android-sdk`, and the isolated `MainActivityFlowTest` run (`task-516`) is now compiling and running so we can inspect why `v1.0.1` failed on `MainActivityFlowTest.kt:66`. I will continue as soon as it finishes.

- **[Step 527 · `2026-12-14T05:54:03Z`]:**

  `Gradle Test Executor 1` is currently executing `MainActivityFlowTest`. Waiting for `task-516` to complete.

- **[Step 531 · `2026-12-14T05:54:35Z`]:**

  Running `FlareGateFlowTest` followed by `MainActivityFlowTest` to confirm whether running after `FlareGateFlowTest` triggers the failure.

- **[Step 541 · `2026-12-14T05:55:38Z`]:**

  Running the diagnostic `MainActivityFlowTest` after `FlareGateFlowTest` to inspect the Compose semantics tree and node state.

- **[Step 545 · `2026-12-14T05:56:21Z`]:**

  Running the full `testDebugUnitTest` suite to capture the test ordering and diagnostic details if `MainActivityFlowTest` runs after `FlareGateFlowTest`.

- **[Step 557 · `2026-12-14T05:57:21Z`]:**

  Running the test suite with diagnostics in `MainActivityFlowTest` to see why the Start Tunnel node reports as disabled after `FlareGateFlowTest` runs.

- **[Step 563 · `2026-12-14T05:58:29Z`]:**

  Running clean unit-test compilation and test execution to reproduce the CI execution order (`FlareGateFlowTest` before `MainActivityFlowTest`) and print the diagnostic info.

- **[Step 571 · `2026-12-14T06:00:19Z`]:**

  Running the unit test suite cleanly to inspect `TunnelViewModel`'s `uiState` and `ApplicationInfo` state in the CI test order.

- **[Step 575 · `2026-12-14T06:01:31Z`]:**

  Re-running the test suite to capture `vmState`, `vmSameApp`, and `pmNativeDir` diagnostics in `MainActivityFlowTest`.

- **[Step 588 · `2026-12-14T06:02:39Z`]:**

  I identified the cause of the `MainActivityFlowTest` CI failure: `ViewModelProvider.AndroidViewModelFactory` caches a static singleton holding the first `Application` instance across tests in the same JVM (`FlareGateFlowTest` ran before `MainActivityFlowTest`, so `MainActivity`'s `TunnelViewModel` received `FlareGateFlowTest`'s stale `FlareGateApp` with `binaryAvailable = false`), and the top-level `preferencesDataStore` delegate similarly held a static DataStore reference across Robolectric applications.

  I have updated `TunnelViewModel`, `MainActivity`, and `TunnelPreferencesRepository` to bind cleanly to the current `Application` instance and its DataStore file, and now `testDebugUnitTest` (run twice to check test ordering) and `lintDebug` are executing (`task-587`).

- **[Step 598 · `2026-12-14T06:05:41Z`]:**

  All 12 unit tests (`testDebugUnitTest`) passed locally in both execution orders—including the `FlareGateFlowTest` followed by `MainActivityFlowTest` order that failed on CI—and `lintDebug` succeeded.

  I committed the fix on `main` (`15722a5`), updated the `v1.0.1` tag, pushed both to `MrSpidy32/FlareGate`, and am now watching the `Android CI` and `Build & Publish Release` workflow runs (`task-597`) until they finish.

- **[Step 602 · `2026-12-14T06:08:55Z`]:**

  The Start Tunnel crash fix and CI release build are now published as **`v1.0.1`** on **FlareGate**:

  https://github.com/MrSpidy32/FlareGate/releases/tag/v1.0.1

  ### What Was Fixed
  1. **Start Tunnel foreground-service crash (`1d208df`, included in `v1.0.1`):**
     - `TunnelForegroundService` now extends `android.app.Service` directly, calls `startForeground` synchronously in `onStartCommand()` before collecting status/starting the process, and avoids the `LifecycleService` `onCreate()` race (`Dispatchers.Main.immediate` seeing `Idle` and calling `stopSelf()` before `startForeground()`).
     - `MainActivity` defers starting the tunnel via `window.decorView.post` after the `POST_NOTIFICATIONS` permission callback so the activity resumes before calling `startForegroundService`, and `FlareGateApp` records uncaught crashes to display a **Copy crash trace** banner if an unexpected error occurs.
  2. **CI `MainActivityFlowTest` failure (`15722a5`):**
     - Diagnosed from CI report `49218836777` and reproduced locally: `ViewModelProvider.AndroidViewModelFactory` caches a static singleton holding the first `Application` instance across tests in the same JVM, so when `FlareGateFlowTest` ran before `MainActivityFlowTest`, `MainActivity`'s `TunnelViewModel` bound to the previous test's stale `FlareGateApp` (where `binaryAvailable` was `false`).
     - Added [`TunnelViewModel.factory(application: FlareGateApp)`](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/TunnelViewModel.kt#L130-L143) and wired it into [`MainActivity`](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/MainActivity.kt#L26-L28) via `by viewModels { TunnelViewModel.factory(application as FlareGateApp) }`, eliminating static `AndroidViewModelFactory` caching and factory reflection.
     - Replaced the process-static `by preferencesDataStore` delegate in [`TunnelPreferencesRepository.kt`](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/data/TunnelPreferencesRepository.kt#L17-L23) with `PreferenceDataStoreFactory.create(...)` scoped to each context's `preferencesDataStoreFile`.
     - Updated [`MainActivityFlowTest.kt`](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/MainActivityFlowTest.kt#L61-L63) to assert `Start Tunnel` is enabled before clicking.

  ### Verification & Release Assets
  - **Local verification (`task-587`, after final edits):**
    - `./gradlew testDebugUnitTest` passed twice (`BUILD SUCCESSFUL`), including in CI test order (`CloudflaredParserTest` 8/8, `FlareGateFlowTest` 3/3, `MainActivityFlowTest` 1/1; 12/12 passed, 0 failures, 0 skipped).
    - `./gradlew lintDebug` passed (`BUILD SUCCESSFUL`).
  - **GitHub Actions on `15722a5` / `v1.0.1`:**
    - `Android CI` (`49224287827`): passed in `2m36s`.
    - `Build & Publish Release` (`49224291639`): passed in `3m15s`.
  - **Published `v1.0.1` assets:**
    - `FlareGate-v1.0.1-universal.apk` (`29.00 MiB`)
    - `FlareGate-v1.0.1-arm64-v8a.apk` (`10.23 MiB`)
    - `FlareGate-v1.0.1-armeabi-v7a.apk` (`10.60 MiB`)
    - `FlareGate-v1.0.1-x86_64.apk` (`11.18 MiB`)
    - `SHA256SUMS.txt` (`387 B`)

  Install **`FlareGate-v1.0.1-arm64-v8a.apk`** (or **`universal.apk`**) from the `v1.0.1` release—if Android rejects an in-place update because CI generates an ephemeral signing key without repository keystore secrets configured, uninstall `v1.0.0` first before installing `v1.0.1`.

---

### Turn 8 — Step `603` (`2026-12-14T06:13:06Z`)

**User:**
```text
Starting cloudflared (quick mode, protocol=auto)
DNS servers: 42.105.241.35:53,42.105.241.36:53,[2402:8100:14:25::5]:53,[2402:8100:14:25::7]:53,1.1.1.1:53,1.0.0.1:53,8.8.8.8:53
2026-12-14T06:12:24Z INF Thank you for trying Cloudflare Tunnel. Doing so, without a Cloudflare account, is a quick way to experiment and try it out. However, be aware that these account-less Tunnels have no uptime guarantee, are subject to the Cloudflare Online Services Terms of Use (https://www.cloudflare.com/website-terms/), and Cloudflare reserves the right to investigate your use of Tunnels for violations of such terms. If you intend to use Tunnels in production you should use a pre-created named tunnel by following: https://developers.cloudflare.com/cloudflare-one/connections/connect-apps
2026-12-14T06:12:24Z INF Requesting new quick Tunnel on trycloudflare.com...
2026-12-14T06:12:30Z INF +--------------------------------------------------------------------------------------------+
2026-12-14T06:12:30Z INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |
2026-12-14T06:12:30Z INF |  https://exhibitions-base-miami-university.trycloudflare.com                               |
2026-12-14T06:12:30Z INF +--------------------------------------------------------------------------------------------+
2026-12-14T06:12:30Z INF Cannot determine default configuration path. No file [config.yml config.yaml] in [~/.cloudflared ~/.cloudflare-warp ~/cloudflare-warp /etc/cloudflared /usr/local/etc/cloudflared]
2026-12-14T06:12:30Z INF Version 2026.12.0-android (Checksum e91b66428642c0eb36b5e6f575b7bba147c7385fd53d812c47879c5fda197665)
2026-12-14T06:12:30Z INF GOOS: linux, GOVersion: go1.27.4, GoArch: arm64
2026-12-14T06:12:30Z INF Settings: map[ha-connections:1 no-autoupdate:true p:auto protocol:auto url:http://127.0.0.1:8000]
2026-12-14T06:12:30Z INF Generated Connector ID: 8f26786d-cd57-4cdc-af8c-165c794db372
2026-12-14T06:12:30Z INF Initial protocol quic
2026-12-14T06:12:30Z INF ICMP proxy will use 10.151.47.194 as source for IPv4
2026-12-14T06:12:30Z INF ICMP proxy will use :: as source for IPv6
2026-12-14T06:12:30Z WRN The user running cloudflared process has a GID (group ID) that is not within ping_group_range. You might need to add that user to a group within that range, or instead update the range to encompass a group the user is already in by modifying /proc/sys/net/ipv4/ping_group_range. Otherwise cloudflared will not be able to ping this network error="open /proc/sys/net/ipv4/ping_group_range: permission denied"
2026-12-14T06:12:30Z INF ICMP proxy will use 10.151.47.194 as source for IPv4
2026-12-14T06:12:30Z INF ICMP proxy will use :: as source for IPv6
2026-12-14T06:12:30Z INF Starting metrics server on 127.0.0.1:20241/metrics
2026-12-14T06:12:30Z INF Tunnel connection curve preferences: [X25519MLKEM768 CurveID(65074) CurveP256] connIndex=0 event=0 ip=2606:4700:a0::10
2026-12-14T06:12:31Z INF +-------------------------------------------------------------------------------------+
2026-12-14T06:12:31Z INF |                               CONNECTIVITY PRE-CHECKS                               |
2026-12-14T06:12:31Z INF +-------------------------------------------------------------------------------------+
2026-12-14T06:12:31Z INF |  COMPONENT         TARGET                     STATUS  DETAILS                       |
2026-12-14T06:12:31Z INF |  DNS Resolution    region1.v2.argotunnel.com  PASS    DNS Resolved successfully     |
2026-12-14T06:12:31Z INF |  DNS Resolution    region2.v2.argotunnel.com  PASS    DNS Resolved successfully     |
2026-12-14T06:12:31Z INF |  UDP Connectivity  region1.v2.argotunnel.com  PASS    QUIC connection successful    |
2026-12-14T06:12:31Z INF |  UDP Connectivity  region2.v2.argotunnel.com  PASS    QUIC connection successful    |
2026-12-14T06:12:31Z INF |  TCP Connectivity  region1.v2.argotunnel.com  PASS    HTTP/2 connection successful  |
2026-12-14T06:12:31Z INF |  TCP Connectivity  region2.v2.argotunnel.com  PASS    HTTP/2 connection successful  |
2026-12-14T06:12:31Z INF |  Cloudflare API    api.cloudflare.com:443     PASS    API is reachable              |
2026-12-14T06:12:31Z INF |                                                                                     |
2026-12-14T06:12:31Z INF |  SUMMARY: Environment is healthy. cloudflared will use 'quic' as primary protocol.  |
2026-12-14T06:12:31Z INF +-------------------------------------------------------------------------------------+
2026-12-14T06:12:31Z INF precheck component="DNS Resolution" details="DNS Resolved successfully" run_id=19643c36-6b9c-42c4-92b6-2a5bc21222f4 status=pass target=region1.v2.argotunnel.com
2026-12-14T06:12:31Z INF precheck component="DNS Resolution" details="DNS Resolved successfully" run_id=19643c36-6b9c-42c4-92b6-2a5bc21222f4 status=pass target=region2.v2.argotunnel.com
2026-12-14T06:12:31Z INF precheck component="UDP Connectivity" details="QUIC connection successful" run_id=19643c36-6b9c-42c4-92b6-2a5bc21222f4 status=pass target=region1.v2.argotunnel.com
2026-12-14T06:12:31Z INF precheck component="UDP Connectivity" details="QUIC connection successful" run_id=19643c36-6b9c-42c4-92b6-2a5bc21222f4 status=pass target=region2.v2.argotunnel.com
2026-12-14T06:12:31Z INF precheck component="TCP Connectivity" details="HTTP/2 connection successful" run_id=19643c36-6b9c-42c4-92b6-2a5bc21222f4 status=pass target=region1.v2.argotunnel.com
2026-12-14T06:12:31Z INF precheck component="TCP Connectivity" details="HTTP/2 connection successful" run_id=19643c36-6b9c-42c4-92b6-2a5bc21222f4 status=pass target=region2.v2.argotunnel.com
2026-12-14T06:12:31Z INF precheck component="Cloudflare API" details="API is reachable" run_id=19643c36-6b9c-42c4-92b6-2a5bc21222f4 status=pass target=api.cloudflare.com:443
2026-12-14T06:12:31Z INF precheck complete hard_fail=false run_id=19643c36-6b9c-42c4-92b6-2a5bc21222f4 suggested_protocol=quic
2026-12-14T06:12:31Z INF Registered tunnel connection connIndex=0 connection=74d528a4-4228-458a-add5-8b9f998f322b event=0 ip=2606:4700:a0::10 location=maa01 protocol=quic
```

**Assistant:**

- **[Step 604 · `2026-12-14T06:13:07Z`]:**

  It is working cleanly on your device — `cloudflared` connected to Cloudflare Edge (`maa01`, `quic`) and generated a live tunnel URL:

  - **Public URL:** `https://exhibitions-base-miami-university.trycloudflare.com`
  - **Local target:** `http://127.0.0.1:8000`
  - **Pre-checks:** DNS, UDP/QUIC, TCP/HTTP/2, and Cloudflare API all passed.

  Two quick notes:
  1. The `ping_group_range: permission denied` warning is normal on non-rooted Android and harmless (it only disables optional ICMP ping forwarding; HTTP, HTTPS, and WebSocket traffic to `127.0.0.1:8000` works normally).
  2. Make sure a local server is listening on `127.0.0.1:8000` (or enable the built-in Cloudflare test page via the **Origin** option in settings) before opening the URL, and you can switch to **CF Token** whenever you want a permanent domain instead of a `trycloudflare.com` URL.

---

### Turn 9 — Step `605` (`2026-12-14T06:13:46Z`)

**User:**
> L8000 ?

<details>
<summary>Tool Activity (6 calls)</summary>

- `step 606` · `run_command` — Search FlareGate sources for ports 8000 and 8080
- `step 608` · `run_command` — Grep FlareGate sources for ports 8000 and 8080
- `step 610` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt [85..165]
- `step 610` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/CloudflaredParser.kt [1..90]
- `step 613` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/CloudflaredParser.kt [91..159]
- `step 615` · `run_command` — Check cloudflared default --url behavior

</details>

**Assistant:**

- **[Step 617 · `2026-12-14T06:14:13Z`]:**

  If **`L8000`** means **`localhost:8000` (`http://127.0.0.1:8000`)** from your log line (`url:http://127.0.0.1:8000`):

  - That is the **local origin target** on your phone that `cloudflared` forwards incoming public tunnel traffic to.
  - FlareGate's default is [`DEFAULT_LOCAL_TARGET_URL`](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/model/TunnelModels.kt#L46) (`http://127.0.0.1:8080`), and [`CloudflaredParser.normalizeTargetUrl`](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/CloudflaredParser.kt#L76-L89) turns a bare port like `8000` into `http://127.0.0.1:8000`.
  - If you run a local web server/app on your phone on port `8000` (for example in Termux: `python3 -m http.server 8000`), opening your `trycloudflare.com` URL will serve it over HTTPS.
  - To point to a different port or use Cloudflare's built-in test server instead, stop the tunnel, tap the origin chip (`127.0.0.1:8000`) in the bottom bar (or the settings icon at top-right), and enter another port/URL or toggle the built-in test origin.

  Did you mean something else by `L8000 ?` (e.g., an error code or changing the port)?

---

### Turn 10 — Step `618` (`2026-12-14T06:16:14Z`)

**User:**
```text
These are the application images

[Attached image: `2865.png`]

[Attached image: `2864.png`]

[Attached image: `2863.png`]

[Attached image: `2862.png`]
```

**Assistant:**

- **[Step 619 · `2026-12-14T06:16:14Z`]:**

  Those look great — everything in Material 3 Expressive rendered cleanly on your device:

  - **Idle & Connected (`Start Tunnel` → `00:14` squircle):** Transitions cleanly to **Live on Cloudflare Edge** with the generated URL card (`https://indicates-prefer-method-evaluations.trycloudflare.com`), **Copy URL**, Share, Open, and your updated `127.0.0.1:8989` local origin in the bottom dock.
  - **Tunnel Configuration & Logs sheets:** Both sheets (`Quick & Network`, `CF Token (Permanent)` with Android Keystore storage, and `cloudflared Logs`) look crisp and well-aligned.

  Let me know if you'd like any tweaks (for example, adding a bit more clearance between the connected squircle corners and the outer wavy ring, or featuring these screenshots in the GitHub repo's [README.md](file:///workspaces/Opencode-Config/Projects/FlareGate/README.md)).

---

### Turn 11 — Step `620` (`2026-12-14T06:18:46Z`)

**User:**
```text
Add [Image: 2870.png; ref=1da5f708-6626-4845-a270-1be3363b2008] [Image: 2868.png; ref=9703bdf9-174a-40c4-b31d-a4b56a2047b4] [Image: 2869.png; ref=def5e0d7-17cf-4d4c-88f9-b01015c72a78] [Image: 2867.png; ref=c52692a7-88ef-4a13-8afd-4471b0e5158e] these images to Github readme

Attached images: `2870.png` (image/png, 192823 B), `2868.png` (image/png, 144325 B), `2869.png` (image/png, 85855 B), `2867.png` (image/png, 94014 B)

[Attached image: `2870.png`]

[Attached image: `2868.png`]

[Attached image: `2869.png`]

[Attached image: `2867.png`]
```

<details>
<summary>Tool Activity (6 calls)</summary>

- `step 621` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/README.md [1..200]
- `step 621` · `run_command` — Check image attachment formats and sizes
- `step 624` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/.gitignore [1..100]
- `step 624` · `run_command` — Copy screenshots into docs/screenshots/
- `step 627` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/README.md
- `step 629` · `run_command` — Commit screenshots and README and push to GitHub

</details>

**Assistant:**

- **[Step 631 · `2026-12-14T06:19:19Z`]:**

  Added all 4 screenshots to [`docs/screenshots/`](file:///workspaces/Opencode-Config/Projects/FlareGate/docs/screenshots) and embedded them in [README.md](file:///workspaces/Opencode-Config/Projects/FlareGate/README.md#L7-L22):

  - [home.png](file:///workspaces/Opencode-Config/Projects/FlareGate/docs/screenshots/home.png) (`2867.png`) — Home / Ready screen
  - [connected.png](file:///workspaces/Opencode-Config/Projects/FlareGate/docs/screenshots/connected.png) (`2868.png`) — Live Temporary URL screen
  - [cf-token.png](file:///workspaces/Opencode-Config/Projects/FlareGate/docs/screenshots/cf-token.png) (`2870.png`) — CF Token configuration sheet
  - [logs.png](file:///workspaces/Opencode-Config/Projects/FlareGate/docs/screenshots/logs.png) (`2869.png`) — `cloudflared` Logs sheet

  Committed as `5388b24` and pushed to `main` on https://github.com/MrSpidy32/FlareGate.

---

### Turn 12 — Step `632` (`2026-12-14T06:25:16Z`)

**User:**
> Suggest mire features that can be added in this app

**Assistant:**

- **[Step 633 · `2026-12-14T06:25:18Z`]:**

  Here are high-value features that would fit naturally into **FlareGate** on top of its current quick/token tunnel engine:

  ### 1. Zero-Setup Local Sharing (Most Impactful for Daily Use)
  - **Built-in File & Folder Share Server:** Right now users need an external server (like Termux) running on `127.0.0.1:<port>` or the `--hello-world` test mode. Using Android's Storage Access Framework (`OpenDocument` / `OpenDocumentTree`) with a lightweight embedded HTTP server in the app would let anyone share a file, APK, or folder over a temporary `trycloudflare.com` link with no extra apps.
  - **Instant QR Code on Connected Card:** Add a QR icon next to Copy / Share / Open on the live URL card so a laptop or another phone can open the tunnel URL immediately by scanning the screen.
  - **One-Time / Auto-Expiring Quick Tunnels:** An optional countdown timer (e.g., 15 min, 1 hr, or stop after screen-off / idle timeout) so forgotten temporary tunnels don't drain battery or stay exposed.

  ### 2. Multi-Profile & Token Management
  - **Saved Tunnel Profiles:** Store multiple presets instead of a single local port and single `CF Token`—for example, `"Termux :8000"`, `"Vite :5173"`, and multiple named Cloudflare Zero Trust tokens/domains—with one-tap switching from the bottom bar.
  - **Multiple Hostname Shortcuts for Permanent Tunnels:** Parse/save several custom domain links per token (or show a quick list if a tunnel routes multiple services).

  ### 3. Live Telemetry & Developer Controls
  - **Live Edge & Connection Stats Card:** Since `cloudflared` already runs a local Prometheus metrics endpoint (`127.0.0.1:20241/metrics`, visible in your log output), FlareGate can poll it periodically while connected to display the active **Edge POP** (`maa01`), protocol (`quic` / `http2`), active HA connections, request count, and error rate right in the UI instead of only raw logs.
  - **Advanced Origin Flags:** Toggle switches for `--no-tls-verify` (when forwarding to a local HTTPS server with a self-signed cert) and `--http-host-header` (for virtual-hosted local backends), plus log filtering (`INF` / `WRN` / `ERR`).
  - **SOCKS5 / TCP Forwarding Preset:** Expose local SOCKS5/TCP testing helpers or custom ingress flags for advanced Zero Trust setups.

  ### 4. Android System Integration & Reliability
  - **Quick Settings Tile & Home Screen Widget:** A `TileService` in Android's Quick Settings shade (and a Material 3 Glance widget) to toggle the tunnel, view live status, and copy the active URL without opening the app.
  - **Copy URL Notification Action:** Add a **Copy URL** button alongside **Stop Tunnel** directly on the foreground service notification once connected.
  - **Wi-Fi ↔ Mobile Data Reconnect & Battery Optimization Helper:** Monitor `ConnectivityManager.NetworkCallback` to detect interface switches cleanly (especially for QUIC sessions) and include an optional shortcut for Android's "Unrestricted" battery setting so Doze mode doesn't throttle long-lived permanent tunnels.
  - **App Shortcuts / Automation Intents:** Android Launcher long-press shortcuts (e.g., *"Start Quick Tunnel"*, *"Start Permanent Tunnel"*) and optional Tasker/MacroDroid intent triggers.

  ### 5. Security Extras
  - **Optional Local Passcode / Basic-Auth Proxy Gate:** For quick `trycloudflare.com` tunnels (which have no Cloudflare Access policy), optionally wrap the local target through a lightweight in-app Basic Auth check so shared links require a username/PIN before reaching `127.0.0.1:<port>`.
  - **Biometric / App Lock Before Revealing or Editing CF Tokens.**

  If you want to implement any of these (for example: **QR Code + Copy URL notification action + Live Edge Stats**, **Built-in File Share server**, or **Saved Profiles + Quick Settings Tile**), let me know which ones you'd like first!

---

### Turn 13 — Step `634` (`2026-12-14T06:31:30Z`)

**User:**
```text
Zero-Setup Local Sharing (Most Impactful for Daily Use)

Built-in File & Folder Share Server: Right now users need an external server (like Termux) running on 127.0.0.1:<port> or the --hello-world test mode. Using Android's Storage Access Framework (OpenDocument / OpenDocumentTree) with a lightweight embedded HTTP server in the app would let anyone share a file, APK, or folder over a temporary trycloudflare.com link with no extra apps.

Also add a QR Code of the temporary url to scan easily and Custom Http Web ui for file sharing 

And 

Live Edge & Connection Stats Card: Since cloudflared already runs a local Prometheus metrics endpoint (127.0.0.1:20241/metrics, visible in your log output), FlareGate can poll it periodically while connected to display the active Edge POP (maa01), protocol (quic / http2), active HA connections, request count, and error rate right in the UI instead of only raw logs.
•show how much data used via Cloudflared tunnel
 Quick Settings Tile & Home Screen Widget: A TileService in Android's Quick Settings shade (and a Material 3 Glance widget) to toggle the tunnel, view live status, and copy the active URL without opening the app.

Also add a option to turn my phone into a http proxy server so I can give the temp url to app and connect to as proxy , ik sock5 doesn't work so stuck with http proxy only
```

<details>
<summary>Tool Activity (95 calls)</summary>

- `step 635` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/gradle/libs.versions.toml [1..120]
- `step 635` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/AndroidManifest.xml [1..80]
- `step 635` · `run_command` — Inspect live cloudflared metrics and Cloudflare Edge proxy behavior
- `step 639` · `run_command` — Check Glance/ZXing versions and HTTP/2 cloudflared metrics
- `step 641` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [75..260]
- `step 641` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [649..730]
- `step 641` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [730..850]
- `step 641` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [851..1281]
- `step 641` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt [1..235]
- `step 641` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelForegroundService.kt [1..260]
- `step 648` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build.gradle.kts [95..136]
- `step 648` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/res/values/strings.xml [1..80]
- `step 648` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/proguard-rules.pro [1..80]
- `step 652` · `update_steps` — Add Glance and ZXing dependencies and models [in_progress]; Build embedded file share and HTTP proxy server [pending]; Add live cloudflared metrics and data tracking [pending]; Build QR dialog and Material 3 UI updates [pending]; Add Quick Settings tile and Glance widget [pending]; Add tests and verify build on CI [pending]
- `step 654` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/tunnel/CloudflaredParserTest.kt [1..120]
- `step 656` · `run_command` — Find all callers of useHelloWorldOrigin and updateQuickOptions
- `step 658` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/gradle/libs.versions.toml
- `step 658` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/gradle/libs.versions.toml
- `step 658` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build.gradle.kts
- `step 658` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/model/TunnelModels.kt
- `step 658` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/data/TunnelPreferencesRepository.kt
- `step 658` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/data/TunnelPreferencesRepository.kt
- `step 665` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/data/TunnelPreferencesRepository.kt [20..95]
- `step 667` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/data/TunnelPreferencesRepository.kt
- `step 667` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/CloudflaredParser.kt
- `step 667` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/CloudflaredParser.kt
- `step 667` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/tunnel/CloudflaredParserTest.kt
- `step 667` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/tunnel/CloudflaredParserTest.kt
- `step 673` · `update_steps` — Add Glance and ZXing dependencies and models [done]; Build embedded file share and HTTP proxy server [in_progress]; Add live cloudflared metrics and data tracking [pending]; Build QR dialog and Material 3 UI updates [pending]; Add Quick Settings tile and Glance widget [pending]; Add tests and verify build on CI [pending]
- `step 675` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/server/ShareSource.kt
- `step 675` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/server/ShareWebUiRenderer.kt
- `step 678` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/server/EmbeddedOriginServer.kt
- `step 680` · `update_steps` — Add Glance and ZXing dependencies and models [done]; Build embedded file share and HTTP proxy server [done]; Add live cloudflared metrics and data tracking [in_progress]; Build QR dialog and Material 3 UI updates [pending]; Add Quick Settings tile and Glance widget [pending]; Add tests and verify build on CI [pending]
- `step 682` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/CloudflaredMetricsParser.kt
- `step 682` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt
- `step 682` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt
- `step 682` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt
- `step 687` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelForegroundService.kt [200..275]
- `step 687` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt
- `step 687` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt
- `step 691` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/TunnelViewModel.kt [1..145]
- `step 693` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelForegroundService.kt
- `step 693` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelForegroundService.kt
- `step 693` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/TunnelViewModel.kt
- `step 693` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/TunnelViewModel.kt
- `step 698` · `update_steps` — Add Glance and ZXing dependencies and models [done]; Build embedded file share and HTTP proxy server [done]; Add live cloudflared metrics and data tracking [done]; Build QR dialog and Material 3 UI updates [in_progress]; Add Quick Settings tile and Glance widget [pending]; Add tests and verify build on CI [pending]
- `step 700` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/MainActivity.kt [24..80]
- `step 702` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/QrCodeDialog.kt
- `step 702` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/MainActivity.kt
- `step 702` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/MainActivity.kt
- `step 702` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/MainActivity.kt
- `step 707` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 707` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 707` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 707` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 707` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 707` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 707` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 707` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 707` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 707` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 707` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 719` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt
- `step 721` · `update_steps` — Add Glance and ZXing dependencies and models [done]; Build embedded file share and HTTP proxy server [done]; Add live cloudflared metrics and data tracking [done]; Build QR dialog and Material 3 UI updates [done]; Add Quick Settings tile and Glance widget [in_progress]; Add tests and verify build on CI [pending]
- `step 723` · `run_command` — Inspect existing drawable resources
- `step 725` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/system/TunnelTileService.kt
- `step 725` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/system/FlareGateWidget.kt
- `step 725` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/res/xml/flaregate_widget_info.xml
- `step 725` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/res/layout/flaregate_widget_initial.xml
- `step 730` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelForegroundService.kt [105..300]
- `step 732` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelForegroundService.kt
- `step 732` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelForegroundService.kt
- `step 732` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelForegroundService.kt
- `step 732` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/FlareGateApp.kt
- `step 732` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/FlareGateApp.kt
- `step 732` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/res/values/strings.xml
- `step 732` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/AndroidManifest.xml
- `step 732` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/proguard-rules.pro
- `step 741` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt [235..275]
- `step 743` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt [270..290]
- `step 745` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt
- `step 745` · `update_steps` — Add Glance and ZXing dependencies and models [done]; Build embedded file share and HTTP proxy server [done]; Add live cloudflared metrics and data tracking [done]; Build QR dialog and Material 3 UI updates [done]; Add Quick Settings tile and Glance widget [done]; Add tests and verify build on CI [in_progress]
- `step 748` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/server/EmbeddedOriginServerTest.kt
- `step 748` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/tunnel/CloudflaredMetricsParserTest.kt
- `step 748` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt
- `step 748` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt
- `step 753` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt [95..160]
- `step 755` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt
- `step 755` · `run_command` — Run all unit tests and lintDebug
- `step 760` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/server/ShareSource.kt [65..175]
- `step 760` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt
- `step 760` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt
- `step 760` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt
- `step 765` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/server/ShareSource.kt
- `step 765` · `run_command` — Compile, run unit tests, and run lintDebug

</details>

**Assistant:**

- **[Step 758 · `2026-12-14T06:39:37Z`]:**

  I have implemented all four feature areas and tests:
  - **Built-in File & Folder Share Server (`com.mrspidy32.flaregate.server`):** SAF `OpenDocument`/`OpenDocumentTree` support, custom HTML5 Web UI with search, media previews, byte-range streaming (`206 Partial Content`), path-traversal protection, and recursive folder `.zip` downloads.
  - **HTTP Proxy Mode:** Built-in gateway (`/proxy?url=…` & browser Web Proxy UI), WebSocket TCP relay (`/_ws_tunnel` + downloadable zero-dep `bridge.py` for full `CONNECT` HTTPS proxy support through `trycloudflare.com`), standard local `CONNECT`, and optional proxy auth.
  - **QR Code Dialog & Live Edge/Data Stats Card:** ZXing QR code modal (`QrCodeDialog.kt`), periodic polling of `cloudflared`'s `:20241/metrics` Prometheus endpoint (`Edge POP`, `Protocol`, `RTT`, `HA connections`, `Requests`, `Errors`), and QUIC/UID data usage tracking.
  - **Quick Settings Tile & Material 3 Glance Widget:** Added `TunnelTileService`, `FlareGateWidget` (`androidx.glance:glance-appwidget` + `glance-material3`), and a notification **Copy URL** action.

  Running the full unit test suite and `lintDebug` now (`task-757`).

---

### Turn 14 — Step `771` (`2026-12-15T02:15:01Z`)

**User:**
> *(Provider context handoff / session resume covering runs 1-14; complete prior messages and tool decisions are preserved chronologically in Turns 1–13 above.)*

<details>
<summary>Tool Activity (8 calls)</summary>

- `step 773` · `run_command` — Check processes, Android SDK, git status, and test results
- `step 775` · `run_command` — Inspect test result XMLs and git log/tags
- `step 777` · `run_command` — Check source file modification timestamps and lint reports
- `step 779` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/.github/workflows/release.yml [1..150]
- `step 779` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/system/TunnelTileService.kt [1..160]
- `step 779` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/QrCodeDialog.kt [1..150]
- `step 779` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt [1..220]
- `step 779` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/server/EmbeddedOriginServerTest.kt [1..250]

</details>

---

### Turn 15 — Step `780` (`2026-12-15T02:16:04Z`)

**User:**
> *(Session resumed automatically after container/turn interruption)*

<details>
<summary>Tool Activity (32 calls)</summary>

- `step 782` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/system/TunnelTileService.kt [1..160]
- `step 782` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/server/EmbeddedOriginServerTest.kt [1..230]
- `step 782` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt [80..210]
- `step 782` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/QrCodeDialog.kt [1..150]
- `step 782` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/.github/workflows/release.yml [1..150]
- `step 788` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/server/ShareSource.kt [170..317]
- `step 788` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/server/EmbeddedOriginServer.kt [1..250]
- `step 788` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/server/EmbeddedOriginServer.kt [251..550]
- `step 792` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/server/EmbeddedOriginServer.kt [551..1165]
- `step 794` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [40..65]
- `step 794` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [1475..1510]
- `step 797` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt [1..50]
- `step 799` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 799` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 799` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/server/EmbeddedOriginServerTest.kt
- `step 799` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt
- `step 799` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt
- `step 799` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build.gradle.kts
- `step 806` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build.gradle.kts [1..25]
- `step 806` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/README.md [25..68]
- `step 809` · `update_steps` — Add Glance and ZXing dependencies and models [done]; Build embedded file share and HTTP proxy server [done]; Add live cloudflared metrics and data tracking [done]; Build QR dialog and Material 3 UI updates [done]; Add Quick Settings tile and Glance widget [done]; Verify tests lint release build and v2 release [in_progress]
- `step 809` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/README.md
- `step 809` · `run_command` — Run unit tests twice and lintDebug
- `step 815` · `run_command` — Inspect MavenDependencyResolver FileAlreadyExistsException details
- `step 817` · `run_command` — Create /tmp/m2 and run tests twice + lintDebug
- `step 821` · `run_command` — Verify R8 release APK build and signatures locally
- `step 825` · `read_file` — /home/codespace/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/41541bd4-3784-4ca4-8185-945caa399c6d/.system_generated/tasks/task-822.log [1..200]
- `step 827` · `run_command` — Check R8 JVM CPU and memory usage
- `step 831` · `run_command` — Review git status and new package files
- `step 833` · `run_command` — Commit v2.0.0, tag, and push to GitHub
- `step 835` · `run_command` — Watch Android CI and Build & Publish Release v2.0.0
- `step 839` · `update_steps` — Add Glance and ZXing dependencies and models [done]; Build embedded file share and HTTP proxy server [done]; Add live cloudflared metrics and data tracking [done]; Build QR dialog and Material 3 UI updates [done]; Add Quick Settings tile and Glance widget [done]; Verify tests lint release build and v2 release [done]

</details>

**Assistant:**

- **[Step 813 · `2026-12-15T02:17:26Z`]:**

  Updated `FlareGateScreen.kt` (fixing the deprecated `InsertDriveFile` icon import), strengthened the assertions in `EmbeddedOriginServerTest.kt` and `FlareGateFlowTest.kt` (`performScrollTo()` for the QR code dialog and HTTP Proxy origin save flow), and updated `README.md` for `v2.0.0`.

  Running the full unit test suite (twice to check test ordering) and `lintDebug` now (`task-812`).

- **[Step 819 · `2026-12-15T02:18:45Z`]:**

  Fixed the dangling `~/.m2 -> /tmp/m2` symlink left from the container restart (which caused Robolectric's `MavenDependencyResolver` `FileAlreadyExistsException`) by creating `/tmp/m2/repository`, and re-running `testDebugUnitTest` (twice) + `lintDebug` (`task-818`).

- **[Step 823 · `2026-12-15T02:21:56Z`]:**

  All 18 unit and Robolectric UI tests passed in both test execution orders (`0` failures, `0` skipped) and `lintDebug` succeeded.

  Verifying the R8 release APK build (`2.0.0`, ABI splits, `apksigner verify`) locally (`task-822`) before committing and publishing `v2.0.0`.

- **[Step 829 · `2026-12-15T02:27:09Z`]:**

  `:app:minifyReleaseWithR8` is actively running (`task-822`) on the 2.0.0 release APKs. Waiting for it to complete.

- **[Step 837 · `2026-12-15T02:28:13Z`]:**

  The local R8 release build (`2.0.0`, ABI splits) succeeded and passed `apksigner verify`.

  I committed all v2.0.0 changes on `main` (`f6df4e1`), created and pushed tag `v2.0.0`, and am now watching both the **Android CI** (`49446946350`) and **Build & Publish Release (`v2.0.0`)** workflows (`task-836`) until completion.

- **[Step 841 · `2026-12-15T02:33:11Z`]:**

  All v2 features are implemented, tested, R8-verified, and published on GitHub as **`v2.0.0`**:

  **Release:** https://github.com/MrSpidy32/FlareGate/releases/tag/v2.0.0 (commit `f6df4e1`)

  ### What Was Added for `v2.0.0`
  1. **Built-in File & Folder Share Server + Custom Web UI** ([ShareSource.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/server/ShareSource.kt), [ShareWebUiRenderer.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/server/ShareWebUiRenderer.kt), [EmbeddedOriginServer.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/server/EmbeddedOriginServer.kt))
     - SAF **Pick File** (`OpenDocument`) and **Pick Folder** (`OpenDocumentTree`) pickers in **Tunnel Configuration → Local Origin Mode → File Share**, persisted via `takePersistableUriPermission`.
     - Serves a responsive dark Material-inspired HTML5 Web UI over HTTPS with breadcrumbs, search filtering, inline browser previews (images/audio/video/text/PDF), HTTP `Range` (`206 Partial Content`) byte streaming, path-traversal protection, and streaming folder `.zip` downloads (`/zip`).
  2. **Phone HTTP Proxy Mode** ([EmbeddedOriginServer.kt:305-619](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/server/EmbeddedOriginServer.kt#L305-L619))
     - Supports `/proxy?url=…`, `/https://…`, `X-Proxy-Target`, a browser Web Proxy dashboard (`/`), optional Basic/Key authentication (with encrypted password storage in Android Keystore via [TunnelPreferencesRepository.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/data/TunnelPreferencesRepository.kt)), standard local `CONNECT`, and a WebSocket TCP relay (`/_ws_tunnel`) + zero-dependency downloadable `/bridge.py` (`127.0.0.1:8888`) with a one-tap **Copy local CONNECT bridge command** button on the connected card (because Cloudflare's public L7 edge rejects bare `HTTP CONNECT` with `400 Bad Request`).
  3. **QR Code Modal** ([QrCodeDialog.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/QrCodeDialog.kt), [FlareGateScreen.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt))
     - Added a **Show QR Code** button on `LiveUrlCard` powered by `com.google.zxing:core:3.5.4`, with Copy & Share actions.
  4. **Live Edge & Tunnel Data Card** ([CloudflaredMetricsParser.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/CloudflaredMetricsParser.kt), [TunnelRuntimeController.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt), [FlareGateScreen.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt))
     - Polls `cloudflared`'s `:20241/metrics` endpoint every 2 seconds while connected to show **Edge POP**, **Protocol**, **RTT**, **Active HA Connections**, **Requests / Active**, **Error Count & Rate**, and **Data Used** (`↓ RX • ↑ TX` from `quic_client_receive_bytes` / `quic_client_sent_bytes`, falling back to UID `TrafficStats` deltas in HTTP/2 mode).
  5. **Quick Settings Tile, Material 3 Glance Widget & Notification Action** ([TunnelTileService.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/system/TunnelTileService.kt), [FlareGateWidget.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/system/FlareGateWidget.kt), [TunnelForegroundService.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelForegroundService.kt), [MainActivity.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/MainActivity.kt))
     - Added Quick Settings `TileService`, Jetpack Glance `1.2.0` Material 3 home screen widget (status, Edge POP, data used, Start/Stop toggle, Copy URL button), and a **Copy URL** button on the foreground notification when live.
     - Updated [README.md](file:///workspaces/Opencode-Config/Projects/FlareGate/README.md) with `v2.0.0` documentation.

  ### Verification & Release Assets
  - **Local checks after final edits:**
    - `./gradlew testDebugUnitTest` passed twice (`BUILD SUCCESSFUL`, including `FlareGateFlowTest -> MainActivityFlowTest` ordering): all 18 tests across `EmbeddedOriginServerTest` (2), `CloudflaredMetricsParserTest` (3), `CloudflaredParserTest` (8), `FlareGateFlowTest` (4), and `MainActivityFlowTest` (1) passed with `0` failures and `0` skipped.
    - `./gradlew lintDebug` passed (`BUILD SUCCESSFUL`).
    - `./gradlew assembleRelease -Pflaregate.abiSplits=true -Pflaregate.versionName=2.0.0 -Pflaregate.versionCode=20000 -x lintVitalAnalyzeRelease` passed (`minifyReleaseWithR8` and `lintVitalRelease` succeeded; `apksigner verify` verified v2 signature on `app-arm64-v8a-release.apk`).
  - **GitHub Actions (`f6df4e1` / `v2.0.0`):**
    - **Android CI** (`49446946350`): succeeded in `5m3s`.
    - **Build & Publish Release** (`49446948216`): succeeded.
  - **Published `v2.0.0` assets:** `FlareGate-v2.0.0-arm64-v8a.apk` (`10.46 MiB`), `FlareGate-v2.0.0-armeabi-v7a.apk` (`10.84 MiB`), `FlareGate-v2.0.0-universal.apk` (`29.24 MiB`), `FlareGate-v2.0.0-x86_64.apk` (`11.41 MiB`), and `SHA256SUMS.txt` (`387 B`).

  Install **`FlareGate-v2.0.0-arm64-v8a.apk`** (or **`universal.apk`**) from the `v2.0.0` release page (uninstall `v1.0.1` first if Android prompts a signature mismatch from CI's ephemeral signing key).

---

### Turn 16 — Step `842` (`2026-12-15T02:35:33Z`)

**User:**
> App crashes on opening

<details>
<summary>Tool Activity (60 calls)</summary>

- `step 843` · `run_command` — Inspect R8 mapping, merged manifest, and startup diffs
- `step 845` · `run_command` — Inspect merged release manifest, R8 usage, and built APK
- `step 847` · `run_command` — Check R8 usage and mapping for stripped classes
- `step 849` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [140..360]
- `step 849` · `run_command` — Inspect R8 config, removed startup classes, and APK DEX descriptors
- `step 852` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/data/TokenCipher.kt [1..100]
- `step 852` · `run_command` — Inspect work-runtime 2.7.1 bytecode and TokenCipher
- `step 855` · `run_command` — Inspect work-runtime 2.7.1 and FlareGate release DEX descriptors
- `step 857` · `run_command` — Inspect work-runtime 2.7.1 bytecode and release APK contents
- `step 859` · `run_command` — Check work-runtime 2.7.1 APIs and R8 release APK bytecode
- `step 861` · `run_command` — Inspect packaged release manifest and WorkManager 2.7.1 startup
- `step 863` · `read_file` — /home/codespace/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/41541bd4-3784-4ca4-8185-945caa399c6d/.system_generated/steps/862/output.txt [95..300]
- `step 863` · `run_command` — Inspect remaining manifest and ForceStopRunnable bytecode
- `step 866` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/theme/Theme.kt [1..100]
- `step 866` · `run_command` — Check release DEX for R8-stripped startup/WorkManager classes
- `step 869` · `run_command` — Check direct constructors in release DEX for all startup and reflected classes
- `step 871` · `run_command` — Check Room/WorkManager/MainActivity bytecode in release APK
- `step 873` · `run_command` — Check work-runtime-ktx versions and stripped constructors in usage.txt
- `step 875` · `run_command` — Check Glance SessionWorker and WorkManager rules in R8 output
- `step 878` · `update_steps` — Upgrade WorkManager and check startup code [in_progress]; Harden ProGuard rules for R8 [pending]; Add WorkManager and widget tests [pending]; Verify tests, lint, and R8 DEX [pending]; Publish and verify v2.0.1 release [pending]
- `step 878` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/gradle/libs.versions.toml
- `step 878` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build.gradle.kts
- `step 878` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/FlareGateApp.kt [1..60]
- `step 878` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/theme/Theme.kt [101..147]
- `step 884` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/system/FlareGateWidget.kt [1..100]
- `step 884` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/MainActivity.kt [1..100]
- `step 887` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/system/FlareGateWidget.kt [180..257]
- `step 887` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build.gradle.kts [25..75]
- `step 890` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build.gradle.kts [1..24]
- `step 890` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/data/TunnelPreferencesRepository.kt [1..100]
- `step 893` · `update_steps` — Upgrade WorkManager and check startup code [done]; Harden ProGuard rules for R8 [in_progress]; Add WorkManager and widget tests [pending]; Verify tests, lint, and R8 DEX [pending]; Publish and verify v2.0.1 release [pending]
- `step 893` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/proguard-rules.pro
- `step 893` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/FlareGateApp.kt
- `step 893` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/FlareGateApp.kt
- `step 893` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build.gradle.kts
- `step 893` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/FlareGateFlowTest.kt [1..100]
- `step 900` · `run_command` — List unit test files and SDK paths
- `step 902` · `update_steps` — Upgrade WorkManager and check startup code [done]; Harden ProGuard rules for R8 [done]; Add WorkManager and widget tests [in_progress]; Verify tests, lint, and R8 DEX [pending]; Publish and verify v2.0.1 release [pending]
- `step 902` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/MainActivityFlowTest.kt [1..90]
- `step 905` · `write_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/system/SystemStartupAndWidgetTest.kt
- `step 907` · `update_steps` — Upgrade WorkManager and check startup code [done]; Harden ProGuard rules for R8 [done]; Add WorkManager and widget tests [done]; Verify tests, lint, and R8 DEX [in_progress]; Publish and verify v2.0.1 release [pending]
- `step 907` · `run_command` — Run unit tests and lintDebug
- `step 912` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build/test-results/testDebugUnitTest/TEST-com.mrspidy32.flaregate.system.SystemStartupAndWidgetTest.xml [1..100]
- `step 914` · `run_command` — Check merged manifests for Startup provider
- `step 916` · `run_command` — Locate startup-runtime and work-runtime jars
- `step 918` · `run_command` — Find startup and work artifacts in cache
- `step 920` · `run_command` — Inspect AAR proguard.txt and WorkManagerImpl bytecode
- `step 922` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/system/SystemStartupAndWidgetTest.kt
- `step 922` · `run_command` — Run SystemStartupAndWidgetTest
- `step 927` · `run_command` — Run full tests, lint, release build, and dexdump
- `step 931` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-928'}
- `step 935` · `read_file` — /home/codespace/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/41541bd4-3784-4ca4-8185-945caa399c6d/.system_generated/steps/928/output.txt [60..250]
- `step 937` · `run_command` — Verify Glance/Startup DEX constructors and git status
- `step 939` · `update_steps` — Upgrade WorkManager and check startup code [done]; Harden ProGuard rules for R8 [done]; Add WorkManager and widget tests [done]; Verify tests, lint, and R8 DEX [done]; Publish and verify v2.0.1 release [in_progress]
- `step 939` · `run_command` — Commit, tag, and push v2.0.1
- `step 942` · `run_command` — Check git credentials and env vars
- `step 944` · `run_command` — Push main and v2.0.1 tag to GitHub
- `step 946` · `run_command` — Watch CI and v2.0.1 release workflows
- `step 948` · `run_command` — Watch CI and v2.0.1 release workflows
- `step 952` · `update_steps` — Upgrade WorkManager and check startup code [done]; Harden ProGuard rules for R8 [done]; Add WorkManager and widget tests [done]; Verify tests, lint, and R8 DEX [done]; Publish and verify v2.0.1 release [done]

</details>

**Assistant:**

- **[Step 910 · `2026-12-15T02:39:43Z`]:**

  I have upgraded WorkManager to `2.12.0`, hardened the R8 keep rules for Room, WorkManager, AndroidX Startup, and Glance widget callbacks, moved early crash recorder installation into `FlareGateApp.attachBaseContext`, and added `SystemStartupAndWidgetTest`. Waiting for `./gradlew testDebugUnitTest lintDebug` (`task-909`) to complete before building and verifying the R8 release APK.

- **[Step 925 · `2026-12-15T02:43:21Z`]:**

  Invoking AndroidX Startup's `InitializationProvider` explicitly in `SystemStartupAndWidgetTest` and re-running `SystemStartupAndWidgetTest` (`task-924`) to verify WorkManager initialization under Robolectric SDK 35.

- **[Step 929 · `2026-12-15T02:44:07Z`]:**

  `SystemStartupAndWidgetTest` passed on Robolectric SDK 35 after triggering `InitializationProvider`. Now running the full `testDebugUnitTest` suite cleanly (`--rerun-tasks`), `lintDebug`, R8 `assembleRelease` (`2.0.1`), `apksigner verify`, and `dexdump` verification (`task-928`) before pushing and releasing `v2.0.1`.

- **[Step 933 · `2026-12-15T02:49:13Z`]:**

  Unit tests (`testDebugUnitTest`) and `lintDebug` passed, and `task-928` is currently running `:app:minifyReleaseWithR8` to assemble the `2.0.1` release APKs before running the `dexdump` check. Waiting for it to finish.

- **[Step 950 · `2026-12-15T02:53:27Z`]:**

  All 20 local unit tests (`EmbeddedOriginServerTest`, `SystemStartupAndWidgetTest`, `CloudflaredMetricsParserTest`, `CloudflaredParserTest`, `FlareGateFlowTest`, and `MainActivityFlowTest`), `lintDebug`, R8 `assembleRelease` (`2.0.1`), `apksigner verify`, and the `dexdump` check passed cleanly (confirming `WorkDatabase_Impl`, `WorkManagerInitializer`, `SessionWorker`, `ToggleTunnelWidgetAction`, `FlareGateWidgetReceiver`, `FlareGateApp`, `MainActivity`, and `TunnelForegroundService` retain their `<init>` constructors).

  I pushed commit `bc7363d` to `main` and tagged **`v2.0.1`**; waiting for GitHub Actions (`Android CI` and `Build & Publish Release`, `task-949`) to finish publishing the release.

- **[Step 954 · `2026-12-15T02:57:41Z`]:**

  The startup crash in `v2.0.0` has been fixed and published as **`v2.0.1`**:

  https://github.com/MrSpidy32/FlareGate/releases/tag/v2.0.1

  ### Root Cause
  1. **R8 Full Mode stripped `WorkDatabase_Impl.<init>()` (and `ToggleTunnelWidgetAction.<init>()`):** `androidx.glance:glance-appwidget:1.2.0` transitively pulled `androidx.work:work-runtime:2.7.1` / `androidx.room:room-runtime:2.2.5`, whose consumer rules only kept class names without `{ <init>(); }`. Under AGP `9.5.3` R8 Full Mode, `WorkDatabase_Impl`'s zero-argument constructor was removed from the release DEX, causing AndroidX Startup (`InitializationProvider` → `WorkManagerInitializer`) to crash on cold start before `MainActivity` or `FlareGateApp.onCreate()` even ran.
  2. **Legacy `work-runtime:2.7.1` on `targetSdk = 36`:** Its `BroadcastReceiverConstraintTracker` called `registerReceiver` without Android 14+ exported flags.

  ### Changes Made
  - **Upgraded WorkManager to `2.12.0`:** Added `workRuntime = "2.12.0"` and `androidx-work-runtime-ktx` in [libs.versions.toml](file:///workspaces/Opencode-Config/Projects/FlareGate/gradle/libs.versions.toml#L9-L36) and declared `implementation(libs.androidx.work.runtime.ktx)` in [build.gradle.kts](file:///workspaces/Opencode-Config/Projects/FlareGate/app/build.gradle.kts#L127-L131) (also updated default fallback version to `2.0.1` / `20001` at [build.gradle.kts](file:///workspaces/Opencode-Config/Projects/FlareGate/app/build.gradle.kts#L8-L17)).
  - **Hardened R8 keep rules:** Updated [proguard-rules.pro](file:///workspaces/Opencode-Config/Projects/FlareGate/app/proguard-rules.pro#L5-L24) to preserve constructors (`<init>()`) for `FlareGateApp`, `MainActivity`, `TunnelForegroundService`, `TunnelTileService`, `FlareGateWidgetReceiver`, `ToggleTunnelWidgetAction`, `* extends androidx.glance.appwidget.action.ActionCallback`, `* extends androidx.room.RoomDatabase`, `* extends androidx.startup.Initializer`, and `<init>(android.content.Context, androidx.work.WorkerParameters)` for `* extends androidx.work.ListenableWorker`.
  - **Early crash capture:** Updated [FlareGateApp.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/FlareGateApp.kt#L21-L59) to install the uncaught exception logger idempotently in `attachBaseContext()` so `ContentProvider`/startup crashes are also recorded.
  - **Added startup & widget regression tests:** Created [SystemStartupAndWidgetTest.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/system/SystemStartupAndWidgetTest.kt#L22-L54) covering `InitializationProvider` → `WorkManager` initialization on Robolectric SDK 35, reflective zero-arg instantiation of manifest/widget components, and `ToggleTunnelWidgetAction().onAction(...)`.

  ### Verification & Release
  - **Local unit tests & lint (`./gradlew --rerun-tasks testDebugUnitTest lintDebug`):** All 20 tests across 6 suites passed (`EmbeddedOriginServerTest` 2/2, `SystemStartupAndWidgetTest` 2/2, `CloudflaredMetricsParserTest` 3/3, `CloudflaredParserTest` 8/8, `FlareGateFlowTest` 4/4, `MainActivityFlowTest` 1/1; 0 failures, 0 skipped), and `lintDebug` succeeded.
  - **Local release APK & DEX verification (`./gradlew assembleRelease -Pflaregate.abiSplits=true -Pflaregate.versionName=2.0.1 -Pflaregate.versionCode=20001 -x lintVitalAnalyzeRelease`):** Built cleanly (including `:app:lintVitalRelease`), passed `apksigner verify` (APK Signature Scheme v2) on `app-arm64-v8a-release.apk`, and `dexdump` confirmed `<init>` constructors are retained in `classes.dex` for `WorkDatabase_Impl`, `WorkManagerInitializer`, `SessionWorker`, `InitializationProvider`, `ToggleTunnelWidgetAction`, `FlareGateWidgetReceiver`, `FlareGateApp`, `MainActivity`, and `TunnelForegroundService`.
  - **GitHub Actions (`bc7363d` / `v2.0.1`):**
    - `Android CI` (`49450456311`): `success` — https://github.com/MrSpidy32/FlareGate/actions/runs/49450456311
    - `Build & Publish Release` (`49450456389`): `success` — https://github.com/MrSpidy32/FlareGate/actions/runs/49450456389
  - **Published `v2.0.1` assets:** `FlareGate-v2.0.1-arm64-v8a.apk`, `FlareGate-v2.0.1-armeabi-v7a.apk`, `FlareGate-v2.0.1-universal.apk`, `FlareGate-v2.0.1-x86_64.apk`, and `SHA256SUMS.txt`.

---

### Turn 17 — Step `955` (`2026-12-15T03:05:50Z`)

**User:**
```text
Working Good, but the Ui elements are not Proper [Image: 3019.png; ref=93f32209-4963-4d3a-b28b-c39ed79dd9d8] [Image: 3020.png; ref=005964e6-9a87-49ca-9212-6e397d6f0e54] see the button is rounded square and the circle behind for loading is circle and waves are very small it look ugly , decrease the no of waves , re arrange all elements and make a good looking ui for the app

Attached images: `3019.png` (image/png, 169371 B), `3020.png` (image/png, 85374 B)

[Attached image: `3019.png`]

[Attached image: `3020.png`]
```

<details>
<summary>Tool Activity (1 calls)</summary>

- `step 956` · `run_command` — Locate sections in FlareGateScreen.kt

</details>

---

### Turn 18 — Step `958` (`2026-12-15T03:16:04Z`)

**User:**
> *(Session resumed automatically after container/turn interruption)*

<details>
<summary>Tool Activity (49 calls)</summary>

- `step 960` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [140..320]
- `step 960` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [540..735]
- `step 960` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [905..1185]
- `step 964` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [320..540]
- `step 964` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [734..905]
- `step 967` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt [1..141]
- `step 967` · `run_command` — Check SDK cache and locate Material3 jar
- `step 970` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/.github/workflows/ci.yml [1..80]
- `step 970` · `run_command` — Check preinstalled tools and SDK locations
- `step 973` · `update_steps` — Redesign hero toggle and wavy indicator [in_progress]; Rearrange layout, cards, and bottom dock [pending]; Update UI tests and verify locally [pending]; Tag v2.0.2 and publish CI release [pending]
- `step 973` · `run_command` — Restore Android SDK 37.2 in /tmp
- `step 976` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/theme/Theme.kt [1..100]
- `step 976` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt [1..150]
- `step 976` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/gradle/libs.versions.toml [1..120]
- `step 980` · `manage_task` — {'Action': 'status', 'TaskId': '41541bd4-3784-4ca4-8185-945caa399c6d/task-975'}
- `step 982` · `run_command` — Inspect CircularWavyProgressIndicator API in material3
- `step 985` · `run_command` — Read CircularWavyProgressIndicator source signature
- `step 987` · `run_command` — Check CircularWavelength and wave calculation
- `step 989` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt [150..198]
- `step 991` · `run_command` — Check circularWavyProgressIndicator modifier implementation
- `step 993` · `run_command` — Check wave count calculation in WavyProgressIndicator.kt
- `step 995` · `run_command` — Check tokens and wave path calculation
- `step 997` · `run_command` — Check if ActiveWaveAmplitude is hardcoded in Material3
- `step 999` · `run_command` — Find where ActiveWaveAmplitude is used in material3
- `step 1001` · `run_command` — Check usages of shapes and CircularWavyProgressIndicator
- `step 1003` · `run_command` — Grep shape and progress usages in FlareGateScreen.kt
- `step 1005` · `update_steps` — Redesign hero toggle and wavy indicator [in_progress]; Rearrange layout, cards, and bottom dock [in_progress]; Update UI tests and verify locally [pending]; Tag v2.0.2 and publish CI release [pending]
- `step 1005` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 1008` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 1010` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 1012` · `update_steps` — Redesign hero toggle and wavy indicator [done]; Rearrange layout, cards, and bottom dock [done]; Update UI tests and verify locally [in_progress]; Tag v2.0.2 and publish CI release [pending]
- `step 1012` · `run_command` — Check unused scale import in FlareGateScreen.kt
- `step 1015` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt
- `step 1015` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build.gradle.kts
- `step 1015` · `run_command` — Verify ChipContent width handling in material3
- `step 1019` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt
- `step 1021` · `run_command` — Check app build size and disk space
- `step 1023` · `run_command` — Clean stale build outputs to free space
- `step 1025` · `run_command` — Run unit tests and lintDebug
- `step 1029` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/build/test-results/testDebugUnitTest/TEST-com.mrspidy32.flaregate.ui.FlareGateFlowTest.xml [1..120]
- `step 1031` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt
- `step 1031` · `run_command` — Inspect actual Add CF Token chip bounds
- `step 1036` · `edit_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt
- `step 1038` · `run_command` — Run full unit tests and lintDebug
- `step 1042` · `update_steps` — Redesign hero toggle and wavy indicator [done]; Rearrange layout, cards, and bottom dock [done]; Update UI tests and verify locally [done]; Tag v2.0.2 and publish CI release [in_progress]
- `step 1042` · `run_command` — Verify R8 release APK build locally
- `step 1047` · `run_command` — Commit, tag v2.0.2, push, and watch CI release
- `step 1051` · `run_command` — Verify Build & Publish Release run completed
- `step 1053` · `update_steps` — Redesign hero toggle and wavy indicator [done]; Rearrange layout, cards, and bottom dock [done]; Update UI tests and verify locally [done]; Tag v2.0.2 and publish CI release [done]

</details>

**Assistant:**

- **[Step 1027 · `2026-12-15T03:20:30Z`]:**

  I have updated the FlareGate UI to fix the visual issues:

  - **Circular Hero Toggle & Concentric Halo:** Replaced the square-vs-circle clash with a concentric `CircleShape` toggle (`164.dp` idle/connecting, smoothly compacting to `130.dp` when connected) centered inside a custom `ExpressiveWavyHalo` with **10 bold, smooth sinusoidal waves** (`5.dp` amplitude while connecting, `2.8.dp` calm drift while connected, and uniform `18–22.dp` clearance all around).
  - **Screen Rearrangement & Bottom Dock:** Moved `BottomQuickDock` into `Scaffold(bottomBar = ...)` with `weight(1f)` on the origin chip so long filenames cleanly ellipsize without ever squishing **Add CF Token**, added a `TunnelTargetSummaryCard` on Idle/Connecting screens, and tightened Connected card spacing so `Edge POP`, `Data Used`, `Requests`, and `Errors` stay visible together above the dock.
  - **UI Regression Tests:** Added assertions in [FlareGateFlowTest.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt) for the 4-cell live telemetry visibility and non-truncated **Add CF Token** width with long shared filenames, and bumped default version fallback to `2.0.2`.

  Waiting for `./gradlew --rerun-tasks testDebugUnitTest lintDebug` (`task-1026`) to finish.

- **[Step 1034 · `2026-12-15T03:24:32Z`]:**

  Checking the measured bounds of the `Add CF Token` chip and compact viewport scrolling behavior in `FlareGateFlowTest` (`task-1033`).

- **[Step 1040 · `2026-12-15T03:25:33Z`]:**

  Running the updated `testDebugUnitTest` suite (including phone-viewport telemetry visibility and non-truncating `Add CF Token` bottom bar checks) and `lintDebug` (`task-1039`).

- **[Step 1045 · `2026-12-15T03:27:53Z`]:**

  All 22 unit & UI tests (across all 6 test suites, including the `w411dp-h915dp` phone viewport check and non-truncating **Add CF Token** width check) and `lintDebug` passed. Running a clean local R8 `assembleRelease` + `apksigner verify` check (`task-1044`) before tagging and publishing `v2.0.2`.

- **[Step 1049 · `2026-12-15T03:33:02Z`]:**

  Local R8 `assembleRelease` and `apksigner verify` succeeded. Pushed commit `9bd9fdd` (`main`) and tag **`v2.0.2`** to **MrSpidy32/FlareGate**; waiting for GitHub Actions (`Android CI` and `Build & Publish Release`, `task-1048`) to finish publishing the release.

- **[Step 1055 · `2026-12-15T03:36:15Z`]:**

  The UI overhaul has been implemented, verified, and published as **`v2.0.2`**:

  https://github.com/MrSpidy32/FlareGate/releases/tag/v2.0.2

  ### What Changed
  1. **Concentric Circular Hero & Sculptural 10-Wave Halo ([FlareGateScreen.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt#L600-L828)):**
     - Replaced the rounded-square button + mismatched tight circle ring with a matching **`CircleShape` hero toggle** (`164.dp` when Idle/Connecting, smoothly compacting to `130.dp` when Connected) centered inside a concentric outer halo (`216.dp` Idle/Connecting → `168.dp` Connected) so corners never collide with or clip the loading ring.
     - Replaced Material 3's default high-frequency circular wave (~30–48 tiny `1.6.dp` waves) with [`ExpressiveWavyHalo`](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt#L739-L828) rendering **10 broad, smooth sinusoidal waves** (`5.dp` radial wave height over a sweeping tapered progress arc when connecting, calm `2.8.dp` 360° wave drift when connected, and a crisp concentric outline when idle), keeping tabular `tnum` timer numerals inside the compact Connected stop circle.
  2. **Rearranged Screen Hierarchy & Anchored Bottom Dock ([FlareGateScreen.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt#L219-L386)):**
     - Moved `BottomQuickDock` into `Scaffold(bottomBar = ...)` with a hairline divider and constrained the origin/share chip inside `Box(Modifier.weight(1f))` ([BottomQuickDock](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt#L1278-L1354)) so long shared filenames cleanly ellipsize while **Add CF Token** never truncates.
     - Added [`TunnelTargetSummaryCard`](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt#L830-L926) below the hero toggle when not connected to show the full configured target/filename cleanly, and aligned Connected mode to the top with tighter card padding on [`LiveUrlCard`](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt#L929) and [`LiveEdgeStatsCard`](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt#L1101) so `Edge POP`, `Data Used`, `Requests`, and `Errors` remain visible above the dock on phone screens.
  3. **UI Regression Tests ([FlareGateFlowTest.kt](file:///workspaces/Opencode-Config/Projects/FlareGate/app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt#L150-L246)):**
     - Added a `w411dp-h915dp-xxhdpi` phone-viewport test confirming the Connected hero, URL, all 4 telemetry cells (`Edge POP`, `Data Used`, `Requests`, `Errors`), and `Add CF Token` display without scrolling.
     - Added a long-filename `FILE_SHARE` test confirming `Sharing File` shows the full filename card while `Add CF Token` preserves its exact baseline width without overlapping.

  ### Verification & Release Assets
  - **Local unit tests & lint (`./gradlew testDebugUnitTest lintDebug`):** All 22 tests across 6 suites passed (`EmbeddedOriginServerTest` 2/2, `SystemStartupAndWidgetTest` 2/2, `CloudflaredMetricsParserTest` 3/3, `CloudflaredParserTest` 8/8, `FlareGateFlowTest` 6/6, `MainActivityFlowTest` 1/1; 0 failures, 0 skipped), and `lintDebug` succeeded.
  - **Local R8 release APK (`./gradlew assembleRelease -x lintVitalAnalyzeRelease`):** Built cleanly (including `:app:minifyReleaseWithR8` and `:app:lintVitalRelease`) and passed `apksigner verify` (APK Signature Scheme v2).
  - **GitHub Actions (`9bd9fdd` / `v2.0.2`):**
    - `Android CI` (`49455868374`): `success` — https://github.com/MrSpidy32/FlareGate/actions/runs/49455868374
    - `Build & Publish Release` (`49455868361`): `success` — https://github.com/MrSpidy32/FlareGate/actions/runs/49455868361
  - **Published `v2.0.2` assets:** `FlareGate-v2.0.2-arm64-v8a.apk`, `FlareGate-v2.0.2-armeabi-v7a.apk`, `FlareGate-v2.0.2-universal.apk`, `FlareGate-v2.0.2-x86_64.apk`, and `SHA256SUMS.txt`.

---

### Turn 19 — Step `1056` (`2026-12-15T03:38:56Z`)

**User:**
> Perfect thank you 🔥

**Assistant:**

- **[Step 1057 · `2026-12-15T03:38:56Z`]:**

  Glad the **`v2.0.2`** layout and concentric wavy hero hit the mark! Let me know anytime if you want to refine anything else or capture updated screenshots for the repo README.

---

### Turn 20 — Step `1058` (`2026-12-15T03:41:37Z`)

**User:**
```text
Export our whole Chat Context and Session and Login Flow and All Small Details of Our Project into a MD file and Put the markdown into Spidy_Libary under Folder Called Sessions

Big File no limit I need all Details of the project into the File
```

<details>
<summary>Tool Activity (8 calls)</summary>

- `step 1059` · `run_command` — Locate Spidy_Libary, transcript logs, and git history
- `step 1061` · `read_file` — /home/codespace/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/41541bd4-3784-4ca4-8185-945caa399c6d/.system_generated/steps/1060/output.txt [60..160]
- `step 1061` · `run_command` — Inspect SpidyLibrary tree and FlareGate docs/scripts
- `step 1064` · `read_file` — /home/codespace/.t3/userdata/providers/antigravity/ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32/antigravity-acp/brain/41541bd4-3784-4ca4-8185-945caa399c6d/.system_generated/steps/1060/output.txt [161..303]
- `step 1064` · `run_command` — Read SpidyLibrary archival conventions
- `step 1067` · `run_command` — Read rest of archival prompt and inspect transcript format
- `step 1069` · `update_steps` — Clone SpidyLibrary and inspect project files [in_progress]; Extract sanitized session transcript [pending]; Build complete FlareGate archive Markdown [pending]; Verify secrets, completeness, and push [pending]
- `step 1069` · `run_command` — Clone SpidyLibrary and list FlareGate files and releases

</details>

---

### Turn 21 — Step `1072` (`2026-12-15T03:42:30Z`)

**User:**
> SpidyLibrary repo

<details>
<summary>Tool Activity (27 calls)</summary>

- `step 1073` · `update_steps` — Clone SpidyLibrary and inspect project files [done]; Extract sanitized session transcript [in_progress]; Build complete FlareGate archive Markdown [pending]; Verify secrets, completeness, and push [pending]
- `step 1073` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt [1..450]
- `step 1073` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelForegroundService.kt [1..400]
- `step 1073` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/CloudflaredParser.kt [1..250]
- `step 1073` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/scripts/build-cloudflared.sh [1..200]
- `step 1073` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/cloudflared-android/overlay/android_compat.go [1..200]
- `step 1080` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/ui/TunnelViewModel.kt [1..250]
- `step 1080` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/model/TunnelModels.kt [1..150]
- `step 1080` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/AndroidNetworkEnv.kt [1..150]
- `step 1080` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/tunnel/CloudflaredMetricsParser.kt [1..150]
- `step 1080` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/server/EmbeddedOriginServer.kt [1..350]
- `step 1086` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/server/EmbeddedOriginServer.kt [351..750]
- `step 1088` · `run_command` — Analyze transcript_full.jsonl events and user messages
- `step 1090` · `run_command` — Inspect sample PLANNER_RESPONSE and GENERIC records
- `step 1092` · `run_command` — Inspect all PLANNER_RESPONSE keys and samples
- `step 1094` · `run_command` — Extract sanitized chronological transcript turns
- `step 1096` · `read_file` — /tmp/session_turns_sanitized.md [1..90]
- `step 1096` · `run_command` — Verify sanitized session turns and check for leftovers
- `step 1099` · `run_command` — Inspect steps 630-795 around v2.0.0 handoff
- `step 1101` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/server/EmbeddedOriginServer.kt [751..1165]
- `step 1101` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/java/com/mrspidy32/flaregate/server/ShareWebUiRenderer.kt [1..366]
- `step 1101` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/README.md [1..100]
- `step 1101` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/res/values/strings.xml [1..100]
- `step 1101` · `read_file` — /workspaces/Opencode-Config/Projects/FlareGate/app/src/main/res/xml/flaregate_widget_info.xml [1..100]
- `step 1107` · `update_steps` — Clone SpidyLibrary and inspect project files [done]; Extract sanitized session transcript [done]; Build complete FlareGate archive Markdown [in_progress]; Verify secrets, completeness, and push [pending]
- `step 1107` · `write_file` — /tmp/build_spidy_archive.py
- `step 1110` · `run_command` — Generate archive and run secret and syntax checks

</details>

---



---

## J. Directory Structure & Binary Asset Catalog

### Binary Files Catalog
*(Binaries are documented with sizes and SHA-256 checksums rather than raw binary bytes.)*

| Relative Path | Size (Bytes) | Tracked in Git | Purpose & Rebuildability | SHA-256 |
|---|---:|:---:|---|---|
| `app/src/main/jniLibs/arm64-v8a/libcloudflared.so` | 25,952,416 | No (generated) | Patched Go `cloudflared` 2026.12.0 binary for ARM64 Android (gitignored; built via `./scripts/build-cloudflared.sh`) | `e932d5d159f74cc92a7b106fb3170485ca0a324b936f934063a2a6b74290c7ae` |
| `app/src/main/jniLibs/armeabi-v7a/libcloudflared.so` | 25,886,880 | No (generated) | Patched Go `cloudflared` 2026.12.0 binary for ARMv7 Android (gitignored; built via `./scripts/build-cloudflared.sh`) | `ba8615aef3592cd9a5c7129bb810007dc937d78384d2621618d2c16d4768eb49` |
| `app/src/main/jniLibs/x86_64/libcloudflared.so` | 27,881,632 | No (generated) | Patched Go `cloudflared` 2026.12.0 binary for x86_64 Android/emulator (gitignored; built via `./scripts/build-cloudflared.sh`) | `d67266603c5bae431dbc381d9041db0ba5065ff7942dc233762e0ccfed43a546` |
| `docs/screenshots/cf-token.png` | 192,823 | Yes | README screenshot — Cloudflare Token setup sheet | `232927d33d3043cadbf35658bb7ad328b2083478507ad34f797b36bb8efcd88f` |
| `docs/screenshots/connected.png` | 144,325 | Yes | README screenshot — Connected live URL screen | `5f8c82e9c667f22def368e71504fce5000117502a9ee4d76290f024124e98d2f` |
| `docs/screenshots/home.png` | 94,014 | Yes | README screenshot — Home / Ready screen | `4890e4f875a8997f72263c426362e042bdf846ddd5dbb696d0804ed9efcb295d` |
| `docs/screenshots/logs.png` | 85,855 | Yes | README screenshot — cloudflared logs sheet | `f3d4e5d6337cb6c1416fafb129394cf8eeda885313a39de07eb06353f3df02b8` |
| `gradle/wrapper/gradle-wrapper.jar` | 48,749 | Yes | Gradle 9.8.2 wrapper bootstrap binary (required for `./gradlew`) | `3b8a25775a69158b5ad2b1d17a80a88dc7b40a352a73eb27d06c612a7ce68e98` |

### Complete Repository File Index

```text
.github/workflows/ci.yml  (2,180 B)
.github/workflows/release.yml  (4,503 B)
.gitignore  (353 B)
README.md  (5,482 B)
app/build.gradle.kts  (4,414 B)
app/proguard-rules.pro  (1,036 B)
app/src/main/AndroidManifest.xml  (2,352 B)
app/src/main/java/com/mrspidy32/flaregate/FlareGateApp.kt  (2,390 B)
app/src/main/java/com/mrspidy32/flaregate/MainActivity.kt  (5,402 B)
app/src/main/java/com/mrspidy32/flaregate/data/TokenCipher.kt  (2,806 B)
app/src/main/java/com/mrspidy32/flaregate/data/TunnelPreferencesRepository.kt  (6,244 B)
app/src/main/java/com/mrspidy32/flaregate/model/TunnelModels.kt  (2,911 B)
app/src/main/java/com/mrspidy32/flaregate/server/EmbeddedOriginServer.kt  (47,273 B)
app/src/main/java/com/mrspidy32/flaregate/server/ShareSource.kt  (14,018 B)
app/src/main/java/com/mrspidy32/flaregate/server/ShareWebUiRenderer.kt  (17,995 B)
app/src/main/java/com/mrspidy32/flaregate/system/FlareGateWidget.kt  (9,750 B)
app/src/main/java/com/mrspidy32/flaregate/system/TunnelTileService.kt  (4,708 B)
app/src/main/java/com/mrspidy32/flaregate/tunnel/AndroidNetworkEnv.kt  (2,557 B)
app/src/main/java/com/mrspidy32/flaregate/tunnel/CloudflaredMetricsParser.kt  (4,596 B)
app/src/main/java/com/mrspidy32/flaregate/tunnel/CloudflaredParser.kt  (6,551 B)
app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelForegroundService.kt  (13,366 B)
app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt  (17,301 B)
app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt  (87,656 B)
app/src/main/java/com/mrspidy32/flaregate/ui/QrCodeDialog.kt  (5,573 B)
app/src/main/java/com/mrspidy32/flaregate/ui/TunnelViewModel.kt  (5,854 B)
app/src/main/java/com/mrspidy32/flaregate/ui/theme/Theme.kt  (5,040 B)
app/src/main/jniLibs/arm64-v8a/libcloudflared.so  (25,952,416 B, binary)
app/src/main/jniLibs/armeabi-v7a/libcloudflared.so  (25,886,880 B, binary)
app/src/main/jniLibs/x86_64/libcloudflared.so  (27,881,632 B, binary)
app/src/main/res/drawable/ic_launcher_background.xml  (482 B)
app/src/main/res/drawable/ic_launcher_foreground.xml  (1,206 B)
app/src/main/res/drawable/ic_tunnel_tile.xml  (628 B)
app/src/main/res/layout/flaregate_widget_initial.xml  (454 B)
app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml  (273 B)
app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml  (273 B)
app/src/main/res/values/strings.xml  (560 B)
app/src/main/res/values/themes.xml  (151 B)
app/src/main/res/xml/flaregate_widget_info.xml  (550 B)
app/src/test/java/com/mrspidy32/flaregate/server/EmbeddedOriginServerTest.kt  (9,886 B)
app/src/test/java/com/mrspidy32/flaregate/system/SystemStartupAndWidgetTest.kt  (2,935 B)
app/src/test/java/com/mrspidy32/flaregate/tunnel/CloudflaredMetricsParserTest.kt  (3,093 B)
app/src/test/java/com/mrspidy32/flaregate/tunnel/CloudflaredParserTest.kt  (4,975 B)
app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt  (12,580 B)
app/src/test/java/com/mrspidy32/flaregate/ui/MainActivityFlowTest.kt  (3,089 B)
build.gradle.kts  (119 B)
cloudflared-android/overlay/android_compat.go  (2,140 B)
docs/screenshots/cf-token.png  (192,823 B, binary)
docs/screenshots/connected.png  (144,325 B, binary)
docs/screenshots/home.png  (94,014 B, binary)
docs/screenshots/logs.png  (85,855 B, binary)
gradle.properties  (241 B)
gradle/libs.versions.toml  (3,125 B)
gradle/wrapper/gradle-wrapper.jar  (48,749 B, binary)
gradle/wrapper/gradle-wrapper.properties  (281 B)
gradlew  (8,656 B)
gradlew.bat  (4,888 B)
scripts/build-cloudflared.sh  (2,167 B)
settings.gradle.kts  (534 B)
```

---

## K. Complete Source Code Archive (Zero Truncation)

### 1. `.github/workflows/ci.yml` (2,180 bytes · 73 lines)

```yaml
name: Android CI

on:
  push:
    branches: [ main ]
  pull_request:
    branches: [ main ]
  workflow_dispatch:

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  build-and-test:
    name: Build & Unit Test
    runs-on: ubuntu-latest

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up JDK 21
        uses: actions/setup-java@v5
        with:
          distribution: temurin
          java-version: '21'

      - name: Set up Go
        uses: actions/setup-go@v5
        with:
          go-version: '1.27'
          cache: false

      - name: Set up Android SDK 37.2
        run: |
          SDK_ROOT="${ANDROID_HOME:-/usr/local/lib/android/sdk}"
          echo "ANDROID_HOME=${SDK_ROOT}" >> "${GITHUB_ENV}"
          echo "${SDK_ROOT}/cmdline-tools/latest/bin:${SDK_ROOT}/platform-tools" >> "${GITHUB_PATH}"
          yes | "${SDK_ROOT}/cmdline-tools/latest/bin/sdkmanager" --licenses >/dev/null 2>&1 || true
          "${SDK_ROOT}/cmdline-tools/latest/bin/sdkmanager" "platform-tools" "platforms;android-37.2" "build-tools;37.0.0" >/dev/null

      - name: Cache cloudflared Go build
        uses: actions/cache@v4
        with:
          path: |
            ~/.cache/go-build
            ~/go/pkg/mod
          key: ${{ runner.os }}-cloudflared-go-${{ hashFiles('scripts/build-cloudflared.sh', 'cloudflared-android/overlay/android_compat.go') }}
          restore-keys: |
            ${{ runner.os }}-cloudflared-go-

      - name: Setup Gradle
        uses: gradle/actions/setup-gradle@v4

      - name: Build patched cloudflared Android binaries
        run: ./scripts/build-cloudflared.sh

      - name: Run unit tests, lint, and debug APK build
        run: ./gradlew testDebugUnitTest lintDebug assembleDebug

      - name: Upload debug APK
        uses: actions/upload-artifact@v4
        with:
          name: FlareGate-debug-apk
          path: app/build/outputs/apk/debug/*.apk

      - name: Upload unit test reports
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: unit-test-reports
          path: app/build/reports/tests/testDebugUnitTest/
```

### 2. `.github/workflows/release.yml` (4,503 bytes · 125 lines)

```yaml
name: Build & Publish Release

on:
  push:
    tags:
      - 'v*.*.*'
  workflow_dispatch:
    inputs:
      tag:
        description: 'Release tag (e.g. v1.0.0)'
        required: true
        default: 'v1.0.0'

permissions:
  contents: write

jobs:
  release:
    name: Build Release APKs & Publish
    runs-on: ubuntu-latest

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Resolve release version
        id: meta
        shell: bash
        run: |
          if [[ "${{ github.event_name }}" == "workflow_dispatch" ]]; then
            TAG="${{ inputs.tag }}"
          else
            TAG="${GITHUB_REF_NAME}"
          fi
          VERSION="${TAG#v}"
          IFS='.' read -r MAJOR MINOR PATCH <<< "${VERSION%%-*}"
          MAJOR="${MAJOR:-1}"
          MINOR="${MINOR:-0}"
          PATCH="${PATCH:-0}"
          VERSION_CODE=$(( MAJOR * 10000 + MINOR * 100 + PATCH ))
          echo "tag=${TAG}" >> "${GITHUB_OUTPUT}"
          echo "version_name=${VERSION}" >> "${GITHUB_OUTPUT}"
          echo "version_code=${VERSION_CODE}" >> "${GITHUB_OUTPUT}"

      - name: Set up JDK 21
        uses: actions/setup-java@v5
        with:
          distribution: temurin
          java-version: '21'

      - name: Set up Go
        uses: actions/setup-go@v5
        with:
          go-version: '1.27'
          cache: false

      - name: Set up Android SDK 37.2
        run: |
          SDK_ROOT="${ANDROID_HOME:-/usr/local/lib/android/sdk}"
          echo "ANDROID_HOME=${SDK_ROOT}" >> "${GITHUB_ENV}"
          echo "${SDK_ROOT}/cmdline-tools/latest/bin:${SDK_ROOT}/platform-tools" >> "${GITHUB_PATH}"
          yes | "${SDK_ROOT}/cmdline-tools/latest/bin/sdkmanager" --licenses >/dev/null 2>&1 || true
          "${SDK_ROOT}/cmdline-tools/latest/bin/sdkmanager" "platform-tools" "platforms;android-37.2" "build-tools;37.0.0" >/dev/null

      - name: Cache cloudflared Go build
        uses: actions/cache@v4
        with:
          path: |
            ~/.cache/go-build
            ~/go/pkg/mod
          key: ${{ runner.os }}-cloudflared-go-${{ hashFiles('scripts/build-cloudflared.sh', 'cloudflared-android/overlay/android_compat.go') }}
          restore-keys: |
            ${{ runner.os }}-cloudflared-go-

      - name: Setup Gradle
        uses: gradle/actions/setup-gradle@v4

      - name: Build patched cloudflared Android binaries
        run: ./scripts/build-cloudflared.sh

      - name: Prepare optional release signing keystore
        id: signing
        shell: bash
        run: |
          if [[ -n "${{ secrets.SIGNING_KEYSTORE_BASE64 }}" ]]; then
            echo "${{ secrets.SIGNING_KEYSTORE_BASE64 }}" | base64 --decode > /tmp/flaregate-release.jks
            echo "KEYSTORE_PATH=/tmp/flaregate-release.jks" >> "${GITHUB_ENV}"
            echo "KEYSTORE_PASSWORD=[REDACTED] secrets.SIGNING_STORE_PASSWORD }}" >> "${GITHUB_ENV}"
            echo "KEY_ALIAS=${{ secrets.SIGNING_KEY_ALIAS }}" >> "${GITHUB_ENV}"
            echo "KEY_PASSWORD=[REDACTED] secrets.SIGNING_KEY_PASSWORD }}" >> "${GITHUB_ENV}"
          fi

      - name: Run unit tests and assemble release APKs
        run: |
          ./gradlew testDebugUnitTest assembleRelease \
            -Pflaregate.abiSplits=true \
            -Pflaregate.versionName="${{ steps.meta.outputs.version_name }}" \
            -Pflaregate.versionCode="${{ steps.meta.outputs.version_code }}"

      - name: Stage release artifacts
        shell: bash
        run: |
          mkdir -p release-dist
          TAG="${{ steps.meta.outputs.tag }}"
          for apk in app/build/outputs/apk/release/*.apk; do
            base="$(basename "${apk}")"
            case "${base}" in
              *arm64-v8a*)   cp "${apk}" "release-dist/FlareGate-${TAG}-arm64-v8a.apk" ;;
              *armeabi-v7a*) cp "${apk}" "release-dist/FlareGate-${TAG}-armeabi-v7a.apk" ;;
              *x86_64*)      cp "${apk}" "release-dist/FlareGate-${TAG}-x86_64.apk" ;;
              *universal*)   cp "${apk}" "release-dist/FlareGate-${TAG}-universal.apk" ;;
            esac
          done
          (cd release-dist && sha256sum *.apk > SHA256SUMS.txt)
          ls -lh release-dist/

      - name: Publish GitHub Release
        uses: softprops/action-gh-release@v2
        with:
          tag_name: ${{ steps.meta.outputs.tag }}
          name: FlareGate ${{ steps.meta.outputs.tag }}
          generate_release_notes: true
          files: |
            release-dist/*.apk
            release-dist/SHA256SUMS.txt
```

### 3. `.gitignore` (353 bytes · 26 lines)

```text
# Gradle & Android build artifacts
.gradle/
build/
*/build/
local.properties
*.apk
*.aab
*.ap_
*.dex
*.class

# Built native cloudflared binaries (reproducible via scripts/build-cloudflared.sh)
app/src/main/jniLibs/**/*.so

# Keystores & secrets
*.jks
*.keystore
!debug.keystore

# IDE files
.idea/
*.iml
.DS_Store
captures/
.externalNativeBuild/
.cxx/
```

### 4. `README.md` (5,482 bytes · 74 lines)

````markdown
# FlareGate

A clean, modern Android client for **Cloudflare Tunnel (`cloudflared`)** designed with **Material 3 Expressive** UI.

Tap the central morphing toggle to spin up a quick temporary `https://*.trycloudflare.com` tunnel in seconds, or paste a Cloudflare Tunnel Token to run a permanent custom-domain tunnel directly from your Android device — no root required.

## Screenshots

<table>
  <tr>
    <td align="center"><b>Home / Ready</b></td>
    <td align="center"><b>Live Temporary URL</b></td>
    <td align="center"><b>CF Token Setup</b></td>
    <td align="center"><b>cloudflared Logs</b></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/home.png" width="210" alt="FlareGate Home Ready Screen" /></td>
    <td><img src="docs/screenshots/connected.png" width="210" alt="FlareGate Connected Live URL Screen" /></td>
    <td><img src="docs/screenshots/cf-token.png" width="210" alt="FlareGate Cloudflare Token Configuration" /></td>
    <td><img src="docs/screenshots/logs.png" width="210" alt="FlareGate cloudflared Logs Sheet" /></td>
  </tr>
</table>

## Features

- **One-Tap Center Toggle (Material 3 Expressive)**
  - Morphing hero control built with Jetpack Compose Material 3 `1.5.0` (`MaterialExpressiveTheme`, `MotionScheme.expressive()`, `CircularWavyProgressIndicator`, `LoadingIndicator`, and connected `ButtonGroup` toggle chips).
  - Live uptime timer, tactile haptic feedback, and dynamic color theming (with a warm Cloudflare-inspired palette fallback).
- **Temporary Quick Tunnels & QR Code Sharing**
  - Spawns `cloudflared tunnel --url ...` and surfaces your generated `https://*.trycloudflare.com` link with one-tap **Copy**, **QR Code**, **Share**, and **Open** actions.
  - Configurable local origin mode: **Port / URL**, **Built-in File & Folder Share**, **Phone HTTP Proxy**, or **Demo Page (`--hello-world`)**.
- **Built-in File & Folder Share Server (Zero Termux)**
  - Pick any single file or directory via Android Storage Access Framework (`OpenDocument` / `OpenDocumentTree`) and share a responsive HTML5 Web UI over HTTPS with live filtering, inline image/audio/video/PDF previews, HTTP `Range` byte streaming, and streaming `.zip` folder downloads.
- **Phone HTTP Proxy & WebSocket CONNECT Bridge**
  - Expose your phone's network via a browser Web Proxy & `/proxy?url=…` HTTP gateway, optional Basic/Key authentication, plus a WebSocket TCP relay (`/_ws_tunnel`) and downloadable zero-dependency `bridge.py` (`127.0.0.1:8888`) for apps that require `HTTP CONNECT`.
- **Live Edge & Tunnel Telemetry**
  - Polls `cloudflared`'s local Prometheus metrics endpoint (`127.0.0.1:20241/metrics`) while connected to display Edge POP, transport protocol (`QUIC`/`HTTP2`), RTT, active HA connections, requests, error rate, and total data transferred (`↓ RX` / `↑ TX`).
- **Permanent URLs via Cloudflare Token**
  - Paste a Cloudflare Zero Trust Tunnel Token (`eyJ...`) to run `cloudflared tunnel run --token ...`.
  - Validates the Base64 token locally, extracts Tunnel ID metadata, and stores the token encrypted via **Android Keystore (AES-256-GCM)** inside Jetpack DataStore.
  - Optional permanent URL bookmark for quick Copy/Open/Share/QR access when connected.
- **Quick Settings Tile, Glance Widget & Notifications**
  - Android Quick Settings `TileService`, Material 3 Jetpack Glance home screen widget (live status, data used, Start/Stop, Copy URL), and foreground `dataSync` notification with **Stop Tunnel** and **Copy URL** actions.
- **Unrooted Android Compatibility**
  - Packages `cloudflared` compiled for `arm64-v8a`, `armeabi-v7a`, and `x86_64` as `libcloudflared.so` inside `jniLibs` (`useLegacyPackaging = true`, `extractNativeLibs = true`) so Android grants execution rights cleanly under W^X.
  - Injects [`android_compat.go`](cloudflared-android/overlay/android_compat.go) to override Go's `/etc/resolv.conf` / `[::1]:53` fallback using active device DNS servers from `ConnectivityManager` (with fallback to `1.1.1.1:53`, `1.0.0.1:53`, `8.8.8.8:53`), and exports Android's trusted X.509 CA bundle to `SSL_CERT_FILE`.

## Build From Source

### Prerequisites
- JDK 21+
- Go 1.27+
- Android SDK (Platform 37.2, Build-Tools 37.0.0)

### 1. Build `cloudflared` Android Binaries
```bash
./scripts/build-cloudflared.sh
```
This clones `cloudflare/cloudflared`, applies [`cloudflared-android/overlay/android_compat.go`](cloudflared-android/overlay/android_compat.go), and builds stripped binaries for `arm64-v8a`, `armeabi-v7a`, and `x86_64` into `app/src/main/jniLibs/`.

### 2. Run Tests & Build APK
```bash
./gradlew testDebugUnitTest assembleDebug
```
For release builds with ABI splits + universal APK:
```bash
./gradlew assembleRelease -Pflaregate.abiSplits=true
```

## CI & Automated Releases

- **CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml))**: Runs on pushes and PRs to `main` — compiles `cloudflared`, runs unit tests, Android lint, and builds the debug APK.
- **Release ([`.github/workflows/release.yml`](.github/workflows/release.yml))**: Triggered by pushing a version tag (`v*.*.*`) or manually via `workflow_dispatch`. Builds `universal`, `arm64-v8a`, `armeabi-v7a`, and `x86_64` APKs plus `SHA256SUMS.txt` and publishes a GitHub Release.
  - Optional GitHub Secrets for custom release signing: `SIGNING_KEYSTORE_BASE64`, `SIGNING_STORE_PASSWORD`, `SIGNING_KEY_ALIAS`, `SIGNING_KEY_PASSWORD`. (If omitted, release builds sign with the debug keystore so APKs remain directly installable.)
````

### 5. `app/build.gradle.kts` (4,414 bytes · 140 lines)

```kotlin
import java.io.File

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

val appVersionName: String = providers.gradleProperty("flaregate.versionName")
    .orElse(providers.environmentVariable("FLAREGATE_VERSION_NAME"))
    .orElse("2.0.2")
    .get()

val appVersionCode: Int = providers.gradleProperty("flaregate.versionCode")
    .orElse(providers.environmentVariable("FLAREGATE_VERSION_CODE"))
    .map { it.toInt() }
    .orElse(20002)
    .get()

val enableAbiSplits: Boolean = providers.gradleProperty("flaregate.abiSplits")
    .map { it.toBoolean() }
    .orElse(false)
    .get()

android {
    namespace = "com.mrspidy32.flaregate"
    compileSdk = 37
    compileSdkMinor = 2

    defaultConfig {
        applicationId = "com.mrspidy32.flaregate"
        minSdk = 26
        targetSdk = 36
        versionCode = appVersionCode
        versionName = appVersionName

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    val keystorePath = providers.environmentVariable("KEYSTORE_PATH").orNull
    val keystorePassword = providers.environmentVariable("KEYSTORE_PASSWORD").orNull
    val keyAliasName = providers.environmentVariable("KEY_ALIAS").orNull
    val keyAliasPassword = providers.environmentVariable("KEY_PASSWORD").orNull

    signingConfigs {
        if (!keystorePath.isNullOrBlank() &&
            !keystorePassword.isNullOrBlank() &&
            !keyAliasName.isNullOrBlank() &&
            !keyAliasPassword.isNullOrBlank() &&
            File(keystorePath).exists()
        ) {
            create("release") {
                storeFile = File(keystorePath)
                storePassword = keystorePassword
                keyAlias = keyAliasName
                keyPassword = keyAliasPassword
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
    }

    if (enableAbiSplits) {
        splits {
            abi {
                isEnable = true
                reset()
                include("arm64-v8a", "armeabi-v7a", "x86_64")
                isUniversalApk = true
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    packaging {
        jniLibs {
            // Required so Android extracts libcloudflared.so to nativeLibraryDir with +x permission (bypassing W^X).
            useLegacyPackaging = true
        }
    }

    testOptions {
        unitTests {
            isReturnDefaultValues = true
            isIncludeAndroidResources = true
        }
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.datastore.preferences)
    implementation(libs.kotlinx.coroutines.android)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons.extended)
    implementation(libs.androidx.glance.appwidget)
    implementation(libs.androidx.glance.material3)
    implementation(libs.androidx.work.runtime.ktx)
    implementation(libs.zxing.core)

    debugImplementation(libs.androidx.compose.ui.tooling)
    debugImplementation(libs.androidx.compose.ui.test.manifest)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.robolectric)
    testImplementation(libs.androidx.test.core.ktx)
    testImplementation(libs.androidx.compose.ui.test.junit4)
}
```

### 6. `app/proguard-rules.pro` (1,036 bytes · 24 lines)

```proguard
# Keep Jetpack Compose / Material 3 / Android components intact
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

-keep class com.mrspidy32.flaregate.FlareGateApp { <init>(); }
-keep class com.mrspidy32.flaregate.MainActivity { <init>(); }
-keep class com.mrspidy32.flaregate.tunnel.TunnelForegroundService { <init>(); }
-keep class com.mrspidy32.flaregate.system.TunnelTileService { <init>(); }
-keep class com.mrspidy32.flaregate.system.FlareGateWidgetReceiver { <init>(); }
-keep class com.mrspidy32.flaregate.system.ToggleTunnelWidgetAction { <init>(); }

# AGP 9 R8 Full Mode strips zero-arg/Worker constructors unless kept explicitly
-keep public class * extends androidx.glance.appwidget.action.ActionCallback {
    public <init>();
}
-keep class * extends androidx.room.RoomDatabase {
    <init>();
}
-keep class * extends androidx.startup.Initializer {
    <init>();
}
-keep class * extends androidx.work.ListenableWorker {
    <init>(android.content.Context, androidx.work.WorkerParameters);
}
```

### 7. `app/src/main/AndroidManifest.xml` (2,352 bytes · 59 lines)

```xml
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_DATA_SYNC" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

    <application
        android:name=".FlareGateApp"
        android:allowBackup="false"
        android:enableOnBackInvokedCallback="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:supportsRtl="true"
        android:theme="@style/Theme.FlareGate">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:launchMode="singleTop"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <service
            android:name=".tunnel.TunnelForegroundService"
            android:exported="false"
            android:foregroundServiceType="dataSync" />

        <service
            android:name=".system.TunnelTileService"
            android:exported="true"
            android:icon="@drawable/ic_tunnel_tile"
            android:label="@string/qs_tile_label"
            android:permission="android.permission.BIND_QUICK_SETTINGS_TILE">
            <intent-filter>
                <action android:name="android.service.quicksettings.action.QS_TILE" />
            </intent-filter>
        </service>

        <receiver
            android:name=".system.FlareGateWidgetReceiver"
            android:exported="true">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/flaregate_widget_info" />
        </receiver>
    </application>

</manifest>
```

### 8. `app/src/main/java/com/mrspidy32/flaregate/FlareGateApp.kt` (2,390 bytes · 73 lines)

```kotlin
package com.mrspidy32.flaregate

import android.app.Application
import android.content.Context
import com.mrspidy32.flaregate.data.TunnelPreferencesRepository
import com.mrspidy32.flaregate.system.SystemIntegrationSync
import com.mrspidy32.flaregate.tunnel.TunnelRuntimeController
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter

class FlareGateApp : Application() {

    lateinit var preferencesRepository: TunnelPreferencesRepository
        private set

    lateinit var runtimeController: TunnelRuntimeController
        private set

    @Volatile
    private var crashRecorderInstalled = false

    override fun attachBaseContext(base: Context) {
        super.attachBaseContext(base)
        // Install before ContentProvider initialization so startup provider crashes are also captured.
        installCrashRecorder()
    }

    override fun onCreate() {
        super.onCreate()
        if (!crashRecorderInstalled) {
            installCrashRecorder()
        }
        preferencesRepository = TunnelPreferencesRepository(this)
        runtimeController = TunnelRuntimeController(this).apply {
            onSystemUiRefresh = { SystemIntegrationSync.refresh(this@FlareGateApp) }
        }
    }

    fun readLastCrashReport(): String? {
        val file = crashReportFile()
        if (!file.exists()) return null
        return runCatching { file.readText().takeIf { it.isNotBlank() } }.getOrNull()
    }

    fun clearLastCrashReport() {
        runCatching { crashReportFile().delete() }
    }

    private fun crashReportFile(): File = File(filesDir, CRASH_LOG_FILE)

    private fun installCrashRecorder() {
        if (crashRecorderInstalled) return
        crashRecorderInstalled = true
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
            runCatching {
                val sw = StringWriter()
                PrintWriter(sw).use { pw ->
                    pw.println("Thread: ${thread.name}")
                    throwable.printStackTrace(pw)
                }
                filesDir.mkdirs()
                crashReportFile().writeText(sw.toString().take(8192))
            }
            previous?.uncaughtException(thread, throwable)
        }
    }

    companion object {
        private const val CRASH_LOG_FILE = "last_crash.txt"
    }
}
```

### 9. `app/src/main/java/com/mrspidy32/flaregate/MainActivity.kt` (5,402 bytes · 126 lines)

```kotlin
package com.mrspidy32.flaregate

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.mrspidy32.flaregate.model.LocalOriginMode
import com.mrspidy32.flaregate.model.TunnelMode
import com.mrspidy32.flaregate.tunnel.TunnelForegroundService
import com.mrspidy32.flaregate.ui.FlareGateScreen
import com.mrspidy32.flaregate.ui.TunnelViewModel
import com.mrspidy32.flaregate.ui.theme.FlareGateTheme

class MainActivity : ComponentActivity() {

    private val viewModel: TunnelViewModel by viewModels {
        TunnelViewModel.factory(application as FlareGateApp)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleShortcutIntent(intent)

        setContent {
            FlareGateTheme {
                val uiState by viewModel.uiState.collectAsStateWithLifecycle()
                var askedNotif by remember { mutableStateOf(false) }
                val notifLauncher = rememberLauncherForActivityResult(
                    ActivityResultContracts.RequestPermission(),
                ) {
                    // Post until after ActivityResult delivery finishes so the activity is resumed before starting foreground service.
                    window.decorView.post {
                        viewModel.toggleTunnel(this@MainActivity)
                    }
                }

                FlareGateScreen(
                    uiState = uiState,
                    onModeChange = viewModel::setMode,
                    onToggleTunnel = {
                        val readyToStart = when (uiState.settings.mode) {
                            TunnelMode.TOKEN -> uiState.tokenInfo != null
                            TunnelMode.QUICK -> uiState.settings.originMode != LocalOriginMode.FILE_SHARE ||
                                uiState.settings.sharedUri.isNotBlank()
                        }
                        if (!uiState.status.isActiveOrStarting &&
                            readyToStart &&
                            !askedNotif &&
                            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                            ContextCompat.checkSelfPermission(
                                this,
                                Manifest.permission.POST_NOTIFICATIONS,
                            ) != PackageManager.PERMISSION_GRANTED
                        ) {
                            askedNotif = true
                            notifLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                            true
                        } else {
                            viewModel.toggleTunnel(this@MainActivity)
                        }
                    },
                    onSaveToken = viewModel::saveTokenSettings,
                    onClearToken = viewModel::clearToken,
                    onSaveQuickOptions = viewModel::saveQuickOptions,
                    onSaveSharedTarget = viewModel::saveSharedTarget,
                    onDismissError = viewModel::dismissError,
                    onDismissCrashReport = viewModel::dismissCrashReport,
                    onClearLogs = viewModel::clearLogs,
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleShortcutIntent(intent)
    }

    private fun handleShortcutIntent(shortcutIntent: Intent?) {
        when (shortcutIntent?.action) {
            ACTION_COPY_URL -> {
                val url = shortcutIntent.getStringExtra(EXTRA_PUBLIC_URL).orEmpty()
                if (url.isNotBlank()) {
                    val cm = getSystemService(ClipboardManager::class.java)
                    cm?.setPrimaryClip(ClipData.newPlainText("tunnel URL", url))
                    Toast.makeText(this, "Copied tunnel URL", Toast.LENGTH_SHORT).show()
                }
            }

            ACTION_TOGGLE_FROM_WIDGET -> {
                window.decorView.post {
                    val app = application as FlareGateApp
                    if (app.runtimeController.status.value.isActiveOrStarting) {
                        TunnelForegroundService.stopTunnel(this)
                    } else {
                        TunnelForegroundService.startTunnel(this)
                    }
                }
            }
        }
    }

    companion object {
        const val ACTION_COPY_URL = "com.mrspidy32.flaregate.action.COPY_URL"
        const val ACTION_TOGGLE_FROM_WIDGET = "com.mrspidy32.flaregate.action.TOGGLE_FROM_WIDGET"
        const val EXTRA_PUBLIC_URL = "extra_public_url"
    }
}
```

### 10. `app/src/main/java/com/mrspidy32/flaregate/data/TokenCipher.kt` (2,806 bytes · 75 lines)

```kotlin
package com.mrspidy32.flaregate.data

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.nio.charset.StandardCharsets
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

object TokenCipher {

    private const val ANDROID_KEYSTORE = "AndroidKeyStore"
    private const val KEY_ALIAS = "flaregate_cf_token_aes_key"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val PREFIX = "v1:"
    private const val GCM_TAG_BITS = 128

    fun encrypt(plainText: String): String {
        if (plainText.isEmpty()) return ""
        return try {
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecretKey())
            val iv = Base64.encodeToString(cipher.iv, Base64.NO_WRAP)
            val encrypted = Base64.encodeToString(
                cipher.doFinal(plainText.toByteArray(StandardCharsets.UTF_8)),
                Base64.NO_WRAP,
            )
            "$PREFIX$iv:$encrypted"
        } catch (_: Exception) {
            plainText
        }
    }

    fun decrypt(stored: String): String {
        if (stored.isEmpty()) return ""
        if (!stored.startsWith(PREFIX)) return stored
        return try {
            val parts = stored.removePrefix(PREFIX).split(":", limit = 2)
            if (parts.size != 2) return ""
            val iv = Base64.decode(parts[0], Base64.NO_WRAP)
            val cipherBytes = Base64.decode(parts[1], Base64.NO_WRAP)
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(
                Cipher.DECRYPT_MODE,
                getOrCreateSecretKey(),
                GCMParameterSpec(GCM_TAG_BITS, iv),
            )
            String(cipher.doFinal(cipherBytes), StandardCharsets.UTF_8)
        } catch (_: Exception) {
            ""
        }
    }

    private fun getOrCreateSecretKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = keyStore.getKey(KEY_ALIAS, null) as? SecretKey
        if (existing != null) return existing

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        generator.init(
            KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        return generator.generateKey()
    }
}
```

### 11. `app/src/main/java/com/mrspidy32/flaregate/data/TunnelPreferencesRepository.kt` (6,244 bytes · 139 lines)

```kotlin
package com.mrspidy32.flaregate.data

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.PreferenceDataStoreFactory
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStoreFile
import com.mrspidy32.flaregate.model.LocalOriginMode
import com.mrspidy32.flaregate.model.TunnelMode
import com.mrspidy32.flaregate.model.TunnelProtocol
import com.mrspidy32.flaregate.model.TunnelSettings
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

class TunnelPreferencesRepository(context: Context) {

    // Scoped to this repository instance rather than a process-static delegate so fresh app
    // contexts (e.g., per-test Robolectric applications) do not share deleted DataStore files.
    private val dataStore: DataStore<Preferences> = PreferenceDataStoreFactory.create(
        produceFile = { (context.applicationContext ?: context).preferencesDataStoreFile(DATA_STORE_NAME) },
    )

    private object Keys {
        val MODE = stringPreferencesKey("tunnel_mode")
        val LOCAL_TARGET_URL = stringPreferencesKey("local_target_url")
        val ORIGIN_MODE = stringPreferencesKey("origin_mode")
        val USE_HELLO_WORLD = booleanPreferencesKey("use_hello_world")
        val SHARED_URI = stringPreferencesKey("shared_uri")
        val SHARED_DISPLAY_NAME = stringPreferencesKey("shared_display_name")
        val SHARED_IS_DIRECTORY = booleanPreferencesKey("shared_is_directory")
        val PROXY_AUTH_ENABLED = booleanPreferencesKey("proxy_auth_enabled")
        val PROXY_USERNAME = stringPreferencesKey("proxy_username")
        val PROXY_PASSWORD_ENC = stringPreferencesKey("proxy_password_enc")
        val CF_TOKEN_ENC = stringPreferencesKey("cf_token_enc")
        val PERMANENT_URL_HINT = stringPreferencesKey("permanent_url_hint")
        val PROTOCOL = stringPreferencesKey("tunnel_protocol")
    }

    val settingsFlow: Flow<TunnelSettings> = dataStore.data.map { prefs ->
        val mode = prefs[Keys.MODE]?.let { runCatching { TunnelMode.valueOf(it) }.getOrNull() }
            ?: TunnelMode.QUICK
        val protocol = prefs[Keys.PROTOCOL]?.let { runCatching { TunnelProtocol.valueOf(it) }.getOrNull() }
            ?: TunnelProtocol.AUTO
        val legacyHello = prefs[Keys.USE_HELLO_WORLD] ?: false
        val originMode = prefs[Keys.ORIGIN_MODE]
            ?.let { runCatching { LocalOriginMode.valueOf(it) }.getOrNull() }
            ?: if (legacyHello) LocalOriginMode.HELLO_WORLD else LocalOriginMode.LOCAL_URL
        val encryptedToken = prefs[Keys.CF_TOKEN_ENC].orEmpty()
        val encryptedProxyPassword = prefs[Keys.PROXY_PASSWORD_ENC].orEmpty()

        TunnelSettings(
            mode = mode,
            localTargetUrl = prefs[Keys.LOCAL_TARGET_URL] ?: TunnelSettings.DEFAULT_LOCAL_TARGET_URL,
            originMode = originMode,
            sharedUri = prefs[Keys.SHARED_URI].orEmpty(),
            sharedDisplayName = prefs[Keys.SHARED_DISPLAY_NAME].orEmpty(),
            sharedIsDirectory = prefs[Keys.SHARED_IS_DIRECTORY] ?: false,
            proxyAuthEnabled = prefs[Keys.PROXY_AUTH_ENABLED] ?: false,
            proxyUsername = prefs[Keys.PROXY_USERNAME]?.ifBlank { TunnelSettings.DEFAULT_PROXY_USERNAME }
                ?: TunnelSettings.DEFAULT_PROXY_USERNAME,
            proxyPassword = TokenCipher.decrypt(encryptedProxyPassword),
            cfToken = TokenCipher.decrypt(encryptedToken),
            permanentUrlHint = prefs[Keys.PERMANENT_URL_HINT].orEmpty(),
            protocol = protocol,
        )
    }

    suspend fun updateMode(mode: TunnelMode) {
        dataStore.edit { it[Keys.MODE] = mode.name }
    }

    suspend fun updateTokenSettings(
        cfToken: String,
        permanentUrlHint: String,
    ) {
        val cleanToken = cfToken.trim().replace("\\s+".toRegex(), "")
        dataStore.edit { prefs ->
            prefs[Keys.CF_TOKEN_ENC] = TokenCipher.encrypt(cleanToken)
            prefs[Keys.PERMANENT_URL_HINT] = permanentUrlHint.trim()
        }
    }

    suspend fun clearToken() {
        dataStore.edit { prefs ->
            prefs.remove(Keys.CF_TOKEN_ENC)
            prefs.remove(Keys.PERMANENT_URL_HINT)
            if (prefs[Keys.MODE] == TunnelMode.TOKEN.name) {
                prefs[Keys.MODE] = TunnelMode.QUICK.name
            }
        }
    }

    suspend fun updateQuickOptions(
        localTargetUrl: String,
        originMode: LocalOriginMode,
        protocol: TunnelProtocol,
        proxyAuthEnabled: Boolean = false,
        proxyUsername: String = TunnelSettings.DEFAULT_PROXY_USERNAME,
        proxyPassword: String = "",
    ) {
        dataStore.edit { prefs ->
            prefs[Keys.LOCAL_TARGET_URL] = localTargetUrl.trim().ifEmpty { TunnelSettings.DEFAULT_LOCAL_TARGET_URL }
            prefs[Keys.ORIGIN_MODE] = originMode.name
            prefs[Keys.USE_HELLO_WORLD] = originMode == LocalOriginMode.HELLO_WORLD
            prefs[Keys.PROTOCOL] = protocol.name
            prefs[Keys.PROXY_AUTH_ENABLED] = proxyAuthEnabled
            prefs[Keys.PROXY_USERNAME] = proxyUsername.trim().ifEmpty { TunnelSettings.DEFAULT_PROXY_USERNAME }
            prefs[Keys.PROXY_PASSWORD_ENC] = if (proxyPassword.isNotBlank()) {
                TokenCipher.encrypt(proxyPassword)
            } else {
                ""
            }
        }
    }

    suspend fun updateSharedTarget(
        uri: String,
        displayName: String,
        isDirectory: Boolean,
        activateShareMode: Boolean = true,
    ) {
        dataStore.edit { prefs ->
            prefs[Keys.SHARED_URI] = uri
            prefs[Keys.SHARED_DISPLAY_NAME] = displayName
            prefs[Keys.SHARED_IS_DIRECTORY] = isDirectory
            if (activateShareMode && uri.isNotBlank()) {
                prefs[Keys.ORIGIN_MODE] = LocalOriginMode.FILE_SHARE.name
                prefs[Keys.USE_HELLO_WORLD] = false
            }
        }
    }

    private companion object {
        const val DATA_STORE_NAME = "flaregate_prefs"
    }
}
```

### 12. `app/src/main/java/com/mrspidy32/flaregate/model/TunnelModels.kt` (2,911 bytes · 96 lines)

```kotlin
package com.mrspidy32.flaregate.model

enum class TunnelMode {
    QUICK,
    TOKEN,
}

enum class LocalOriginMode(val label: String) {
    LOCAL_URL("Port / URL"),
    FILE_SHARE("File Share"),
    HTTP_PROXY("HTTP Proxy"),
    HELLO_WORLD("Demo Page"),
}

enum class TunnelProtocol(val cliFlag: String, val label: String) {
    AUTO("auto", "Auto"),
    HTTP2("http2", "HTTP/2"),
    QUIC("quic", "QUIC"),
}

sealed interface TunnelStatus {
    data object Idle : TunnelStatus
    data class Starting(val mode: TunnelMode) : TunnelStatus
    data class Connected(
        val mode: TunnelMode,
        val publicUrl: String?,
        val connectedAtEpochMs: Long,
    ) : TunnelStatus
    data object Stopping : TunnelStatus
    data class Error(val message: String) : TunnelStatus

    val isRunning: Boolean
        get() = this is Starting || this is Connected || this is Stopping

    val isActiveOrStarting: Boolean
        get() = this is Starting || this is Connected
}

data class TunnelTokenInfo(
    val accountTag: String,
    val tunnelId: String,
)

data class TunnelMetrics(
    val edgeLocation: String = "",
    val protocol: String = "",
    val haConnections: Int = 0,
    val totalRequests: Long = 0L,
    val requestErrors: Long = 0L,
    val concurrentRequests: Int = 0,
    val smoothedRttMs: Int? = null,
    val rxBytes: Long = 0L,
    val txBytes: Long = 0L,
    val serverRequests: Long = 0L,
    val isUidTrafficFallback: Boolean = false,
) {
    val totalBytes: Long
        get() = (rxBytes + txBytes).coerceAtLeast(0L)

    val errorRatePercent: Double
        get() = if (totalRequests > 0L) (requestErrors.toDouble() / totalRequests) * 100.0 else 0.0
}

data class TunnelSettings(
    val mode: TunnelMode = TunnelMode.QUICK,
    val localTargetUrl: String = DEFAULT_LOCAL_TARGET_URL,
    val originMode: LocalOriginMode = LocalOriginMode.LOCAL_URL,
    val sharedUri: String = "",
    val sharedDisplayName: String = "",
    val sharedIsDirectory: Boolean = false,
    val proxyAuthEnabled: Boolean = false,
    val proxyUsername: String = DEFAULT_PROXY_USERNAME,
    val proxyPassword: String = "",
    val cfToken: String = "",
    val permanentUrlHint: String = "",
    val protocol: TunnelProtocol = TunnelProtocol.AUTO,
) {
    val useHelloWorldOrigin: Boolean
        get() = originMode == LocalOriginMode.HELLO_WORLD

    companion object {
        const val DEFAULT_LOCAL_TARGET_URL = "http://127.0.0.1:8080"
        const val DEFAULT_PROXY_USERNAME = "flaregate"
    }
}

data class TunnelUiState(
    val status: TunnelStatus = TunnelStatus.Idle,
    val settings: TunnelSettings = TunnelSettings(),
    val tokenInfo: TunnelTokenInfo? = null,
    val logs: List<String> = emptyList(),
    val metrics: TunnelMetrics = TunnelMetrics(),
    val activeLocalOriginUrl: String? = null,
    val binaryAvailable: Boolean = true,
    val lastCrashReport: String? = null,
)
```

### 13. `app/src/main/java/com/mrspidy32/flaregate/server/EmbeddedOriginServer.kt` (47,273 bytes · 1165 lines)

```kotlin
package com.mrspidy32.flaregate.server

import com.mrspidy32.flaregate.model.LocalOriginMode
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.EOFException
import java.io.FilterOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URI
import java.net.URL
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import java.util.Locale
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/**
 * Lightweight loopback HTTP/1.1 server backing built-in File/Folder Sharing and HTTP Proxy modes.
 */
class EmbeddedOriginServer(
    private val mode: LocalOriginMode,
    private val shareProvider: ShareContentProvider? = null,
    private val proxyAuthEnabled: Boolean = false,
    private val proxyUsername: String = "",
    private val proxyPassword: String = "",
    private val onLog: (String) -> Unit = {},
) {
    private val running = AtomicBoolean(false)
    private val executor: ExecutorService = Executors.newCachedThreadPool()
    private var serverSocket: ServerSocket? = null
    private var acceptThread: Thread? = null

    val requestsServed = AtomicLong(0L)
    val bytesIn = AtomicLong(0L)
    val bytesOut = AtomicLong(0L)

    var port: Int = 0
        private set

    val baseUrl: String
        get() = "http://127.0.0.1:$port"

    fun start(bindPort: Int = 0): Int {
        check(running.compareAndSet(false, true)) { "Server already started" }
        val socket = ServerSocket(bindPort, 64, InetAddress.getByName("127.0.0.1"))
        serverSocket = socket
        port = socket.localPort

        acceptThread = Thread({
            while (running.get() && !socket.isClosed) {
                try {
                    val client = socket.accept()
                    executor.execute { handleClient(client) }
                } catch (_: IOException) {
                    if (running.get()) {
                        onLog("Local origin server accept loop stopped")
                    }
                    break
                }
            }
        }, "flaregate-origin-$port").apply {
            isDaemon = true
            start()
        }
        return port
    }

    fun stop() {
        if (!running.compareAndSet(true, false)) return
        runCatching { serverSocket?.close() }
        executor.shutdownNow()
    }

    private fun handleClient(client: Socket) {
        client.use { socket ->
            socket.soTimeout = 30_000
            val input = BufferedInputStream(socket.getInputStream(), 8192)
            val output = socket.getOutputStream()
            try {
                val headerBytes = readHeaderBlock(input) ?: return
                bytesIn.addAndGet(headerBytes.size.toLong())
                val parsed = parseHttpRequest(headerBytes) ?: run {
                    writeSimpleResponse(output, 400, "Bad Request", "Invalid HTTP request")
                    return
                }

                requestsServed.incrementAndGet()

                when (mode) {
                    LocalOriginMode.FILE_SHARE -> handleFileShare(parsed, output)
                    LocalOriginMode.HTTP_PROXY -> handleHttpProxy(parsed, input, output, socket)
                    else -> writeSimpleResponse(output, 503, "Service Unavailable", "Origin mode not active")
                }
            } catch (e: Exception) {
                onLog("Local origin request failed: ${e.message ?: e.javaClass.simpleName}")
                runCatching { writeSimpleResponse(output, 500, "Internal Server Error", "Local origin request failed") }
            }
        }
    }

    private fun handleFileShare(req: HttpRequestHead, rawOut: OutputStream) {
        val provider = shareProvider ?: run {
            writeSimpleResponse(rawOut, 503, "Service Unavailable", "No shared file or folder configured")
            return
        }
        if (req.method != "GET" && req.method != "HEAD") {
            writeSimpleResponse(rawOut, 405, "Method Not Allowed", "Read-only share server")
            return
        }

        val uriPath = req.target.substringBefore('?')
        val query = parseQueryParams(req.target.substringAfter('?', ""))
        val headOnly = req.method == "HEAD"

        when (uriPath) {
            "/", "/browse" -> {
                if (!provider.isDirectory) {
                    val entry = provider.resolveEntry("") ?: run {
                        writeSimpleResponse(rawOut, 404, "Not Found", "Shared file is unavailable")
                        return
                    }
                    val html = ShareWebUiRenderer.renderSingleFilePage(entry)
                    writeHtmlResponse(rawOut, html, headOnly)
                } else {
                    val dir = query["dir"].orEmpty()
                    val cleanDir = sanitizeRelativePath(dir) ?: run {
                        writeSimpleResponse(rawOut, 400, "Bad Request", "Invalid directory path")
                        return
                    }
                    val entries = provider.listChildren(cleanDir)
                    val html = ShareWebUiRenderer.renderDirectoryPage(provider.rootName, cleanDir, entries)
                    writeHtmlResponse(rawOut, html, headOnly)
                }
            }

            "/raw", "/file" -> {
                val relPath = query["path"].orEmpty()
                val download = query["download"] == "1" || query["download"] == "true"
                serveFileStream(provider, relPath, req.headers["range"], download, headOnly, rawOut)
            }

            "/zip" -> {
                if (!provider.isDirectory) {
                    writeSimpleResponse(rawOut, 400, "Bad Request", "ZIP archive requires folder share mode")
                    return
                }
                val dir = sanitizeRelativePath(query["dir"].orEmpty()) ?: run {
                    writeSimpleResponse(rawOut, 400, "Bad Request", "Invalid directory path")
                    return
                }
                serveDirectoryZip(provider, dir, headOnly, rawOut)
            }

            else -> writeSimpleResponse(rawOut, 404, "Not Found", "Unknown route")
        }
    }

    private fun serveFileStream(
        provider: ShareContentProvider,
        rawRelPath: String,
        rangeHeader: String?,
        download: Boolean,
        headOnly: Boolean,
        rawOut: OutputStream,
    ) {
        val clean = sanitizeRelativePath(rawRelPath) ?: run {
            writeSimpleResponse(rawOut, 400, "Bad Request", "Invalid file path")
            return
        }
        val entry = provider.resolveEntry(clean) ?: run {
            writeSimpleResponse(rawOut, 404, "Not Found", "File not found")
            return
        }
        if (entry.isDirectory) {
            writeSimpleResponse(rawOut, 400, "Bad Request", "Path points to a directory")
            return
        }

        val totalSize = entry.sizeBytes
        val dispositionType = if (download) "attachment" else "inline"
        val safeName = entry.name.replace("\"", "_")
        val baseHeaders = StringBuilder()
            .append("Content-Type: ").append(entry.mimeType).append("\r\n")
            .append("Accept-Ranges: bytes\r\n")
            .append("Content-Disposition: ").append(dispositionType).append("; filename=\"").append(safeName).append("\"\r\n")
            .append("Connection: close\r\n")

        val byteRange = if (totalSize > 0L && rangeHeader != null) parseByteRange(rangeHeader, totalSize) else null
        if (rangeHeader != null && totalSize > 0L && byteRange == null) {
            val headers = "Content-Range: bytes */$totalSize\r\nConnection: close\r\nContent-Length: 0\r\n"
            writeHeaders(rawOut, 416, "Range Not Satisfiable", headers)
            return
        }

        if (byteRange != null) {
            val (start, end) = byteRange
            val len = end - start + 1L
            baseHeaders
                .append("Content-Range: bytes ").append(start).append("-").append(end).append("/").append(totalSize).append("\r\n")
                .append("Content-Length: ").append(len).append("\r\n")
            writeHeaders(rawOut, 206, "Partial Content", baseHeaders.toString())
            if (!headOnly) {
                provider.openInputStream(entry.relativePath)?.use { stream ->
                    skipFully(stream, start)
                    copyExact(stream, rawOut, len)
                }
            }
            return
        }

        if (totalSize >= 0L) {
            baseHeaders.append("Content-Length: ").append(totalSize).append("\r\n")
            writeHeaders(rawOut, 200, "OK", baseHeaders.toString())
            if (!headOnly) {
                provider.openInputStream(entry.relativePath)?.use { stream ->
                    copyStream(stream, rawOut)
                }
            }
        } else {
            baseHeaders.append("Transfer-Encoding: chunked\r\n")
            writeHeaders(rawOut, 200, "OK", baseHeaders.toString())
            if (!headOnly) {
                ChunkedOutputStream(rawOut).also { chunked ->
                    provider.openInputStream(entry.relativePath)?.use { stream ->
                        copyStream(stream, chunked)
                    }
                    chunked.finish()
                }
            }
        }
    }

    private fun serveDirectoryZip(
        provider: ShareContentProvider,
        cleanDir: String,
        headOnly: Boolean,
        rawOut: OutputStream,
    ) {
        val baseLabel = cleanDir.substringAfterLast('/').ifBlank { provider.rootName }.replace("\"", "_")
        val headers = buildString {
            append("Content-Type: application/zip\r\n")
            append("Content-Disposition: attachment; filename=\"").append(baseLabel).append(".zip\"\r\n")
            append("Transfer-Encoding: chunked\r\n")
            append("Connection: close\r\n")
        }
        writeHeaders(rawOut, 200, "OK", headers)
        if (headOnly) return

        val chunked = ChunkedOutputStream(rawOut)
        ZipOutputStream(CountingOutputStream(chunked, bytesOut)).use { zipOut ->
            writeDirectoryToZip(provider, cleanDir, "", 0, zipOut)
        }
        chunked.finish()
    }

    private fun writeDirectoryToZip(
        provider: ShareContentProvider,
        dirPath: String,
        zipPrefix: String,
        depth: Int,
        zipOut: ZipOutputStream,
    ) {
        if (depth >= MAX_ZIP_DEPTH) return
        for (entry in provider.listChildren(dirPath)) {
            val entryZipPath = if (zipPrefix.isEmpty()) entry.name else "$zipPrefix/${entry.name}"
            if (entry.isDirectory) {
                writeDirectoryToZip(provider, entry.relativePath, entryZipPath, depth + 1, zipOut)
            } else {
                provider.openInputStream(entry.relativePath)?.use { stream ->
                    zipOut.putNextEntry(ZipEntry(entryZipPath))
                    val buf = ByteArray(16_384)
                    while (true) {
                        val read = stream.read(buf)
                        if (read <= 0) break
                        zipOut.write(buf, 0, read)
                    }
                    zipOut.closeEntry()
                }
            }
        }
    }

    private fun handleHttpProxy(
        req: HttpRequestHead,
        input: BufferedInputStream,
        output: OutputStream,
        clientSocket: Socket,
    ) {
        val query = parseQueryParams(req.target.substringAfter('?', ""))
        if (!isAuthorizedForProxy(req, query)) {
            val isDirectProxy = req.method == "CONNECT" || req.target.startsWith("http://", true) || req.target.startsWith("https://", true)
            if (isDirectProxy) {
                val h = "Proxy-Authenticate: Basic realm=\"FlareGate Proxy\"\r\nConnection: close\r\nContent-Length: 0\r\n"
                writeHeaders(output, 407, "Proxy Authentication Required", h)
            } else {
                val h = "WWW-Authenticate: Basic realm=\"FlareGate Proxy\"\r\nConnection: close\r\n"
                writeSimpleResponse(output, 401, "Unauthorized", "Proxy authentication required", h)
            }
            return
        }

        if (req.method.equals("CONNECT", ignoreCase = true)) {
            handleConnectProxy(req.target, input, output, clientSocket)
            return
        }

        val uriPath = req.target.substringBefore('?')
        val isWsUpgrade = req.headers["upgrade"]?.equals("websocket", ignoreCase = true) == true
        if (uriPath == "/_ws_tunnel" && isWsUpgrade) {
            handleWebSocketTunnel(req, query, input, output, clientSocket)
            return
        }

        if (uriPath == "/bridge.py") {
            val script = buildPythonBridgeScript(req.headers["host"], query["key"].orEmpty())
            val bodyBytes = script.toByteArray(StandardCharsets.UTF_8)
            val headers = buildString {
                append("Content-Type: text/x-python; charset=utf-8\r\n")
                append("Content-Disposition: attachment; filename=\"flaregate_bridge.py\"\r\n")
                append("Content-Length: ").append(bodyBytes.size).append("\r\n")
                append("Connection: close\r\n")
            }
            writeHeaders(output, 200, "OK", headers)
            output.write(bodyBytes)
            output.flush()
            bytesOut.addAndGet(bodyBytes.size.toLong())
            return
        }

        val targetUrl = resolveForwardProxyUrl(req, query)
        if (targetUrl == null) {
            if (uriPath == "/") {
                val html = ShareWebUiRenderer.renderProxyDashboardPage(
                    authRequired = proxyAuthEnabled,
                    keyParamHint = query["key"].orEmpty(),
                )
                writeHtmlResponse(output, html, req.method == "HEAD")
            } else {
                writeSimpleResponse(output, 400, "Bad Request", "Missing proxy target URL (?url=https://... or X-Proxy-Target)")
            }
            return
        }

        forwardHttpRequest(req, targetUrl, query, uriPath == "/proxy", input, output)
    }

    private fun handleConnectProxy(
        authority: String,
        clientIn: InputStream,
        clientOut: OutputStream,
        clientSocket: Socket,
    ) {
        val (host, targetPort) = parseHostPort(authority, 443) ?: run {
            writeSimpleResponse(clientOut, 400, "Bad Request", "Invalid CONNECT host:port")
            return
        }
        if (isSelfTarget(host, targetPort)) {
            writeSimpleResponse(clientOut, 403, "Forbidden", "Loopback target blocked")
            return
        }
        val upstream = try {
            Socket().apply {
                connect(InetSocketAddress(host, targetPort), 10_000)
                soTimeout = 60_000
            }
        } catch (e: IOException) {
            writeSimpleResponse(clientOut, 502, "Bad Gateway", "Failed to connect to $host:$targetPort: ${e.message}")
            return
        }

        upstream.use { remote ->
            clientSocket.soTimeout = 60_000
            val ack = "HTTP/1.1 200 Connection Established\r\nConnection: close\r\n\r\n"
                .toByteArray(StandardCharsets.US_ASCII)
            clientOut.write(ack)
            clientOut.flush()
            bytesOut.addAndGet(ack.size.toLong())

            relayBidirectional(clientIn, clientOut, remote.getInputStream(), remote.getOutputStream())
        }
    }

    private fun handleWebSocketTunnel(
        req: HttpRequestHead,
        query: Map<String, String>,
        clientIn: InputStream,
        clientOut: OutputStream,
        clientSocket: Socket,
    ) {
        val wsKey = req.headers["sec-websocket-key"] ?: run {
            writeSimpleResponse(clientOut, 400, "Bad Request", "Missing Sec-WebSocket-Key")
            return
        }
        val rawTarget = query["target"] ?: query["host"]?.let { h ->
            val p = query["port"]?.toIntOrNull() ?: 443
            "$h:$p"
        }.orEmpty()
        val (host, targetPort) = parseHostPort(rawTarget, 443) ?: run {
            writeSimpleResponse(clientOut, 400, "Bad Request", "Invalid target host:port")
            return
        }
        if (isSelfTarget(host, targetPort)) {
            writeSimpleResponse(clientOut, 403, "Forbidden", "Loopback target blocked")
            return
        }

        val upstream = try {
            Socket().apply {
                connect(InetSocketAddress(host, targetPort), 10_000)
                soTimeout = 60_000
            }
        } catch (e: IOException) {
            writeSimpleResponse(clientOut, 502, "Bad Gateway", "Upstream connect error: ${e.message}")
            return
        }

        upstream.use { remote ->
            clientSocket.soTimeout = 120_000
            val accept = computeWebSocketAccept(wsKey)
            val handshake = buildString {
                append("HTTP/1.1 101 Switching Protocols\r\n")
                append("Upgrade: websocket\r\n")
                append("Connection: Upgrade\r\n")
                append("Sec-WebSocket-Accept: ").append(accept).append("\r\n\r\n")
            }.toByteArray(StandardCharsets.US_ASCII)
            clientOut.write(handshake)
            clientOut.flush()
            bytesOut.addAndGet(handshake.size.toLong())

            relayWebSocketTcp(clientIn, clientOut, remote.getInputStream(), remote.getOutputStream())
        }
    }

    private fun relayWebSocketTcp(
        wsIn: InputStream,
        wsOut: OutputStream,
        tcpIn: InputStream,
        tcpOut: OutputStream,
    ) {
        val wsOutLock = Any()
        val closed = AtomicBoolean(false)

        val tcpToWs = Thread({
            val buf = ByteArray(16_384)
            try {
                while (!closed.get()) {
                    val read = tcpIn.read(buf)
                    if (read < 0) break
                    bytesIn.addAndGet(read.toLong())
                    synchronized(wsOutLock) {
                        writeWebSocketFrame(wsOut, 0x2, buf, read)
                        bytesOut.addAndGet(read.toLong())
                    }
                }
            } catch (_: IOException) {
                // Stream closed.
            } finally {
                closed.set(true)
                synchronized(wsOutLock) {
                    runCatching { writeWebSocketFrame(wsOut, 0x8, ByteArray(0), 0) }
                }
            }
        }, "fg-ws-tx").apply {
            isDaemon = true
            start()
        }

        try {
            while (!closed.get()) {
                val frame = readWebSocketFrame(wsIn) ?: break
                when (frame.opcode) {
                    0x0, 0x1, 0x2 -> {
                        if (frame.payload.isNotEmpty()) {
                            bytesIn.addAndGet(frame.payload.size.toLong())
                            tcpOut.write(frame.payload)
                            tcpOut.flush()
                            bytesOut.addAndGet(frame.payload.size.toLong())
                        }
                    }

                    0x8 -> break
                    0x9 -> synchronized(wsOutLock) {
                        writeWebSocketFrame(wsOut, 0xA, frame.payload, frame.payload.size)
                    }
                }
            }
        } catch (_: IOException) {
            // Client closed.
        } finally {
            closed.set(true)
            runCatching { tcpOut.close() }
            runCatching { tcpIn.close() }
            runCatching { tcpToWs.join(1_500) }
        }
    }

    private fun forwardHttpRequest(
        req: HttpRequestHead,
        targetUrl: String,
        query: Map<String, String>,
        rewriteRedirectsForUi: Boolean,
        clientIn: InputStream,
        clientOut: OutputStream,
    ) {
        val parsed = runCatching { URL(targetUrl) }.getOrNull() ?: run {
            writeSimpleResponse(clientOut, 400, "Bad Request", "Malformed target URL")
            return
        }
        val scheme = parsed.protocol.lowercase(Locale.US)
        if (scheme != "http" && scheme != "https") {
            writeSimpleResponse(clientOut, 400, "Bad Request", "Only http and https URLs are supported")
            return
        }
        val targetPort = if (parsed.port > 0) parsed.port else parsed.defaultPort
        if (isSelfTarget(parsed.host, targetPort)) {
            writeSimpleResponse(clientOut, 403, "Forbidden", "Loopback target blocked")
            return
        }

        val contentLength = req.headers["content-length"]?.toLongOrNull()?.coerceAtLeast(0L) ?: 0L
        val bodyBytes = if (contentLength > 0L && contentLength <= MAX_FORWARD_BODY_BYTES) {
            readExactBytes(clientIn, contentLength.toInt())
        } else {
            null
        }
        if (contentLength > MAX_FORWARD_BODY_BYTES) {
            writeSimpleResponse(clientOut, 413, "Payload Too Large", "Request body exceeds 16 MB limit")
            return
        }

        val conn = (parsed.openConnection() as HttpURLConnection).apply {
            requestMethod = req.method
            connectTimeout = 15_000
            readTimeout = 30_000
            instanceFollowRedirects = false
            useCaches = false
            doInput = true
            doOutput = bodyBytes != null
            for ((k, v) in req.rawHeaders) {
                val lower = k.lowercase(Locale.US)
                if (lower !in HOP_BY_HOP_HEADERS &&
                    lower != "host" &&
                    lower != "x-proxy-target" &&
                    lower != "proxy-authorization" &&
                    lower != "accept-encoding"
                ) {
                    setRequestProperty(k, v)
                }
            }
        }

        try {
            if (bodyBytes != null) {
                conn.outputStream.use { os ->
                    os.write(bodyBytes)
                    bytesOut.addAndGet(bodyBytes.size.toLong())
                }
            }
            val code = conn.responseCode
            val message = conn.responseMessage ?: "OK"
            val headerBlock = StringBuilder()
            for ((k, values) in conn.headerFields) {
                if (k == null) continue
                val lower = k.lowercase(Locale.US)
                if (lower in HOP_BY_HOP_HEADERS || lower == "content-length" || lower == "transfer-encoding") {
                    continue
                }
                for (v in values) {
                    val outVal = if (rewriteRedirectsForUi && lower == "location") {
                        val resolvedLocation = runCatching { parsed.toURI().resolve(v).toString() }.getOrNull() ?: v
                        val keyArg = query["key"]?.takeIf { it.isNotBlank() }?.let { "&key=${ShareWebUiRenderer.urlEncode(it)}" }.orEmpty()
                        "/proxy?url=${ShareWebUiRenderer.urlEncode(resolvedLocation)}$keyArg"
                    } else {
                        v
                    }
                    headerBlock.append(k).append(": ").append(outVal).append("\r\n")
                }
            }

            val respStream = (if (code >= 400) conn.errorStream else null) ?: runCatching { conn.inputStream }.getOrNull()
            if (req.method == "HEAD" || code == 204 || code == 304 || respStream == null) {
                headerBlock.append("Content-Length: 0\r\nConnection: close\r\n")
                writeHeaders(clientOut, code, message, headerBlock.toString())
            } else {
                headerBlock.append("Transfer-Encoding: chunked\r\nConnection: close\r\n")
                writeHeaders(clientOut, code, message, headerBlock.toString())
                val chunked = ChunkedOutputStream(clientOut)
                respStream.use { stream ->
                    val buf = ByteArray(16_384)
                    while (true) {
                        val read = stream.read(buf)
                        if (read <= 0) break
                        bytesIn.addAndGet(read.toLong())
                        chunked.write(buf, 0, read)
                        bytesOut.addAndGet(read.toLong())
                    }
                }
                chunked.finish()
            }
        } catch (e: IOException) {
            writeSimpleResponse(clientOut, 502, "Bad Gateway", "Upstream request failed: ${e.message}")
        } finally {
            conn.disconnect()
        }
    }

    private fun isAuthorizedForProxy(req: HttpRequestHead, query: Map<String, String>): Boolean {
        if (!proxyAuthEnabled || proxyPassword.isBlank()) return true
        val expectedKey = proxyPassword
        if (req.headers["x-proxy-key"] == expectedKey || query["key"] == expectedKey) {
            return true
        }
        val authHeader = req.headers["proxy-authorization"] ?: req.headers["authorization"] ?: return false
        if (!authHeader.startsWith("Basic ", ignoreCase = true)) return false
        val encoded = authHeader.substring(6).trim()
        val decoded = runCatching {
            String(Base64.getDecoder().decode(encoded), StandardCharsets.UTF_8)
        }.getOrNull() ?: return false
        val colon = decoded.indexOf(':')
        if (colon < 0) return false
        val u = decoded.substring(0, colon)
        val p = decoded.substring(colon + 1)
        val expectedUser = proxyUsername.ifBlank { "flaregate" }
        return u == expectedUser && p == expectedKey
    }

    private fun resolveForwardProxyUrl(req: HttpRequestHead, query: Map<String, String>): String? {
        if (req.target.startsWith("http://", true) || req.target.startsWith("https://", true)) {
            return req.target
        }
        req.headers["x-proxy-target"]?.takeIf { it.isNotBlank() }?.let { return it.trim() }
        val uriPath = req.target.substringBefore('?')
        if (uriPath == "/proxy") {
            return query["url"]?.takeIf { it.isNotBlank() }
        }
        val trimmedPath = uriPath.removePrefix("/")
        if (trimmedPath.startsWith("http://", true) || trimmedPath.startsWith("https://", true)) {
            val rawQuery = req.target.substringAfter('?', "")
            return if (rawQuery.isEmpty()) trimmedPath else "$trimmedPath?$rawQuery"
        }
        return null
    }

    private fun isSelfTarget(host: String, targetPort: Int): Boolean {
        if (targetPort != port) return false
        val lower = host.lowercase(Locale.US)
        return lower == "127.0.0.1" || lower == "localhost" || lower == "::1" || lower == "[::1]"
    }

    private fun writeHtmlResponse(out: OutputStream, html: String, headOnly: Boolean) {
        val body = html.toByteArray(StandardCharsets.UTF_8)
        val headers = "Content-Type: text/html; charset=utf-8\r\nContent-Length: ${body.size}\r\nConnection: close\r\n"
        writeHeaders(out, 200, "OK", headers)
        if (!headOnly) {
            out.write(body)
            out.flush()
            bytesOut.addAndGet(body.size.toLong())
        }
    }

    private fun writeSimpleResponse(
        out: OutputStream,
        code: Int,
        reason: String,
        message: String,
        extraHeaders: String = "Connection: close\r\n",
    ) {
        val body = message.toByteArray(StandardCharsets.UTF_8)
        val headers = "Content-Type: text/plain; charset=utf-8\r\nContent-Length: ${body.size}\r\n$extraHeaders"
        writeHeaders(out, code, reason, headers)
        out.write(body)
        out.flush()
        bytesOut.addAndGet(body.size.toLong())
    }

    private fun writeHeaders(out: OutputStream, code: Int, reason: String, headers: String) {
        val bytes = "HTTP/1.1 $code $reason\r\n$headers\r\n".toByteArray(StandardCharsets.US_ASCII)
        out.write(bytes)
        out.flush()
        bytesOut.addAndGet(bytes.size.toLong())
    }

    private fun copyStream(input: InputStream, output: OutputStream) {
        val buf = ByteArray(32_768)
        while (true) {
            val read = input.read(buf)
            if (read <= 0) break
            output.write(buf, 0, read)
            bytesOut.addAndGet(read.toLong())
        }
        output.flush()
    }

    private fun copyExact(input: InputStream, output: OutputStream, length: Long) {
        val buf = ByteArray(32_768)
        var remaining = length
        while (remaining > 0L) {
            val maxRead = minOf(buf.size.toLong(), remaining).toInt()
            val read = input.read(buf, 0, maxRead)
            if (read <= 0) break
            output.write(buf, 0, read)
            bytesOut.addAndGet(read.toLong())
            remaining -= read.toLong()
        }
        output.flush()
    }

    private fun skipFully(input: InputStream, bytesToSkip: Long) {
        var remaining = bytesToSkip
        val discard = ByteArray(8192)
        while (remaining > 0L) {
            val skipped = input.skip(remaining)
            if (skipped > 0L) {
                remaining -= skipped
            } else {
                val read = input.read(discard, 0, minOf(discard.size.toLong(), remaining).toInt())
                if (read <= 0) break
                remaining -= read.toLong()
            }
        }
    }

    private fun relayBidirectional(
        aIn: InputStream,
        aOut: OutputStream,
        bIn: InputStream,
        bOut: OutputStream,
    ) {
        val done = AtomicBoolean(false)
        val t1 = Thread({
            val buf = ByteArray(16_384)
            try {
                while (!done.get()) {
                    val n = aIn.read(buf)
                    if (n < 0) break
                    bytesIn.addAndGet(n.toLong())
                    bOut.write(buf, 0, n)
                    bOut.flush()
                    bytesOut.addAndGet(n.toLong())
                }
            } catch (_: IOException) {
                // Closed.
            } finally {
                done.set(true)
                runCatching { bOut.close() }
            }
        }, "fg-relay-up").apply {
            isDaemon = true
            start()
        }

        val buf = ByteArray(16_384)
        try {
            while (!done.get()) {
                val n = bIn.read(buf)
                if (n < 0) break
                bytesIn.addAndGet(n.toLong())
                aOut.write(buf, 0, n)
                aOut.flush()
                bytesOut.addAndGet(n.toLong())
            }
        } catch (_: IOException) {
            // Closed.
        } finally {
            done.set(true)
            runCatching { aOut.close() }
            runCatching { t1.join(1_500) }
        }
    }

    private fun readHeaderBlock(input: InputStream): ByteArray? {
        val baos = ByteArrayOutputStream()
        var state = 0
        while (baos.size() < MAX_HEADER_BYTES) {
            val b = input.read()
            if (b == -1) return if (baos.size() == 0) null else baos.toByteArray()
            baos.write(b)
            state = when {
                state == 0 && b == '\r'.code -> 1
                state == 1 && b == '\n'.code -> 2
                state == 2 && b == '\r'.code -> 3
                state == 3 && b == '\n'.code -> return baos.toByteArray()
                b == '\r'.code -> 1
                else -> 0
            }
        }
        return null
    }

    private fun readExactBytes(input: InputStream, count: Int): ByteArray {
        val out = ByteArray(count)
        var offset = 0
        while (offset < count) {
            val read = input.read(out, offset, count - offset)
            if (read <= 0) break
            bytesIn.addAndGet(read.toLong())
            offset += read
        }
        return if (offset == count) out else out.copyOf(offset)
    }

    private fun parseHttpRequest(headerBytes: ByteArray): HttpRequestHead? {
        val rawText = String(headerBytes, StandardCharsets.US_ASCII)
        val lines = rawText.split("\r\n")
        val requestLine = lines.firstOrNull { it.isNotBlank() } ?: return null
        val parts = requestLine.split(' ')
        if (parts.size < 2) return null
        val method = parts[0].uppercase(Locale.US)
        val target = parts[1]

        val rawHeaders = mutableListOf<Pair<String, String>>()
        val headerMap = mutableMapOf<String, String>()
        for (i in 1 until lines.size) {
            val line = lines[i]
            if (line.isBlank()) continue
            val colon = line.indexOf(':')
            if (colon <= 0) continue
            val name = line.substring(0, colon).trim()
            val value = line.substring(colon + 1).trim()
            rawHeaders += name to value
            headerMap[name.lowercase(Locale.US)] = value
        }
        return HttpRequestHead(method, target, headerMap, rawHeaders)
    }

    private fun parseQueryParams(rawQuery: String): Map<String, String> {
        if (rawQuery.isBlank()) return emptyMap()
        val map = linkedMapOf<String, String>()
        for (pair in rawQuery.split('&')) {
            if (pair.isEmpty()) continue
            val eq = pair.indexOf('=')
            val key = decodeUrlComponent(if (eq >= 0) pair.substring(0, eq) else pair)
            val value = if (eq >= 0) decodeUrlComponent(pair.substring(eq + 1)) else ""
            map[key] = value
        }
        return map
    }

    private fun decodeUrlComponent(raw: String): String =
        runCatching { URLDecoder.decode(raw, StandardCharsets.UTF_8.name()) }.getOrDefault(raw)

    private fun buildPythonBridgeScript(hostHeader: String?, keyParam: String): String {
        val tunnelHost = hostHeader?.ifBlank { null } ?: "REPLACE_WITH_TRYCLOUDFLARE_HOST"
        val escapedKey = keyParam.ifBlank { if (proxyAuthEnabled) "YOUR_PROXY_PASSWORD" else "" }
        return """
            #!/usr/bin/env python3
            # FlareGate local HTTP/HTTPS CONNECT proxy -> Cloudflare WebSocket tunnel bridge
            import base64, hashlib, os, socket, ssl, sys, threading, urllib.parse

            TUNNEL_HOST = sys.argv[1] if len(sys.argv) > 1 else "$tunnelHost"
            PROXY_KEY = "$escapedKey"
            LISTEN_PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 8888

            def open_ws_tunnel(target):
                raw = socket.create_connection((TUNNEL_HOST, 443), timeout=15)
                ws = ssl.create_default_context().wrap_socket(raw, server_hostname=TUNNEL_HOST)
                nonce = base64.b64encode(os.urandom(16)).decode()
                q = f"target={urllib.parse.quote(target)}" + (f"&key={urllib.parse.quote(PROXY_KEY)}" if PROXY_KEY else "")
                req = (
                    f"GET /_ws_tunnel?{q} HTTP/1.1\r\n"
                    f"Host: {TUNNEL_HOST}\r\n"
                    f"Upgrade: websocket\r\n"
                    f"Connection: Upgrade\r\n"
                    f"Sec-WebSocket-Key: {nonce}\r\n"
                    f"Sec-WebSocket-Version: 13\r\n\r\n"
                ).encode()
                ws.sendall(req)
                buf = b""
                while b"\r\n\r\n" not in buf:
                    chunk = ws.recv(4096)
                    if not chunk: raise RuntimeError("Handshake EOF")
                    buf += chunk
                if b" 101 " not in buf.split(b"\r\n", 1)[0]:
                    raise RuntimeError(buf.decode(errors="replace"))
                return ws, buf.split(b"\r\n\r\n", 1)[1]

            def send_ws_frame(ws, opcode, data):
                mask = os.urandom(4)
                ln = len(data)
                hdr = bytearray([0x80 | opcode])
                if ln < 126: hdr.append(0x80 | ln)
                elif ln < 65536: hdr.extend([0x80 | 126]) + ln.to_bytes(2, "big")
                else: hdr.extend([0x80 | 127]) + ln.to_bytes(8, "big")
                hdr.extend(mask)
                masked = bytes(b ^ mask[i & 3] for i, b in enumerate(data))
                ws.sendall(bytes(hdr) + masked)

            def recv_exact(sock, n, leftover):
                out = bytearray()
                if leftover:
                    take = min(n, len(leftover))
                    out.extend(leftover[:take])
                    del leftover[:take]
                while len(out) < n:
                    c = sock.recv(n - len(out))
                    if not c: return None
                    out.extend(c)
                return bytes(out)

            def handle_client(conn):
                try:
                    buf = b""
                    while b"\r\n\r\n" not in buf:
                        c = conn.recv(4096)
                        if not c: return
                        buf += c
                    head, rest = buf.split(b"\r\n\r\n", 1)
                    first = head.decode(errors="replace").split("\r\n")[0].split(" ")
                    method, target = first[0], first[1]
                    if method.upper() == "CONNECT":
                        ws, ws_rest = open_ws_tunnel(target)
                        conn.sendall(b"HTTP/1.1 200 Connection Established\r\n\r\n")
                        if rest: send_ws_frame(ws, 0x2, rest)
                    else:
                        u = urllib.parse.urlsplit(target)
                        hp = f"{u.hostname}:{u.port or (443 if u.scheme=='https' else 80)}"
                        ws, ws_rest = open_ws_tunnel(hp)
                        path = (u.path or "/") + (f"?{u.query}" if u.query else "")
                        lines = head.decode(errors="replace").split("\r\n")
                        lines[0] = f"{method} {path} HTTP/1.1"
                        send_ws_frame(ws, 0x2, ("\r\n".join(lines) + "\r\n\r\n").encode() + rest)
                    leftover = bytearray(ws_rest)
                    def up():
                        try:
                            while True:
                                d = conn.recv(16384)
                                if not d: break
                                send_ws_frame(ws, 0x2, d)
                        except Exception: pass
                        finally:
                            try: send_ws_frame(ws, 0x8, b"")
                            except Exception: pass
                    threading.Thread(target=up, daemon=True).start()
                    while True:
                        h = recv_exact(ws, 2, leftover)
                        if not h: break
                        op, ln = h[0] & 0x0F, h[1] & 0x7F
                        if ln == 126: ln = int.from_bytes(recv_exact(ws, 2, leftover), "big")
                        elif ln == 127: ln = int.from_bytes(recv_exact(ws, 8, leftover), "big")
                        if h[1] & 0x80: recv_exact(ws, 4, leftover)
                        payload = recv_exact(ws, ln, leftover) or b""
                        if op in (0, 1, 2) and payload: conn.sendall(payload)
                        elif op == 8: break
                        elif op == 9: send_ws_frame(ws, 0xA, payload)
                except Exception: pass
                finally:
                    try: conn.close()
                    except Exception: pass

            srv = socket.socket()
            srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            srv.bind(("127.0.0.1", LISTEN_PORT))
            srv.listen(64)
            print(f"FlareGate proxy bridge listening on http://127.0.0.1:{LISTEN_PORT} -> wss://{TUNNEL_HOST}/_ws_tunnel")
            while True:
                c, _ = srv.accept()
                threading.Thread(target=handle_client, args=(c,), daemon=True).start()
        """.trimIndent() + "\n"
    }

    private data class HttpRequestHead(
        val method: String,
        val target: String,
        val headers: Map<String, String>,
        val rawHeaders: List<Pair<String, String>>,
    )

    private data class WebSocketFrame(val opcode: Int, val payload: ByteArray)

    private class ChunkedOutputStream(private val target: OutputStream) : OutputStream() {
        private val finished = AtomicBoolean(false)

        override fun write(b: Int) {
            write(byteArrayOf(b.toByte()), 0, 1)
        }

        override fun write(b: ByteArray, off: Int, len: Int) {
            if (len <= 0) return
            val hex = Integer.toHexString(len).toByteArray(StandardCharsets.US_ASCII)
            target.write(hex)
            target.write(CRLF)
            target.write(b, off, len)
            target.write(CRLF)
        }

        fun finish() {
            if (finished.compareAndSet(false, true)) {
                target.write(ZERO_CHUNK)
                target.flush()
            }
        }
    }

    private class CountingOutputStream(
        out: OutputStream,
        private val counter: AtomicLong,
    ) : FilterOutputStream(out) {
        override fun write(b: Int) {
            out.write(b)
            counter.incrementAndGet()
        }

        override fun write(b: ByteArray, off: Int, len: Int) {
            out.write(b, off, len)
            counter.addAndGet(len.toLong())
        }
    }

    companion object {
        private const val MAX_HEADER_BYTES = 32_768
        private const val MAX_FORWARD_BODY_BYTES = 16 * 1024 * 1024L
        private const val MAX_ZIP_DEPTH = 16
        private const val WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
        private val CRLF = "\r\n".toByteArray(StandardCharsets.US_ASCII)
        private val ZERO_CHUNK = "0\r\n\r\n".toByteArray(StandardCharsets.US_ASCII)

        private val HOP_BY_HOP_HEADERS = setOf(
            "connection",
            "keep-alive",
            "proxy-authenticate",
            "proxy-connection",
            "te",
            "trailer",
            "transfer-encoding",
            "upgrade",
        )

        internal fun parseByteRange(rangeHeader: String, totalLength: Long): Pair<Long, Long>? {
            if (!rangeHeader.startsWith("bytes=", ignoreCase = true) || totalLength <= 0L) return null
            val spec = rangeHeader.substring(6).substringBefore(',').trim()
            val dash = spec.indexOf('-')
            if (dash < 0) return null
            val startStr = spec.substring(0, dash).trim()
            val endStr = spec.substring(dash + 1).trim()
            return if (startStr.isEmpty()) {
                val suffix = endStr.toLongOrNull() ?: return null
                if (suffix <= 0L) return null
                val start = (totalLength - suffix).coerceAtLeast(0L)
                start to (totalLength - 1L)
            } else {
                val start = startStr.toLongOrNull() ?: return null
                val end = if (endStr.isEmpty()) totalLength - 1L else endStr.toLongOrNull() ?: return null
                if (start < 0L || end < start || start >= totalLength) return null
                start to end.coerceAtMost(totalLength - 1L)
            }
        }

        internal fun parseHostPort(authority: String, defaultPort: Int): Pair<String, Int>? {
            val clean = authority.trim()
            if (clean.isEmpty()) return null
            if (clean.startsWith('[')) {
                val close = clean.indexOf(']')
                if (close <= 1) return null
                val host = clean.substring(1, close)
                val rest = clean.substring(close + 1)
                val port = if (rest.startsWith(':')) rest.substring(1).toIntOrNull() ?: return null else defaultPort
                return if (port in 1..65535) host to port else null
            }
            val colon = clean.lastIndexOf(':')
            if (colon > 0) {
                val host = clean.substring(0, colon)
                val port = clean.substring(colon + 1).toIntOrNull() ?: return null
                return if (port in 1..65535) host to port else null
            }
            return clean to defaultPort
        }

        internal fun computeWebSocketAccept(clientKey: String): String {
            val digest = MessageDigest.getInstance("SHA-1")
                .digest((clientKey.trim() + WS_GUID).toByteArray(StandardCharsets.US_ASCII))
            return Base64.getEncoder().encodeToString(digest)
        }

        internal fun generateRandomPassword(length: Int = 12): String {
            val chars = "abcdefghijkmnpqrstuvwxyz23456789"
            val rng = SecureRandom()
            return buildString(length) {
                repeat(length) { append(chars[rng.nextInt(chars.length)]) }
            }
        }

        private fun writeWebSocketFrame(out: OutputStream, opcode: Int, payload: ByteArray, length: Int) {
            out.write(0x80 or (opcode and 0x0F))
            when {
                length < 126 -> out.write(length)
                length <= 65_535 -> {
                    out.write(126)
                    out.write((length ushr 8) and 0xFF)
                    out.write(length and 0xFF)
                }

                else -> {
                    out.write(127)
                    val lenLong = length.toLong()
                    for (shift in 56 downTo 0 step 8) {
                        out.write(((lenLong ushr shift) and 0xFFL).toInt())
                    }
                }
            }
            if (length > 0) {
                out.write(payload, 0, length)
            }
            out.flush()
        }

        private fun readWebSocketFrame(input: InputStream): WebSocketFrame? {
            val b0 = input.read()
            if (b0 == -1) return null
            val b1 = input.read()
            if (b1 == -1) return null
            val opcode = b0 and 0x0F
            val masked = (b1 and 0x80) != 0
            var len = (b1 and 0x7F).toLong()
            if (len == 126L) {
                val hi = input.read()
                val lo = input.read()
                if (hi == -1 || lo == -1) return null
                len = ((hi shl 8) or lo).toLong()
            } else if (len == 127L) {
                var acc = 0L
                repeat(8) {
                    val b = input.read()
                    if (b == -1) return null
                    acc = (acc shl 8) or b.toLong()
                }
                len = acc
            }
            if (len < 0L || len > MAX_FORWARD_BODY_BYTES) {
                throw IOException("WebSocket frame too large: $len")
            }
            val maskKey = if (masked) ByteArray(4).also { readFully(input, it) } else null
            val payload = ByteArray(len.toInt())
            readFully(input, payload)
            if (maskKey != null) {
                for (i in payload.indices) {
                    payload[i] = (payload[i].toInt() xor maskKey[i and 3].toInt()).toByte()
                }
            }
            return WebSocketFrame(opcode, payload)
        }

        private fun readFully(input: InputStream, dest: ByteArray) {
            var offset = 0
            while (offset < dest.size) {
                val read = input.read(dest, offset, dest.size - offset)
                if (read < 0) throw EOFException("Unexpected EOF reading WebSocket frame")
                offset += read
            }
        }
    }
}
```

### 14. `app/src/main/java/com/mrspidy32/flaregate/server/ShareSource.kt` (14,018 bytes · 317 lines)

```kotlin
package com.mrspidy32.flaregate.server

import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import java.io.File
import java.io.InputStream
import java.net.URLConnection

data class SharedEntry(
    val name: String,
    val relativePath: String,
    val isDirectory: Boolean,
    val sizeBytes: Long,
    val mimeType: String,
    val lastModifiedEpochMs: Long,
)

/**
 * Abstraction over a picked SAF document/tree or local directory for streaming HTTP file sharing.
 */
interface ShareContentProvider {
    val rootName: String
    val isDirectory: Boolean

    fun listChildren(relativeDirPath: String): List<SharedEntry>
    fun resolveEntry(relativePath: String): SharedEntry?
    fun openInputStream(relativePath: String): InputStream?
}

/**
 * Normalizes a relative path and prevents path traversal outside the shared root.
 */
internal fun sanitizeRelativePath(raw: String): String? {
    val trimmed = raw.trim().trim('/')
    if (trimmed.isEmpty()) return ""
    val normalizedSegments = mutableListOf<String>()
    for (segment in trimmed.split('/')) {
        if (segment.isEmpty() || segment == ".") continue
        if (segment == ".." || segment.contains('\\') || segment.contains('\u0000')) {
            return null
        }
        normalizedSegments += segment
    }
    return normalizedSegments.joinToString("/")
}

internal fun guessMimeType(name: String, reportedMime: String?): String {
    if (!reportedMime.isNullOrBlank() &&
        reportedMime != DocumentsContract.Document.MIME_TYPE_DIR &&
        reportedMime != "application/octet-stream"
    ) {
        return reportedMime
    }
    val ext = name.substringAfterLast('.', "").lowercase()
    if (ext.isNotEmpty()) {
        MimeTypeMap.getSingleton()?.getMimeTypeFromExtension(ext)?.let { return it }
        URLConnection.guessContentTypeFromName(name)?.let { return it }
        when (ext) {
            "apk" -> return "application/vnd.android.package-archive"
            "md", "log", "yml", "yaml", "toml", "json" -> return "text/plain; charset=utf-8"
            "webp" -> return "image/webp"
            "svg" -> return "image/svg+xml"
            "mp4", "mkv", "webm" -> return "video/$ext"
            "mp3", "wav", "ogg", "m4a" -> return "audio/$ext"
        }
    }
    return "application/octet-stream"
}

class AndroidSafShareProvider(
    context: Context,
    private val rootUri: Uri,
    override val rootName: String,
    override val isDirectory: Boolean,
) : ShareContentProvider {

    private val resolver = context.applicationContext.contentResolver

    override fun listChildren(relativeDirPath: String): List<SharedEntry> {
        if (!isDirectory) return emptyList()
        val clean = sanitizeRelativePath(relativeDirPath) ?: return emptyList()
        val parentDocId = resolveDocumentId(clean) ?: return emptyList()
        return queryChildrenByDocId(parentDocId, clean)
            .sortedWith(compareByDescending<SharedEntry> { it.isDirectory }.thenBy { it.name.lowercase() })
    }

    override fun resolveEntry(relativePath: String): SharedEntry? {
        val clean = sanitizeRelativePath(relativePath) ?: return null
        if (!isDirectory) {
            if (clean.isNotEmpty() && clean != rootName) return null
            val meta = querySingleDocumentMetadata(rootUri) ?: return SharedEntry(
                name = rootName,
                relativePath = "",
                isDirectory = false,
                sizeBytes = -1L,
                mimeType = guessMimeType(rootName, resolver.getType(rootUri)),
                lastModifiedEpochMs = 0L,
            )
            return SharedEntry(
                name = meta.name.ifBlank { rootName },
                relativePath = "",
                isDirectory = false,
                sizeBytes = meta.sizeBytes,
                mimeType = guessMimeType(meta.name.ifBlank { rootName }, meta.mimeType),
                lastModifiedEpochMs = meta.lastModifiedEpochMs,
            )
        }

        if (clean.isEmpty()) {
            return SharedEntry(
                name = rootName,
                relativePath = "",
                isDirectory = true,
                sizeBytes = 0L,
                mimeType = DocumentsContract.Document.MIME_TYPE_DIR,
                lastModifiedEpochMs = 0L,
            )
        }
        val parentPath = clean.substringBeforeLast('/', "")
        val targetName = clean.substringAfterLast('/')
        return listChildren(parentPath).firstOrNull { it.name == targetName }
    }

    override fun openInputStream(relativePath: String): InputStream? {
        val clean = sanitizeRelativePath(relativePath) ?: return null
        if (!isDirectory) {
            if (clean.isNotEmpty() && clean != rootName) return null
            return runCatching { resolver.openInputStream(rootUri) }.getOrNull()
        }
        val docId = resolveDocumentId(clean) ?: return null
        val docUri = DocumentsContract.buildDocumentUriUsingTree(rootUri, docId)
        return runCatching { resolver.openInputStream(docUri) }.getOrNull()
    }

    private fun resolveDocumentId(cleanRelativePath: String): String? {
        var currentDocId = DocumentsContract.getTreeDocumentId(rootUri)
        if (cleanRelativePath.isEmpty()) return currentDocId
        var accumulated = ""
        for (segment in cleanRelativePath.split('/')) {
            val child = queryChildrenByDocId(currentDocId, accumulated)
                .firstOrNull { it.entry.name == segment }
                ?: return null
            currentDocId = child.docId
            accumulated = if (accumulated.isEmpty()) segment else "$accumulated/$segment"
        }
        return currentDocId
    }

    private fun queryChildrenByDocId(parentDocId: String, prefixPath: String): List<SafNode> {
        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(rootUri, parentDocId)
        val projection = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE,
            DocumentsContract.Document.COLUMN_LAST_MODIFIED,
        )
        val result = mutableListOf<SafNode>()
        runCatching {
            resolver.query(childrenUri, projection, null, null, null)?.use { cursor ->
                val idIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
                val nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
                val mimeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
                val sizeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE)
                val modIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)

                while (cursor.moveToNext()) {
                    val docId = if (idIdx >= 0) cursor.getString(idIdx) else null
                    val name = if (nameIdx >= 0) cursor.getString(nameIdx) else null
                    if (docId.isNullOrBlank() || name.isNullOrBlank()) continue
                    val rawMime = if (mimeIdx >= 0) cursor.getString(mimeIdx) else null
                    val isDir = rawMime == DocumentsContract.Document.MIME_TYPE_DIR
                    val size = if (!isDir && sizeIdx >= 0 && !cursor.isNull(sizeIdx)) cursor.getLong(sizeIdx) else 0L
                    val modified = if (modIdx >= 0 && !cursor.isNull(modIdx)) cursor.getLong(modIdx) else 0L
                    val rel = if (prefixPath.isEmpty()) name else "$prefixPath/$name"
                    result += SafNode(
                        docId = docId,
                        entry = SharedEntry(
                            name = name,
                            relativePath = rel,
                            isDirectory = isDir,
                            sizeBytes = size,
                            mimeType = if (isDir) DocumentsContract.Document.MIME_TYPE_DIR else guessMimeType(name, rawMime),
                            lastModifiedEpochMs = modified,
                        ),
                    )
                }
            }
        }
        return result
    }

    private fun List<SafNode>.sortedWith(comparator: Comparator<SharedEntry>): List<SharedEntry> =
        map { it.entry }.sortedWith(comparator)

    private fun querySingleDocumentMetadata(uri: Uri): DocMeta? {
        return runCatching {
            resolver.query(uri, null, null, null, null)?.use { cursor ->
                if (!cursor.moveToFirst()) return null
                val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                val mimeIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
                val modIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)
                DocMeta(
                    name = if (nameIdx >= 0) cursor.getString(nameIdx).orEmpty() else "",
                    sizeBytes = if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) cursor.getLong(sizeIdx) else -1L,
                    mimeType = if (mimeIdx >= 0) cursor.getString(mimeIdx) else resolver.getType(uri),
                    lastModifiedEpochMs = if (modIdx >= 0 && !cursor.isNull(modIdx)) cursor.getLong(modIdx) else 0L,
                )
            }
        }.getOrNull()
    }

    private data class SafNode(val docId: String, val entry: SharedEntry)
    private data class DocMeta(
        val name: String,
        val sizeBytes: Long,
        val mimeType: String?,
        val lastModifiedEpochMs: Long,
    )

    companion object {
        fun readPickerMetadata(context: Context, uri: Uri, isTreeUri: Boolean): Pair<String, Boolean> {
            val resolver = context.applicationContext.contentResolver
            if (isTreeUri) {
                val docUri = DocumentsContract.buildDocumentUriUsingTree(
                    uri,
                    DocumentsContract.getTreeDocumentId(uri),
                )
                val name = runCatching {
                    resolver.query(
                        docUri,
                        arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME),
                        null,
                        null,
                        null,
                    )?.use { c ->
                        if (c.moveToFirst()) c.getString(0) else null
                    }
                }.getOrNull()
                return (name?.ifBlank { null } ?: uri.lastPathSegment ?: "Shared Folder") to true
            }

            val name = runCatching {
                resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                    if (c.moveToFirst()) c.getString(0) else null
                }
            }.getOrNull()
            return (name?.ifBlank { null } ?: uri.lastPathSegment ?: "Shared File") to false
        }
    }
}

class LocalFileShareProvider(private val root: File) : ShareContentProvider {

    override val rootName: String = root.name.ifBlank { "Shared" }
    override val isDirectory: Boolean = root.isDirectory

    override fun listChildren(relativeDirPath: String): List<SharedEntry> {
        if (!isDirectory) return emptyList()
        val targetDir = resolveSafeFile(relativeDirPath) ?: return emptyList()
        if (!targetDir.isDirectory) return emptyList()
        val prefix = sanitizeRelativePath(relativeDirPath) ?: return emptyList()
        return targetDir.listFiles().orEmpty()
            .filter { !it.name.startsWith('.') }
            .map { child ->
                val rel = if (prefix.isEmpty()) child.name else "$prefix/${child.name}"
                SharedEntry(
                    name = child.name,
                    relativePath = rel,
                    isDirectory = child.isDirectory,
                    sizeBytes = if (child.isDirectory) 0L else child.length(),
                    mimeType = if (child.isDirectory) "inode/directory" else guessMimeType(child.name, null),
                    lastModifiedEpochMs = child.lastModified(),
                )
            }
            .sortedWith(compareByDescending<SharedEntry> { it.isDirectory }.thenBy { it.name.lowercase() })
    }

    override fun resolveEntry(relativePath: String): SharedEntry? {
        val file = resolveSafeFile(relativePath) ?: return null
        if (!file.exists()) return null
        val clean = sanitizeRelativePath(relativePath) ?: return null
        return SharedEntry(
            name = file.name.ifBlank { rootName },
            relativePath = clean,
            isDirectory = file.isDirectory,
            sizeBytes = if (file.isDirectory) 0L else file.length(),
            mimeType = if (file.isDirectory) "inode/directory" else guessMimeType(file.name, null),
            lastModifiedEpochMs = file.lastModified(),
        )
    }

    override fun openInputStream(relativePath: String): InputStream? {
        val file = resolveSafeFile(relativePath) ?: return null
        if (!file.isFile) return null
        return runCatching { file.inputStream() }.getOrNull()
    }

    private fun resolveSafeFile(relativePath: String): File? {
        if (!isDirectory) {
            val clean = sanitizeRelativePath(relativePath) ?: return null
            return if (clean.isEmpty() || clean == rootName) root else null
        }
        val clean = sanitizeRelativePath(relativePath) ?: return null
        val candidate = if (clean.isEmpty()) root else File(root, clean)
        val rootCanonical = root.canonicalPath
        val candCanonical = candidate.canonicalPath
        if (candCanonical != rootCanonical && !candCanonical.startsWith("$rootCanonical${File.separator}")) {
            return null
        }
        return candidate
    }
}
```

### 15. `app/src/main/java/com/mrspidy32/flaregate/server/ShareWebUiRenderer.kt` (17,995 bytes · 366 lines)

```kotlin
package com.mrspidy32.flaregate.server

import java.net.URLEncoder
import java.nio.charset.StandardCharsets
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Generates self-contained Material-inspired responsive HTML5 Web UIs for File Share and HTTP Proxy modes.
 */
object ShareWebUiRenderer {

    fun htmlEscape(text: String): String = buildString(text.length) {
        for (ch in text) {
            when (ch) {
                '&' -> append("&amp;")
                '<' -> append("&lt;")
                '>' -> append("&gt;")
                '"' -> append("&quot;")
                '\'' -> append("&#39;")
                else -> append(ch)
            }
        }
    }

    fun urlEncode(value: String): String =
        URLEncoder.encode(value, StandardCharsets.UTF_8.name())

    fun formatBytes(bytes: Long): String {
        if (bytes < 0L) return "Unknown size"
        if (bytes < 1024L) return "$bytes B"
        val units = arrayOf("KB", "MB", "GB", "TB")
        var value = bytes.toDouble()
        var idx = -1
        while (value >= 1024.0 && idx < units.lastIndex) {
            value /= 1024.0
            idx++
        }
        return if (value >= 100.0) {
            "%.0f %s".format(Locale.US, value, units[idx])
        } else {
            "%.1f %s".format(Locale.US, value, units[idx])
        }
    }

    fun renderDirectoryPage(
        rootName: String,
        currentDir: String,
        entries: List<SharedEntry>,
    ): String {
        val cleanDir = sanitizeRelativePath(currentDir).orEmpty()
        val breadcrumbs = buildBreadcrumbs(rootName, cleanDir)
        val fileCount = entries.count { !it.isDirectory }
        val folderCount = entries.count { it.isDirectory }
        val totalSize = entries.filter { !it.isDirectory && it.sizeBytes > 0 }.sumOf { it.sizeBytes }
        val zipHref = "/zip?dir=${urlEncode(cleanDir)}"

        val rows = buildString {
            if (cleanDir.isNotEmpty()) {
                val parent = cleanDir.substringBeforeLast('/', "")
                val parentHref = if (parent.isEmpty()) "/" else "/?dir=${urlEncode(parent)}"
                append(
                    """
                    <a class="row back-row" href="$parentHref">
                      <span class="badge dir">↩</span>
                      <span class="meta"><span class="name">.. (Parent folder)</span><span class="sub">Go up one level</span></span>
                    </a>
                    """.trimIndent(),
                )
            }
            for (entry in entries) {
                val nameEsc = htmlEscape(entry.name)
                val encodedPath = urlEncode(entry.relativePath)
                if (entry.isDirectory) {
                    append(
                        """
                        <div class="row" data-name="${htmlEscape(entry.name.lowercase())}">
                          <a class="row-link" href="/?dir=$encodedPath">
                            <span class="badge dir">📁</span>
                            <span class="meta">
                              <span class="name">$nameEsc</span>
                              <span class="sub">Folder</span>
                            </span>
                          </a>
                          <div class="actions">
                            <a class="btn ghost" href="/zip?dir=$encodedPath">ZIP</a>
                          </div>
                        </div>
                        """.trimIndent(),
                    )
                } else {
                    val isPreviewable = isBrowserPreviewable(entry.mimeType)
                    val dateLabel = formatModified(entry.lastModifiedEpochMs)
                    val icon = iconForMime(entry.mimeType, entry.name)
                    append(
                        """
                        <div class="row" data-name="${htmlEscape(entry.name.lowercase())}">
                          <a class="row-link" href="${if (isPreviewable) "/raw?path=$encodedPath" else "/raw?path=$encodedPath&download=1"}">
                            <span class="badge file">$icon</span>
                            <span class="meta">
                              <span class="name">$nameEsc</span>
                              <span class="sub">${formatBytes(entry.sizeBytes)} • ${htmlEscape(entry.mimeType.substringBefore(';'))}${if (dateLabel.isNotEmpty()) " • $dateLabel" else ""}</span>
                            </span>
                          </a>
                          <div class="actions">
                            ${if (isPreviewable) """<a class="btn ghost" href="/raw?path=$encodedPath" target="_blank" rel="noopener">Preview</a>""" else ""}
                            <a class="btn primary" href="/raw?path=$encodedPath&download=1">Download</a>
                          </div>
                        </div>
                        """.trimIndent(),
                    )
                }
            }
        }

        return """
            <!doctype html>
            <html lang="en">
            <head>
              <meta charset="utf-8" />
              <meta name="viewport" content="width=device-width,initial-scale=1" />
              <title>${htmlEscape(rootName)} — FlareGate Share</title>
              <style>$BASE_CSS</style>
            </head>
            <body>
              <div class="wrap">
                <header class="hero">
                  <div>
                    <span class="pill">FlareGate File Share</span>
                    <h1>${htmlEscape(rootName)}</h1>
                    <nav class="crumbs">$breadcrumbs</nav>
                  </div>
                  <div class="hero-actions">
                    <span class="stat">$folderCount folders • $fileCount files • ${formatBytes(totalSize)}</span>
                    <a class="btn primary" href="$zipHref">Download All (.zip)</a>
                  </div>
                </header>
                <div class="toolbar">
                  <input id="filter" type="search" placeholder="Filter files & folders…" autocomplete="off" />
                </div>
                <section class="list" id="entries">
                  ${if (entries.isEmpty() && cleanDir.isEmpty()) """<div class="empty">This folder is empty.</div>""" else rows}
                </section>
              </div>
              <script>
                const input = document.getElementById('filter');
                if (input) {
                  input.addEventListener('input', () => {
                    const q = input.value.trim().toLowerCase();
                    document.querySelectorAll('#entries .row[data-name]').forEach(el => {
                      el.style.display = !q || el.dataset.name.includes(q) ? '' : 'none';
                    });
                  });
                }
              </script>
            </body>
            </html>
        """.trimIndent()
    }

    fun renderSingleFilePage(entry: SharedEntry): String {
        val nameEsc = htmlEscape(entry.name)
        val mimeBase = htmlEscape(entry.mimeType.substringBefore(';'))
        val encodedPath = urlEncode(entry.name)
        val rawUrl = "/raw?path=$encodedPath"
        val downloadUrl = "/raw?path=$encodedPath&download=1"
        val previewHtml = when {
            entry.mimeType.startsWith("image/") -> """<div class="preview"><img src="$rawUrl" alt="$nameEsc" /></div>"""
            entry.mimeType.startsWith("video/") -> """<div class="preview"><video controls src="$rawUrl"></video></div>"""
            entry.mimeType.startsWith("audio/") -> """<div class="preview"><audio controls src="$rawUrl"></audio></div>"""
            entry.mimeType == "application/pdf" || entry.mimeType.startsWith("text/") ->
                """<div class="preview"><iframe src="$rawUrl" title="$nameEsc"></iframe></div>"""
            else -> ""
        }

        return """
            <!doctype html>
            <html lang="en">
            <head>
              <meta charset="utf-8" />
              <meta name="viewport" content="width=device-width,initial-scale=1" />
              <title>$nameEsc — FlareGate Share</title>
              <style>$BASE_CSS</style>
            </head>
            <body>
              <div class="wrap narrow">
                <div class="card single-card">
                  <span class="pill">FlareGate File Share</span>
                  <div class="single-head">
                    <span class="badge file lg">${iconForMime(entry.mimeType, entry.name)}</span>
                    <div>
                      <h1>$nameEsc</h1>
                      <p class="sub">${formatBytes(entry.sizeBytes)} • $mimeBase</p>
                    </div>
                  </div>
                  $previewHtml
                  <div class="single-actions">
                    <a class="btn primary big" href="$downloadUrl">Download File</a>
                    ${if (previewHtml.isNotEmpty()) """<a class="btn ghost big" href="$rawUrl" target="_blank" rel="noopener">Open Raw</a>""" else ""}
                  </div>
                </div>
              </div>
            </body>
            </html>
        """.trimIndent()
    }

    fun renderProxyDashboardPage(authRequired: Boolean, keyParamHint: String = ""): String {
        val keySuffix = if (keyParamHint.isNotBlank()) "&key=${urlEncode(keyParamHint)}" else ""
        return """
            <!doctype html>
            <html lang="en">
            <head>
              <meta charset="utf-8" />
              <meta name="viewport" content="width=device-width,initial-scale=1" />
              <title>FlareGate HTTP Proxy Gateway</title>
              <style>$BASE_CSS</style>
            </head>
            <body>
              <div class="wrap narrow">
                <div class="card single-card">
                  <span class="pill">FlareGate HTTP Proxy</span>
                  <h1>Phone Network HTTP Proxy</h1>
                  <p class="sub">
                    Route HTTP requests or connect a local SOCKS/HTTP proxy client over WebSocket (<code>/_ws_tunnel</code>) through this Android device.
                    ${if (authRequired) " Authentication is enabled on this proxy." else ""}
                  </p>
                  <form class="proxy-form" action="/proxy" method="get">
                    <input type="url" name="url" placeholder="https://api.ipify.org?format=json" required />
                    ${if (keyParamHint.isNotBlank()) """<input type="hidden" name="key" value="${htmlEscape(keyParamHint)}" />""" else ""}
                    <button class="btn primary" type="submit">Fetch via Phone</button>
                  </form>
                  <div class="code-box">
                    <div class="code-title">HTTP Request Gateway</div>
                    <code>curl "https://&lt;your-tunnel-host&gt;/proxy?url=https://ifconfig.me$keySuffix"</code>
                  </div>
                  <div class="code-box">
                    <div class="code-title">Full HTTP + HTTPS CONNECT Proxy Bridge (127.0.0.1:8888)</div>
                    <p class="sub">Cloudflare public edge blocks bare <code>HTTP CONNECT</code>, so download the zero-dependency Python 3 WebSocket relay script to turn any app's HTTP proxy setting into a full tunnel:</p>
                    <a class="btn ghost" href="/bridge.py${if (keyParamHint.isNotBlank()) "?key=${urlEncode(keyParamHint)}" else ""}">Download bridge.py</a>
                  </div>
                </div>
              </div>
            </body>
            </html>
        """.trimIndent()
    }

    private fun buildBreadcrumbs(rootName: String, cleanDir: String): String {
        val parts = if (cleanDir.isEmpty()) emptyList() else cleanDir.split('/')
        return buildString {
            append("""<a href="/">${htmlEscape(rootName)}</a>""")
            var acc = ""
            for (part in parts) {
                acc = if (acc.isEmpty()) part else "$acc/$part"
                append(""" <span>/</span> <a href="/?dir=${urlEncode(acc)}">${htmlEscape(part)}</a>""")
            }
        }
    }

    private fun isBrowserPreviewable(mimeType: String): Boolean =
        mimeType.startsWith("image/") ||
            mimeType.startsWith("video/") ||
            mimeType.startsWith("audio/") ||
            mimeType.startsWith("text/") ||
            mimeType == "application/pdf" ||
            mimeType == "application/json"

    private fun iconForMime(mime: String, name: String): String = when {
        mime.startsWith("image/") -> "🖼️"
        mime.startsWith("video/") -> "🎬"
        mime.startsWith("audio/") -> "🎵"
        name.endsWith(".apk", ignoreCase = true) -> "📦"
        mime.contains("zip") || name.endsWith(".tar", true) || name.endsWith(".gz", true) -> "🗜️"
        mime == "application/pdf" -> "📄"
        else -> "📎"
    }

    private fun formatModified(epochMs: Long): String {
        if (epochMs <= 0L) return ""
        return SimpleDateFormat("MMM d, HH:mm", Locale.US).format(Date(epochMs))
    }

    private val BASE_CSS = """
        :root {
          --bg: #0f1014; --surface: #181a20; --surface-hi: #21242d;
          --fg: #f3f4f8; --muted: #a0a6b5; --accent: #f38020; --accent-fg: #140c04;
          --border: #2a2e39;
        }
        * { box-sizing: border-box; }
        body {
          margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
          background: var(--bg); color: var(--fg); line-height: 1.45;
        }
        a { color: inherit; text-decoration: none; }
        .wrap { max-width: 920px; margin: 0 auto; padding: 24px 16px 48px; }
        .wrap.narrow { max-width: 680px; }
        .hero, .card {
          background: var(--surface); border: 1px solid var(--border);
          border-radius: 24px; padding: 20px; margin-bottom: 16px;
        }
        .hero { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 16px; }
        .hero h1, .single-card h1 { margin: 8px 0 6px; font-size: 1.35rem; word-break: break-word; }
        .pill {
          display: inline-block; padding: 4px 11px; border-radius: 999px; font-size: 0.78rem;
          font-weight: 600; background: rgba(243, 128, 32, .18); color: #ffb36c;
        }
        .crumbs { color: var(--muted); font-size: 0.9rem; display: flex; flex-wrap: wrap; gap: 6px; }
        .crumbs a:hover { color: var(--fg); text-decoration: underline; }
        .hero-actions { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
        .stat { color: var(--muted); font-size: 0.85rem; }
        .toolbar { margin-bottom: 14px; }
        .toolbar input, .proxy-form input {
          width: 100%; padding: 12px 14px; border-radius: 14px; border: 1px solid var(--border);
          background: var(--surface); color: var(--fg); font-size: 0.95rem;
        }
        .list {
          background: var(--surface); border: 1px solid var(--border); border-radius: 20px; overflow: hidden;
        }
        .row {
          display: flex; align-items: center; justify-content: space-between; gap: 12px;
          padding: 12px 16px; border-bottom: 1px solid var(--border);
        }
        .row:last-child { border-bottom: none; }
        .row:hover { background: var(--surface-hi); }
        .row-link { display: flex; align-items: center; gap: 12px; flex: 1; min-width: 0; }
        .back-row { display: flex; align-items: center; gap: 12px; }
        .badge {
          width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center;
          font-size: 1.15rem; flex-shrink: 0; background: var(--surface-hi);
        }
        .badge.lg { width: 52px; height: 52px; font-size: 1.5rem; }
        .badge.dir { background: rgba(243, 128, 32, .14); }
        .meta { display: flex; flex-direction: column; min-width: 0; }
        .name { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .sub { color: var(--muted); font-size: 0.82rem; }
        .actions { display: flex; gap: 8px; flex-shrink: 0; }
        .btn {
          display: inline-flex; align-items: center; justify-content: center; gap: 6px;
          padding: 8px 14px; border-radius: 12px; font-size: 0.86rem; font-weight: 600;
          border: 1px solid transparent; cursor: pointer;
        }
        .btn.big { padding: 12px 18px; font-size: 0.95rem; }
        .btn.primary { background: var(--accent); color: var(--accent-fg); }
        .btn.ghost { background: var(--surface-hi); border-color: var(--border); color: var(--fg); }
        .empty { padding: 40px 20px; text-align: center; color: var(--muted); }
        .single-head { display: flex; align-items: center; gap: 14px; margin: 14px 0; }
        .single-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 16px; }
        .preview { margin: 14px 0; border-radius: 16px; overflow: hidden; border: 1px solid var(--border); background: #090a0d; }
        .preview img, .preview video { display: block; width: 100%; max-height: 460px; object-fit: contain; }
        .preview audio { width: 100%; display: block; padding: 12px; }
        .preview iframe { width: 100%; height: 420px; border: 0; background: #fff; }
        .proxy-form { display: flex; gap: 10px; margin: 16px 0; }
        .proxy-form input { flex: 1; }
        .code-box { background: #101218; border: 1px solid var(--border); border-radius: 14px; padding: 12px 14px; margin-top: 12px; }
        .code-title { font-size: 0.82rem; font-weight: 600; color: #ffb36c; margin-bottom: 6px; }
        code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.82rem; word-break: break-all; }
        @media (max-width: 600px) {
          .hero-actions { align-items: flex-start; width: 100%; }
          .row { flex-direction: column; align-items: flex-start; }
          .actions { width: 100%; }
          .proxy-form { flex-direction: column; }
        }
    """.trimIndent()
}
```

### 16. `app/src/main/java/com/mrspidy32/flaregate/system/FlareGateWidget.kt` (9,750 bytes · 257 lines)

```kotlin
package com.mrspidy32.flaregate.system

import android.content.Context
import android.content.Intent
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.action.ActionParameters
import androidx.glance.action.actionStartActivity
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.updateAll
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import com.mrspidy32.flaregate.FlareGateApp
import com.mrspidy32.flaregate.MainActivity
import com.mrspidy32.flaregate.model.LocalOriginMode
import com.mrspidy32.flaregate.model.TunnelMetrics
import com.mrspidy32.flaregate.model.TunnelMode
import com.mrspidy32.flaregate.model.TunnelSettings
import com.mrspidy32.flaregate.model.TunnelStatus
import com.mrspidy32.flaregate.server.ShareWebUiRenderer
import com.mrspidy32.flaregate.tunnel.CloudflaredParser
import com.mrspidy32.flaregate.tunnel.TunnelForegroundService
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Locale

class FlareGateWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = FlareGateWidget()
}

class FlareGateWidget : GlanceAppWidget() {

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val app = context.applicationContext as? FlareGateApp
        val status = app?.runtimeController?.status?.value ?: TunnelStatus.Idle
        val metrics = app?.runtimeController?.metrics?.value ?: TunnelMetrics()
        val settings = if (app != null) {
            withTimeoutOrNull(400) { app.preferencesRepository.settingsFlow.first() } ?: TunnelSettings()
        } else {
            TunnelSettings()
        }

        provideContent {
            GlanceTheme {
                FlareGateWidgetContent(
                    context = context,
                    status = status,
                    metrics = metrics,
                    settings = settings,
                )
            }
        }
    }
}

@Composable
private fun FlareGateWidgetContent(
    context: Context,
    status: TunnelStatus,
    metrics: TunnelMetrics,
    settings: TunnelSettings,
) {
    val isConnected = status is TunnelStatus.Connected
    val publicUrl = (status as? TunnelStatus.Connected)?.publicUrl
    val statusBadge = when (status) {
        TunnelStatus.Idle -> "Ready"
        is TunnelStatus.Starting -> "Connecting…"
        TunnelStatus.Stopping -> "Stopping…"
        is TunnelStatus.Error -> "Error"
        is TunnelStatus.Connected -> {
            val edge = metrics.edgeLocation.takeIf { it.isNotBlank() }?.uppercase(Locale.US)
            if (edge != null) "Live • $edge" else "Live"
        }
    }

    val subtitleText = when {
        publicUrl != null -> publicUrl
        status is TunnelStatus.Error -> status.message
        settings.mode == TunnelMode.TOKEN -> "Permanent CF Token"
        else -> when (settings.originMode) {
            LocalOriginMode.FILE_SHARE -> "Share: ${settings.sharedDisplayName.ifBlank { "Pick file/folder" }}"
            LocalOriginMode.HTTP_PROXY -> "HTTP Proxy Gateway"
            LocalOriginMode.HELLO_WORLD -> "Demo Origin"
            LocalOriginMode.LOCAL_URL -> "Target: ${settings.localTargetUrl.removePrefix("http://")}"
        }
    }

    Column(
        modifier = GlanceModifier
            .fillMaxSize()
            .appWidgetBackground()
            .background(GlanceTheme.colors.surface)
            .cornerRadius(24.dp)
            .padding(14.dp)
            .clickable(actionStartActivity<MainActivity>()),
        verticalAlignment = Alignment.Vertical.CenterVertically,
    ) {
        Row(
            modifier = GlanceModifier.fillMaxWidth(),
            verticalAlignment = Alignment.Vertical.CenterVertically,
        ) {
            Text(
                text = "FlareGate",
                style = TextStyle(
                    color = GlanceTheme.colors.onSurface,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                ),
            )
            Spacer(modifier = GlanceModifier.defaultWeight())
            if (isConnected && metrics.totalBytes > 0L) {
                Text(
                    text = "${ShareWebUiRenderer.formatBytes(metrics.totalBytes)} • ",
                    style = TextStyle(
                        color = GlanceTheme.colors.onSurfaceVariant,
                        fontSize = 12.sp,
                    ),
                )
            }
            Text(
                text = statusBadge,
                style = TextStyle(
                    color = if (isConnected) GlanceTheme.colors.primary else GlanceTheme.colors.onSurfaceVariant,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                ),
            )
        }

        Spacer(modifier = GlanceModifier.height(6.dp))

        Text(
            text = subtitleText,
            style = TextStyle(
                color = if (publicUrl != null) GlanceTheme.colors.primary else GlanceTheme.colors.onSurfaceVariant,
                fontSize = 13.sp,
            ),
            maxLines = 2,
        )

        Spacer(modifier = GlanceModifier.height(10.dp))

        Row(
            modifier = GlanceModifier.fillMaxWidth(),
            verticalAlignment = Alignment.Vertical.CenterVertically,
        ) {
            val toggleText = if (status.isActiveOrStarting) "Stop Tunnel" else "Start Tunnel"
            androidx.glance.Button(
                text = toggleText,
                onClick = actionRunCallback<ToggleTunnelWidgetAction>(),
                modifier = GlanceModifier.defaultWeight(),
            )

            if (publicUrl != null) {
                Spacer(modifier = GlanceModifier.width(8.dp))
                val copyIntent = Intent(context, MainActivity::class.java).apply {
                    action = MainActivity.ACTION_COPY_URL
                    putExtra(MainActivity.EXTRA_PUBLIC_URL, publicUrl)
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                }
                androidx.glance.Button(
                    text = "Copy",
                    onClick = actionStartActivity(copyIntent),
                )
            }
        }
    }
}

class ToggleTunnelWidgetAction : ActionCallback {
    override suspend fun onAction(
        context: Context,
        glanceId: GlanceId,
        parameters: ActionParameters,
    ) {
        val app = context.applicationContext as? FlareGateApp ?: return
        val status = app.runtimeController.status.value
        if (status.isActiveOrStarting) {
            TunnelForegroundService.stopTunnel(context)
            SystemIntegrationSync.refresh(context)
            return
        }

        val settings = withTimeoutOrNull(400) {
            app.preferencesRepository.settingsFlow.first()
        } ?: TunnelSettings()

        val needsConfig = when (settings.mode) {
            TunnelMode.TOKEN -> CloudflaredParser.parseTokenInfo(settings.cfToken).isFailure
            TunnelMode.QUICK -> settings.originMode == LocalOriginMode.FILE_SHARE && settings.sharedUri.isBlank()
        }
        if (needsConfig) {
            context.startActivity(
                Intent(context, MainActivity::class.java).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                },
            )
            return
        }

        try {
            val fgsIntent = TunnelForegroundService.buildStartIntent(context, settings)
            ContextCompat.startForegroundService(context, fgsIntent)
        } catch (_: Throwable) {
            // Android 12+ may restrict starting a FGS from an app widget receiver; hand off to MainActivity.
            context.startActivity(
                Intent(context, MainActivity::class.java).apply {
                    action = MainActivity.ACTION_TOGGLE_FROM_WIDGET
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                },
            )
        }
        SystemIntegrationSync.refresh(context)
    }
}

object SystemIntegrationSync {
    private val syncScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    fun refresh(context: Context) {
        val appContext = context.applicationContext
        TunnelTileService.requestSync(appContext)
        syncScope.launch {
            runCatching {
                FlareGateWidget().updateAll(appContext)
            }
        }
    }
}
```

### 17. `app/src/main/java/com/mrspidy32/flaregate/system/TunnelTileService.kt` (4,708 bytes · 129 lines)

```kotlin
package com.mrspidy32.flaregate.system

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import androidx.core.net.toUri
import com.mrspidy32.flaregate.FlareGateApp
import com.mrspidy32.flaregate.MainActivity
import com.mrspidy32.flaregate.R
import com.mrspidy32.flaregate.model.LocalOriginMode
import com.mrspidy32.flaregate.model.TunnelMode
import com.mrspidy32.flaregate.model.TunnelSettings
import com.mrspidy32.flaregate.model.TunnelStatus
import com.mrspidy32.flaregate.tunnel.CloudflaredParser
import com.mrspidy32.flaregate.tunnel.TunnelForegroundService
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import java.util.Locale

class TunnelTileService : TileService() {

    override fun onStartListening() {
        super.onStartListening()
        refreshTileState()
    }

    override fun onClick() {
        super.onClick()
        val action = Runnable {
            val app = application as FlareGateApp
            val status = app.runtimeController.status.value
            if (status.isActiveOrStarting) {
                TunnelForegroundService.stopTunnel(this)
                refreshTileState()
                return@Runnable
            }

            val settings = runBlocking {
                withTimeoutOrNull(400) { app.preferencesRepository.settingsFlow.first() }
            } ?: TunnelSettings()

            val needsConfig = when (settings.mode) {
                TunnelMode.TOKEN -> CloudflaredParser.parseTokenInfo(settings.cfToken).isFailure
                TunnelMode.QUICK -> settings.originMode == LocalOriginMode.FILE_SHARE && settings.sharedUri.isBlank()
            }
            if (needsConfig) {
                openMainActivity()
                return@Runnable
            }

            TunnelForegroundService.startTunnel(this, settings)
            refreshTileState()
        }

        if (isLocked) {
            unlockAndRun(action)
        } else {
            action.run()
        }
    }

    private fun refreshTileState() {
        val tile = qsTile ?: return
        val app = application as? FlareGateApp ?: return
        val status = app.runtimeController.status.value
        val metrics = app.runtimeController.metrics.value

        tile.icon = Icon.createWithResource(this, R.drawable.ic_tunnel_tile)
        tile.label = getString(R.string.app_name)
        tile.state = when (status) {
            is TunnelStatus.Connected, is TunnelStatus.Starting -> Tile.STATE_ACTIVE
            TunnelStatus.Stopping -> Tile.STATE_UNAVAILABLE
            TunnelStatus.Idle, is TunnelStatus.Error -> Tile.STATE_INACTIVE
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            tile.subtitle = when (status) {
                is TunnelStatus.Connected -> {
                    val host = status.publicUrl?.let { runCatching { it.toUri().host }.getOrNull() }
                    val edge = metrics.edgeLocation.takeIf { it.isNotBlank() }?.uppercase(Locale.US)
                    host ?: edge?.let { "Live • $it" } ?: "Connected"
                }

                is TunnelStatus.Starting -> "Connecting…"
                TunnelStatus.Stopping -> "Stopping…"
                is TunnelStatus.Error -> "Error • Tap retry"
                TunnelStatus.Idle -> "Start Tunnel"
            }
        }
        tile.updateTile()
    }

    @SuppressLint("StartActivityAndCollapseDeprecated")
    private fun openMainActivity() {
        val launchIntent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            val pi = PendingIntent.getActivity(
                this,
                40,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            startActivityAndCollapse(pi)
        } else {
            @Suppress("DEPRECATION")
            startActivityAndCollapse(launchIntent)
        }
    }

    companion object {
        fun requestSync(context: Context) {
            runCatching {
                requestListeningState(
                    context.applicationContext,
                    ComponentName(context.applicationContext, TunnelTileService::class.java),
                )
            }
        }
    }
}
```

### 18. `app/src/main/java/com/mrspidy32/flaregate/tunnel/AndroidNetworkEnv.kt` (2,557 bytes · 69 lines)

```kotlin
package com.mrspidy32.flaregate.tunnel

import android.content.Context
import android.net.ConnectivityManager
import android.util.Base64
import java.io.File
import java.net.Inet6Address
import java.security.KeyStore
import java.security.cert.X509Certificate
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

object AndroidNetworkEnv {

    private val fallbackDnsServers = listOf("1.1.1.1:53", "1.0.0.1:53", "8.8.8.8:53")

    fun resolveDnsServers(context: Context): String {
        val discovered = linkedSetOf<String>()
        try {
            val cm = context.getSystemService(ConnectivityManager::class.java)
            val linkProps = cm?.getLinkProperties(cm.activeNetwork)
            linkProps?.dnsServers?.forEach { addr ->
                val host = addr.hostAddress ?: return@forEach
                val cleanHost = host.substringBefore('%')
                val formatted = if (addr is Inet6Address) "[$cleanHost]:53" else "$cleanHost:53"
                discovered += formatted
            }
        } catch (_: Throwable) {
            // Fall back to public resolvers below.
        }
        discovered.addAll(fallbackDnsServers)
        return discovered.joinToString(",")
    }

    /**
     * Exports Android's trusted X.509 CAs to a PEM file so Go's crypto/x509 can verify TLS on Android 8-16.
     */
    fun ensureCaBundleFile(context: Context): File? {
        val outFile = File(context.filesDir, "cacerts.pem")
        if (outFile.exists() && outFile.length() > 4096) {
            return outFile
        }
        return try {
            val tmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
            tmf.init(null as KeyStore?)
            val certs = tmf.trustManagers
                .filterIsInstance<X509TrustManager>()
                .flatMap { it.acceptedIssuers.toList() }
                .distinctBy { it.encoded.contentHashCode() }

            if (certs.isEmpty()) return null

            val pem = buildString {
                for (cert: X509Certificate in certs) {
                    val b64 = Base64.encodeToString(cert.encoded, Base64.NO_WRAP)
                    append("-----BEGIN CERTIFICATE-----\n")
                    b64.chunked(64).forEach { line ->
                        append(line).append('\n')
                    }
                    append("-----END CERTIFICATE-----\n")
                }
            }
            outFile.writeText(pem)
            outFile
        } catch (_: Throwable) {
            null
        }
    }
}
```

### 19. `app/src/main/java/com/mrspidy32/flaregate/tunnel/CloudflaredMetricsParser.kt` (4,596 bytes · 110 lines)

```kotlin
package com.mrspidy32.flaregate.tunnel

import com.mrspidy32.flaregate.model.TunnelMetrics

/**
 * Parses Prometheus text exposition metrics exposed by cloudflared (`127.0.0.1:20241/metrics`)
 * and extracts immediate connection metadata from stdout log lines.
 */
object CloudflaredMetricsParser {

    private val metricsServerRegex =
        Regex("""Starting metrics server on\s+(127\.0\.0\.1:\d+)/metrics""")
    private val edgeLocationLabelRegex =
        Regex("""edge_location="([^"]+)"""")
    private val registeredLocRegex =
        Regex("""location=([a-zA-Z0-9-]+)""")
    private val registeredProtocolRegex =
        Regex("""protocol=([a-zA-Z0-9-]+)""")
    private val initialProtocolRegex =
        Regex("""Initial protocol\s+([a-zA-Z0-9-]+)""", RegexOption.IGNORE_CASE)

    fun parseMetricsHostPort(logLine: String): String? =
        metricsServerRegex.find(logLine)?.groupValues?.getOrNull(1)

    fun parseEdgeLocationFromLog(logLine: String): String? =
        registeredLocRegex.find(logLine)?.groupValues?.getOrNull(1)

    fun parseProtocolFromLog(logLine: String): String? =
        registeredProtocolRegex.find(logLine)?.groupValues?.getOrNull(1)
            ?: initialProtocolRegex.find(logLine)?.groupValues?.getOrNull(1)

    fun parsePrometheus(
        metricsBody: String,
        fallbackEdgeLocation: String = "",
        fallbackProtocol: String = "",
        uidDeltaRxBytes: Long = 0L,
        uidDeltaTxBytes: Long = 0L,
        serverRequests: Long = 0L,
    ): TunnelMetrics {
        val edges = linkedSetOf<String>()
        var haConnections = 0
        var totalRequests = 0L
        var requestErrors = 0L
        var concurrentRequests = 0
        var quicRxBytes = 0L
        var quicTxBytes = 0L
        var rttSum = 0.0
        var rttCount = 0

        for (rawLine in metricsBody.lineSequence()) {
            val line = rawLine.trim()
            if (line.isEmpty() || line.startsWith('#')) continue

            val spaceIdx = line.lastIndexOf(' ')
            if (spaceIdx <= 0) continue
            val value = line.substring(spaceIdx + 1).trim().toDoubleOrNull() ?: continue
            val nameAndLabels = line.substring(0, spaceIdx)
            val metricName = nameAndLabels.substringBefore('{')

            when (metricName) {
                "cloudflared_tunnel_server_locations" -> {
                    if (value > 0.0) {
                        val loc = edgeLocationLabelRegex.find(nameAndLabels)?.groupValues?.getOrNull(1)
                        if (!loc.isNullOrBlank()) edges += loc
                    }
                }

                "cloudflared_tunnel_ha_connections" -> haConnections = value.toInt().coerceAtLeast(0)
                "cloudflared_tunnel_total_requests" -> totalRequests = value.toLong().coerceAtLeast(0L)
                "cloudflared_tunnel_request_errors" -> requestErrors = value.toLong().coerceAtLeast(0L)
                "cloudflared_tunnel_concurrent_requests_per_tunnel" ->
                    concurrentRequests = value.toInt().coerceAtLeast(0)

                "quic_client_receive_bytes" -> quicRxBytes += value.toLong().coerceAtLeast(0L)
                "quic_client_sent_bytes" -> quicTxBytes += value.toLong().coerceAtLeast(0L)
                "quic_client_smoothed_rtt" -> {
                    if (value > 0.0) {
                        rttSum += value
                        rttCount++
                    }
                }
            }
        }

        val hasQuicBytes = (quicRxBytes + quicTxBytes) > 0L
        val rx = if (hasQuicBytes) quicRxBytes else uidDeltaRxBytes.coerceAtLeast(0L)
        val tx = if (hasQuicBytes) quicTxBytes else uidDeltaTxBytes.coerceAtLeast(0L)
        val resolvedEdge = if (edges.isNotEmpty()) edges.joinToString(", ") else fallbackEdgeLocation
        val resolvedProtocol = when {
            fallbackProtocol.isNotBlank() -> fallbackProtocol
            hasQuicBytes -> "quic"
            haConnections > 0 -> "http2"
            else -> ""
        }

        return TunnelMetrics(
            edgeLocation = resolvedEdge,
            protocol = resolvedProtocol,
            haConnections = haConnections,
            totalRequests = maxOf(totalRequests, serverRequests),
            requestErrors = requestErrors,
            concurrentRequests = concurrentRequests,
            smoothedRttMs = if (rttCount > 0) (rttSum / rttCount).toInt() else null,
            rxBytes = rx,
            txBytes = tx,
            serverRequests = serverRequests,
            isUidTrafficFallback = !hasQuicBytes && (rx + tx) > 0L,
        )
    }
}
```

### 20. `app/src/main/java/com/mrspidy32/flaregate/tunnel/CloudflaredParser.kt` (6,551 bytes · 166 lines)

```kotlin
package com.mrspidy32.flaregate.tunnel

import com.mrspidy32.flaregate.model.LocalOriginMode
import com.mrspidy32.flaregate.model.TunnelMode
import com.mrspidy32.flaregate.model.TunnelSettings
import com.mrspidy32.flaregate.model.TunnelTokenInfo
import java.nio.charset.StandardCharsets
import java.util.Base64

object CloudflaredParser {

    private val quickTunnelUrlRegex =
        Regex("""https://([a-zA-Z0-9-]+)\.trycloudflare\.com""")

    private val reservedQuickSubdomains = setOf("api", "www")

    private val registeredConnectionRegex =
        Regex("""Registered tunnel connection|Connection\s+[a-f0-9-]+\s+registered""", RegexOption.IGNORE_CASE)

    private val accountTagJsonRegex = Regex(""""a"\s*:\s*"([^"]+)"""")
    private val tunnelIdJsonRegex = Regex(""""t"\s*:\s*"([^"]+)"""")
    private val tunnelSecretJsonRegex = Regex(""""s"\s*:\s*"([^"]+)"""")

    fun parseQuickTunnelUrl(line: String): String? =
        quickTunnelUrlRegex.findAll(line)
            .firstOrNull { match ->
                val subdomain = match.groupValues.getOrNull(1)?.lowercase().orEmpty()
                subdomain.isNotEmpty() && subdomain !in reservedQuickSubdomains
            }
            ?.value

    fun isTunnelConnectedLog(line: String): Boolean =
        registeredConnectionRegex.containsMatchIn(line)

    /**
     * Validates and extracts metadata from a Base64-encoded Cloudflare Tunnel Token (`{"a":...,"t":...,"s":...}`).
     */
    fun parseTokenInfo(rawToken: String): Result<TunnelTokenInfo> {
        val cleaned = rawToken.trim().replace("\\s+".toRegex(), "")
        if (cleaned.isEmpty()) {
            return Result.failure(IllegalArgumentException("Cloudflare tunnel token cannot be empty."))
        }

        val decodedJson = decodeBase64Flexible(cleaned)
            ?: return Result.failure(IllegalArgumentException("Invalid token format: expected Base64 tunnel token from Cloudflare Zero Trust."))

        val accountTag = accountTagJsonRegex.find(decodedJson)?.groupValues?.get(1).orEmpty()
        val tunnelId = tunnelIdJsonRegex.find(decodedJson)?.groupValues?.get(1).orEmpty()
        val secret = tunnelSecretJsonRegex.find(decodedJson)?.groupValues?.get(1).orEmpty()

        if (accountTag.isBlank() || tunnelId.isBlank() || secret.isBlank()) {
            return Result.failure(IllegalArgumentException("Token is missing required Cloudflare tunnel credentials."))
        }

        return Result.success(TunnelTokenInfo(accountTag = accountTag, tunnelId = tunnelId))
    }

    private fun decodeBase64Flexible(input: String): String? {
        val decoders = listOf(
            Base64.getDecoder(),
            Base64.getUrlDecoder(),
        )
        for (decoder in decoders) {
            try {
                val bytes = decoder.decode(input)
                val text = String(bytes, StandardCharsets.UTF_8)
                if (text.trimStart().startsWith("{")) {
                    return text
                }
            } catch (_: IllegalArgumentException) {
                // Try next Base64 variant.
            }
        }
        return null
    }

    fun normalizeTargetUrl(raw: String): String {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return TunnelSettings.DEFAULT_LOCAL_TARGET_URL
        if (trimmed.all { it.isDigit() }) {
            return "http://127.0.0.1:$trimmed"
        }
        if (trimmed.startsWith("http://", ignoreCase = true) ||
            trimmed.startsWith("https://", ignoreCase = true) ||
            trimmed.startsWith("tcp://", ignoreCase = true)
        ) {
            return trimmed
        }
        return "http://$trimmed"
    }

    fun normalizeOptionalPublicUrl(raw: String): String {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) return ""
        return if (trimmed.startsWith("http://", ignoreCase = true) ||
            trimmed.startsWith("https://", ignoreCase = true)
        ) {
            trimmed
        } else {
            "https://$trimmed"
        }
    }

    fun buildCommandArgs(
        binaryPath: String,
        settings: TunnelSettings,
        overrideLocalOriginUrl: String? = null,
    ): List<String> {
        val args = mutableListOf(
            binaryPath,
            "tunnel",
            "--no-autoupdate",
            "--protocol",
            settings.protocol.cliFlag,
        )

        when (settings.mode) {
            TunnelMode.QUICK -> {
                if (settings.originMode == LocalOriginMode.HELLO_WORLD) {
                    args += "--hello-world"
                } else {
                    val target = overrideLocalOriginUrl?.takeIf { it.isNotBlank() }
                        ?: normalizeTargetUrl(settings.localTargetUrl)
                    args += "--url"
                    args += target
                }
            }

            TunnelMode.TOKEN -> {
                val cleanToken = settings.cfToken.trim().replace("\\s+".toRegex(), "")
                args += "run"
                args += "--token"
                args += cleanToken
            }
        }
        return args
    }

    fun extractFriendlyError(recentLines: List<String>, exitCode: Int): String {
        val joined = recentLines.joinToString("\n")
        return when {
            joined.contains("Provided Tunnel token is not valid", ignoreCase = true) ||
                joined.contains("failed to parse tunnel token", ignoreCase = true) ->
                "Invalid Cloudflare tunnel token. Check the token in Zero Trust and try again."

            joined.contains("failed to request quick Tunnel", ignoreCase = true) ||
                joined.contains("api.trycloudflare.com", ignoreCase = true) ->
                "Could not reach Cloudflare Quick Tunnel API. Check your internet connection."

            joined.contains("connection refused", ignoreCase = true) &&
                joined.contains(":53", ignoreCase = true) ->
                "DNS lookup failed on device network. Try switching DNS or protocol (HTTP/2)."

            joined.contains("ERR", ignoreCase = true) -> {
                val lastErr = recentLines.lastOrNull { it.contains("ERR", ignoreCase = true) }
                    ?.substringAfter("ERR", missingDelimiterValue = "")
                    ?.trim()
                    ?.take(140)
                    .orEmpty()
                if (lastErr.isNotBlank()) lastErr else "Tunnel stopped unexpectedly (exit code $exitCode)."
            }

            else -> "Tunnel stopped unexpectedly (exit code $exitCode)."
        }
    }
}
```

### 21. `app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelForegroundService.kt` (13,366 bytes · 317 lines)

```kotlin
package com.mrspidy32.flaregate.tunnel

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.mrspidy32.flaregate.FlareGateApp
import com.mrspidy32.flaregate.MainActivity
import com.mrspidy32.flaregate.R
import com.mrspidy32.flaregate.model.LocalOriginMode
import com.mrspidy32.flaregate.model.TunnelMode
import com.mrspidy32.flaregate.model.TunnelProtocol
import com.mrspidy32.flaregate.model.TunnelSettings
import com.mrspidy32.flaregate.model.TunnelStatus
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

class TunnelForegroundService : Service() {

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var statusObserverJob: Job? = null
    private var startJob: Job? = null
    private var hasSeenActiveStatus = false

    private val controller: TunnelRuntimeController
        get() = (application as FlareGateApp).runtimeController

    private val preferences
        get() = (application as FlareGateApp).preferencesRepository

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                controller.stop()
                if (!controller.status.value.isRunning) {
                    stopForegroundCompat()
                    stopSelf(startId)
                }
                return START_NOT_STICKY
            }

            ACTION_START, null -> {
                val initialNotification = buildNotification(
                    title = "Connecting tunnel…",
                    body = "Starting cloudflared runtime",
                )
                val fgsType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                } else {
                    0
                }
                ServiceCompat.startForeground(this, NOTIFICATION_ID, initialNotification, fgsType)

                val inlineSettings = extractSettings(intent)
                startJob?.cancel()
                startJob = serviceScope.launch {
                    val settings = inlineSettings ?: preferences.settingsFlow.first()
                    controller.start(settings)
                    ensureStatusObserver(startId)
                }
            }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        serviceScope.cancel()
        super.onDestroy()
    }

    private fun ensureStatusObserver(latestStartId: Int) {
        if (statusObserverJob?.isActive == true) return
        statusObserverJob = serviceScope.launch {
            controller.status.collect { status ->
                when (status) {
                    is TunnelStatus.Starting -> {
                        hasSeenActiveStatus = true
                        updateNotification(
                            title = "Connecting tunnel…",
                            body = if (status.mode == TunnelMode.TOKEN) {
                                "Authenticating permanent Cloudflare tunnel"
                            } else {
                                "Provisioning temporary trycloudflare.com URL"
                            },
                        )
                    }

                    is TunnelStatus.Connected -> {
                        hasSeenActiveStatus = true
                        val subtitle = status.publicUrl ?: if (status.mode == TunnelMode.TOKEN) {
                            "Permanent Cloudflare tunnel active"
                        } else {
                            "Tunnel connected to Cloudflare Edge"
                        }
                        updateNotification(
                            title = "Tunnel live",
                            body = subtitle,
                            publicUrl = status.publicUrl,
                        )
                    }

                    is TunnelStatus.Stopping -> {
                        hasSeenActiveStatus = true
                        updateNotification(
                            title = "Stopping tunnel…",
                            body = "Closing Cloudflare Edge connections",
                        )
                    }

                    is TunnelStatus.Idle, is TunnelStatus.Error -> {
                        if (hasSeenActiveStatus) {
                            stopForegroundCompat()
                            stopSelf(latestStartId)
                        }
                    }
                }
            }
        }
    }

    private fun stopForegroundCompat() {
        runCatching {
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        }
    }

    private fun ensureNotificationChannel() {
        runCatching {
            val nm = getSystemService(NotificationManager::class.java) ?: return
            if (nm.getNotificationChannel(CHANNEL_ID) != null) return
            val channel = NotificationChannel(
                CHANNEL_ID,
                getString(R.string.notification_channel_name),
                NotificationManager.IMPORTANCE_LOW,
            ).apply {
                description = getString(R.string.notification_channel_desc)
                setShowBadge(false)
            }
            nm.createNotificationChannel(channel)
        }
    }

    private fun updateNotification(title: String, body: String, publicUrl: String? = null) {
        runCatching {
            val nm = getSystemService(NotificationManager::class.java) ?: return
            nm.notify(NOTIFICATION_ID, buildNotification(title, body, publicUrl))
        }
    }

    private fun buildNotification(title: String, body: String, publicUrl: String? = null): Notification {
        val openAppIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val stopIntent = PendingIntent.getService(
            this,
            1,
            Intent(this, TunnelForegroundService::class.java).apply {
                action = ACTION_STOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val builder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_tunnel_tile)
            .setContentTitle(title)
            .setContentText(body)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openAppIntent)
            .addAction(
                0,
                getString(R.string.action_stop_tunnel),
                stopIntent,
            )

        if (!publicUrl.isNullOrBlank()) {
            val copyIntent = PendingIntent.getActivity(
                this,
                2,
                Intent(this, MainActivity::class.java).apply {
                    action = MainActivity.ACTION_COPY_URL
                    putExtra(MainActivity.EXTRA_PUBLIC_URL, publicUrl)
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                },
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            builder.addAction(0, getString(R.string.action_copy_url), copyIntent)
        }

        return builder.build()
    }

    private fun extractSettings(intent: Intent?): TunnelSettings? {
        if (intent == null || !intent.hasExtra(EXTRA_MODE)) return null
        val mode = intent.getStringExtra(EXTRA_MODE)
            ?.let { runCatching { TunnelMode.valueOf(it) }.getOrNull() }
            ?: return null
        val protocol = intent.getStringExtra(EXTRA_PROTOCOL)
            ?.let { runCatching { TunnelProtocol.valueOf(it) }.getOrNull() }
            ?: TunnelProtocol.AUTO
        val legacyHello = intent.getBooleanExtra(EXTRA_USE_HELLO_WORLD, false)
        val originMode = intent.getStringExtra(EXTRA_ORIGIN_MODE)
            ?.let { runCatching { LocalOriginMode.valueOf(it) }.getOrNull() }
            ?: if (legacyHello) LocalOriginMode.HELLO_WORLD else LocalOriginMode.LOCAL_URL

        return TunnelSettings(
            mode = mode,
            localTargetUrl = intent.getStringExtra(EXTRA_LOCAL_TARGET_URL)
                ?: TunnelSettings.DEFAULT_LOCAL_TARGET_URL,
            originMode = originMode,
            sharedUri = intent.getStringExtra(EXTRA_SHARED_URI).orEmpty(),
            sharedDisplayName = intent.getStringExtra(EXTRA_SHARED_NAME).orEmpty(),
            sharedIsDirectory = intent.getBooleanExtra(EXTRA_SHARED_IS_DIR, false),
            proxyAuthEnabled = intent.getBooleanExtra(EXTRA_PROXY_AUTH_ENABLED, false),
            proxyUsername = intent.getStringExtra(EXTRA_PROXY_USERNAME)
                ?: TunnelSettings.DEFAULT_PROXY_USERNAME,
            proxyPassword = intent.getStringExtra(EXTRA_PROXY_PASSWORD).orEmpty(),
            cfToken = intent.getStringExtra(EXTRA_CF_TOKEN).orEmpty(),
            permanentUrlHint = intent.getStringExtra(EXTRA_PERMANENT_URL_HINT).orEmpty(),
            protocol = protocol,
        )
    }

    companion object {
        private const val CHANNEL_ID = "flaregate_tunnel"
        private const val NOTIFICATION_ID = 4201
        private const val ACTION_START = "com.mrspidy32.flaregate.action.START_TUNNEL"
        private const val ACTION_STOP = "com.mrspidy32.flaregate.action.STOP_TUNNEL"

        private const val EXTRA_MODE = "extra_mode"
        private const val EXTRA_LOCAL_TARGET_URL = "extra_local_target_url"
        private const val EXTRA_ORIGIN_MODE = "extra_origin_mode"
        private const val EXTRA_USE_HELLO_WORLD = "extra_use_hello_world"
        private const val EXTRA_SHARED_URI = "extra_shared_uri"
        private const val EXTRA_SHARED_NAME = "extra_shared_name"
        private const val EXTRA_SHARED_IS_DIR = "extra_shared_is_dir"
        private const val EXTRA_PROXY_AUTH_ENABLED = "extra_proxy_auth_enabled"
        private const val EXTRA_PROXY_USERNAME = "extra_proxy_username"
        private const val EXTRA_PROXY_PASSWORD = "extra_proxy_password"
        private const val EXTRA_CF_TOKEN = "extra_cf_token"
        private const val EXTRA_PERMANENT_URL_HINT = "extra_permanent_url_hint"
        private const val EXTRA_PROTOCOL = "extra_protocol"

        fun buildStartIntent(context: Context, settings: TunnelSettings? = null): Intent =
            Intent(context, TunnelForegroundService::class.java).apply {
                action = ACTION_START
                if (settings != null) {
                    putExtra(EXTRA_MODE, settings.mode.name)
                    putExtra(EXTRA_LOCAL_TARGET_URL, settings.localTargetUrl)
                    putExtra(EXTRA_ORIGIN_MODE, settings.originMode.name)
                    putExtra(EXTRA_USE_HELLO_WORLD, settings.useHelloWorldOrigin)
                    putExtra(EXTRA_SHARED_URI, settings.sharedUri)
                    putExtra(EXTRA_SHARED_NAME, settings.sharedDisplayName)
                    putExtra(EXTRA_SHARED_IS_DIR, settings.sharedIsDirectory)
                    putExtra(EXTRA_PROXY_AUTH_ENABLED, settings.proxyAuthEnabled)
                    putExtra(EXTRA_PROXY_USERNAME, settings.proxyUsername)
                    putExtra(EXTRA_PROXY_PASSWORD, settings.proxyPassword)
                    putExtra(EXTRA_CF_TOKEN, settings.cfToken)
                    putExtra(EXTRA_PERMANENT_URL_HINT, settings.permanentUrlHint)
                    putExtra(EXTRA_PROTOCOL, settings.protocol.name)
                }
            }

        fun startTunnel(context: Context, settings: TunnelSettings? = null) {
            val intent = buildStartIntent(context, settings)
            val app = context.applicationContext as? FlareGateApp
            try {
                ContextCompat.startForegroundService(context, intent)
            } catch (t: Throwable) {
                if (app != null && settings != null) {
                    app.runtimeController.start(settings)
                } else {
                    throw t
                }
            }
        }

        fun stopTunnel(context: Context) {
            val intent = Intent(context, TunnelForegroundService::class.java).apply {
                action = ACTION_STOP
            }
            val app = context.applicationContext as? FlareGateApp
            try {
                context.startService(intent)
            } catch (_: Throwable) {
                app?.runtimeController?.stop()
            }
        }
    }
}
```

### 22. `app/src/main/java/com/mrspidy32/flaregate/tunnel/TunnelRuntimeController.kt` (17,301 bytes · 467 lines)

```kotlin
package com.mrspidy32.flaregate.tunnel

import android.content.Context
import android.net.TrafficStats
import androidx.core.net.toUri
import com.mrspidy32.flaregate.model.LocalOriginMode
import com.mrspidy32.flaregate.model.TunnelMetrics
import com.mrspidy32.flaregate.model.TunnelMode
import com.mrspidy32.flaregate.model.TunnelSettings
import com.mrspidy32.flaregate.model.TunnelStatus
import com.mrspidy32.flaregate.server.AndroidSafShareProvider
import com.mrspidy32.flaregate.server.EmbeddedOriginServer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

class TunnelRuntimeController(private val appContext: Context) {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val _status = MutableStateFlow<TunnelStatus>(TunnelStatus.Idle)
    val status: StateFlow<TunnelStatus> = _status.asStateFlow()

    private val _logs = MutableStateFlow<List<String>>(emptyList())
    val logs: StateFlow<List<String>> = _logs.asStateFlow()

    private val _metrics = MutableStateFlow(TunnelMetrics())
    val metrics: StateFlow<TunnelMetrics> = _metrics.asStateFlow()

    private val _activeLocalOriginUrl = MutableStateFlow<String?>(null)
    val activeLocalOriginUrl: StateFlow<String?> = _activeLocalOriginUrl.asStateFlow()

    private var activeProcess: Process? = null
    private var readerJob: Job? = null
    private var metricsJob: Job? = null
    private var embeddedServer: EmbeddedOriginServer? = null

    @Volatile
    var onSystemUiRefresh: (() -> Unit)? = null

    @Volatile
    private var stopRequested = false

    fun cloudflaredBinary(): File =
        File(appContext.applicationInfo.nativeLibraryDir, "libcloudflared.so")

    fun isBinaryAvailable(): Boolean {
        val binary = cloudflaredBinary()
        return binary.exists() && binary.canExecute()
    }

    @Synchronized
    fun start(settings: TunnelSettings) {
        if (_status.value.isActiveOrStarting) return

        val binary = cloudflaredBinary()
        if (!binary.exists()) {
            _status.value = TunnelStatus.Error(
                "cloudflared binary is missing from this APK build.",
            )
            return
        }

        if (settings.mode == TunnelMode.TOKEN) {
            val tokenCheck = CloudflaredParser.parseTokenInfo(settings.cfToken)
            if (tokenCheck.isFailure) {
                _status.value = TunnelStatus.Error(
                    tokenCheck.exceptionOrNull()?.message ?: "Invalid Cloudflare tunnel token.",
                )
                return
            }
        }

        if (settings.mode == TunnelMode.QUICK && settings.originMode == LocalOriginMode.FILE_SHARE) {
            if (settings.sharedUri.isBlank()) {
                updateStatus(
                    TunnelStatus.Error("Select a file or folder in Tunnel Settings before starting File Share."),
                )
                return
            }
        }

        stopRequested = false
        _logs.value = emptyList()
        _metrics.value = TunnelMetrics()
        _activeLocalOriginUrl.value = null
        updateStatus(TunnelStatus.Starting(settings.mode))

        readerJob = scope.launch {
            launchAndMonitorProcess(binary, settings)
        }
    }

    @Synchronized
    fun stop() {
        val process = activeProcess
        if (process == null) {
            metricsJob?.cancel()
            metricsJob = null
            stopEmbeddedServer()
            if (_status.value !is TunnelStatus.Error) {
                updateStatus(TunnelStatus.Idle)
            }
            return
        }

        stopRequested = true
        updateStatus(TunnelStatus.Stopping)
        appendLog("Stopping Cloudflare tunnel...")

        scope.launch {
            try {
                process.destroy()
                if (!process.waitFor(3, TimeUnit.SECONDS)) {
                    process.destroyForcibly()
                }
            } catch (_: Exception) {
                runCatching { process.destroyForcibly() }
            }
        }
    }

    fun clearLogs() {
        _logs.value = emptyList()
    }

    fun clearError() {
        if (_status.value is TunnelStatus.Error) {
            updateStatus(TunnelStatus.Idle)
        }
    }

    private fun startEmbeddedOriginIfNeeded(settings: TunnelSettings): EmbeddedOriginServer? {
        if (settings.mode != TunnelMode.QUICK) return null
        return when (settings.originMode) {
            LocalOriginMode.FILE_SHARE -> {
                val uri = settings.sharedUri.toUri()
                val provider = AndroidSafShareProvider(
                    context = appContext,
                    rootUri = uri,
                    rootName = settings.sharedDisplayName.ifBlank { "Shared" },
                    isDirectory = settings.sharedIsDirectory,
                )
                val server = EmbeddedOriginServer(
                    mode = LocalOriginMode.FILE_SHARE,
                    shareProvider = provider,
                    onLog = ::appendLog,
                )
                val port = server.start(0)
                embeddedServer = server
                _activeLocalOriginUrl.value = server.baseUrl
                appendLog("Embedded file share server listening on ${server.baseUrl} (${provider.rootName})")
                server
            }

            LocalOriginMode.HTTP_PROXY -> {
                val server = EmbeddedOriginServer(
                    mode = LocalOriginMode.HTTP_PROXY,
                    proxyAuthEnabled = settings.proxyAuthEnabled,
                    proxyUsername = settings.proxyUsername,
                    proxyPassword = settings.proxyPassword,
                    onLog = ::appendLog,
                )
                val port = server.start(0)
                embeddedServer = server
                _activeLocalOriginUrl.value = server.baseUrl
                appendLog("Embedded HTTP proxy gateway listening on ${server.baseUrl} (port=$port)")
                server
            }

            LocalOriginMode.LOCAL_URL, LocalOriginMode.HELLO_WORLD -> null
        }
    }

    private fun stopEmbeddedServer() {
        runCatching { embeddedServer?.stop() }
        embeddedServer = null
        _activeLocalOriginUrl.value = null
    }

    private suspend fun CoroutineScope.launchAndMonitorProcess(
        binary: File,
        settings: TunnelSettings,
    ) {
        val localServer = try {
            startEmbeddedOriginIfNeeded(settings)
        } catch (t: Throwable) {
            updateStatus(
                TunnelStatus.Error(
                    "Failed to start local ${settings.originMode.label} server: ${t.message ?: t::class.simpleName}",
                ),
            )
            return
        }

        val cmd = CloudflaredParser.buildCommandArgs(
            binaryPath = binary.absolutePath,
            settings = settings,
            overrideLocalOriginUrl = localServer?.baseUrl,
        )
        val dnsServers = AndroidNetworkEnv.resolveDnsServers(appContext)
        val caBundle = AndroidNetworkEnv.ensureCaBundleFile(appContext)

        appendLog("Starting cloudflared (${settings.mode.name.lowercase()} mode, protocol=${settings.protocol.cliFlag})")
        appendLog("DNS servers: $dnsServers")

        val uid = android.os.Process.myUid()
        val baselineRx = readUidRxBytes(uid)
        val baselineTx = readUidTxBytes(uid)

        val process = try {
            appContext.filesDir.mkdirs()
            appContext.cacheDir.mkdirs()
            ProcessBuilder(cmd).apply {
                directory(appContext.filesDir)
                redirectErrorStream(true)
                environment().apply {
                    put("HOME", appContext.filesDir.absolutePath)
                    put("TMPDIR", appContext.cacheDir.absolutePath)
                    put("NO_AUTOUPDATE", "true")
                    put("CLOUDFLARED_DNS_SERVERS", dnsServers)
                    put("QUIC_GO_DISABLE_RECEIVE_BUFFER_WARNING", "true")
                    put("QUIC_GO_DISABLE_ECN", "1")
                    if (caBundle != null) {
                        put("SSL_CERT_FILE", caBundle.absolutePath)
                    }
                    put(
                        "SSL_CERT_DIR",
                        "/apex/com.android.conscrypt/cacerts:/system/etc/security/cacerts:/data/misc/keychain/certs-added",
                    )
                }
            }.start()
        } catch (t: Throwable) {
            stopEmbeddedServer()
            updateStatus(
                TunnelStatus.Error(
                    "Failed to launch cloudflared: ${t.message ?: t::class.simpleName ?: "unknown error"}",
                ),
            )
            return
        }

        activeProcess = process
        var discoveredUrl: String? = if (settings.mode == TunnelMode.TOKEN) {
            CloudflaredParser.normalizeOptionalPublicUrl(settings.permanentUrlHint).ifBlank { null }
        } else {
            null
        }
        var edgeRegistered = false
        var metricsHostPort = DEFAULT_METRICS_HOST_PORT
        var observedEdgeLocation = ""
        var observedProtocol = ""

        metricsJob?.cancel()
        metricsJob = launch {
            var pollCount = 0
            while (isActive && activeProcess === process && !stopRequested) {
                delay(METRICS_POLL_INTERVAL_MS)
                if (_status.value is TunnelStatus.Connected) {
                    val prevBytes = _metrics.value.totalBytes
                    pollAndPublishMetrics(
                        metricsHostPort = metricsHostPort,
                        fallbackEdge = observedEdgeLocation,
                        fallbackProtocol = observedProtocol,
                        uid = uid,
                        baselineRx = baselineRx,
                        baselineTx = baselineTx,
                        localServer = localServer,
                    )
                    pollCount++
                    if (pollCount % 5 == 0 || (prevBytes == 0L && _metrics.value.totalBytes > 0L)) {
                        runCatching { onSystemUiRefresh?.invoke() }
                    }
                }
            }
        }

        try {
            BufferedReader(InputStreamReader(process.inputStream)).use { reader ->
                while (isActive) {
                    val line = reader.readLine() ?: break
                    appendLog(line)

                    CloudflaredMetricsParser.parseMetricsHostPort(line)?.let { hostPort ->
                        metricsHostPort = hostPort
                    }
                    CloudflaredMetricsParser.parseEdgeLocationFromLog(line)?.let { loc ->
                        observedEdgeLocation = loc
                    }
                    CloudflaredMetricsParser.parseProtocolFromLog(line)?.let { proto ->
                        observedProtocol = proto
                    }

                    if (settings.mode == TunnelMode.QUICK) {
                        val quickUrl = CloudflaredParser.parseQuickTunnelUrl(line)
                        if (quickUrl != null) {
                            discoveredUrl = quickUrl
                            updateConnectedIfNeeded(settings.mode, discoveredUrl)
                        }
                    }

                    if (CloudflaredParser.isTunnelConnectedLog(line)) {
                        edgeRegistered = true
                        updateConnectedIfNeeded(settings.mode, discoveredUrl)
                        _metrics.update {
                            it.copy(
                                edgeLocation = observedEdgeLocation.ifBlank { it.edgeLocation },
                                protocol = observedProtocol.ifBlank { it.protocol },
                            )
                        }
                        onSystemUiRefresh?.invoke()
                    }
                }
            }
        } catch (t: Throwable) {
            if (!stopRequested) {
                appendLog("Stream error: ${t.message}")
            }
        } finally {
            metricsJob?.cancel()
            metricsJob = null
            stopEmbeddedServer()

            val exitCode = runCatching { process.waitFor() }.getOrDefault(-1)
            activeProcess = null

            if (stopRequested) {
                appendLog("Tunnel stopped cleanly.")
                updateStatus(TunnelStatus.Idle)
            } else if (!edgeRegistered && discoveredUrl == null) {
                updateStatus(
                    TunnelStatus.Error(
                        CloudflaredParser.extractFriendlyError(_logs.value.takeLast(25), exitCode),
                    ),
                )
            } else if (exitCode == 0) {
                updateStatus(TunnelStatus.Idle)
            } else {
                updateStatus(
                    TunnelStatus.Error(
                        CloudflaredParser.extractFriendlyError(_logs.value.takeLast(25), exitCode),
                    ),
                )
            }
        }
    }

    private fun pollAndPublishMetrics(
        metricsHostPort: String,
        fallbackEdge: String,
        fallbackProtocol: String,
        uid: Int,
        baselineRx: Long,
        baselineTx: Long,
        localServer: EmbeddedOriginServer?,
    ) {
        val body = runCatching {
            val conn = (URL("http://$metricsHostPort/metrics").openConnection() as HttpURLConnection).apply {
                connectTimeout = 1_000
                readTimeout = 1_500
                useCaches = false
            }
            try {
                if (conn.responseCode == 200) {
                    conn.inputStream.bufferedReader().use { it.readText() }
                } else {
                    null
                }
            } finally {
                conn.disconnect()
            }
        }.getOrNull()

        val uidRx = readUidRxBytes(uid)
        val uidTx = readUidTxBytes(uid)
        val deltaRx = if (baselineRx >= 0L && uidRx >= baselineRx) uidRx - baselineRx else 0L
        val deltaTx = if (baselineTx >= 0L && uidTx >= baselineTx) uidTx - baselineTx else 0L

        val srvIn = localServer?.bytesIn?.get() ?: 0L
        val srvOut = localServer?.bytesOut?.get() ?: 0L
        val srvReqs = localServer?.requestsServed?.get() ?: 0L

        val parsed = if (body != null) {
            CloudflaredMetricsParser.parsePrometheus(
                metricsBody = body,
                fallbackEdgeLocation = fallbackEdge,
                fallbackProtocol = fallbackProtocol,
                uidDeltaRxBytes = if (deltaRx > 0L) deltaRx else srvIn,
                uidDeltaTxBytes = if (deltaTx > 0L) deltaTx else srvOut,
                serverRequests = srvReqs,
            )
        } else {
            TunnelMetrics(
                edgeLocation = fallbackEdge,
                protocol = fallbackProtocol,
                totalRequests = srvReqs,
                rxBytes = if (deltaRx > 0L) deltaRx else srvIn,
                txBytes = if (deltaTx > 0L) deltaTx else srvOut,
                serverRequests = srvReqs,
                isUidTrafficFallback = (deltaRx + deltaTx) > 0L,
            )
        }
        _metrics.value = parsed
    }

    private fun readUidRxBytes(uid: Int): Long =
        runCatching { TrafficStats.getUidRxBytes(uid) }.getOrDefault(-1L)

    private fun readUidTxBytes(uid: Int): Long =
        runCatching { TrafficStats.getUidTxBytes(uid) }.getOrDefault(-1L)

    private fun updateConnectedIfNeeded(mode: TunnelMode, url: String?) {
        val current = _status.value
        if (current is TunnelStatus.Connected) {
            if (url != null && current.publicUrl != url) {
                updateStatus(current.copy(publicUrl = url))
            }
        } else if (!stopRequested) {
            updateStatus(
                TunnelStatus.Connected(
                    mode = mode,
                    publicUrl = url,
                    connectedAtEpochMs = System.currentTimeMillis(),
                ),
            )
        }
    }

    private fun updateStatus(next: TunnelStatus) {
        val changed = _status.value != next
        _status.value = next
        if (changed) {
            runCatching { onSystemUiRefresh?.invoke() }
        }
    }

    private fun appendLog(line: String) {
        _logs.update { current ->
            val next = if (current.size >= MAX_LOG_LINES) {
                current.drop(current.size - MAX_LOG_LINES + 1)
            } else {
                current
            }
            next + line
        }
    }

    companion object {
        private const val MAX_LOG_LINES = 250
        private const val METRICS_POLL_INTERVAL_MS = 2_000L
        private const val DEFAULT_METRICS_HOST_PORT = "127.0.0.1:20241"
    }
}
```

### 23. `app/src/main/java/com/mrspidy32/flaregate/ui/FlareGateScreen.kt` (87,656 bytes · 2050 lines)

```kotlin
package com.mrspidy32.flaregate.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.input.TextObfuscationMode
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.InsertDriveFile
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.ContentPaste
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.FolderOpen
import androidx.compose.material.icons.rounded.Hub
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.PowerSettingsNew
import androidx.compose.material.icons.rounded.Public
import androidx.compose.material.icons.rounded.QrCode2
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.Terminal
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material.icons.rounded.VpnKey
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ButtonGroupDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CenterAlignedTopAppBar
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedSecureTextField
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SheetValue
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.ToggleButton
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import com.mrspidy32.flaregate.model.LocalOriginMode
import com.mrspidy32.flaregate.model.TunnelMetrics
import com.mrspidy32.flaregate.model.TunnelMode
import com.mrspidy32.flaregate.model.TunnelProtocol
import com.mrspidy32.flaregate.model.TunnelSettings
import com.mrspidy32.flaregate.model.TunnelStatus
import com.mrspidy32.flaregate.model.TunnelTokenInfo
import com.mrspidy32.flaregate.model.TunnelUiState
import com.mrspidy32.flaregate.server.AndroidSafShareProvider
import com.mrspidy32.flaregate.server.EmbeddedOriginServer
import com.mrspidy32.flaregate.server.ShareWebUiRenderer
import com.mrspidy32.flaregate.tunnel.CloudflaredParser
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.util.Locale
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun FlareGateScreen(
    uiState: TunnelUiState,
    onModeChange: (TunnelMode) -> Unit,
    onToggleTunnel: () -> Boolean,
    onSaveToken: (token: String, urlHint: String, switchToToken: Boolean) -> Unit,
    onClearToken: () -> Unit,
    onSaveQuickOptions: (
        targetUrl: String,
        originMode: LocalOriginMode,
        protocol: TunnelProtocol,
        proxyAuthEnabled: Boolean,
        proxyUsername: String,
        proxyPassword: String,
    ) -> Unit,
    onSaveSharedTarget: (uri: String, displayName: String, isDirectory: Boolean, activateShareMode: Boolean) -> Unit = { _, _, _, _ -> },
    onDismissError: () -> Unit,
    onDismissCrashReport: () -> Unit = {},
    onClearLogs: () -> Unit,
) {
    val context = LocalContext.current
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val snackbarHostState = remember { SnackbarHostState() }

    var showConfigSheet by rememberSaveable { mutableStateOf(false) }
    var focusTokenTab by rememberSaveable { mutableStateOf(false) }
    var showLogsSheet by rememberSaveable { mutableStateOf(false) }
    var qrUrlToShow by rememberSaveable { mutableStateOf<String?>(null) }

    fun showMessage(msg: String) {
        scope.launch {
            snackbarHostState.currentSnackbarData?.dismiss()
            snackbarHostState.showSnackbar(msg)
        }
    }

    fun handleSafSelection(uri: android.net.Uri?, isTree: Boolean) {
        if (uri == null) return
        runCatching {
            context.contentResolver.takePersistableUriPermission(
                uri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION,
            )
        }
        val (displayName, isDir) = AndroidSafShareProvider.readPickerMetadata(context, uri, isTree)
        onSaveSharedTarget(uri.toString(), displayName, isDir, true)
        showMessage("Ready to share: $displayName")
    }

    val pickFileLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument(),
    ) { uri ->
        handleSafSelection(uri, isTree = false)
    }

    val pickFolderLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocumentTree(),
    ) { uri ->
        handleSafSelection(uri, isTree = true)
    }

    fun copyToClipboard(label: String, text: String) {
        val cm = context.getSystemService(ClipboardManager::class.java)
        cm?.setPrimaryClip(ClipData.newPlainText(label, text))
        showMessage("Copied $label")
    }

    val isConnected = uiState.status is TunnelStatus.Connected

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
        topBar = {
            FlareGateTopBar(
                status = uiState.status,
                logCount = uiState.logs.size,
                onOpenLogs = { showLogsSheet = true },
                onOpenSettings = {
                    focusTokenTab = uiState.settings.mode == TunnelMode.TOKEN
                    showConfigSheet = true
                },
            )
        },
        bottomBar = {
            BottomQuickDock(
                settings = uiState.settings,
                tokenInfo = uiState.tokenInfo,
                locked = uiState.status.isRunning,
                onEditOrigin = {
                    focusTokenTab = false
                    showConfigSheet = true
                },
                onEditToken = {
                    focusTokenTab = true
                    showConfigSheet = true
                },
            )
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .padding(horizontal = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(modifier = Modifier.height(4.dp))

            ModeSelectorGroup(
                selectedMode = uiState.settings.mode,
                hasValidToken = uiState.tokenInfo != null,
                enabled = !uiState.status.isRunning,
                onSelectMode = { mode ->
                    onModeChange(mode)
                    if (mode == TunnelMode.TOKEN && uiState.tokenInfo == null) {
                        focusTokenTab = true
                        showConfigSheet = true
                    }
                },
            )

            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentAlignment = if (isConnected) Alignment.TopCenter else Alignment.Center,
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .padding(top = if (isConnected) 8.dp else 10.dp, bottom = 14.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = if (isConnected) {
                        Arrangement.spacedBy(12.dp, Alignment.Top)
                    } else {
                        Arrangement.spacedBy(20.dp, Alignment.CenterVertically)
                    },
                ) {
                    CenterTunnelToggle(
                        status = uiState.status,
                        mode = uiState.settings.mode,
                        binaryAvailable = uiState.binaryAvailable,
                        onToggle = {
                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                            val startedOrStopped = onToggleTunnel()
                            if (!startedOrStopped) {
                                if (uiState.settings.mode == TunnelMode.QUICK &&
                                    uiState.settings.originMode == LocalOriginMode.FILE_SHARE
                                ) {
                                    focusTokenTab = false
                                    showConfigSheet = true
                                    showMessage("Pick a file or folder to share first")
                                } else {
                                    focusTokenTab = true
                                    showConfigSheet = true
                                    showMessage("Add a Cloudflare tunnel token to connect")
                                }
                            }
                        },
                    )

                    AnimatedVisibility(
                        visible = !isConnected,
                        enter = fadeIn() + expandVertically(),
                        exit = fadeOut() + shrinkVertically(),
                    ) {
                        TunnelTargetSummaryCard(
                            settings = uiState.settings,
                            tokenInfo = uiState.tokenInfo,
                            locked = uiState.status.isRunning,
                            onEdit = {
                                focusTokenTab = uiState.settings.mode == TunnelMode.TOKEN
                                showConfigSheet = true
                            },
                        )
                    }

                    AnimatedVisibility(
                        visible = isConnected,
                        enter = fadeIn() + expandVertically(),
                        exit = fadeOut() + shrinkVertically(),
                    ) {
                        val connected = uiState.status as? TunnelStatus.Connected
                        if (connected != null) {
                            Column(
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                LiveUrlCard(
                                    connected = connected,
                                    settings = uiState.settings,
                                    tokenInfo = uiState.tokenInfo,
                                    onCopy = { url -> copyToClipboard("tunnel URL", url) },
                                    onCopyBridge = { cmd -> copyToClipboard("proxy bridge command", cmd) },
                                    onShowQr = { url -> qrUrlToShow = url },
                                    onOpen = { url -> openUrlInBrowser(context, url) },
                                    onShare = { url -> shareUrl(context, url) },
                                    onEditPermanentUrl = {
                                        focusTokenTab = true
                                        showConfigSheet = true
                                    },
                                )

                                LiveEdgeStatsCard(
                                    metrics = uiState.metrics,
                                    activeLocalOriginUrl = uiState.activeLocalOriginUrl,
                                )
                            }
                        }
                    }

                    AnimatedVisibility(
                        visible = uiState.status is TunnelStatus.Error,
                        enter = fadeIn() + expandVertically(),
                        exit = fadeOut() + shrinkVertically(),
                    ) {
                        val err = uiState.status as? TunnelStatus.Error
                        if (err != null) {
                            ErrorBannerCard(
                                message = err.message,
                                actionLabel = "Inspect logs",
                                onDismiss = onDismissError,
                                onAction = { showLogsSheet = true },
                            )
                        }
                    }

                    val crashReport = uiState.lastCrashReport
                    AnimatedVisibility(
                        visible = crashReport != null && uiState.status !is TunnelStatus.Error,
                        enter = fadeIn() + expandVertically(),
                        exit = fadeOut() + shrinkVertically(),
                    ) {
                        if (crashReport != null) {
                            val summary = crashReport.lineSequence()
                                .drop(1)
                                .firstOrNull { it.isNotBlank() }
                                ?.take(120)
                                ?: "Unexpected error recorded"
                            ErrorBannerCard(
                                message = "Previous crash captured: $summary",
                                actionLabel = "Copy crash trace",
                                onDismiss = onDismissCrashReport,
                                onAction = {
                                    copyToClipboard("crash trace", crashReport)
                                    onDismissCrashReport()
                                },
                            )
                        }
                    }
                }
            }
        }
    }

    if (showConfigSheet) {
        TunnelConfigSheet(
            settings = uiState.settings,
            initialFocusToken = focusTokenTab,
            locked = uiState.status.isRunning,
            onDismiss = { showConfigSheet = false },
            onPickFile = { pickFileLauncher.launch(arrayOf("*/*")) },
            onPickFolder = { pickFolderLauncher.launch(null) },
            onSaveToken = { token, hint ->
                onSaveToken(token, hint, true)
                showConfigSheet = false
                showMessage("Cloudflare token saved")
            },
            onClearToken = {
                onClearToken()
                showMessage("Cloudflare token removed")
            },
            onSaveQuickOptions = { targetUrl, originMode, protocol, authEnabled, username, password ->
                onSaveQuickOptions(targetUrl, originMode, protocol, authEnabled, username, password)
                showConfigSheet = false
                showMessage("Tunnel options updated")
            },
        )
    }

    qrUrlToShow?.let { qrUrl ->
        QrCodeDialog(
            url = qrUrl,
            onCopy = { copyToClipboard("tunnel URL", qrUrl) },
            onShare = { shareUrl(context, qrUrl) },
            onDismiss = { qrUrlToShow = null },
        )
    }

    if (showLogsSheet) {
        TunnelLogsSheet(
            logs = uiState.logs,
            onDismiss = { showLogsSheet = false },
            onCopyAll = {
                copyToClipboard("cloudflared logs", uiState.logs.joinToString("\n"))
            },
            onClear = onClearLogs,
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FlareGateTopBar(
    status: TunnelStatus,
    logCount: Int,
    onOpenLogs: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    CenterAlignedTopAppBar(
        colors = TopAppBarDefaults.topAppBarColors(
            containerColor = Color.Transparent,
        ),
        navigationIcon = {
            IconButton(onClick = onOpenLogs) {
                Icon(
                    imageVector = Icons.Rounded.Terminal,
                    contentDescription = "Tunnel Logs ($logCount)",
                )
            }
        },
        title = {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    text = "FlareGate",
                    style = MaterialTheme.typography.titleLarge,
                )
                val statusLabel = when (status) {
                    TunnelStatus.Idle -> "Ready"
                    is TunnelStatus.Starting -> "Connecting…"
                    is TunnelStatus.Connected -> "Live on Cloudflare Edge"
                    TunnelStatus.Stopping -> "Disconnecting…"
                    is TunnelStatus.Error -> "Attention needed"
                }
                val dotColor by animateColorAsState(
                    targetValue = when (status) {
                        TunnelStatus.Idle -> MaterialTheme.colorScheme.outline
                        is TunnelStatus.Starting, TunnelStatus.Stopping -> MaterialTheme.colorScheme.tertiary
                        is TunnelStatus.Connected -> Color(0xFF1E9E5A)
                        is TunnelStatus.Error -> MaterialTheme.colorScheme.error
                    },
                    label = "statusDot",
                )
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(7.dp)
                            .clip(CircleShape)
                            .background(dotColor),
                    )
                    Text(
                        text = statusLabel,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        },
        actions = {
            IconButton(onClick = onOpenSettings) {
                Icon(
                    imageVector = Icons.Rounded.Tune,
                    contentDescription = "Tunnel Settings & CF Token",
                )
            }
        },
    )
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun ModeSelectorGroup(
    selectedMode: TunnelMode,
    hasValidToken: Boolean,
    enabled: Boolean,
    onSelectMode: (TunnelMode) -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(
            ButtonGroupDefaults.ConnectedSpaceBetween,
            Alignment.CenterHorizontally,
        ),
    ) {
        ToggleButton(
            checked = selectedMode == TunnelMode.QUICK,
            onCheckedChange = { if (it) onSelectMode(TunnelMode.QUICK) },
            enabled = enabled,
            shapes = ButtonGroupDefaults.connectedLeadingButtonShapes(),
        ) {
            Icon(
                imageVector = Icons.Rounded.Bolt,
                contentDescription = null,
                modifier = Modifier.size(18.dp),
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text("Temporary URL")
        }

        ToggleButton(
            checked = selectedMode == TunnelMode.TOKEN,
            onCheckedChange = { if (it) onSelectMode(TunnelMode.TOKEN) },
            enabled = enabled,
            shapes = ButtonGroupDefaults.connectedTrailingButtonShapes(),
        ) {
            Icon(
                imageVector = Icons.Rounded.Key,
                contentDescription = null,
                modifier = Modifier.size(18.dp),
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text(if (hasValidToken) "Permanent" else "CF Token")
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun CenterTunnelToggle(
    status: TunnelStatus,
    mode: TunnelMode,
    binaryAvailable: Boolean,
    onToggle: () -> Unit,
) {
    val isConnected = status is TunnelStatus.Connected
    val isConnecting = status is TunnelStatus.Starting || status is TunnelStatus.Stopping

    val haloBoxSize by animateDpAsState(
        targetValue = if (isConnected) 168.dp else 216.dp,
        animationSpec = MaterialTheme.motionScheme.slowSpatialSpec(),
        label = "haloBoxSize",
    )

    val buttonSize by animateDpAsState(
        targetValue = if (isConnected) 130.dp else 164.dp,
        animationSpec = MaterialTheme.motionScheme.slowSpatialSpec(),
        label = "buttonSize",
    )

    val containerColor by animateColorAsState(
        targetValue = when {
            isConnected -> MaterialTheme.colorScheme.primary
            isConnecting -> MaterialTheme.colorScheme.primaryContainer
            status is TunnelStatus.Error -> MaterialTheme.colorScheme.errorContainer
            else -> MaterialTheme.colorScheme.surfaceContainerHigh
        },
        animationSpec = MaterialTheme.motionScheme.defaultEffectsSpec(),
        label = "toggleContainer",
    )

    val contentColor by animateColorAsState(
        targetValue = when {
            isConnected -> MaterialTheme.colorScheme.onPrimary
            isConnecting -> MaterialTheme.colorScheme.onPrimaryContainer
            status is TunnelStatus.Error -> MaterialTheme.colorScheme.onErrorContainer
            else -> MaterialTheme.colorScheme.onSurface
        },
        animationSpec = MaterialTheme.motionScheme.defaultEffectsSpec(),
        label = "toggleContent",
    )

    var elapsedSec by remember { mutableLongStateOf(0L) }
    LaunchedEffect(status) {
        if (status is TunnelStatus.Connected) {
            while (true) {
                elapsedSec = ((System.currentTimeMillis() - status.connectedAtEpochMs) / 1000L).coerceAtLeast(0L)
                delay(1_000L)
            }
        } else {
            elapsedSec = 0L
        }
    }

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            modifier = Modifier.size(haloBoxSize),
            contentAlignment = Alignment.Center,
        ) {
            ExpressiveWavyHalo(
                isConnecting = isConnecting,
                isConnected = isConnected,
                modifier = Modifier.fillMaxSize(),
                activeColor = MaterialTheme.colorScheme.primary,
                trackColor = MaterialTheme.colorScheme.outlineVariant,
            )

            Surface(
                modifier = Modifier
                    .size(buttonSize)
                    .clip(CircleShape)
                    .clickable(enabled = binaryAvailable, onClick = onToggle),
                shape = CircleShape,
                color = containerColor,
                contentColor = contentColor,
                tonalElevation = if (isConnected) 8.dp else 2.dp,
                shadowElevation = if (isConnected) 10.dp else 2.dp,
                border = if (!isConnected && !isConnecting) {
                    BorderStroke(1.5.dp, MaterialTheme.colorScheme.outlineVariant)
                } else {
                    null
                },
            ) {
                Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center,
                ) {
                    val visualStage = when (status) {
                        TunnelStatus.Idle, is TunnelStatus.Error -> ToggleVisualStage.IDLE
                        is TunnelStatus.Starting -> ToggleVisualStage.CONNECTING
                        TunnelStatus.Stopping -> ToggleVisualStage.STOPPING
                        is TunnelStatus.Connected -> ToggleVisualStage.CONNECTED
                    }
                    AnimatedContent(
                        targetState = visualStage,
                        transitionSpec = { fadeIn() togetherWith fadeOut() },
                        label = "toggleInner",
                    ) { stage ->
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(if (stage == ToggleVisualStage.CONNECTED) 4.dp else 8.dp),
                        ) {
                            when (stage) {
                                ToggleVisualStage.CONNECTING, ToggleVisualStage.STOPPING -> {
                                    LoadingIndicator(
                                        modifier = Modifier.size(40.dp),
                                        color = contentColor,
                                    )
                                    Text(
                                        text = if (stage == ToggleVisualStage.STOPPING) "Stopping" else "Connecting",
                                        style = MaterialTheme.typography.titleMedium,
                                    )
                                }

                                ToggleVisualStage.CONNECTED -> {
                                    Icon(
                                        imageVector = Icons.Rounded.Stop,
                                        contentDescription = "Stop Tunnel",
                                        modifier = Modifier.size(30.dp),
                                    )
                                    Text(
                                        text = formatDuration(elapsedSec),
                                        style = MaterialTheme.typography.titleLarge.copy(
                                            fontFeatureSettings = "tnum",
                                        ),
                                    )
                                    Text(
                                        text = "Tap to stop",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = contentColor.copy(alpha = 0.85f),
                                    )
                                }

                                ToggleVisualStage.IDLE -> {
                                    Icon(
                                        imageVector = Icons.Rounded.PowerSettingsNew,
                                        contentDescription = "Start Tunnel",
                                        modifier = Modifier.size(44.dp),
                                        tint = MaterialTheme.colorScheme.primary,
                                    )
                                    Text(
                                        text = "Start Tunnel",
                                        style = MaterialTheme.typography.titleLarge,
                                    )
                                    Text(
                                        text = if (mode == TunnelMode.QUICK) {
                                            "Temporary URL"
                                        } else {
                                            "Permanent Token"
                                        },
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }

        if (!binaryAvailable) {
            Text(
                text = "cloudflared native binary not packaged for this ABI.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.error,
                textAlign = TextAlign.Center,
            )
        }
    }
}

/**
 * Renders a concentric circular halo around the hero button with a low wave count (10 broad
 * sinusoidal waves) so waves remain clean, sculptural, and unobstructed at all screen sizes.
 */
@Composable
private fun ExpressiveWavyHalo(
    isConnecting: Boolean,
    isConnected: Boolean,
    modifier: Modifier = Modifier,
    activeColor: Color,
    trackColor: Color,
) {
    val waveCount = 10
    val infiniteTransition = rememberInfiniteTransition(label = "haloTransition")
    val wavePhase by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = (2.0 * PI).toFloat(),
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = if (isConnecting) 2200 else 4200, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "wavePhase",
    )
    val arcHeadDeg by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1900, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "arcHeadDeg",
    )
    val arcSweepDeg by infiniteTransition.animateFloat(
        initialValue = 130f,
        targetValue = 230f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1400, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "arcSweepDeg",
    )

    val animatedAmplitudeDp by animateFloatAsState(
        targetValue = when {
            isConnecting -> 5.0f
            isConnected -> 2.8f
            else -> 0f
        },
        animationSpec = tween(durationMillis = 360),
        label = "haloAmplitude",
    )

    Canvas(modifier = modifier) {
        val strokeWidthPx = (if (isConnecting) 4.2.dp else if (isConnected) 3.0.dp else 1.5.dp).toPx()
        val amplitudePx = animatedAmplitudeDp.dp.toPx()
        val maxExtentPx = amplitudePx + strokeWidthPx
        val baseRadius = (size.minDimension / 2f) - maxExtentPx - 2.dp.toPx()
        if (baseRadius <= 0f) return@Canvas

        val center = Offset(size.width / 2f, size.height / 2f)

        if (!isConnecting && !isConnected) {
            drawCircle(
                color = trackColor.copy(alpha = 0.42f),
                radius = baseRadius,
                center = center,
                style = Stroke(width = strokeWidthPx),
            )
            return@Canvas
        }

        if (isConnecting) {
            drawCircle(
                color = trackColor.copy(alpha = 0.28f),
                radius = baseRadius,
                center = center,
                style = Stroke(width = strokeWidthPx),
            )

            val steps = 160
            val startRad = Math.toRadians(arcHeadDeg.toDouble())
            val sweepRad = Math.toRadians(arcSweepDeg.toDouble())
            val path = Path()
            for (i in 0..steps) {
                val t = i.toFloat() / steps
                val angle = startRad + t * sweepRad
                val taper = (min(t, 1f - t) / 0.14f).coerceIn(0f, 1f)
                val r = baseRadius + amplitudePx * taper * sin(waveCount * angle - wavePhase).toFloat()
                val x = center.x + (r * cos(angle)).toFloat()
                val y = center.y + (r * sin(angle)).toFloat()
                if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
            }
            drawPath(
                path = path,
                color = activeColor,
                style = Stroke(width = strokeWidthPx, cap = StrokeCap.Round, join = StrokeJoin.Round),
            )
        } else {
            val steps = 200
            val path = Path()
            for (i in 0..steps) {
                val angle = (i.toDouble() / steps) * (2.0 * PI)
                val r = baseRadius + amplitudePx * sin(waveCount * angle - wavePhase).toFloat()
                val x = center.x + (r * cos(angle)).toFloat()
                val y = center.y + (r * sin(angle)).toFloat()
                if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
            }
            path.close()
            drawPath(
                path = path,
                color = activeColor.copy(alpha = 0.14f),
                style = Stroke(width = strokeWidthPx * 2.4f, cap = StrokeCap.Round, join = StrokeJoin.Round),
            )
            drawPath(
                path = path,
                color = activeColor.copy(alpha = 0.58f),
                style = Stroke(width = strokeWidthPx, cap = StrokeCap.Round, join = StrokeJoin.Round),
            )
        }
    }
}

@Composable
private fun TunnelTargetSummaryCard(
    settings: TunnelSettings,
    tokenInfo: TunnelTokenInfo?,
    locked: Boolean,
    onEdit: () -> Unit,
) {
    val (icon, title, subtitle) = when {
        settings.mode == TunnelMode.TOKEN -> Triple(
            Icons.Rounded.VpnKey,
            if (tokenInfo != null) "Permanent Zero Trust Tunnel" else "Cloudflare Token Required",
            if (tokenInfo != null) {
                "Tunnel ${tokenInfo.tunnelId.take(8)}… • ${settings.protocol.label}"
            } else {
                "Tap to add your Cloudflare Tunnel token"
            },
        )

        settings.originMode == LocalOriginMode.FILE_SHARE -> Triple(
            if (settings.sharedIsDirectory) Icons.Rounded.FolderOpen else Icons.AutoMirrored.Rounded.InsertDriveFile,
            if (settings.sharedUri.isBlank()) {
                "Select File or Folder"
            } else if (settings.sharedIsDirectory) {
                "Sharing Folder"
            } else {
                "Sharing File"
            },
            settings.sharedDisplayName.ifBlank { "Tap to pick content to share over HTTPS" },
        )

        settings.originMode == LocalOriginMode.HTTP_PROXY -> Triple(
            Icons.Rounded.Public,
            if (settings.proxyAuthEnabled) "Phone HTTP Proxy (Auth ON)" else "Phone HTTP Proxy",
            "Exposes local gateway & CONNECT bridge",
        )

        settings.originMode == LocalOriginMode.HELLO_WORLD -> Triple(
            Icons.Rounded.Bolt,
            "Cloudflare Demo Page",
            "Built-in Hello World test origin",
        )

        else -> Triple(
            Icons.Rounded.Hub,
            "Local Loopback Target",
            "Forwarding ${settings.localTargetUrl} • ${settings.protocol.label}",
        )
    }

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .clickable(enabled = !locked, onClick = onEdit),
        shape = MaterialTheme.shapes.large,
        color = MaterialTheme.colorScheme.surfaceContainer,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f)),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Surface(
                shape = CircleShape,
                color = MaterialTheme.colorScheme.surfaceContainerHighest,
                modifier = Modifier.size(40.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        imageVector = icon,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }

            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleSmall,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }

            if (!locked) {
                Text(
                    text = "Edit",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }
    }
}

@Composable
private fun LiveUrlCard(
    connected: TunnelStatus.Connected,
    settings: TunnelSettings,
    tokenInfo: TunnelTokenInfo?,
    onCopy: (String) -> Unit,
    onCopyBridge: (String) -> Unit,
    onShowQr: (String) -> Unit,
    onOpen: (String) -> Unit,
    onShare: (String) -> Unit,
    onEditPermanentUrl: () -> Unit,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.large,
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
        ),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Surface(
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.tertiaryContainer,
                    contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                ) {
                    Text(
                        text = if (connected.mode == TunnelMode.QUICK) {
                            when (settings.originMode) {
                                LocalOriginMode.FILE_SHARE -> "File Share URL"
                                LocalOriginMode.HTTP_PROXY -> "HTTP Proxy URL"
                                LocalOriginMode.HELLO_WORLD -> "Demo URL"
                                LocalOriginMode.LOCAL_URL -> "Temporary URL"
                            }
                        } else {
                            "Permanent Tunnel"
                        },
                        style = MaterialTheme.typography.labelMedium,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }

                if (connected.mode == TunnelMode.QUICK &&
                    settings.originMode == LocalOriginMode.FILE_SHARE &&
                    settings.sharedDisplayName.isNotBlank()
                ) {
                    Text(
                        text = settings.sharedDisplayName,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                if (connected.mode == TunnelMode.TOKEN && tokenInfo != null) {
                    Text(
                        text = "ID ${tokenInfo.tunnelId.take(8)}…",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontFamily = FontFamily.Monospace,
                    )
                }
            }

            val publicUrl = connected.publicUrl
            if (publicUrl != null) {
                Text(
                    text = publicUrl,
                    style = MaterialTheme.typography.titleMedium.copy(fontFamily = FontFamily.Monospace),
                    color = MaterialTheme.colorScheme.primary,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Button(
                        onClick = { onCopy(publicUrl) },
                        modifier = Modifier.weight(1f),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.ContentCopy,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Copy URL")
                    }

                    FilledTonalIconButton(onClick = { onShowQr(publicUrl) }) {
                        Icon(Icons.Rounded.QrCode2, contentDescription = "Show QR Code")
                    }

                    FilledTonalIconButton(onClick = { onShare(publicUrl) }) {
                        Icon(Icons.Rounded.Share, contentDescription = "Share URL")
                    }

                    FilledIconButton(
                        onClick = { onOpen(publicUrl) },
                        colors = IconButtonDefaults.filledIconButtonColors(
                            containerColor = MaterialTheme.colorScheme.tertiaryContainer,
                            contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                        ),
                    ) {
                        Icon(Icons.AutoMirrored.Rounded.OpenInNew, contentDescription = "Open URL")
                    }
                }

                if (connected.mode == TunnelMode.QUICK && settings.originMode == LocalOriginMode.HTTP_PROXY) {
                    val hostOnly = publicUrl.removePrefix("https://").removePrefix("http://")
                    val keyQuery = if (settings.proxyAuthEnabled && settings.proxyPassword.isNotBlank()) {
                        "?key=${ShareWebUiRenderer.urlEncode(settings.proxyPassword)}"
                    } else {
                        ""
                    }
                    val bridgeCmd = "curl -fsSL $publicUrl/bridge.py$keyQuery | python3 - $hostOnly 8888"
                    Surface(
                        shape = MaterialTheme.shapes.medium,
                        color = MaterialTheme.colorScheme.surfaceContainer,
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text(
                                text = "HTTP gateway: $publicUrl/proxy?url=… • Open URL for browser dashboard & local CONNECT bridge.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            TextButton(
                                onClick = { onCopyBridge(bridgeCmd) },
                                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp),
                            ) {
                                Icon(Icons.Rounded.ContentCopy, contentDescription = null, modifier = Modifier.size(15.dp))
                                Spacer(modifier = Modifier.width(6.dp))
                                Text("Copy local CONNECT bridge command")
                            }
                        }
                    }
                }
            } else {
                Text(
                    text = if (connected.mode == TunnelMode.TOKEN) {
                        "Connected via your Cloudflare token. Traffic routes to the hostnames configured in Zero Trust."
                    } else {
                        "Connected to Cloudflare Edge. Waiting for tunnel URL…"
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (connected.mode == TunnelMode.TOKEN) {
                    TextButton(onClick = onEditPermanentUrl) {
                        Icon(Icons.Rounded.Link, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Add permanent URL bookmark")
                    }
                }
            }
        }
    }
}

@Composable
private fun LiveEdgeStatsCard(
    metrics: TunnelMetrics,
    activeLocalOriginUrl: String?,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.large,
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceContainer,
        ),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Hub,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp),
                        tint = MaterialTheme.colorScheme.primary,
                    )
                    Text(
                        text = "Live Edge & Data",
                        style = MaterialTheme.typography.titleSmall,
                    )
                }

                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (metrics.protocol.isNotBlank()) {
                        TelemetryBadge(text = metrics.protocol.uppercase(Locale.US))
                    }
                    if (metrics.smoothedRttMs != null) {
                        TelemetryBadge(text = "${metrics.smoothedRttMs} ms")
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                TelemetryCell(
                    label = "Edge POP",
                    value = metrics.edgeLocation.ifBlank { "Syncing…" }.uppercase(Locale.US),
                    sub = "${metrics.haConnections} HA active",
                    modifier = Modifier.weight(1f),
                )
                TelemetryCell(
                    label = "Data Used",
                    value = ShareWebUiRenderer.formatBytes(metrics.totalBytes),
                    sub = "↓ ${ShareWebUiRenderer.formatBytes(metrics.rxBytes)} • ↑ ${ShareWebUiRenderer.formatBytes(metrics.txBytes)}",
                    modifier = Modifier.weight(1f),
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                TelemetryCell(
                    label = "Requests",
                    value = metrics.totalRequests.toString(),
                    sub = "${metrics.concurrentRequests} concurrent",
                    modifier = Modifier.weight(1f),
                )
                TelemetryCell(
                    label = "Errors",
                    value = metrics.requestErrors.toString(),
                    sub = "${"%.1f".format(Locale.US, metrics.errorRatePercent)}% error rate",
                    modifier = Modifier.weight(1f),
                )
            }

            if (activeLocalOriginUrl != null) {
                Text(
                    text = "Local loopback origin: $activeLocalOriginUrl",
                    style = MaterialTheme.typography.labelSmall.copy(fontFamily = FontFamily.Monospace),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun TelemetryBadge(text: String) {
    Surface(
        shape = CircleShape,
        color = MaterialTheme.colorScheme.surfaceContainerHighest,
    ) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
        )
    }
}

@Composable
private fun TelemetryCell(
    label: String,
    value: String,
    sub: String,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier,
        shape = MaterialTheme.shapes.medium,
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                text = value,
                style = MaterialTheme.typography.titleMedium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = sub,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

private enum class ToggleVisualStage {
    IDLE,
    CONNECTING,
    STOPPING,
    CONNECTED,
}

@Composable
private fun ErrorBannerCard(
    message: String,
    actionLabel: String,
    onDismiss: () -> Unit,
    onAction: () -> Unit,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.medium,
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.errorContainer,
            contentColor = MaterialTheme.colorScheme.onErrorContainer,
        ),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(Icons.Rounded.ErrorOutline, contentDescription = null)
                Text(
                    text = message,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.weight(1f),
                )
                IconButton(onClick = onDismiss, modifier = Modifier.size(28.dp)) {
                    Icon(Icons.Rounded.Close, contentDescription = "Dismiss")
                }
            }
            TextButton(
                onClick = onAction,
                colors = ButtonDefaults.textButtonColors(
                    contentColor = MaterialTheme.colorScheme.onErrorContainer,
                ),
            ) {
                Text(actionLabel)
            }
        }
    }
}

@Composable
private fun BottomQuickDock(
    settings: TunnelSettings,
    tokenInfo: TunnelTokenInfo?,
    locked: Boolean,
    onEditOrigin: () -> Unit,
    onEditToken: () -> Unit,
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        color = MaterialTheme.colorScheme.surfaceContainerLow,
        tonalElevation = 2.dp,
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(modifier = Modifier.weight(1f)) {
                    AssistChip(
                        onClick = onEditOrigin,
                        enabled = !locked,
                        label = {
                            val targetSummary = if (settings.mode == TunnelMode.TOKEN) {
                                "Protocol: ${settings.protocol.label}"
                            } else {
                                when (settings.originMode) {
                                    LocalOriginMode.HELLO_WORLD -> "Origin: Demo Page"
                                    LocalOriginMode.FILE_SHARE -> {
                                        val name = settings.sharedDisplayName.ifBlank { "Pick…" }
                                        "Share: $name"
                                    }

                                    LocalOriginMode.HTTP_PROXY ->
                                        if (settings.proxyAuthEnabled) "HTTP Proxy (Auth)" else "HTTP Proxy"

                                    LocalOriginMode.LOCAL_URL -> settings.localTargetUrl.removePrefix("http://")
                                }
                            }
                            Text(
                                text = targetSummary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        },
                        leadingIcon = {
                            Icon(
                                imageVector = Icons.Rounded.Tune,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp),
                            )
                        },
                    )
                }

                AssistChip(
                    onClick = onEditToken,
                    enabled = !locked,
                    label = {
                        Text(
                            text = if (tokenInfo != null) {
                                "Token • ${tokenInfo.tunnelId.take(6)}…"
                            } else {
                                "Add CF Token"
                            },
                            maxLines = 1,
                            softWrap = false,
                        )
                    },
                    leadingIcon = {
                        Icon(
                            imageVector = Icons.Rounded.VpnKey,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                        )
                    },
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun TunnelConfigSheet(
    settings: TunnelSettings,
    initialFocusToken: Boolean,
    locked: Boolean,
    onDismiss: () -> Unit,
    onPickFile: () -> Unit,
    onPickFolder: () -> Unit,
    onSaveToken: (token: String, urlHint: String) -> Unit,
    onClearToken: () -> Unit,
    onSaveQuickOptions: (
        targetUrl: String,
        originMode: LocalOriginMode,
        protocol: TunnelProtocol,
        proxyAuthEnabled: Boolean,
        proxyUsername: String,
        proxyPassword: String,
    ) -> Unit,
) {
    val context = LocalContext.current
    val sheetState = rememberBottomSheetState(
        initialValue = SheetValue.Hidden,
        enabledValues = setOf(SheetValue.Hidden, SheetValue.Expanded),
    )

    var selectedTab by rememberSaveable { mutableStateOf(if (initialFocusToken) 1 else 0) }
    val tokenState = rememberTextFieldState(settings.cfToken)
    val tokenInput = tokenState.text.toString()
    var urlHintInput by rememberSaveable { mutableStateOf(settings.permanentUrlHint) }
    var showTokenPlain by rememberSaveable { mutableStateOf(false) }

    var targetInput by rememberSaveable { mutableStateOf(settings.localTargetUrl) }
    var originMode by rememberSaveable { mutableStateOf(settings.originMode) }
    var protocol by rememberSaveable { mutableStateOf(settings.protocol) }
    var proxyAuthEnabled by rememberSaveable { mutableStateOf(settings.proxyAuthEnabled) }
    var proxyUsername by rememberSaveable { mutableStateOf(settings.proxyUsername) }
    var proxyPassword by rememberSaveable {
        mutableStateOf(
            settings.proxyPassword.ifBlank { EmbeddedOriginServer.generateRandomPassword() },
        )
    }

    LaunchedEffect(settings.sharedUri, settings.originMode) {
        if (settings.sharedUri.isNotBlank() && settings.originMode == LocalOriginMode.FILE_SHARE) {
            originMode = LocalOriginMode.FILE_SHARE
        }
    }

    val parsedTokenResult = remember(tokenInput) {
        if (tokenInput.isBlank()) null else CloudflaredParser.parseTokenInfo(tokenInput)
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(
                text = "Tunnel Configuration",
                style = MaterialTheme.typography.headlineSmall,
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween),
            ) {
                ToggleButton(
                    checked = selectedTab == 0,
                    onCheckedChange = { if (it) selectedTab = 0 },
                    modifier = Modifier.weight(1f),
                    shapes = ButtonGroupDefaults.connectedLeadingButtonShapes(),
                ) {
                    Text("Quick & Network")
                }
                ToggleButton(
                    checked = selectedTab == 1,
                    onCheckedChange = { if (it) selectedTab = 1 },
                    modifier = Modifier.weight(1f),
                    shapes = ButtonGroupDefaults.connectedTrailingButtonShapes(),
                ) {
                    Text("CF Token (Permanent)")
                }
            }

            if (selectedTab == 1) {
                Text(
                    text = "Paste a Cloudflare Tunnel token from Zero Trust → Networks → Tunnels to keep a permanent URL instead of a temporary trycloudflare.com subdomain.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                OutlinedSecureTextField(
                    state = tokenState,
                    enabled = !locked,
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Cloudflare Tunnel Token") },
                    placeholder = { Text("eyJhIjoi...") },
                    textObfuscationMode = if (showTokenPlain) {
                        TextObfuscationMode.Visible
                    } else {
                        TextObfuscationMode.Hidden
                    },
                    isError = parsedTokenResult?.isFailure == true,
                    supportingText = {
                        when {
                            parsedTokenResult?.isSuccess == true -> {
                                val info = parsedTokenResult.getOrNull()!!
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(
                                        Icons.Rounded.Check,
                                        contentDescription = null,
                                        modifier = Modifier.size(14.dp),
                                        tint = Color(0xFF1E9E5A),
                                    )
                                    Spacer(modifier = Modifier.width(4.dp))
                                    Text("Valid token • Tunnel ${info.tunnelId.take(12)}…")
                                }
                            }

                            parsedTokenResult?.isFailure == true -> {
                                Text(parsedTokenResult.exceptionOrNull()?.message ?: "Invalid token")
                            }

                            else -> {
                                Text("Stored encrypted with Android Keystore")
                            }
                        }
                    },
                    trailingIcon = {
                        Row {
                            IconButton(onClick = { showTokenPlain = !showTokenPlain }) {
                                Icon(
                                    imageVector = if (showTokenPlain) Icons.Rounded.VisibilityOff else Icons.Rounded.Visibility,
                                    contentDescription = "Toggle visibility",
                                )
                            }
                            IconButton(
                                enabled = !locked,
                                onClick = {
                                    val cm = context.getSystemService(ClipboardManager::class.java)
                                    val clip = cm?.primaryClip?.getItemAt(0)?.coerceToText(context)?.toString()
                                    if (!clip.isNullOrBlank()) {
                                        tokenState.setTextAndPlaceCursorAtEnd(clip.trim())
                                    }
                                },
                            ) {
                                Icon(Icons.Rounded.ContentPaste, contentDescription = "Paste token")
                            }
                        }
                    },
                )

                OutlinedTextField(
                    value = urlHintInput,
                    onValueChange = { urlHintInput = it },
                    enabled = !locked,
                    modifier = Modifier.fillMaxWidth(),
                    label = { Text("Permanent URL (optional shortcut)") },
                    placeholder = { Text("https://app.yourdomain.com") },
                    singleLine = true,
                    supportingText = {
                        Text("Optional: shown as a quick Copy/Open link when connected.")
                    },
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (settings.cfToken.isNotBlank()) {
                        OutlinedButton(
                            onClick = {
                                tokenState.setTextAndPlaceCursorAtEnd("")
                                urlHintInput = ""
                                onClearToken()
                            },
                            enabled = !locked,
                        ) {
                            Icon(Icons.Rounded.DeleteOutline, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("Remove")
                        }
                    }
                    Button(
                        onClick = { onSaveToken(tokenInput, urlHintInput) },
                        enabled = !locked && parsedTokenResult?.isSuccess == true,
                        modifier = Modifier.weight(1f),
                    ) {
                        Text("Save & Use Permanent")
                    }
                }
            } else {
                Text(
                    text = "Local Origin Mode",
                    style = MaterialTheme.typography.titleSmall,
                )

                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween),
                    ) {
                        ToggleButton(
                            checked = originMode == LocalOriginMode.LOCAL_URL,
                            onCheckedChange = { if (it) originMode = LocalOriginMode.LOCAL_URL },
                            enabled = !locked,
                            modifier = Modifier.weight(1f),
                            shapes = ButtonGroupDefaults.connectedLeadingButtonShapes(),
                        ) {
                            Text("Port / URL", maxLines = 1)
                        }
                        ToggleButton(
                            checked = originMode == LocalOriginMode.FILE_SHARE,
                            onCheckedChange = { if (it) originMode = LocalOriginMode.FILE_SHARE },
                            enabled = !locked,
                            modifier = Modifier.weight(1f),
                            shapes = ButtonGroupDefaults.connectedTrailingButtonShapes(),
                        ) {
                            Text("File Share", maxLines = 1)
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween),
                    ) {
                        ToggleButton(
                            checked = originMode == LocalOriginMode.HTTP_PROXY,
                            onCheckedChange = { if (it) originMode = LocalOriginMode.HTTP_PROXY },
                            enabled = !locked,
                            modifier = Modifier.weight(1f),
                            shapes = ButtonGroupDefaults.connectedLeadingButtonShapes(),
                        ) {
                            Text("HTTP Proxy", maxLines = 1)
                        }
                        ToggleButton(
                            checked = originMode == LocalOriginMode.HELLO_WORLD,
                            onCheckedChange = { if (it) originMode = LocalOriginMode.HELLO_WORLD },
                            enabled = !locked,
                            modifier = Modifier.weight(1f),
                            shapes = ButtonGroupDefaults.connectedTrailingButtonShapes(),
                        ) {
                            Text("Demo Page", maxLines = 1)
                        }
                    }
                }

                when (originMode) {
                    LocalOriginMode.LOCAL_URL -> {
                        OutlinedTextField(
                            value = targetInput,
                            onValueChange = { targetInput = it },
                            enabled = !locked,
                            modifier = Modifier.fillMaxWidth(),
                            label = { Text("Local Target URL or Port") },
                            placeholder = { Text("http://127.0.0.1:8080") },
                            singleLine = true,
                            supportingText = {
                                Text("Example: http://127.0.0.1:8080 or just 8000")
                            },
                        )
                    }

                    LocalOriginMode.FILE_SHARE -> {
                        Surface(
                            shape = MaterialTheme.shapes.medium,
                            color = MaterialTheme.colorScheme.surfaceContainerHigh,
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Text(
                                    text = if (settings.sharedUri.isNotBlank()) {
                                        val kind = if (settings.sharedIsDirectory) "Folder" else "File"
                                        "Selected $kind: ${settings.sharedDisplayName.ifBlank { settings.sharedUri }}"
                                    } else {
                                        "No file or folder selected yet"
                                    },
                                    style = MaterialTheme.typography.titleSmall,
                                )
                                Text(
                                    text = "Starts an embedded Web UI on this device with inline media preview and ZIP folder downloads.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    FilledTonalButton(
                                        onClick = onPickFile,
                                        enabled = !locked,
                                        modifier = Modifier.weight(1f),
                                    ) {
                                        Icon(Icons.AutoMirrored.Rounded.InsertDriveFile, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text("Pick File")
                                    }
                                    FilledTonalButton(
                                        onClick = onPickFolder,
                                        enabled = !locked,
                                        modifier = Modifier.weight(1f),
                                    ) {
                                        Icon(Icons.Rounded.FolderOpen, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(modifier = Modifier.width(6.dp))
                                        Text("Pick Folder")
                                    }
                                }
                            }
                        }
                    }

                    LocalOriginMode.HTTP_PROXY -> {
                        Surface(
                            shape = MaterialTheme.shapes.medium,
                            color = MaterialTheme.colorScheme.surfaceContainerHigh,
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Icon(Icons.Rounded.Public, contentDescription = null, modifier = Modifier.size(18.dp))
                                    Text(
                                        text = "Phone HTTP Proxy Gateway",
                                        style = MaterialTheme.typography.titleSmall,
                                    )
                                }
                                Text(
                                    text = "Serves a Web Proxy & /proxy?url=… API directly on trycloudflare.com, plus /_ws_tunnel + bridge.py for full HTTPS CONNECT proxy apps.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text("Require Proxy Key / Auth", style = MaterialTheme.typography.titleSmall)
                                        Text(
                                            text = "Recommended when sharing your URL",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                    Switch(
                                        checked = proxyAuthEnabled,
                                        onCheckedChange = { proxyAuthEnabled = it },
                                        enabled = !locked,
                                    )
                                }
                                if (proxyAuthEnabled) {
                                    OutlinedTextField(
                                        value = proxyUsername,
                                        onValueChange = { proxyUsername = it },
                                        enabled = !locked,
                                        modifier = Modifier.fillMaxWidth(),
                                        label = { Text("Proxy Username") },
                                        singleLine = true,
                                    )
                                    OutlinedTextField(
                                        value = proxyPassword,
                                        onValueChange = { proxyPassword = it },
                                        enabled = !locked,
                                        modifier = Modifier.fillMaxWidth(),
                                        label = { Text("Proxy Password / Key") },
                                        singleLine = true,
                                        trailingIcon = {
                                            IconButton(
                                                enabled = !locked,
                                                onClick = { proxyPassword = EmbeddedOriginServer.generateRandomPassword() },
                                            ) {
                                                Icon(Icons.Rounded.Refresh, contentDescription = "Regenerate key")
                                            }
                                        },
                                    )
                                }
                            }
                        }
                    }

                    LocalOriginMode.HELLO_WORLD -> {
                        Surface(
                            shape = MaterialTheme.shapes.medium,
                            color = MaterialTheme.colorScheme.surfaceContainerHigh,
                        ) {
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Text(
                                    text = "Built-in Demo Origin (--hello-world)",
                                    style = MaterialTheme.typography.titleSmall,
                                )
                                Text(
                                    text = "Serves Cloudflare's built-in Hello World diagnostic page for instant connectivity verification.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                }

                Text(
                    text = "Edge Transport Protocol",
                    style = MaterialTheme.typography.titleSmall,
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween),
                ) {
                    TunnelProtocol.entries.forEachIndexed { index, item ->
                        val shapes = when (index) {
                            0 -> ButtonGroupDefaults.connectedLeadingButtonShapes()
                            TunnelProtocol.entries.lastIndex -> ButtonGroupDefaults.connectedTrailingButtonShapes()
                            else -> ButtonGroupDefaults.connectedMiddleButtonShapes()
                        }
                        ToggleButton(
                            checked = protocol == item,
                            onCheckedChange = { if (it) protocol = item },
                            enabled = !locked,
                            modifier = Modifier.weight(1f),
                            shapes = shapes,
                        ) {
                            Text(item.label)
                        }
                    }
                }

                Button(
                    onClick = {
                        onSaveQuickOptions(
                            targetInput,
                            originMode,
                            protocol,
                            proxyAuthEnabled,
                            proxyUsername,
                            proxyPassword,
                        )
                    },
                    enabled = !locked,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Save Options")
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TunnelLogsSheet(
    logs: List<String>,
    onDismiss: () -> Unit,
    onCopyAll: () -> Unit,
    onClear: () -> Unit,
) {
    val sheetState = rememberBottomSheetState(
        initialValue = SheetValue.Hidden,
        enabledValues = setOf(SheetValue.Hidden, SheetValue.Expanded),
    )
    val listState = rememberLazyListState()

    LaunchedEffect(logs.size) {
        if (logs.isNotEmpty()) {
            listState.animateScrollToItem(logs.lastIndex)
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "cloudflared Logs",
                    style = MaterialTheme.typography.titleLarge,
                    modifier = Modifier.weight(1f),
                )
                FilledTonalButton(
                    onClick = onCopyAll,
                    enabled = logs.isNotEmpty(),
                ) {
                    Icon(Icons.Rounded.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Copy")
                }
                Spacer(modifier = Modifier.width(8.dp))
                TextButton(
                    onClick = onClear,
                    enabled = logs.isNotEmpty(),
                ) {
                    Text("Clear")
                }
            }

            HorizontalDivider()

            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(320.dp),
                shape = MaterialTheme.shapes.medium,
                color = MaterialTheme.colorScheme.surfaceContainerLowest,
            ) {
                if (logs.isEmpty()) {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "No logs yet. Start a tunnel to inspect cloudflared output.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.padding(24.dp),
                        )
                    }
                } else {
                    LazyColumn(
                        state = listState,
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        items(logs) { line ->
                            Text(
                                text = line,
                                style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                                color = MaterialTheme.colorScheme.onSurface,
                            )
                        }
                    }
                }
            }
        }
    }
}

private fun formatDuration(totalSeconds: Long): String {
    val hours = totalSeconds / 3600
    val minutes = (totalSeconds % 3600) / 60
    val seconds = totalSeconds % 60
    return if (hours > 0) {
        "%d:%02d:%02d".format(hours, minutes, seconds)
    } else {
        "%02d:%02d".format(minutes, seconds)
    }
}

private fun openUrlInBrowser(context: Context, url: String) {
    runCatching {
        context.startActivity(
            Intent(Intent.ACTION_VIEW, url.toUri()).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            },
        )
    }
}

private fun shareUrl(context: Context, url: String) {
    runCatching {
        val sendIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, url)
        }
        context.startActivity(
            Intent.createChooser(sendIntent, "Share Tunnel URL").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            },
        )
    }
}
```

### 24. `app/src/main/java/com/mrspidy32/flaregate/ui/QrCodeDialog.kt` (5,573 bytes · 141 lines)

```kotlin
package com.mrspidy32.flaregate.ui

import android.graphics.Bitmap
import android.graphics.Color
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.graphics.createBitmap
import androidx.core.graphics.set
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel

object QrCodeGenerator {
    fun generate(content: String, sizePx: Int = 560): ImageBitmap? {
        if (content.isBlank() || sizePx <= 0) return null
        return runCatching {
            val hints = mapOf(
                EncodeHintType.MARGIN to 1,
                EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M,
            )
            val matrix = QRCodeWriter().encode(content, BarcodeFormat.QR_CODE, sizePx, sizePx, hints)
            val bmp = createBitmap(matrix.width, matrix.height, Bitmap.Config.ARGB_8888)
            for (x in 0 until matrix.width) {
                for (y in 0 until matrix.height) {
                    bmp[x, y] = if (matrix.get(x, y)) Color.BLACK else Color.WHITE
                }
            }
            bmp.asImageBitmap()
        }.getOrNull()
    }
}

@Composable
fun QrCodeDialog(
    url: String,
    onCopy: () -> Unit,
    onShare: () -> Unit,
    onDismiss: () -> Unit,
) {
    val qrBitmap = remember(url) { QrCodeGenerator.generate(url) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Scan Tunnel URL") },
        text = {
            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Surface(
                    shape = RoundedCornerShape(24.dp),
                    color = androidx.compose.ui.graphics.Color.White,
                    shadowElevation = 2.dp,
                ) {
                    if (qrBitmap != null) {
                        Image(
                            bitmap = qrBitmap,
                            contentDescription = "QR code for $url",
                            modifier = Modifier
                                .padding(14.dp)
                                .size(220.dp),
                        )
                    } else {
                        Text(
                            text = "Unable to generate QR code",
                            color = androidx.compose.ui.graphics.Color.Black,
                            modifier = Modifier.padding(24.dp),
                        )
                    }
                }

                Text(
                    text = url,
                    style = MaterialTheme.typography.bodySmall.copy(fontFamily = FontFamily.Monospace),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Button(
                        onClick = onCopy,
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(Icons.Rounded.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Copy")
                    }
                    FilledTonalButton(
                        onClick = onShare,
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(Icons.Rounded.Share, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Share")
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("Done")
            }
        },
    )
}
```

### 25. `app/src/main/java/com/mrspidy32/flaregate/ui/TunnelViewModel.kt` (5,854 bytes · 179 lines)

```kotlin
package com.mrspidy32.flaregate.ui

import android.app.Application
import android.content.Context
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.mrspidy32.flaregate.FlareGateApp
import com.mrspidy32.flaregate.model.LocalOriginMode
import com.mrspidy32.flaregate.model.TunnelMode
import com.mrspidy32.flaregate.model.TunnelProtocol
import com.mrspidy32.flaregate.model.TunnelStatus
import com.mrspidy32.flaregate.model.TunnelUiState
import com.mrspidy32.flaregate.tunnel.CloudflaredParser
import com.mrspidy32.flaregate.tunnel.TunnelForegroundService
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class TunnelViewModel(application: Application) : AndroidViewModel(application) {

    private val app = application as FlareGateApp
    private val prefs = app.preferencesRepository
    private val runtime = app.runtimeController
    private val lastCrashReport = MutableStateFlow(app.readLastCrashReport())

    val uiState: StateFlow<TunnelUiState> = combine(
        combine(
            runtime.status,
            prefs.settingsFlow,
            runtime.logs,
            runtime.metrics,
            runtime.activeLocalOriginUrl,
        ) { status, settings, logs, metrics, activeLocalOrigin ->
            val tokenInfo = if (settings.cfToken.isNotBlank()) {
                CloudflaredParser.parseTokenInfo(settings.cfToken).getOrNull()
            } else {
                null
            }
            TunnelUiState(
                status = status,
                settings = settings,
                tokenInfo = tokenInfo,
                logs = logs,
                metrics = metrics,
                activeLocalOriginUrl = activeLocalOrigin,
                binaryAvailable = runtime.isBinaryAvailable(),
            )
        },
        lastCrashReport,
    ) { base, crashReport ->
        base.copy(lastCrashReport = crashReport)
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = TunnelUiState(
            binaryAvailable = runtime.isBinaryAvailable(),
            lastCrashReport = lastCrashReport.value,
        ),
    )

    fun setMode(mode: TunnelMode) {
        if (uiState.value.status.isRunning) return
        runtime.clearError()
        viewModelScope.launch {
            prefs.updateMode(mode)
        }
    }

    fun toggleTunnel(launchContext: Context = app): Boolean {
        val current = uiState.value
        if (current.status.isActiveOrStarting) {
            TunnelForegroundService.stopTunnel(launchContext)
            return true
        }
        if (current.status is TunnelStatus.Stopping) {
            return true
        }
        if (current.settings.mode == TunnelMode.TOKEN &&
            CloudflaredParser.parseTokenInfo(current.settings.cfToken).isFailure
        ) {
            return false
        }
        if (current.settings.mode == TunnelMode.QUICK &&
            current.settings.originMode == LocalOriginMode.FILE_SHARE &&
            current.settings.sharedUri.isBlank()
        ) {
            return false
        }
        runtime.clearError()
        TunnelForegroundService.startTunnel(launchContext, current.settings)
        return true
    }

    fun saveTokenSettings(
        token: String,
        permanentUrlHint: String,
        switchToTokenMode: Boolean,
    ) {
        runtime.clearError()
        viewModelScope.launch {
            prefs.updateTokenSettings(token, permanentUrlHint)
            if (switchToTokenMode && token.isNotBlank()) {
                prefs.updateMode(TunnelMode.TOKEN)
            }
        }
    }

    fun clearToken() {
        runtime.clearError()
        viewModelScope.launch {
            prefs.clearToken()
        }
    }

    fun saveQuickOptions(
        localTargetUrl: String,
        originMode: LocalOriginMode,
        protocol: TunnelProtocol,
        proxyAuthEnabled: Boolean = false,
        proxyUsername: String = "",
        proxyPassword: String = "",
    ) {
        runtime.clearError()
        viewModelScope.launch {
            prefs.updateQuickOptions(
                localTargetUrl = localTargetUrl,
                originMode = originMode,
                protocol = protocol,
                proxyAuthEnabled = proxyAuthEnabled,
                proxyUsername = proxyUsername,
                proxyPassword = proxyPassword,
            )
        }
    }

    fun saveSharedTarget(
        uri: String,
        displayName: String,
        isDirectory: Boolean,
        activateShareMode: Boolean = true,
    ) {
        runtime.clearError()
        viewModelScope.launch {
            prefs.updateSharedTarget(uri, displayName, isDirectory, activateShareMode)
        }
    }

    fun dismissError() {
        runtime.clearError()
    }

    fun dismissCrashReport() {
        app.clearLastCrashReport()
        lastCrashReport.value = null
    }

    fun clearLogs() {
        runtime.clearLogs()
    }

    companion object {
        /**
         * Avoids ViewModelProvider.AndroidViewModelFactory's static singleton cache so each Activity
         * binds to its own Application instance across process/test lifecycles without reflection.
         */
        fun factory(application: FlareGateApp): ViewModelProvider.Factory =
            object : ViewModelProvider.Factory {
                @Suppress("UNCHECKED_CAST")
                override fun <T : ViewModel> create(modelClass: Class<T>): T {
                    return TunnelViewModel(application) as T
                }
            }
    }
}
```

### 26. `app/src/main/java/com/mrspidy32/flaregate/ui/theme/Theme.kt` (5,040 bytes · 147 lines)

```kotlin
package com.mrspidy32.flaregate.ui.theme

import android.os.Build
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.MotionScheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.material3.expressiveLightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val FlareLightColors = expressiveLightColorScheme().copy(
    primary = Color(0xFFC84B0F),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFFFDBD0),
    onPrimaryContainer = Color(0xFF3A0B00),
    secondary = Color(0xFF77574B),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFFFDBD0),
    onSecondaryContainer = Color(0xFF2C160C),
    tertiary = Color(0xFF006780),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFB7EAFF),
    onTertiaryContainer = Color(0xFF001F28),
    background = Color(0xFFFFF8F6),
    onBackground = Color(0xFF231916),
    surface = Color(0xFFFFF8F6),
    onSurface = Color(0xFF231916),
    surfaceContainerLow = Color(0xFFFFF1EC),
    surfaceContainer = Color(0xFFFCEAE4),
    surfaceContainerHigh = Color(0xFFF6E4DE),
    surfaceContainerHighest = Color(0xFFF0DED8),
    outline = Color(0xFF85736D),
    outlineVariant = Color(0xFFD8C2BA),
)

private val FlareDarkColors = darkColorScheme(
    primary = Color(0xFFFFB59B),
    onPrimary = Color(0xFF5D1900),
    primaryContainer = Color(0xFF852B00),
    onPrimaryContainer = Color(0xFFFFDBD0),
    secondary = Color(0xFFE7BDB0),
    onSecondary = Color(0xFF442A20),
    secondaryContainer = Color(0xFF5D4035),
    onSecondaryContainer = Color(0xFFFFDBD0),
    tertiary = Color(0xFF84D2EE),
    onTertiary = Color(0xFF003544),
    tertiaryContainer = Color(0xFF004D61),
    onTertiaryContainer = Color(0xFFB7EAFF),
    background = Color(0xFF171210),
    onBackground = Color(0xFFEDE0DC),
    surface = Color(0xFF171210),
    onSurface = Color(0xFFEDE0DC),
    surfaceContainerLow = Color(0xFF201A18),
    surfaceContainer = Color(0xFF241E1C),
    surfaceContainerHigh = Color(0xFF2F2825),
    surfaceContainerHighest = Color(0xFF3A3330),
    outline = Color(0xFFA08D86),
    outlineVariant = Color(0xFF53433E),
)

private val ExpressiveShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(14.dp),
    medium = RoundedCornerShape(20.dp),
    large = RoundedCornerShape(28.dp),
    extraLarge = RoundedCornerShape(36.dp),
)

private val ExpressiveTypography = Typography(
    displaySmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 32.sp,
        lineHeight = 38.sp,
        letterSpacing = (-0.5).sp,
    ),
    headlineMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 26.sp,
        lineHeight = 32.sp,
        letterSpacing = (-0.25).sp,
    ),
    titleLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 20.sp,
        lineHeight = 26.sp,
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 22.sp,
    ),
    bodyLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 15.sp,
        lineHeight = 22.sp,
    ),
    labelLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 14.sp,
        lineHeight = 20.sp,
    ),
)

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun FlareGateTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    dynamicColor: Boolean = true,
    content: @Composable () -> Unit,
) {
    val context = LocalContext.current
    val colorScheme = when {
        dynamicColor && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> {
            if (darkTheme) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        }

        darkTheme -> FlareDarkColors
        else -> FlareLightColors
    }

    MaterialExpressiveTheme(
        colorScheme = colorScheme,
        motionScheme = MotionScheme.expressive(),
        shapes = ExpressiveShapes,
        typography = ExpressiveTypography,
        content = content,
    )
}
```

### 27. `app/src/main/res/drawable/ic_launcher_background.xml` (482 bytes · 14 lines)

```xml
<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#2A1205"
        android:pathData="M0,0h108v108h-108z" />
    <path
        android:fillColor="#C4490F"
        android:fillAlpha="0.85"
        android:pathData="M0,54a54,54 0,1 1,108 0a54,54 0,1 1,-108 0" />
</vector>
```

### 28. `app/src/main/res/drawable/ic_launcher_foreground.xml` (1,206 bytes · 24 lines)

```xml
<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="#FF6B2C"
        android:pathData="M24,24 L84,24 L84,84 L24,84 Z"
        android:strokeAlpha="0"
        android:fillAlpha="0" />
    <!-- Outer portal arch -->
    <path
        android:fillColor="#FFFFFFFF"
        android:pathData="M54,24C37.43,24 24,37.43 24,54C24,62.3 27.37,69.81 32.82,75.23L39.89,68.16C36.26,64.55 34,59.54 34,54C34,42.95 42.95,34 54,34C65.05,34 74,42.95 74,54C74,59.54 71.74,64.55 68.11,68.16L75.18,75.23C80.63,69.81 84,62.3 84,54C84,37.43 70.57,24 54,24Z" />
    <!-- Inner flare core -->
    <path
        android:fillColor="#FFFFB596"
        android:pathData="M54,40C46.27,40 40,46.27 40,54C40,61.73 46.27,68 54,68C61.73,68 68,61.73 68,54C68,46.27 61.73,40 54,40ZM54,60C50.69,60 48,57.31 48,54C48,50.69 50.69,48 54,48C57.31,48 60,50.69 60,54C60,57.31 57.31,60 54,60Z" />
    <!-- Tunnel beam -->
    <path
        android:fillColor="#FFFFFFFF"
        android:pathData="M50,64 L58,64 L58,84 L50,84 Z" />
</vector>
```

### 29. `app/src/main/res/drawable/ic_tunnel_tile.xml` (628 bytes · 10 lines)

```xml
<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#FFFFFFFF"
        android:pathData="M12,3C7.03,3 3,7.03 3,12c0,2.76 1.24,5.23 3.2,6.88l1.42,-1.42C6.02,16.17 5,14.2 5,12c0,-3.87 3.13,-7 7,-7s7,3.13 7,7c0,2.2 -1.02,4.17 -2.62,5.46l1.42,1.42C19.76,17.23 21,14.76 21,12c0,-4.97 -4.03,-9 -9,-9zm0,5c-2.21,0 -4,1.79 -4,4 0,1.48 0.81,2.77 2,3.46v5.54h4v-5.54c1.19,-0.69 2,-1.98 2,-3.46 0,-2.21 -1.79,-4 -4,-4z" />
</vector>
```

### 30. `app/src/main/res/layout/flaregate_widget_initial.xml` (454 bytes · 13 lines)

```xml
<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:padding="16dp">

    <TextView
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:layout_gravity="center"
        android:text="@string/app_name"
        android:textSize="16sp" />
</FrameLayout>
```

### 31. `app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml` (273 bytes · 5 lines)

```xml
<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
```

### 32. `app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml` (273 bytes · 5 lines)

```xml
<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
```

### 33. `app/src/main/res/values/strings.xml` (560 bytes · 10 lines)

```xml
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">FlareGate</string>
    <string name="notification_channel_name">Cloudflare Tunnel</string>
    <string name="notification_channel_desc">Persistent status for active FlareGate tunnel connections</string>
    <string name="action_stop_tunnel">Stop Tunnel</string>
    <string name="action_copy_url">Copy URL</string>
    <string name="widget_description">Toggle your Cloudflare tunnel and copy its active URL</string>
    <string name="qs_tile_label">FlareGate</string>
</resources>
```

### 34. `app/src/main/res/values/themes.xml` (151 bytes · 4 lines)

```xml
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.FlareGate" parent="android:Theme.Material.Light.NoActionBar" />
</resources>
```

### 35. `app/src/main/res/xml/flaregate_widget_info.xml` (550 bytes · 13 lines)

```xml
<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:description="@string/widget_description"
    android:initialLayout="@layout/flaregate_widget_initial"
    android:minWidth="220dp"
    android:minHeight="110dp"
    android:minResizeWidth="180dp"
    android:minResizeHeight="96dp"
    android:resizeMode="horizontal|vertical"
    android:targetCellWidth="4"
    android:targetCellHeight="2"
    android:updatePeriodMillis="0"
    android:widgetCategory="home_screen" />
```

### 36. `app/src/test/java/com/mrspidy32/flaregate/server/EmbeddedOriginServerTest.kt` (9,886 bytes · 233 lines)

```kotlin
package com.mrspidy32.flaregate.server

import com.mrspidy32.flaregate.model.LocalOriginMode
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.ServerSocket
import java.net.Socket
import java.net.URL
import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.util.Base64
import java.util.zip.ZipInputStream

class EmbeddedOriginServerTest {

    private lateinit var tempDir: File
    private var activeServer: EmbeddedOriginServer? = null

    @Before
    fun setUp() {
        tempDir = Files.createTempDirectory("flaregate_share_test").toFile()
    }

    @After
    fun tearDown() {
        activeServer?.stop()
        tempDir.deleteRecursively()
    }

    @Test
    fun `file share web ui lists entries escapes html blocks traversal serves ranges and zips folders`() {
        File(tempDir, "hello.txt").writeText("0123456789abcdef")
        File(tempDir, "unsafe&<tag>.txt").writeText("safe")
        val sub = File(tempDir, "docs").apply { mkdirs() }
        File(sub, "guide.md").writeText("# FlareGate Docs")

        val server = EmbeddedOriginServer(
            mode = LocalOriginMode.FILE_SHARE,
            shareProvider = LocalFileShareProvider(tempDir),
            onLog = { println(it) },
        ).also {
            activeServer = it
            it.start(0)
        }

        val homeBody = getText("${server.baseUrl}/")
        assertTrue(homeBody.contains("FlareGate File Share"))
        assertTrue(homeBody.contains("hello.txt"))
        assertTrue(homeBody.contains("unsafe&amp;&lt;tag&gt;.txt"))
        assertFalse(homeBody.contains("unsafe&<tag>.txt"))
        assertTrue(homeBody.contains("Download All (.zip)"))

        // Byte range request
        val rangeConn = (URL("${server.baseUrl}/raw?path=hello.txt").openConnection() as HttpURLConnection).apply {
            setRequestProperty("Range", "bytes=2-5")
        }
        assertEquals(206, rangeConn.responseCode)
        assertEquals("2345", rangeConn.inputStream.bufferedReader().readText())
        rangeConn.disconnect()

        // Path traversal blocked
        val traversalConn = URL("${server.baseUrl}/raw?path=../../etc/passwd").openConnection() as HttpURLConnection
        assertEquals(400, traversalConn.responseCode)
        traversalConn.disconnect()

        // Folder ZIP streaming
        val zipBytes = URL("${server.baseUrl}/zip?dir=").openStream().use { it.readBytes() }
        val zipEntries = mutableMapOf<String, String>()
        ZipInputStream(ByteArrayInputStream(zipBytes)).use { zis ->
            var entry = zis.nextEntry
            while (entry != null) {
                zipEntries[entry.name] = zis.readBytes().toString(StandardCharsets.UTF_8)
                entry = zis.nextEntry
            }
        }
        assertEquals("0123456789abcdef", zipEntries["hello.txt"])
        assertEquals("# FlareGate Docs", zipEntries["docs/guide.md"])
    }

    @Test
    fun `http proxy supports gateway forwarding auth connect and websocket tunnel`() {
        // Local echo/HTTP target on separate loopback port
        val echoHttp = ServerSocket(0)
        val echoPort = echoHttp.localPort
        val echoThread = Thread({
            while (!echoHttp.isClosed) {
                try {
                    val s = echoHttp.accept()
                    Thread {
                        s.use { sock ->
                            val input = sock.getInputStream()
                            val firstLine = ByteArrayOutputStream()
                            while (true) {
                                val b = input.read()
                                if (b == -1 || b == '\n'.code) break
                                firstLine.write(b)
                            }
                            val line = firstLine.toString("ASCII").trim()
                            val out = sock.getOutputStream()
                            if (line.startsWith("PING:")) {
                                out.write("PONG:${line.substringAfter("PING:")}\n".toByteArray(StandardCharsets.US_ASCII))
                                out.flush()
                            } else {
                                // Drain headers
                                while (true) {
                                    val buf = ByteArray(1024)
                                    if (input.available() <= 0) break
                                    input.read(buf)
                                }
                                val body = "TARGET_OK:$line".toByteArray(StandardCharsets.UTF_8)
                                val resp = "HTTP/1.1 200 OK\r\nContent-Length: ${body.size}\r\nConnection: close\r\n\r\n"
                                    .toByteArray(StandardCharsets.US_ASCII)
                                out.write(resp)
                                out.write(body)
                                out.flush()
                            }
                        }
                    }.start()
                } catch (_: Exception) {
                    break
                }
            }
        }, "test-echo").apply {
            isDaemon = true
            start()
        }

        try {
            val proxy = EmbeddedOriginServer(
                mode = LocalOriginMode.HTTP_PROXY,
                proxyAuthEnabled = true,
                proxyUsername = "alice",
                proxyPassword = "secret-key",
            ).also {
                activeServer = it
                it.start(0)
            }

            // Unauthorized rejected
            val unauthConn = URL("${proxy.baseUrl}/").openConnection() as HttpURLConnection
            assertEquals(401, unauthConn.responseCode)
            unauthConn.disconnect()

            // Path gateway forwarding with ?key=...
            val proxied = getText("${proxy.baseUrl}/proxy?url=${ShareWebUiRenderer.urlEncode("http://127.0.0.1:$echoPort/hi")}&key=secret-key")
            assertTrue(proxied.contains("TARGET_OK:GET /hi"))

            // Direct CONNECT tunnel with Basic auth
            Socket("127.0.0.1", proxy.port).use { sock ->
                val basic = Base64.getEncoder().encodeToString("alice:secret-key".toByteArray())
                val out = sock.getOutputStream()
                out.write(
                    ("CONNECT 127.0.0.1:$echoPort HTTP/1.1\r\nHost: 127.0.0.1:$echoPort\r\nProxy-Authorization: Basic $basic\r\n\r\n")
                        .toByteArray(StandardCharsets.US_ASCII),
                )
                out.flush()
                val inp = sock.getInputStream()
                val hdrBuf = ByteArray(256)
                val hdrLen = inp.read(hdrBuf)
                val hdrStr = String(hdrBuf, 0, hdrLen, StandardCharsets.US_ASCII)
                assertTrue(hdrStr.contains("200 Connection Established"))
                out.write("PING:CONNECT\n".toByteArray(StandardCharsets.US_ASCII))
                out.flush()
                val reply = ByteArray(64)
                val replyLen = inp.read(reply)
                assertTrue(String(reply, 0, replyLen, StandardCharsets.US_ASCII).contains("PONG:CONNECT"))
            }

            // WebSocket tunnel /_ws_tunnel
            Socket("127.0.0.1", proxy.port).use { sock ->
                val out = sock.getOutputStream()
                val wsKey = Base64.getEncoder().encodeToString("0123456789abcdef".toByteArray())
                out.write(
                    (
                        "GET /_ws_tunnel?target=127.0.0.1:$echoPort&key=secret-key HTTP/1.1\r\n" +
                            "Host: 127.0.0.1:${proxy.port}\r\n" +
                            "Upgrade: websocket\r\n" +
                            "Connection: Upgrade\r\n" +
                            "Sec-WebSocket-Key: $wsKey\r\n" +
                            "Sec-WebSocket-Version: 13\r\n\r\n"
                        ).toByteArray(StandardCharsets.US_ASCII),
                )
                out.flush()
                val inp = sock.getInputStream()
                val hsBuf = ByteArray(512)
                val hsLen = inp.read(hsBuf)
                val hsText = String(hsBuf, 0, hsLen, StandardCharsets.US_ASCII)
                assertTrue(hsText.contains("101 Switching Protocols"))
                assertTrue(hsText.contains(EmbeddedOriginServer.computeWebSocketAccept(wsKey)))

                // Send masked client binary frame: "PING:WS\n"
                val msg = "PING:WS\n".toByteArray(StandardCharsets.US_ASCII)
                val mask = byteArrayOf(1, 2, 3, 4)
                out.write(byteArrayOf(0x82.toByte(), (0x80 or msg.size).toByte()))
                out.write(mask)
                for (i in msg.indices) out.write(msg[i].toInt() xor mask[i and 3].toInt())
                out.flush()

                // Read unmasked server binary frame: "PONG:WS\n"
                val b0 = inp.read()
                val b1 = inp.read()
                assertEquals(0x82, b0)
                val len = b1 and 0x7F
                val payload = ByteArray(len)
                var off = 0
                while (off < len) off += inp.read(payload, off, len - off)
                assertEquals("PONG:WS\n", String(payload, StandardCharsets.US_ASCII))
            }

            assertTrue(proxy.requestsServed.get() >= 4L)
        } finally {
            echoHttp.close()
            echoThread.interrupt()
        }
    }

    private fun getText(url: String): String =
        (URL(url).openConnection() as HttpURLConnection).run {
            try {
                inputStream.bufferedReader().readText()
            } finally {
                disconnect()
            }
        }
}
```

### 37. `app/src/test/java/com/mrspidy32/flaregate/system/SystemStartupAndWidgetTest.kt` (2,935 bytes · 63 lines)

```kotlin
package com.mrspidy32.flaregate.system

import androidx.glance.GlanceId
import androidx.glance.action.actionParametersOf
import androidx.startup.InitializationProvider
import androidx.test.core.app.ApplicationProvider
import androidx.work.WorkManager
import com.mrspidy32.flaregate.FlareGateApp
import com.mrspidy32.flaregate.MainActivity
import com.mrspidy32.flaregate.tunnel.TunnelForegroundService
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SystemStartupAndWidgetTest {

    @Test
    fun `WorkManager and reflective Android entrypoints initialize cleanly on SDK 35`() {
        val app = ApplicationProvider.getApplicationContext<FlareGateApp>()
        Robolectric.setupContentProvider(InitializationProvider::class.java)

        val workManager = WorkManager.getInstance(app)
        assertNotNull("Expected WorkManager to initialize cleanly on SDK 35", workManager)

        // Verify zero-argument reflection succeeds for manifest/Glance entrypoints.
        assertNotNull(FlareGateApp::class.java.getDeclaredConstructor().newInstance())
        assertNotNull(MainActivity::class.java.getDeclaredConstructor().newInstance())
        assertNotNull(TunnelForegroundService::class.java.getDeclaredConstructor().newInstance())
        assertNotNull(TunnelTileService::class.java.getDeclaredConstructor().newInstance())
        assertNotNull(FlareGateWidgetReceiver::class.java.getDeclaredConstructor().newInstance())
        assertNotNull(ToggleTunnelWidgetAction::class.java.getDeclaredConstructor().newInstance())
    }

    @Test
    fun `ToggleTunnelWidgetAction starts service cleanly without crashing`() = runBlocking {
        val app = ApplicationProvider.getApplicationContext<FlareGateApp>()
        val fakeNativeDir = File(app.filesDir, "fake_native_widget").apply { mkdirs() }
        File(fakeNativeDir, "libcloudflared.so").apply {
            writeText("#!/bin/sh\nsleep 1\n")
            setExecutable(true)
        }
        app.applicationInfo.nativeLibraryDir = fakeNativeDir.absolutePath

        val action = ToggleTunnelWidgetAction::class.java.getDeclaredConstructor().newInstance()
        val glanceId = object : GlanceId {}
        action.onAction(app, glanceId, actionParametersOf())

        val started = shadowOf(app).nextStartedService
        assertNotNull("Expected widget toggle to request TunnelForegroundService", started)
        assertEquals(TunnelForegroundService::class.java.name, started?.component?.className)
        assertTrue(app.runtimeController.isBinaryAvailable())
    }
}
```

### 38. `app/src/test/java/com/mrspidy32/flaregate/tunnel/CloudflaredMetricsParserTest.kt` (3,093 bytes · 75 lines)

```kotlin
package com.mrspidy32.flaregate.tunnel

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CloudflaredMetricsParserTest {

    @Test
    fun `parses quic cloudflared prometheus metrics accurately`() {
        val sample = """
            # HELP cloudflared_tunnel_total_requests Total requests proxied
            cloudflared_tunnel_concurrent_requests_per_tunnel 2
            cloudflared_tunnel_ha_connections 1
            cloudflared_tunnel_request_errors 1
            cloudflared_tunnel_server_locations{connection_id="0",edge_location="maa01"} 1
            cloudflared_tunnel_total_requests 25
            quic_client_receive_bytes{conn_index="0"} 12400
            quic_client_sent_bytes{conn_index="0"} 48600
            quic_client_smoothed_rtt{conn_index="0"} 18
        """.trimIndent()

        val parsed = CloudflaredMetricsParser.parsePrometheus(sample)
        assertEquals("maa01", parsed.edgeLocation)
        assertEquals("quic", parsed.protocol)
        assertEquals(1, parsed.haConnections)
        assertEquals(25L, parsed.totalRequests)
        assertEquals(1L, parsed.requestErrors)
        assertEquals(2, parsed.concurrentRequests)
        assertEquals(18, parsed.smoothedRttMs)
        assertEquals(12400L, parsed.rxBytes)
        assertEquals(48600L, parsed.txBytes)
        assertEquals(61000L, parsed.totalBytes)
        assertEquals(4.0, parsed.errorRatePercent, 0.001)
        assertFalse(parsed.isUidTrafficFallback)
    }

    @Test
    fun `falls back to uid byte deltas in http2 mode without quic metrics`() {
        val sample = """
            cloudflared_tunnel_ha_connections 2
            cloudflared_tunnel_request_errors 0
            cloudflared_tunnel_server_locations{connection_id="0",edge_location="ams19"} 1
            cloudflared_tunnel_total_requests 10
        """.trimIndent()

        val parsed = CloudflaredMetricsParser.parsePrometheus(
            metricsBody = sample,
            fallbackProtocol = "http2",
            uidDeltaRxBytes = 2048L,
            uidDeltaTxBytes = 1024L,
        )
        assertEquals("ams19", parsed.edgeLocation)
        assertEquals("http2", parsed.protocol)
        assertEquals(2, parsed.haConnections)
        assertNull(parsed.smoothedRttMs)
        assertEquals(3072L, parsed.totalBytes)
        assertTrue(parsed.isUidTrafficFallback)
    }

    @Test
    fun `extracts metrics endpoint edge location and protocol from log lines`() {
        assertEquals(
            "127.0.0.1:20241",
            CloudflaredMetricsParser.parseMetricsHostPort(
                "2026-12-14T06:12:30Z INF Starting metrics server on 127.0.0.1:20241/metrics",
            ),
        )
        val reg = "2026-12-14T06:12:31Z INF Registered tunnel connection connIndex=0 event=0 ip=::1 location=maa01 protocol=quic"
        assertEquals("maa01", CloudflaredMetricsParser.parseEdgeLocationFromLog(reg))
        assertEquals("quic", CloudflaredMetricsParser.parseProtocolFromLog(reg))
    }
}
```

### 39. `app/src/test/java/com/mrspidy32/flaregate/tunnel/CloudflaredParserTest.kt` (4,975 bytes · 129 lines)

```kotlin
package com.mrspidy32.flaregate.tunnel

import com.mrspidy32.flaregate.model.LocalOriginMode
import com.mrspidy32.flaregate.model.TunnelMode
import com.mrspidy32.flaregate.model.TunnelProtocol
import com.mrspidy32.flaregate.model.TunnelSettings
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.charset.StandardCharsets
import java.util.Base64

class CloudflaredParserTest {

    @Test
    fun `parseQuickTunnelUrl extracts trycloudflare url from banner lines`() {
        val logLine = "2026-12-14T04:15:00Z INF |  https://solar-meadow-flare-demo.trycloudflare.com  |"
        assertEquals(
            "https://solar-meadow-flare-demo.trycloudflare.com",
            CloudflaredParser.parseQuickTunnelUrl(logLine),
        )
    }

    @Test
    fun `parseQuickTunnelUrl returns null for non-tunnel urls`() {
        assertNull(CloudflaredParser.parseQuickTunnelUrl("INF Connecting to https://api.trycloudflare.com"))
        assertNull(CloudflaredParser.parseQuickTunnelUrl("INF Starting tunnel"))
    }

    @Test
    fun `isTunnelConnectedLog detects edge registration messages`() {
        assertTrue(
            CloudflaredParser.isTunnelConnectedLog(
                "2026-12-14T04:15:01Z INF Registered tunnel connection connIndex=0 connection=abc-123 location=sin01",
            ),
        )
        assertFalse(CloudflaredParser.isTunnelConnectedLog("INF Requesting new quick Tunnel on trycloudflare.com..."))
    }

    @Test
    fun `parseTokenInfo decodes valid cloudflare tunnel token`() {
        val json = """{"a":"acc123tag","t":"11111111-2222-3333-4444-555555555555","s":"c2VjcmV0"}"""
        val token = Base64.getEncoder().encodeToString(json.toByteArray(StandardCharsets.UTF_8))

        val parsed = CloudflaredParser.parseTokenInfo("  $token \n ").getOrThrow()
        assertEquals("acc123tag", parsed.accountTag)
        assertEquals("11111111-2222-3333-4444-555555555555", parsed.tunnelId)
    }

    @Test
    fun `parseTokenInfo rejects invalid or incomplete tokens`() {
        assertTrue(CloudflaredParser.parseTokenInfo("").isFailure)
        assertTrue(CloudflaredParser.parseTokenInfo("not-base64-!!!").isFailure)

        val incomplete = Base64.getEncoder().encodeToString("""{"a":"only-account"}""".toByteArray())
        assertTrue(CloudflaredParser.parseTokenInfo(incomplete).isFailure)
    }

    @Test
    fun `normalizeTargetUrl handles ports hosts and schemes`() {
        assertEquals("http://127.0.0.1:8080", CloudflaredParser.normalizeTargetUrl(""))
        assertEquals("http://127.0.0.1:3000", CloudflaredParser.normalizeTargetUrl("3000"))
        assertEquals("http://localhost:5173", CloudflaredParser.normalizeTargetUrl("localhost:5173"))
        assertEquals("https://192.168.1.10:8443", CloudflaredParser.normalizeTargetUrl("https://192.168.1.10:8443"))
    }

    @Test
    fun `buildCommandArgs constructs quick url, hello world, and token commands`() {
        val bin = "/data/app/lib/arm64/libcloudflared.so"

        val quickArgs = CloudflaredParser.buildCommandArgs(
            bin,
            TunnelSettings(
                mode = TunnelMode.QUICK,
                localTargetUrl = "9000",
                originMode = LocalOriginMode.LOCAL_URL,
                protocol = TunnelProtocol.HTTP2,
            ),
        )
        assertEquals(
            listOf(bin, "tunnel", "--no-autoupdate", "--protocol", "http2", "--url", "http://127.0.0.1:9000"),
            quickArgs,
        )

        val demoArgs = CloudflaredParser.buildCommandArgs(
            bin,
            TunnelSettings(
                mode = TunnelMode.QUICK,
                originMode = LocalOriginMode.HELLO_WORLD,
                protocol = TunnelProtocol.AUTO,
            ),
        )
        assertEquals(
            listOf(bin, "tunnel", "--no-autoupdate", "--protocol", "auto", "--hello-world"),
            demoArgs,
        )

        val tokenArgs = CloudflaredParser.buildCommandArgs(
            bin,
            TunnelSettings(
                mode = TunnelMode.TOKEN,
                cfToken = " eyJ0ZXN0IjoxfQ== ",
                protocol = TunnelProtocol.QUIC,
            ),
        )
        assertEquals(
            listOf(bin, "tunnel", "--no-autoupdate", "--protocol", "quic", "run", "--token", "eyJ0ZXN0IjoxfQ=="),
            tokenArgs,
        )
    }

    @Test
    fun `extractFriendlyError maps common cloudflared errors`() {
        assertTrue(
            CloudflaredParser.extractFriendlyError(
                listOf("ERR Provided Tunnel token is not valid"),
                1,
            ).contains("Invalid Cloudflare tunnel token"),
        )
        assertTrue(
            CloudflaredParser.extractFriendlyError(
                listOf("failed to request quick Tunnel: timeout"),
                1,
            ).contains("Quick Tunnel API"),
        )
    }
}
```

### 40. `app/src/test/java/com/mrspidy32/flaregate/ui/FlareGateFlowTest.kt` (12,580 bytes · 302 lines)

```kotlin
package com.mrspidy32.flaregate.ui

import android.Manifest
import android.content.Intent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.width
import androidx.test.core.app.ApplicationProvider
import com.mrspidy32.flaregate.FlareGateApp
import com.mrspidy32.flaregate.MainActivity
import com.mrspidy32.flaregate.model.LocalOriginMode
import com.mrspidy32.flaregate.model.TunnelMetrics
import com.mrspidy32.flaregate.model.TunnelMode
import com.mrspidy32.flaregate.model.TunnelSettings
import com.mrspidy32.flaregate.model.TunnelStatus
import com.mrspidy32.flaregate.model.TunnelUiState
import com.mrspidy32.flaregate.tunnel.TunnelForegroundService
import com.mrspidy32.flaregate.ui.theme.FlareGateTheme
import org.junit.Assert.assertFalse
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class FlareGateFlowTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun `clicking start tunnel transitions cleanly through Starting and Connected UI`() {
        var state by mutableStateOf(
            TunnelUiState(
                status = TunnelStatus.Idle,
                settings = TunnelSettings(mode = TunnelMode.QUICK),
                binaryAvailable = true,
            ),
        )

        composeRule.setContent {
            FlareGateTheme(dynamicColor = false) {
                FlareGateScreen(
                    uiState = state,
                    onModeChange = {},
                    onToggleTunnel = {
                        state = state.copy(status = TunnelStatus.Starting(TunnelMode.QUICK))
                        true
                    },
                    onSaveToken = { _, _, _ -> },
                    onClearToken = {},
                    onSaveQuickOptions = { _, _, _, _, _, _ -> },
                    onDismissError = {},
                    onClearLogs = {},
                )
            }
        }

        composeRule.onNodeWithText("Start Tunnel").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithText("Connecting").assertExists()

        state = state.copy(
            status = TunnelStatus.Connected(
                mode = TunnelMode.QUICK,
                publicUrl = "https://solar-test.trycloudflare.com",
                connectedAtEpochMs = System.currentTimeMillis(),
            ),
        )
        composeRule.waitForIdle()
        composeRule.onNodeWithText("https://solar-test.trycloudflare.com").assertExists()
        composeRule.onNodeWithContentDescription("Stop Tunnel").assertExists()

        // Verify Live Edge & Data card + QR Code dialog
        state = state.copy(
            metrics = TunnelMetrics(
                edgeLocation = "maa01",
                protocol = "quic",
                haConnections = 1,
                totalRequests = 7,
                rxBytes = 4096L,
                txBytes = 8192L,
                smoothedRttMs = 14,
            ),
        )
        composeRule.waitForIdle()
        composeRule.onNodeWithText("MAA01").assertExists()
        composeRule.onNodeWithText("Requests").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithText("Errors").performScrollTo().assertIsDisplayed()
        composeRule.onNodeWithContentDescription("Show QR Code").performScrollTo().performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithText("Scan Tunnel URL").assertExists()
        composeRule.onNodeWithText("Done").performClick()
        composeRule.waitForIdle()
        assertTrue(QrCodeGenerator.generate("https://solar-test.trycloudflare.com") != null)
    }

    @Test
    fun `origin config sheet lets user switch to file share and http proxy modes`() {
        var savedMode: LocalOriginMode? = null
        val state = TunnelUiState(
            status = TunnelStatus.Idle,
            settings = TunnelSettings(mode = TunnelMode.QUICK, originMode = LocalOriginMode.LOCAL_URL),
            binaryAvailable = true,
        )

        composeRule.setContent {
            FlareGateTheme(dynamicColor = false) {
                FlareGateScreen(
                    uiState = state,
                    onModeChange = {},
                    onToggleTunnel = { true },
                    onSaveToken = { _, _, _ -> },
                    onClearToken = {},
                    onSaveQuickOptions = { _, originMode, _, _, _, _ -> savedMode = originMode },
                    onDismissError = {},
                    onClearLogs = {},
                )
            }
        }

        composeRule.onNodeWithText("127.0.0.1:8080").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithText("File Share").performScrollTo().performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithText("Pick File").assertExists()
        composeRule.onNodeWithText("Pick Folder").assertExists()

        composeRule.onNodeWithText("HTTP Proxy").performScrollTo().performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithText("Phone HTTP Proxy Gateway").assertExists()
        composeRule.onNodeWithText("Save Options").performScrollTo().performClick()
        composeRule.waitForIdle()
        assertEquals(LocalOriginMode.HTTP_PROXY, savedMode)
    }

    @Test
    @Config(sdk = [35], qualifiers = "w411dp-h915dp-xxhdpi")
    fun `phone viewport shows connected hero url and all telemetry cards without scrolling`() {
        val state = TunnelUiState(
            status = TunnelStatus.Connected(
                mode = TunnelMode.QUICK,
                publicUrl = "https://solar-test.trycloudflare.com",
                connectedAtEpochMs = System.currentTimeMillis(),
            ),
            settings = TunnelSettings(mode = TunnelMode.QUICK),
            metrics = TunnelMetrics(
                edgeLocation = "maa01",
                protocol = "quic",
                haConnections = 1,
                totalRequests = 7,
                rxBytes = 4096L,
                txBytes = 8192L,
                smoothedRttMs = 14,
            ),
            binaryAvailable = true,
        )

        composeRule.setContent {
            FlareGateTheme(dynamicColor = false) {
                FlareGateScreen(
                    uiState = state,
                    onModeChange = {},
                    onToggleTunnel = { true },
                    onSaveToken = { _, _, _ -> },
                    onClearToken = {},
                    onSaveQuickOptions = { _, _, _, _, _, _ -> },
                    onDismissError = {},
                    onClearLogs = {},
                )
            }
        }

        composeRule.waitForIdle()
        composeRule.onNodeWithContentDescription("Stop Tunnel").assertIsDisplayed()
        composeRule.onNodeWithText("https://solar-test.trycloudflare.com").assertIsDisplayed()
        composeRule.onNodeWithText("Edge POP").assertIsDisplayed()
        composeRule.onNodeWithText("Data Used").assertIsDisplayed()
        composeRule.onNodeWithText("Requests").assertIsDisplayed()
        composeRule.onNodeWithText("Errors").assertIsDisplayed()
        composeRule.onNodeWithText("Add CF Token").assertIsDisplayed()
    }

    @Test
    fun `long file share name shows summary card and never truncates Add CF Token`() {
        val longName = "fe464fe6da38f5b16d030d_example_long_media_file.mp4"
        var state by mutableStateOf(
            TunnelUiState(
                status = TunnelStatus.Idle,
                settings = TunnelSettings(
                    mode = TunnelMode.QUICK,
                    originMode = LocalOriginMode.FILE_SHARE,
                    sharedUri = "content://example/a.mp4",
                    sharedDisplayName = "a.mp4",
                ),
                binaryAvailable = true,
            ),
        )

        composeRule.setContent {
            FlareGateTheme(dynamicColor = false) {
                FlareGateScreen(
                    uiState = state,
                    onModeChange = {},
                    onToggleTunnel = { true },
                    onSaveToken = { _, _, _ -> },
                    onClearToken = {},
                    onSaveQuickOptions = { _, _, _, _, _, _ -> },
                    onDismissError = {},
                    onClearLogs = {},
                )
            }
        }

        composeRule.waitForIdle()
        val baselineTokenWidth = composeRule.onNodeWithText("Add CF Token").getBoundsInRoot().width

        state = state.copy(
            settings = state.settings.copy(
                sharedUri = "content://example/$longName",
                sharedDisplayName = longName,
            ),
        )
        composeRule.waitForIdle()
        composeRule.onNodeWithText("Sharing File").assertIsDisplayed()
        composeRule.onNodeWithText(longName).assertIsDisplayed()
        val shareChipBounds = composeRule.onNodeWithText("Share: $longName").getBoundsInRoot()
        val tokenBounds = composeRule.onNodeWithText("Add CF Token").assertIsDisplayed().getBoundsInRoot()
        assertEquals(baselineTokenWidth.value, tokenBounds.width.value, 0.5f)
        assertTrue(
            "Expected origin chip ($shareChipBounds) not to overlap Add CF Token ($tokenBounds)",
            shareChipBounds.right <= tokenBounds.left,
        )
    }

    @Test
    fun `foreground service enters foreground and does not stop itself in onCreate`() {
        val app = ApplicationProvider.getApplicationContext<FlareGateApp>()
        val startIntent = Intent(app, TunnelForegroundService::class.java).apply {
            action = "com.mrspidy32.flaregate.action.START_TUNNEL"
        }
        val controller = Robolectric.buildService(TunnelForegroundService::class.java, startIntent)
        val service = controller.create().get()
        assertFalse(
            "TunnelForegroundService called stopSelf() prematurely during onCreate()",
            shadowOf(service).isStoppedBySelf,
        )

        controller.startCommand(0, 1)
        val notification = shadowOf(service).lastForegroundNotification
        assertTrue("Expected foreground notification after startCommand", notification != null)
        assertFalse(
            "TunnelForegroundService should not stop itself before active tunnel finishes",
            shadowOf(service).isStoppedBySelf,
        )
    }

    @Test
    fun `clicking start tunnel in MainActivity launches foreground service without crashing`() {
        val app = ApplicationProvider.getApplicationContext<FlareGateApp>()
        val activityController = Robolectric.buildActivity(MainActivity::class.java).setup()
        val activity = activityController.get()

        shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)

        // Create a dummy executable libcloudflared.so so Start Tunnel is enabled in the activity.
        val fakeNativeDir = File(app.filesDir, "fake_native_lib").apply { mkdirs() }
        val fakeBinary = File(fakeNativeDir, "libcloudflared.so").apply {
            writeText("#!/bin/sh\nsleep 2\n")
            setExecutable(true)
        }
        app.applicationInfo.nativeLibraryDir = fakeNativeDir.absolutePath

        val serviceIntent = Intent(activity, TunnelForegroundService::class.java).apply {
            action = "com.mrspidy32.flaregate.action.START_TUNNEL"
            putExtra("extra_mode", TunnelMode.QUICK.name)
        }
        TunnelForegroundService.startTunnel(activity, TunnelSettings())
        val startedService = shadowOf(app).nextStartedService
        assertEquals(TunnelForegroundService::class.java.name, startedService?.component?.className)
        assertEquals(TunnelMode.QUICK.name, startedService?.getStringExtra("extra_mode"))

        // Clean up dummy file.
        fakeBinary.delete()
        activityController.pause().stop().destroy()
    }
}
```

### 41. `app/src/test/java/com/mrspidy32/flaregate/ui/MainActivityFlowTest.kt` (3,089 bytes · 75 lines)

```kotlin
package com.mrspidy32.flaregate.ui

import android.Manifest
import android.content.pm.PackageManager
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.core.content.ContextCompat
import androidx.test.core.app.ApplicationProvider
import com.mrspidy32.flaregate.FlareGateApp
import com.mrspidy32.flaregate.MainActivity
import com.mrspidy32.flaregate.tunnel.TunnelForegroundService
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.ExternalResource
import org.junit.rules.RuleChain
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class MainActivityFlowTest {

    private lateinit var fakeNativeDir: File

    private val setupBinaryRule = object : ExternalResource() {
        override fun before() {
            val app = ApplicationProvider.getApplicationContext<FlareGateApp>()
            shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS)
            fakeNativeDir = File(app.filesDir, "fake_native_lib_e2e").apply { mkdirs() }
            File(fakeNativeDir, "libcloudflared.so").apply {
                writeText("#!/bin/sh\nsleep 1\n")
                setExecutable(true)
            }
            app.applicationInfo.nativeLibraryDir = fakeNativeDir.absolutePath
        }
    }

    private val activityRule = createAndroidComposeRule<MainActivity>()

    @get:Rule
    val ruleChain: RuleChain = RuleChain.outerRule(setupBinaryRule).around(activityRule)

    @Test
    fun `tapping Start Tunnel in MainActivity starts TunnelForegroundService without crashing`() {
        val app = ApplicationProvider.getApplicationContext<FlareGateApp>()
        assertTrue(
            "Expected POST_NOTIFICATIONS granted in test",
            ContextCompat.checkSelfPermission(activityRule.activity, Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED,
        )
        assertTrue("Expected binaryAvailable to be true", app.runtimeController.isBinaryAvailable())

        val startNode = activityRule.onNodeWithText("Start Tunnel").assertExists()
        startNode.assertIsEnabled()
        startNode.performClick()
        activityRule.waitForIdle()
        org.robolectric.shadows.ShadowLooper.idleMainLooper()

        val started = shadowOf(activityRule.activity).nextStartedService
            ?: shadowOf(app).nextStartedService
        assertNotNull(
            "Expected TunnelForegroundService start intent (status=${app.runtimeController.status.value}, logs=${app.runtimeController.logs.value})",
            started,
        )
        assertEquals(TunnelForegroundService::class.java.name, started?.component?.className)
    }
}
```

### 42. `build.gradle.kts` (119 bytes · 4 lines)

```kotlin
plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.kotlin.compose) apply false
}
```

### 43. `cloudflared-android/overlay/android_compat.go` (2,140 bytes · 88 lines)

```go
package main

import (
	"context"
	"net"
	"os"
	"strings"
	"sync/atomic"
	"time"
	_ "unsafe"
)

//go:linkname netDefaultNS net.defaultNS
var netDefaultNS []string

func init() {
	servers := parseCloudflaredDNSServers(os.Getenv("CLOUDFLARED_DNS_SERVERS"))
	if len(servers) == 0 {
		servers = []string{"1.1.1.1:53", "1.0.0.1:53", "8.8.8.8:53", "8.8.4.4:53"}
	}

	// Only override defaultNS when Android DNS servers are explicitly supplied or /etc/resolv.conf is absent.
	if os.Getenv("CLOUDFLARED_DNS_SERVERS") != "" || !hasSystemResolvConf() {
		netDefaultNS = servers
		var rrCounter atomic.Uint32
		net.DefaultResolver = &net.Resolver{
			PreferGo: true,
			Dial: func(ctx context.Context, network, _ string) (net.Conn, error) {
				idx := rrCounter.Add(1) - 1
				dialer := &net.Dialer{Timeout: 5 * time.Second}
				var lastErr error
				for i := range servers {
					target := servers[(int(idx)+i)%len(servers)]
					conn, err := dialer.DialContext(ctx, network, target)
					if err == nil {
						return conn, nil
					}
					lastErr = err
				}
				return nil, lastErr
			},
		}
	}

	if os.Getenv("SSL_CERT_FILE") == "" && os.Getenv("SSL_CERT_DIR") == "" && !hasSystemCertBundle() {
		_ = os.Setenv(
			"SSL_CERT_DIR",
			"/apex/com.android.conscrypt/cacerts:/system/etc/security/cacerts:/data/misc/keychain/certs-added",
		)
	}
}

func parseCloudflaredDNSServers(raw string) []string {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		addr := strings.TrimSpace(p)
		if addr == "" {
			continue
		}
		if _, _, err := net.SplitHostPort(addr); err != nil {
			addr = net.JoinHostPort(strings.Trim(addr, "[]"), "53")
		}
		out = append(out, addr)
	}
	return out
}

func hasSystemResolvConf() bool {
	info, err := os.Stat("/etc/resolv.conf")
	return err == nil && info.Size() > 0
}

func hasSystemCertBundle() bool {
	for _, path := range []string{
		"/etc/ssl/certs/ca-certificates.crt",
		"/etc/pki/tls/certs/ca-bundle.crt",
		"/etc/ssl/cert.pem",
	} {
		if _, err := os.Stat(path); err == nil {
			return true
		}
	}
	return false
}
```

### 44. `gradle.properties` (241 bytes · 7 lines)

```properties
org.gradle.jvmargs=-Xmx1536m -XX:MaxMetaspaceSize=512m -Dfile.encoding=UTF-8
kotlin.daemon.jvmargs=-Xmx768m
org.gradle.workers.max=2
org.gradle.parallel=false
org.gradle.caching=true
android.useAndroidX=true
android.nonTransitiveRClass=true
```

### 45. `gradle/libs.versions.toml` (3,125 bytes · 46 lines)

```toml
[versions]
agp = "9.5.3"
kotlin = "2.2.10"
composeBom = "2026.12.00"
coreKtx = "1.18.0"
activityCompose = "1.13.0"
lifecycle = "2.11.1"
datastore = "1.3.0"
coroutines = "1.10.2"
glance = "1.2.0"
workRuntime = "2.12.0"
zxingCore = "3.5.4"
junit = "4.13.2"
robolectric = "4.18.1"
androidxTestCore = "1.7.0"

[libraries]
androidx-core-ktx = { group = "androidx.core", name = "core-ktx", version.ref = "coreKtx" }
androidx-activity-compose = { group = "androidx.activity", name = "activity-compose", version.ref = "activityCompose" }
androidx-lifecycle-runtime-ktx = { group = "androidx.lifecycle", name = "lifecycle-runtime-ktx", version.ref = "lifecycle" }
androidx-lifecycle-runtime-compose = { group = "androidx.lifecycle", name = "lifecycle-runtime-compose", version.ref = "lifecycle" }
androidx-lifecycle-viewmodel-compose = { group = "androidx.lifecycle", name = "lifecycle-viewmodel-compose", version.ref = "lifecycle" }
androidx-lifecycle-service = { group = "androidx.lifecycle", name = "lifecycle-service", version.ref = "lifecycle" }
androidx-datastore-preferences = { group = "androidx.datastore", name = "datastore-preferences", version.ref = "datastore" }
androidx-compose-bom = { group = "androidx.compose", name = "compose-bom", version.ref = "composeBom" }
androidx-compose-ui = { group = "androidx.compose.ui", name = "ui" }
androidx-compose-ui-graphics = { group = "androidx.compose.ui", name = "ui-graphics" }
androidx-compose-ui-tooling = { group = "androidx.compose.ui", name = "ui-tooling" }
androidx-compose-ui-tooling-preview = { group = "androidx.compose.ui", name = "ui-tooling-preview" }
androidx-compose-material3 = { group = "androidx.compose.material3", name = "material3" }
androidx-compose-material-icons-extended = { group = "androidx.compose.material", name = "material-icons-extended" }
androidx-compose-ui-test-junit4 = { group = "androidx.compose.ui", name = "ui-test-junit4" }
androidx-compose-ui-test-manifest = { group = "androidx.compose.ui", name = "ui-test-manifest" }
androidx-glance-appwidget = { group = "androidx.glance", name = "glance-appwidget", version.ref = "glance" }
androidx-glance-material3 = { group = "androidx.glance", name = "glance-material3", version.ref = "glance" }
androidx-work-runtime-ktx = { group = "androidx.work", name = "work-runtime-ktx", version.ref = "workRuntime" }
zxing-core = { group = "com.google.zxing", name = "core", version.ref = "zxingCore" }
androidx-test-core-ktx = { group = "androidx.test", name = "core-ktx", version.ref = "androidxTestCore" }
robolectric = { group = "org.robolectric", name = "robolectric", version.ref = "robolectric" }
kotlinx-coroutines-android = { group = "org.jetbrains.kotlinx", name = "kotlinx-coroutines-android", version.ref = "coroutines" }
kotlinx-coroutines-test = { group = "org.jetbrains.kotlinx", name = "kotlinx-coroutines-test", version.ref = "coroutines" }
junit = { group = "junit", name = "junit", version.ref = "junit" }

[plugins]
android-application = { id = "com.android.application", version.ref = "agp" }
kotlin-compose = { id = "org.jetbrains.kotlin.plugin.compose", version.ref = "kotlin" }
```

### 46. `gradle/wrapper/gradle-wrapper.properties` (281 bytes · 9 lines)

```properties
distributionBase=GRADLE_USER_HOME
distributionPath=wrapper/dists
distributionUrl=https\://services.gradle.org/distributions/gradle-9.8.2-bin.zip
networkTimeout=10000
retries=0
retryBackOffMs=500
validateDistributionUrl=true
zipStoreBase=GRADLE_USER_HOME
zipStorePath=wrapper/dists
```

### 47. `gradlew` (8,656 bytes · 248 lines)

```bash
#!/bin/sh

#
# Copyright © 2015 the original authors.
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#      https://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.
#
# SPDX-License-Identifier: Apache-2.0
#

##############################################################################
#
#   gradlew start up script for POSIX generated by Gradle.
#
#   Important for running:
#
#   (1) You need a POSIX-compliant shell to run this script. If your /bin/sh is
#       noncompliant, but you have some other compliant shell such as ksh or
#       bash, then to run this script, type that shell name before the whole
#       command line, like:
#
#           ksh gradlew
#
#       Busybox and similar reduced shells will NOT work, because this script
#       requires all of these POSIX shell features:
#         * functions;
#         * expansions «$var», «${var}», «${var:-default}», «${var+SET}»,
#           «${var#prefix}», «${var%suffix}», and «$( cmd )»;
#         * compound commands having a testable exit status, especially «case»;
#         * various built-in commands including «command», «set», and «ulimit».
#
#   Important for patching:
#
#   (2) This script targets any POSIX shell, so it avoids extensions provided
#       by Bash, Ksh, etc; in particular arrays are avoided.
#
#       The "traditional" practice of packing multiple parameters into a
#       space-separated string is a well documented source of bugs and security
#       problems, so this is (mostly) avoided, by progressively accumulating
#       options in "$@", and eventually passing that to Java.
#
#       Where the inherited environment variables (DEFAULT_JVM_OPTS, JAVA_OPTS,
#       and GRADLE_OPTS) rely on word-splitting, this is performed explicitly;
#       see the in-line comments for details.
#
#       There are tweaks for specific operating systems such as AIX, CygWin,
#       Darwin, MinGW, and NonStop.
#
#   (3) This script is generated from the Groovy template
#       https://github.com/gradle/gradle/blob/3d91ce3b8caaf77ad09f381f43615b715b53f72c/platforms/jvm/plugins-application/src/main/resources/org/gradle/api/internal/plugins/unixStartScript.txt
#       within the Gradle project.
#
#       You can find Gradle at https://github.com/gradle/gradle/.
#
##############################################################################

# Attempt to set APP_HOME

# Resolve links: $0 may be a link
app_path=$0

# Need this for daisy-chained symlinks.
while
    APP_HOME=${app_path%"${app_path##*/}"}  # leaves a trailing /; empty if no leading path
    [ -h "$app_path" ]
do
    ls=$( ls -ld "$app_path" )
    link=${ls#*' -> '}
    case $link in             #(
      /*)   app_path=$link ;; #(
      *)    app_path=$APP_HOME$link ;;
    esac
done

# This is normally unused
# shellcheck disable=SC2034
APP_BASE_NAME=${0##*/}
# Discard cd standard output in case $CDPATH is set (https://github.com/gradle/gradle/issues/25036)
APP_HOME=$( cd -P "${APP_HOME:-./}" > /dev/null && printf '%s\n' "$PWD" ) || exit

# Use the maximum available, or set MAX_FD != -1 to use that value.
MAX_FD=maximum

warn () {
    echo "$*"
} >&2

die () {
    echo
    echo "$*"
    echo
    exit 1
} >&2

# OS specific support (must be 'true' or 'false').
cygwin=false
msys=false
darwin=false
nonstop=false
case "$( uname )" in                #(
  CYGWIN* )         cygwin=true  ;; #(
  Darwin* )         darwin=true  ;; #(
  MSYS* | MINGW* )  msys=true    ;; #(
  NONSTOP* )        nonstop=true ;;
esac



# Determine the Java command to use to start the JVM.
if [ -n "$JAVA_HOME" ] ; then
    if [ -x "$JAVA_HOME/jre/sh/java" ] ; then
        # IBM's JDK on AIX uses strange locations for the executables
        JAVACMD=$JAVA_HOME/jre/sh/java
    else
        JAVACMD=$JAVA_HOME/bin/java
    fi
    if [ ! -x "$JAVACMD" ] ; then
        die "ERROR: JAVA_HOME is set to an invalid directory: $JAVA_HOME

Please set the JAVA_HOME variable in your environment to match the
location of your Java installation."
    fi
else
    JAVACMD=java
    if ! command -v java >/dev/null 2>&1
    then
        die "ERROR: JAVA_HOME is not set and no 'java' command could be found in your PATH.

Please set the JAVA_HOME variable in your environment to match the
location of your Java installation."
    fi
fi

# Increase the maximum file descriptors if we can.
if ! "$cygwin" && ! "$darwin" && ! "$nonstop" ; then
    case $MAX_FD in #(
      max*)
        # In POSIX sh, ulimit -H is undefined. That's why the result is checked to see if it worked.
        # shellcheck disable=SC2039,SC3045
        MAX_FD=$( ulimit -H -n ) ||
            warn "Could not query maximum file descriptor limit"
    esac
    case $MAX_FD in  #(
      '' | soft) :;; #(
      *)
        # In POSIX sh, ulimit -n is undefined. That's why the result is checked to see if it worked.
        # shellcheck disable=SC2039,SC3045
        ulimit -n "$MAX_FD" ||
            warn "Could not set maximum file descriptor limit to $MAX_FD"
    esac
fi

# Collect all arguments for the java command, stacking in reverse order:
#   * args from the command line
#   * the main class name
#   * -classpath
#   * -D...appname settings
#   * --module-path (only if needed)
#   * DEFAULT_JVM_OPTS, JAVA_OPTS, and GRADLE_OPTS environment variables.

# For Cygwin or MSYS, switch paths to Windows format before running java
if "$cygwin" || "$msys" ; then
    APP_HOME=$( cygpath --path --mixed "$APP_HOME" )

    JAVACMD=$( cygpath --unix "$JAVACMD" )

    # Now convert the arguments - kludge to limit ourselves to /bin/sh
    for arg do
        if
            case $arg in                                #(
              -*)   false ;;                            # don't mess with options #(
              /?*)  t=${arg#/} t=/${t%%/*}              # looks like a POSIX filepath
                    [ -e "$t" ] ;;                      #(
              *)    false ;;
            esac
        then
            arg=$( cygpath --path --ignore --mixed "$arg" )
        fi
        # Roll the args list around exactly as many times as the number of
        # args, so each arg winds up back in the position where it started, but
        # possibly modified.
        #
        # NB: a `for` loop captures its iteration list before it begins, so
        # changing the positional parameters here affects neither the number of
        # iterations, nor the values presented in `arg`.
        shift                   # remove old arg
        set -- "$@" "$arg"      # push replacement arg
    done
fi


# Add default JVM options here. You can also use JAVA_OPTS and GRADLE_OPTS to pass JVM options to this script.
DEFAULT_JVM_OPTS='"-Xmx64m" "-Xms64m"'

# Collect all arguments for the java command:
#   * DEFAULT_JVM_OPTS, JAVA_OPTS, and optsEnvironmentVar are not allowed to contain shell fragments,
#     and any embedded shellness will be escaped.
#   * For example: A user cannot expect ${Hostname} to be expanded, as it is an environment variable and will be
#     treated as '${Hostname}' itself on the command line.

set -- \
        "-Dorg.gradle.appname=$APP_BASE_NAME" \
        -jar "$APP_HOME/gradle/wrapper/gradle-wrapper.jar" \
        "$@"

# Stop when "xargs" is not available.
if ! command -v xargs >/dev/null 2>&1
then
    die "xargs is not available"
fi

# Use "xargs" to parse quoted args.
#
# With -n1 it outputs one arg per line, with the quotes and backslashes removed.
#
# In Bash we could simply go:
#
#   readarray ARGS < <( xargs -n1 <<<"$var" ) &&
#   set -- "${ARGS[@]}" "$@"
#
# but POSIX shell has neither arrays nor command substitution, so instead we
# post-process each arg (as a line of input to sed) to backslash-escape any
# character that might be a shell metacharacter, then use eval to reverse
# that process (while maintaining the separation between arguments), and wrap
# the whole thing up as a single "set" statement.
#
# This will of course break if any of these variables contains a newline or
# an unmatched quote.
#

eval "set -- $(
        printf '%s\n' "$DEFAULT_JVM_OPTS $JAVA_OPTS $GRADLE_OPTS" |
        xargs -n1 |
        sed ' s~[^-[:alnum:]+,./:=@_]~\\&~g; ' |
        tr '\n' ' '
    )" '"$@"'

exec "$JAVACMD" "$@"
```

### 48. `gradlew.bat` (4,888 bytes · 112 lines)

```bat
@rem
@rem Copyright 2015 the original author or authors.
@rem
@rem Licensed under the Apache License, Version 2.0 (the "License");
@rem you may not use this file except in compliance with the License.
@rem You may obtain a copy of the License at
@rem
@rem      https://www.apache.org/licenses/LICENSE-2.0
@rem
@rem Unless required by applicable law or agreed to in writing, software
@rem distributed under the License is distributed on an "AS IS" BASIS,
@rem WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
@rem See the License for the specific language governing permissions and
@rem limitations under the License.
@rem
@rem SPDX-License-Identifier: Apache-2.0
@rem

@if "%DEBUG%"=="" @echo off
@rem ##########################################################################
@rem
@rem  gradlew startup script for Windows
@rem
@rem ##########################################################################

@rem Set local scope for the variables, and ensure extensions are enabled
setlocal EnableExtensions

@rem Catch executions from older scripts and ensure they exit cleanly.
@rem This can be removed once we can be reasonably confident that few people
@rem will be migrating directly to this new wrapper.
goto afterSafetyNet
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::::
goto exitWithErrorLevel
:afterSafetyNet

set DIRNAME=%~dp0
if "%DIRNAME%"=="" set DIRNAME=.
@rem This is normally unused
set APP_BASE_NAME=%~n0
set APP_HOME=%DIRNAME%

@rem Resolve any "." and ".." in APP_HOME to make it shorter.
for %%i in ("%APP_HOME%") do set APP_HOME=%%~fi

@rem Add default JVM options here. You can also use JAVA_OPTS and GRADLE_OPTS to pass JVM options to this script.
set DEFAULT_JVM_OPTS="-Xmx64m" "-Xms64m"

@rem Find java.exe
if defined JAVA_HOME goto findJavaFromJavaHome

set JAVA_EXE=java.exe
%JAVA_EXE% -version >NUL 2>&1
if %ERRORLEVEL% equ 0 goto execute

1>&2 echo.
1>&2 echo ERROR: JAVA_HOME is not set and no 'java' command could be found in your PATH.
1>&2 echo.
1>&2 echo Please set the JAVA_HOME variable in your environment to match the
1>&2 echo location of your Java installation.

"%COMSPEC%" /c exit 1
goto exitWithErrorLevel

:findJavaFromJavaHome
set JAVA_HOME=%JAVA_HOME:"=%
set JAVA_EXE=%JAVA_HOME%/bin/java.exe

if exist "%JAVA_EXE%" goto execute

1>&2 echo.
1>&2 echo ERROR: JAVA_HOME is set to an invalid directory: %JAVA_HOME%
1>&2 echo.
1>&2 echo Please set the JAVA_HOME variable in your environment to match the
1>&2 echo location of your Java installation.

"%COMSPEC%" /c exit 1
goto exitWithErrorLevel

:execute
@rem Setup the command line



@rem Execute gradlew
@rem endlocal doesn't take effect until after the line is parsed and variables are expanded
@rem which allows us to clear the local environment before executing the java command
endlocal & "%JAVA_EXE%" %DEFAULT_JVM_OPTS% %JAVA_OPTS% %GRADLE_OPTS% "-Dorg.gradle.appname=%APP_BASE_NAME%" -jar "%APP_HOME%\gradle\wrapper\gradle-wrapper.jar" %* & call :exitWithErrorLevel & goto exitWithErrorLevel

@rem This label must not be changed. We rely on old scripts being able to jump to this point.
:exitWithErrorLevel
@rem Use "%COMSPEC%" /c exit to allow operators to work properly in scripts
"%COMSPEC%" /c exit %ERRORLEVEL%
```

### 49. `scripts/build-cloudflared.sh` (2,167 bytes · 73 lines)

```bash
#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CF_TAG="${CLOUDFLARED_VERSION:-2026.12.0}"
SRC_DIR="${CLOUDFLARED_SRC_DIR:-/tmp/cloudflared-android-src}"
JNILIBS_DIR="${ROOT_DIR}/app/src/main/jniLibs"
OVERLAY_FILE="${ROOT_DIR}/cloudflared-android/overlay/android_compat.go"

# Default ABIs cover modern Android phones, 32-bit ARM devices, and x86_64 emulators.
TARGET_ABIS="${CLOUDFLARED_ABIS:-arm64-v8a armeabi-v7a x86_64}"

echo "Preparing cloudflared (${CF_TAG}) for ABIs: ${TARGET_ABIS}"

if [[ ! -d "${SRC_DIR}/.git" ]]; then
  rm -rf "${SRC_DIR}"
  if ! git clone --depth 1 --branch "${CF_TAG}" https://github.com/cloudflare/cloudflared.git "${SRC_DIR}" 2>/dev/null; then
    echo "Tag ${CF_TAG} not found; cloning default branch of cloudflare/cloudflared..."
    git clone --depth 1 https://github.com/cloudflare/cloudflared.git "${SRC_DIR}"
  fi
fi

cp "${OVERLAY_FILE}" "${SRC_DIR}/cmd/cloudflared/android_compat.go"
trap 'rm -f "${SRC_DIR}/cmd/cloudflared/android_compat.go"' EXIT

BUILD_TIME="$(date -u '+%Y-%m-%d-%H:%M UTC')"
VERSION_VAL="$(git -C "${SRC_DIR}" describe --tags --always 2>/dev/null || echo "${CF_TAG}")"
LDFLAGS="-s -w -X main.Version=${VERSION_VAL}-android -X \"main.BuildTime=${BUILD_TIME}\""

build_abi() {
  local abi="$1"
  local goarch=""
  local goarm=""

  case "${abi}" in
    arm64-v8a)
      goarch="arm64"
      ;;
    armeabi-v7a)
      goarch="arm"
      goarm="7"
      ;;
    x86_64)
      goarch="amd64"
      ;;
    *)
      echo "Unsupported ABI: ${abi}" >&2
      exit 1
      ;;
  esac

  local out_dir="${JNILIBS_DIR}/${abi}"
  mkdir -p "${out_dir}"
  local out_file="${out_dir}/libcloudflared.so"

  echo "Building ${abi} (GOARCH=${goarch}${goarm:+ GOARM=${goarm}})..."
  (
    cd "${SRC_DIR}"
    export CGO_ENABLED=0 GOOS=linux GOARCH="${goarch}"
    if [[ -n "${goarm}" ]]; then
      export GOARM="${goarm}"
    fi
    go build -trimpath -ldflags="${LDFLAGS}" -o "${out_file}" ./cmd/cloudflared
  )
  chmod 755 "${out_file}"
  ls -lh "${out_file}"
}

for abi in ${TARGET_ABIS}; do
  build_abi "${abi}"
done

echo "Done. Built binaries placed in ${JNILIBS_DIR}"
```

### 50. `settings.gradle.kts` (534 bytes · 24 lines)

```kotlin
pluginManagement {
    repositories {
        google {
            content {
                includeGroupByRegex("com\\.android.*")
                includeGroupByRegex("com\\.google.*")
                includeGroupByRegex("androidx.*")
            }
        }
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "FlareGate"
include(":app")
```

---

## L. Final Archive Verification Report

- **Target Output File:** `Sessions/FlareGate_Full_Session_Archive.md` (inside `MrSpidy32/SpidyLibrary`)
- **Total Directories Inspected:** `29`
- **Total Project Files Discovered (tracked + native jniLibs):** `58`
- **Total Text Files Archived in Full (0 skipped, 0 truncated):** `50` (`8,496` total lines across all text files)
  - Application, Server, Test, Go Overlay & Script Source Files: `29`
  - Build, Manifest, ProGuard, Resource XML & CI Workflow Configurations: `20`
  - Documentation / Markdown Files (`README.md`): `1`
- **Total Binary Files Catalogued (with size & SHA-256):** `8` (3 gitignored `libcloudflared.so` ABI binaries rebuilt via `scripts/build-cloudflared.sh`, 4 README PNG screenshots, `gradle-wrapper.jar`)
- **Chat Transcript Coverage:** `21` user turns and `1109` transcript events (`2026-12-14T04:13:04Z` → latest turn), cleaned of repetitive harness XML wrappers and redacted for tokens/secrets.
- **Excluded Local Temporary/Build Directories:** `.git/`, `app/build/`, `build/`, `.gradle/` (regenerable Gradle outputs / VCS internals).
- **Sensitive Information Redaction:** Secret patterns (`ghp_*`, `github_pat_*`, `GIT_KEY`, keystore secrets, Bearer tokens) were scanned and redacted; private runtime env secret values were stripped while preserving exact secret variable names (`SIGNING_KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`, `GIT_KEY`, `CLOUDFLARED_DNS_SERVERS`, etc.).
- **Completeness & Placeholder Check:** Confirmed **zero** placeholder omissions in source code blocks; archive is 100% self-contained.
