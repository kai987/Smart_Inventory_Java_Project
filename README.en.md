# Smart Inventory

[日本語](README.md) | English

Smart Inventory is a classroom and portfolio full-stack demo for managing products, stock, customer orders, and packing estimates. It combines a React single-page application with a Spring Boot REST API or an optional Rust API, while preserving the business rules and source code from the original Java object-oriented programming project.

The application runs in two modes:

- **Development:** Vite on `http://localhost:5173` proxies `/api` requests to Spring Boot on `http://localhost:8080`.
- **Production demo:** the React build is packaged inside one executable Spring Boot JAR and served from `http://localhost:8080`.

These remain the default Java workflows. An additional [Rust backend](backend-rust/README.md) implements the same `/api` contract and CSV formats without changing the React screens. It has separate development, test, and native-package commands; choosing Rust does not replace or remove the Java coursework.

## Online demo

- GitHub Pages entry: [https://kai987.github.io/Smart_Inventory_Java_Project/](https://kai987.github.io/Smart_Inventory_Java_Project/)
- Direct Site URL: [https://smart-inventory-demo.huamengdiqidiguo.chatgpt.site/products](https://smart-inventory-demo.huamengdiqidiguo.chatgpt.site/products)

The online version uses the React interface with a **TypeScript/Vinext API and D1 database**. The Rust version remains available for local development and execution; it is not deployed to this Site. GitHub Pages is a redirect-only entry and does not run a Java/Rust server or database.

The online catalog includes 24 demo products across electronics, home, kitchen, travel, sports, and stationery. Browse category cards, combine category/search/stock filters, and sort by price. A one-time, insert-only catalog expansion preserves existing stock and orders; local Java/Rust runtime data and the historical console dataset remain unchanged.

All 24 standard product names follow the selected English, Japanese, or Simplified Chinese interface language across the catalog, cart, saved orders, and admin screens. Administrators can save a required English/default name plus optional Japanese and Chinese names when adding custom products, or use the row's Edit details action later. Missing translations fall back to the default name. Search accepts all saved names and product IDs. Orders preserve the names from checkout, even after a product is renamed or deleted. Switching language or editing names never changes prices or stock.

Custom products also support a saved category and one uploaded PNG, JPEG, or WebP image (up to 2 MiB). The product-details editor can change names, category, and image together without changing stock or price. Selected files are previewed locally and uploaded only when saving; uploaded images are publicly visible. Online files use R2, while local Java/Rust files stay in their separate runtime data directories. Order snapshots keep the original image reference, so replacing or removing a catalog image does not rewrite past orders. Existing standard product photos remain the fallback when no custom image is set.

The public demo accounts allow customers to place orders and administrators to modify products and stock. Other visitors can change the shared demo data. No real payments are processed. Do not enter real personal information, real customer data, or passwords reused on other services. See the Demo accounts section below for the published credentials.

## From console project to full-stack application

The first version was a Java console application created for an Object-Oriented Programming course. Its source code, CSV data, documentation, and regression test remain unchanged under [`legacy-console/`](legacy-console/README.md) as a historical version. The web version moves the domain rules into a packaged Java 21 backend, adds concurrency-safe application services and a REST API, and provides a responsive React interface.

The console and web versions do not share runtime data.

## Features

- Public, case-insensitive product search by partial product ID or name
- Customer registration and session-based login
- Role-aware navigation and authorization for `CUSTOMER` and `ADMIN`
- Customer cart, order creation, order history, yen totals, weight totals, and 10 kg box estimates
- Atomic stock validation: repeated cart lines are merged and an insufficient item rejects the whole order without changing stock
- Account-scoped private query caches and cancellation when the authenticated identity changes
- Retry-safe checkout with a durable, customer-scoped submission key; successful checkout removes only the submitted cart quantities
- Admin dashboard, product creation, stock updates, product deletion, and order review
- Historical order-item snapshots that remain readable after a product changes or is deleted
- Accessible light and dark themes that follow the operating-system preference on first visit and persist the user's explicit choice
- Complete English, Japanese, and Simplified Chinese interfaces with automatic language detection and a persistent right-side language selector
- Locally served, optimized product photography with reusable loading and fallback behavior across the catalog, cart, orders, and admin views
- UTF-8 CSV persistence with seed data, legacy-format migration, fail-fast loading, rollback on save failure, and lock-protected access
- Consistent JSON errors for validation, authentication, authorization, domain, and persistence failures
- Backend, frontend unit, and browser end-to-end test suites
- A production build containing the frontend and backend in one executable JAR
- A Sites-compatible deployment that preserves the same UI and API contract with D1 persistence

## Architecture

```mermaid
flowchart TD
    SPA[React 19 SPA] -->|REST + Session + CSRF| Controllers[Spring Boot Controllers]
    Controllers --> Service[Application Service]
    Service --> Managers[Domain Managers]
    Managers --> CSV[CSV Runtime Data]
```

Controllers translate HTTP requests and DTOs. `SmartInventoryService` owns the shared application state and read/write lock, coordinates domain managers, and handles persistence boundaries. Domain objects perform inventory, pricing, order, snapshot, and packing calculations. `CsvFileManager` loads and stores data without exposing CSV concerns through the API.

## Technology stack

| Layer | Technology |
| --- | --- |
| Backend | Java 21, Spring Boot 4.1.2, Spring MVC, Spring Security, Jackson 3, Jakarta Bean Validation, Maven Wrapper |
| Backend tests | JUnit 6, MockMvc, Spring Security Test |
| Optional Rust backend | Rust 1.93+, Axum, Tokio, bcrypt, native Cargo tests |
| Frontend | React 19, TypeScript strict mode, Vite, React Router, TanStack Query v5, i18next |
| Forms and HTTP | React Hook Form, Zod, Axios |
| UI | CSS Modules, Lucide React |
| Frontend tests | Vitest, React Testing Library, Playwright |
| Persistence | UTF-8 CSV files on local disk |
| Automation | Bash scripts and GitHub Actions |

## Repository structure

```text
.
├── backend/                 Spring Boot API, domain, persistence, and tests
├── backend-rust/            Optional API-compatible Rust backend and tests
├── frontend/                React/Vite SPA, unit tests, and Playwright tests
├── site/                    Sites/Vinext deployment with D1-backed API
├── pages/                   GitHub Pages entry that redirects to the online Site
├── legacy-console/          Original OOP course console application
├── runtime-data/            Local web-app CSV data; generated and ignored by Git
├── runtime-data-rust/       Isolated local Rust CSV data; generated and ignored
├── scripts/                 Development, test, build, and data-reset commands
├── .github/workflows/       Continuous integration
├── docs/design-reference/   Design concepts, not runtime screenshots
├── docs/screenshots/        Verified captures from the running production JAR
├── docs/THIRD_PARTY_ASSETS.md  Product-image sources, licenses, and transformations
├── README.md                Japanese documentation (default)
├── README.en.md             English documentation
└── LICENSE
```

## Requirements

- Java Development Kit 21
- Node.js 24 and npm
- Bash on macOS or Linux
- A Chromium-compatible Playwright browser for E2E tests
- Rust 1.93 or newer with Cargo, rustfmt, and Clippy only when using the Rust backend; Java is not required for the Rust workflow

The official Apache Maven Wrapper 3.3.4 (`only-script`) downloads Maven 3.9.16 automatically and verifies its SHA-256 checksum. A global Maven installation is not required.

Confirm the main tool versions with:

```bash
java -version
node -v
npm -v
```

## Development quick start

From the repository root:

```bash
npm --prefix frontend ci
./scripts/dev.sh
```

Open [http://localhost:5173](http://localhost:5173). Press `Ctrl+C` once to stop both Vite and Spring Boot. The script resolves paths relative to the repository, so it also works when invoked from another directory.

The default development ports are:

| Process | URL |
| --- | --- |
| React/Vite | `http://localhost:5173` |
| Spring Boot API | `http://localhost:8080/api` |

Vite proxies only `/api` to Spring Boot. Frontend source code uses relative `/api` URLs rather than a hard-coded backend origin.

### Runtime configuration

| Setting | Configuration key | Default |
| --- | --- | --- |
| CSV data directory | `SMART_INVENTORY_DATA_DIR` | `./runtime-data` |
| CORS origins | `SMART_INVENTORY_ALLOWED_ORIGINS` | `http://localhost:5173` |
| Low-stock threshold | `app.low-stock-threshold` | `5` |
| Secure session cookie | `SMART_INVENTORY_SECURE_COOKIE` | `false` |

`scripts/dev.sh` points `SMART_INVENTORY_DATA_DIR` at the repository-level `runtime-data/` directory unless the variable is already set. For credentialed CORS, configure explicit origins; `*` is not accepted.

### Optional Rust backend

From the repository root:

```bash
npm --prefix frontend ci
./scripts/dev-rust.sh
```

Open [http://localhost:5173](http://localhost:5173). This starts the same frontend with Rust on port 8080. `Ctrl+C` stops both processes. Do not run the Java and Rust development servers at the same time: they use the same port. Rust uses `runtime-data-rust/` by default, leaving Java's `runtime-data/` unchanged.

To validate and build a native demo package:

```bash
./scripts/test-rust.sh
SMART_INVENTORY_BACKEND=rust npm --prefix frontend run test:e2e
./scripts/build-rust-demo.sh
./backend-rust/dist/run.sh
```

The build command also runs the non-browser checks. Install Chromium as shown in the E2E section before running the browser suite. The package includes a native executable and a `public/` directory, not a JAR. It runs without Java or Node.js on a compatible OS/CPU; distribute the whole package folder. See [Rust setup, configuration, and safe CSV migration](backend-rust/README.md) before reusing existing data.

Switching backends requires signing in again because Rust uses its own `RUSTSESSIONID` cookie. Both backends use server-side sessions and CSRF protection. The independently deployed `site/` application remains TypeScript/Vinext with D1 and is not automatically changed by the Rust implementation.

### Authentication and checkout boundaries

Registration passwords must contain 4–100 characters and fit within 72 UTF-8 bytes, the BCrypt limit. The form and all three APIs reject longer values instead of silently truncating them; Japanese and Chinese characters can use several bytes each.

Customer and administrator query keys include the verified account identity. Login, logout, and confirmed session expiry cancel private requests and remove the previous account's cache. Late checkout or administrator callbacks cannot apply changes to a different account's current UI.

Java, Rust, and Site return the same authentication codes: `UNAUTHENTICATED`, `INVALID_CREDENTIALS`, `FORBIDDEN`, and `USERNAME_EXISTS`. An expired-session response from a protected API sends the user back to login and clears private caches while preserving the device-local cart.

The cart freezes its edit controls while an order is pending. Checkout sends an `Idempotency-Key` and retains the same key for an unchanged retry, including after a page reload when browser storage is available. All three backends accept optional keys consisting of 16–128 ASCII letters, digits, `_`, or `-`. An accepted key is scoped to the customer and encoded into the existing persisted order ID, so replaying the same normalized item quantities returns the original order without decrementing stock again—even after a restart or product deletion. Reusing a key for different quantities returns HTTP 409 (`IDEMPOTENCY_CONFLICT`). Requests without a key retain the original create-new-order behavior.

Successful checkout subtracts only the quantities in its submitted snapshot, preserving cart additions made elsewhere while the request was in flight. A lost response can be retried with the original key even if the accepted order has exhausted current stock. Local CSV backends still require one writer per data directory; idempotency does not turn CSV storage into a multi-instance database.

### Order-list paging and Site session maintenance

Java, Rust, and Site support optional `page` (1–1,000,000; default 1), `size` (1–100; default 20), and `sort` (`asc` or `desc`; default `asc`) on `GET /api/orders/me` and the administrator's `GET /api/orders`. Supplying any of them enables paging; omitting all three preserves the complete ascending legacy response. The shape remains `{ items, total }`, where `total` counts all orders matched after authorization and the customer filter. A valid page beyond the end returns empty `items` with the same `total`. Descending order reverses the existing order; it does not add timestamps or fields to local CSV records.

Empty, repeated, invalid, or out-of-range paging values return HTTP 400 (`VALIDATION_ERROR`). Numbers use ASCII digits and may have leading zeros, but not signs, whitespace, fractions, or exponent notation. Unknown parameter names remain ignored as before. Order screens request 20 entries in ascending order; the administrator dashboard requests the latest-side five in descending order. Admin customer filters match literal, case-insensitive substrings before pagination. Customer history always uses the authenticated account, never a partial name. Local servers copy only the requested orders; filtered totals still require scanning the history.

### Inventory consistency and maintenance

- The stock editor sends `{stock, expectedStock}`. The server compares the original quantity and updates atomically. HTTP 409 `STOCK_CONFLICT` means close and reopen the dialog before saving. Older clients that omit `expectedStock` retain unconditional replacement. This compares quantities, not a revision history.
- Editing names or categories leaves the image unchanged unless explicitly replaced or cleared. The dashboard reads localized low-stock rows from `/api/admin/summary`, with a catalog fallback for older servers.
- The cart and APIs use whole milligrams per merged order line, rounded to the nearest milligram (minimum one for a positive line), then round up the total to 10 kg boxes. Historical CSV unit weights are not rewritten.
- Run `node scripts/report-unused-images.mjs <runtime-data-directory>` offline, or pass `<exported-R2-root> <D1-snapshot.sqlite>` for matched Site exports. The R2 root must contain `product-images/`. This read-only report skips recent files (seven days), unknown names and symlinks, and checks both product and order references. Verify snapshots, pending uploads and backups before any manual removal. No files are automatically deleted.

The Site removes expired sessions on ordinary API access, excluding public image reads. Successful sweeps are spaced at least five minutes apart per isolate/database binding and delete at most 100 oldest expired rows each. This is access-driven work, not an idle cron job. A failure does not fail the normal API operation; a subsequent access may retry after 60 seconds. The deletion rechecks expiry and leaves valid sessions, products, orders, users, and images unchanged.

### Browser storage and connection failures

Cart persistence handles denied storage access, quota exhaustion, and failed cleanup of malformed data without stopping the app or cart controls. Cart, language, and theme changes still work in memory on the current page. Checkout keys also have customer/cart-scoped in-memory protection: failed writes cannot generate a new key for an unchanged retry, and failed cleanup cannot resurrect a completed key. When storage is unavailable, recovery after reloading or closing the tab is not guaranteed. Check order history before placing a new order if an earlier result is uncertain after a reload.

Updated tabs on the same origin receive cart-change notifications and apply each operation to the latest shared cart. Where Web Locks are available, the read/change/write step is serialized under an exclusive lock. Shared completed-order keys prevent consuming the same order quantities twice. An unresolved checkout retains its frozen quantities and retry key instead of replacing them with another tab's edits. An explicit local cart edit opts out of automatically restoring the previous snapshot after reload without deleting the unknown-result checkout key.

A valid legacy v1 cart is carried into v2 on its first mutation. New contents are not written back to the old key, so an old deployed tab cannot roll v2 backward. Reload already-open tabs after an online update. When Web Locks are unavailable or rejected, persistence and synchronization remain best-effort without a guarantee for truly simultaneous writes. If persistence itself fails, the current page continues in memory.

Both regular API calls and CSRF retrieval have a 15-second timeout per HTTP request. Timeout, cancellation, and network failure are distinguished and localized in English, Japanese, and Chinese. A timeout does not prove that server-side work was canceled. Writes are not automatically retried just because they timed out; checkout retains the cart and key for a manual retry. The existing single retry for a confirmed CSRF rejection and read-query retries remain unchanged.

## Production build

Run the complete lint, test, frontend build, and backend package pipeline:

```bash
./scripts/build-demo.sh
```

The result is:

```text
backend/target/smart-inventory-demo.jar
```

Generated frontend files remain in build output and are not copied into `backend/src/main/resources/static` or committed to Git.

## Run the single JAR

Run this command from the repository root so the default data directory is `runtime-data/`:

```bash
java -jar backend/target/smart-inventory-demo.jar
```

Then open [http://localhost:8080/products](http://localhost:8080/products). Client-side routes such as `/cart`, `/orders`, `/admin`, and `/admin/products` are forwarded to `index.html` when refreshed. Unknown `/api/**` paths continue to return a JSON 404 rather than the React page.

To use an explicit data location:

```bash
SMART_INVENTORY_DATA_DIR=/absolute/path/to/data \
  java -jar backend/target/smart-inventory-demo.jar
```

For HTTPS deployment, set `SMART_INVENTORY_SECURE_COOKIE=true` so the session cookie receives the Secure attribute.

The Java backend accepts valid empty product and order CSV files on restart. Empty user files, missing or unreadable files, and malformed records still fail closed; read failures do not overwrite runtime data.

## Demo accounts

### Admin

```text
username: admin
password: admin123
```

### Customer

```text
username: customer
password: user123
```

These published credentials are for the local and public online demos, not production accounts. Seed passwords are stored as adaptive password hashes, not plaintext.

## Reset demo data

Stop the application, then run:

```bash
./scripts/reset-demo-data.sh
```

For safety, the script accepts no path argument and only removes the repository's non-symlink `runtime-data/` directory. On the next start, each missing CSV file is copied from the packaged seed data. Existing runtime files are never silently overwritten by seed files.

## Dependency maintenance

When updating dependencies, check npm audit results for both the frontend and Site, including development dependencies. Advisory data changes over time; zero findings do not establish that the entire project is secure or free of maintenance warnings.

Both the frontend and Site use ESLint 10. The Site explicitly configures plugins with supported ESLint 10 peer ranges instead of force-installing unsupported plugins. A [rule mapping](site/tooling/eslint-rule-map.json) and regression fixtures track the previous React, Next.js, Hooks, TypeScript, accessibility, and import checks. Its `lint` command includes type checking and treats warnings as failures.

The Minimatch override replaces affected versions 7 through 11.0.0 with the repaired 11.x implementation, leaving legacy Minimatch 3 callers unchanged. The Site pins Drizzle Kit to `0.31.11` and resolves only its unused legacy `@esbuild-kit/esm-loader` dependency declaration through an npm alias to its official successor, `tsx@4.23.15`. This is not an implementation of the old loader API and must not be generalized to other Drizzle versions. A fail-closed reference guard and isolated JS/TS/MJS configuration-generation tests check that the existing schema, migrations, and journal remain unchanged.

The existing [source-map adapter](site/tooling/framework-source-maps.mjs) remains unchanged: it adds truthful MagicString maps to three pinned Vinext/RSC hooks without changing executable output bytes, filtering warnings, or rewriting dynamic-import graphs. Version/source-hash changes still stop at this guard until revalidated.

A separate [import adapter](site/tooling/framework-imports.mjs) normalizes only the root-layout and `default-global-error` duplicate edges for an audited production snapshot. It retains the compiler's existing Promise/getter shapes; all 91 JS/CSS bodies matched after normalizing only recorded generated IDs and emitted filenames. No download reduction or performance gain is claimed. Unknown source, config, dependencies, environment, or watch builds leave the original imports and visible warnings intact as a no-op fallback. Slot stays unchanged: its rejected candidate retained 17 exports instead of 4 and added about 1.8 KB of SSR JavaScript, so its `INEFFECTIVE_DYNAMIC_IMPORT` notice intentionally remains.

```bash
npm --prefix frontend audit
npm --prefix site audit
npm --prefix site run test:tooling
```

Also rerun lint, type checks, unit tests, and builds after updates. Do not use `npm audit fix --force` for unrelated upgrades/downgrades or rewrite existing migration history to make checks pass. If npm 12 blocks native dependency installation scripts, do not grant blanket approval or relax machine-wide policy just to remove the notices.

The backend retains Java 21 and uses [Spring Boot 4.1.2](https://spring.io/blog/2026/10/23/spring-boot-4-1-2-available-now/). Framework dependencies, including embedded Tomcat 11, follow Spring Boot's BOM-managed versions; Tomcat is not manually pinned to the 10.1 line. JSON handling uses Jackson 3 directly, without a Jackson 2 compatibility module.

The wrapper delegates to Maven's official launcher without adding project-wide JDK options. Mockito combines test-only `MockMakers.SUBCLASS` and `member-accessor-reflection` settings for ordinary mocks; no test agent or `--add-opens` is configured. Final classes/methods, static methods, and constructor mocks are unsupported. Any future inline mock-maker opt-in or deep JDK-module access requires separate review and explicit, test-scoped configuration.

This migration adapts dependency APIs, adds no new application features, and preserves the existing `/api` JSON contract and UTF-8 CSV format. Java's `runtime-data/`, Rust's `runtime-data-rust/`, and the Site's D1/R2 storage remain separate. Rust requires Tokio 1.53.3 or newer. This maintenance is not a comprehensive vulnerability audit of every Java/Rust dependency.

## Tests

### Complete backend and frontend check

```bash
./scripts/test.sh
```

This runs backend tests, installs the locked frontend dependencies, lints the frontend, runs frontend unit tests once, creates a production frontend build, checks shared UI parity, and scans for untranslated visible UI strings.

### Backend tests

```bash
(cd backend && ./mvnw test)
```

The JUnit and MockMvc suites cover preserved domain rules, CSV compatibility and failure behavior, authentication and CSRF, role authorization, API contracts, and application-service rollback behavior.

### Frontend tests

```bash
npm --prefix frontend ci
npm --prefix frontend run lint
npm --prefix frontend run test -- --run
npm --prefix frontend run build
```

Vitest and React Testing Library cover user-visible states and interactions. TypeScript is checked in strict mode during the production build.

### E2E tests

Install the Playwright browser once, then run the E2E suite:

```bash
(cd frontend && npm exec -- playwright install chromium)
npm --prefix frontend run test:e2e
```

The Playwright configuration starts the required application processes and uses isolated test data; it does not modify the developer's `runtime-data/` directory.

Use the same suite against Rust with `SMART_INVENTORY_BACKEND=rust npm --prefix frontend run test:e2e`. Its data is isolated in `frontend/.playwright-data-rust/`; Java uses `frontend/.playwright-data/`. Both test servers require ports 8080 and 5173 to be free.

### Sites deployment checks

The hosted version uses the same React screens and REST contract, with a Cloudflare Worker-compatible API and D1 database in place of the local Spring Boot process and CSV files:

```bash
(cd site && npx --yes npm@11.6.2 ci)
npm --prefix site run test
npm --prefix site run lint
npm --prefix site run build
```

Exercise the built Worker through actual Wrangler/workerd with fresh local D1/R2, then run the shared browser journeys against it:

```bash
npm --prefix site run test:integration
(cd frontend && npm exec -- playwright test --config playwright.site.config.ts)
```

These require Node.js 24, installed Site/frontend dependencies, and Playwright Chromium. They cover authentication, CSRF, roles, atomic orders/replay, images, long searches, pagination, and expired-session maintenance using new local fixtures. The shared Site browser suite uses port 4175. They do not use developer CSV data, existing local D1/R2 state, deployed Site data, or account credentials. A dedicated Site CI job uses the same runtime and commands.

For a local Sites preview:

```bash
npm --prefix site run dev
```

Open [http://localhost:3000/products](http://localhost:3000/products). The hosted database is independent from both `runtime-data/` and `legacy-console/data/`.

## API overview

All endpoints use JSON under `/api`. Yen values are decimal strings in API messages so JavaScript never loses integer precision; the frontend converts them to `BigInt` for formatting and arithmetic.

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/auth/csrf` | Public | Obtain the CSRF token and header name |
| `POST` | `/api/auth/register` | Public + CSRF | Register a `CUSTOMER` account |
| `POST` | `/api/auth/login` | Public + CSRF | Authenticate and create a session |
| `GET` | `/api/auth/me` | Authenticated | Read the current user and role |
| `POST` | `/api/auth/logout` | Authenticated + CSRF | Invalidate the current session |
| `GET` | `/api/products` | Public | List or search products; supports `q` and `inStockOnly` |
| `GET` | `/api/products/{id}` | Public | Read one product |
| `POST` | `/api/products` | Admin + CSRF | Create a product |
| `PATCH` | `/api/products/{id}/stock` | Admin + CSRF | Replace current stock quantity |
| `PATCH` | `/api/products/{id}/names` | Admin + CSRF | Update default, Japanese, and Chinese names |
| `PATCH` | `/api/products/{id}/details` | Admin + CSRF | Update names, category, and custom image together |
| `POST` | `/api/product-images` | Admin + CSRF | Upload one raw PNG, JPEG, or WebP body, at most 2 MiB |
| `GET` | `/api/product-images/{filename}` | Public | Read an immutable uploaded product image |
| `DELETE` | `/api/products/{id}` | Admin + CSRF | Delete a product without damaging order history |
| `POST` | `/api/orders` | Customer + CSRF | Create an order from current inventory |
| `GET` | `/api/orders/me` | Customer | Read the current customer's orders |
| `GET` | `/api/orders` | Admin | Read all orders or filter by customer |
| `GET` | `/api/admin/summary` | Admin | Read inventory and order dashboard totals |

Registration never accepts a role, and an order's customer name always comes from the authenticated session. Product names, prices, weights, totals, and packing estimates are calculated or loaded by the server rather than trusted from the cart request.

## CSV persistence design

Packaged seed files live in `backend/src/main/resources/seed-data/`. On first start, missing files are copied to `runtime-data/`; existing files are preserved. Loading is all-or-nothing: unreadable files, malformed rows, invalid values, or duplicate identifiers stop startup instead of producing partial state or overwriting user data.

The loader accepts the original console formats, including integer-valued prices written with `.0`, legacy order entries such as `P001:2`, and snapshot entries such as `P001:Laptop:120000:3.0:2`. Subsequent saves use the current snapshot format.

Concurrent reads use a read lock. Registration, inventory changes, and order creation use a write lock. The complete order operation—merging repeated items, validating all stock, creating snapshots, reducing stock, appending the order, and persisting both files—runs under one write lock. A persistence error restores the in-memory inventory and order state. Files are prepared as temporary files before target replacement, with backup restoration attempted if a multi-file replacement fails.

**CSV persistence is suitable for a classroom/portfolio demo. It is not a replacement for a transactional production database.**

## Password hashing and session security

- New passwords are encoded through Spring Security's delegating password encoder and stored with an algorithm prefix such as `{bcrypt}`.
- Bcrypt accepts at most 72 UTF-8 password bytes. The existing form's 100-character maximum does not override this encoding limit; the Rust backend rejects overlong passwords and fails closed on overlong legacy plaintext migration without silently truncating or overwriting the source data.
- Compatible plaintext user rows from the original project are fully validated and atomically migrated to encoded values during startup; an invalid row stops startup without overwriting the file.
- Passwords and hashes are never returned by an API DTO or written to application logs.
- Authentication uses an `HttpOnly`, `SameSite=Lax` `JSESSIONID` cookie with a 30-minute session timeout rather than JWT.
- CSRF protection remains enabled for login, registration, logout, and every state-changing endpoint. The SPA obtains token metadata from `/api/auth/csrf` and sends the supplied header.
- Authentication failures use one generic response and do not reveal whether a username exists.
- The configured CORS allowlist supports credentials only for explicit origins.

## Known limitations

- CSV files are local, single-instance storage. External writers and horizontally scaled application instances are not supported.
- The backup-and-replace process reduces multi-file failure risk but is not equivalent to an ACID database transaction or durable write-ahead log.
- Local backends keep complete product/order collections in memory. Order paging bounds the response but does not replace CSV persistence with a database. Product lists still return the complete catalog.
- Demo accounts use published passwords. The application has no password reset, email verification, multi-factor authentication, account lockout, or production-grade rate limiting.
- User administration, payment, shipping integration, and real warehouse bin tracking are outside this demo's scope. The included demo products use bundled, ID-mapped images.
- Browser E2E tests target the configured local Chromium environment; broader browser and device coverage would be required for production release.
- Rust prevents another Rust process from opening its CSV directory, but this advisory lock is not honored by the Java backend or external editors. Never point running Java and Rust processes at the same data directory. In-memory sessions do not transfer between backends or survive a server restart.

## Theme and product imagery

The interface supports light and dark modes throughout the public and admin experiences. On a first visit it follows the operating system's color-scheme preference; after the user changes the theme, that explicit choice is stored locally and restored on later visits. Motion is intentionally brief and respects the browser's reduced-motion preference.

Images for the seeded products are optimized WebP files served from the application itself, so the runtime does not depend on third-party image hotlinks. A shared image component provides consistent sizing, loading, and fallbacks wherever products appear. Original sources, licenses, download dates, and transformations are documented in [`docs/THIRD_PARTY_ASSETS.md`](docs/THIRD_PARTY_ASSETS.md).

## Internationalization

The complete public and admin interfaces support three languages:

- English (`en`, formatted with `en-US`)
- Japanese (`ja`, formatted with `ja-JP`)
- Simplified Chinese (`zh-CN`, formatted with `zh-CN`)

On the first visit, the application checks a valid saved preference, then `navigator.languages`, then `navigator.language`, and finally falls back to English. English regional tags map to English, Japanese tags map to Japanese, and all currently recognized Chinese tags—including `zh-TW`—map to the available Simplified Chinese interface. The native-language selector appears in the right-side action area beside the theme control on public and admin layouts, including mobile headers.

Language and theme are independent device-local preferences:

```text
smart-inventory-language:v1
smart-inventory-theme:v1
```

Changing language updates the current page immediately without reloading, changing the URL, signing the user out, clearing the cart, or resetting the theme. JPY amounts, numbers, stock quantities, and weights use the active locale. Interface text, validation messages, accessible labels, notifications, and known API errors are translated. Product names use saved language variants (with built-in translations for standard products); custom products without a translation show their default name. Orders use name snapshots captured at checkout. Usernames, product IDs, order IDs, roles, prices, and stock are not rewritten.

## Screenshots

These captures were taken from the final executable JAR during an isolated browser QA run.

### Product catalog — light theme, desktop

![Product catalog in the light theme on desktop](docs/screenshots/products-light-desktop.jpg)

### Product catalog — dark theme, desktop

![Product catalog in the dark theme on desktop](docs/screenshots/products-dark-desktop.jpg)

### Product catalog — dark theme, mobile

![Product catalog in the dark theme on mobile](docs/screenshots/products-dark-mobile.jpg)

### Admin products — dark theme, desktop

![Admin product management in the dark theme on desktop](docs/screenshots/admin-dark-desktop.jpg)

### Product catalog — Japanese, desktop

![Product catalog in Japanese on desktop](docs/screenshots/products-ja-desktop.jpg)

### Product catalog — Simplified Chinese, desktop

![Product catalog in Simplified Chinese on desktop](docs/screenshots/products-zh-desktop.jpg)

### Admin products — Japanese, desktop

![Admin product management in Japanese on desktop](docs/screenshots/admin-ja-desktop.jpg)

### Product catalog — Simplified Chinese, mobile

![Product catalog in Simplified Chinese on mobile](docs/screenshots/products-zh-mobile.jpg)

Files under `docs/design-reference/` are early design concepts rather than captures of the running application.

## License

This project is available under the [MIT License](LICENSE).
