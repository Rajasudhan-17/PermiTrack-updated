# FRONTEND AUDIT — React Architecture, Rendering, API Waterfalls & Asset Analysis

**Audited Codebase:** [frontend/src/](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src), [frontend/package.json](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/package.json), [frontend/vite.config.ts](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/vite.config.ts), [frontend/index.html](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/index.html)  
**TypeScript Check (`npx tsc --noEmit`):** Exit code `0` (clean).  
**Production Bundle (`frontend/dist/`):** `index-CLdMs4PP.js` (`363,896 B` raw / `87,466 B` gzip), `index-BEO9UZ90.css` (`34,593 B` raw / `6,943 B` gzip), duplicated static images totaling `~1.25 MB`.

---

## 1. Summary of Frontend Findings

### FE-001 (High — Network / Waterfall): Double Mounted `NotificationMenu` Fires Duplicate `GET /notifications`
- **Category:** Performance / Duplicate API Requests
- **Exact File & Function:** [Navbar.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/components/layout/Navbar.tsx#L299-L315) & [NotificationMenu.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/components/layout/NotificationMenu.tsx#L52-L56)
- **Evidence:** `Navbar` mounts `<NotificationMenu />` twice simultaneously: desktop container (`hidden lg:flex`, L299) and mobile container (`lg:hidden`, L312). Both mount and execute `useEffect` -> `fetchNotifications()` -> `GET /api/v1/notifications`.
- **Root Cause:** CSS visibility hiding does not prevent React component mounting and `useEffect` execution.
- **User Impact:** Every page reload triggers `2` identical notification queries (or `3` when on `/` StudentDashboard or `/notifications`); marking read in one leaves the sibling out of sync.
- **Proposed Solution:** Lift notification state to `AppShell` (or shared context) and pass `notifications`/`unreadCount`/`onMarkAllRead` as props into both `<NotificationMenu>` slots (props support already exists at `NotificationMenu.tsx:16-19, 52-56`), or render a single responsive `<NotificationMenu />`.
- **Expected Benefit:** Eliminates `50–67%` of `GET /api/v1/notifications` traffic and fixes desktop/mobile unread counter desync.
- **Implementation Risk:** Low.
- **Validation Method:** Network panel inspection after login showing strictly `1` `GET /api/v1/notifications` call.

### FE-002 (High — Network / Bug): Double `GET /students/{id}/detail` Request on Student Row Click
- **Category:** Performance / State Management Bug
- **Exact File & Function:** [StudentsListPage.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/pages/StudentsListPage.tsx#L63-L78) (`openStudentDetail`) & [StudentDetailModal.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/components/StudentDetailModal.tsx#L39-L54)
- **Evidence:** `openStudentDetail` calls `studentsApi.getStudentDetail(studentId)` (`L66`) into state `detailData` (`L40`, never passed to `<StudentDetailModal>`!) while setting `selectedStudentId`. `<StudentDetailModal isOpen={...} studentId={...} />` (`L229`) simultaneously triggers its own `useEffect` (`StudentDetailModal.tsx:40`) calling `studentsApi.getStudentDetail(studentId)` again.
- **Root Cause:** Refactor left dead fetch logic inside `StudentsListPage.tsx` after moving data fetching inside `StudentDetailModal.tsx`.
- **User Impact:** Every student inspection executes `2x` the SQL queries (`12` total instead of `6`) and `2x` WAN RTT (~`350–500 ms` wasted per click).
- **Proposed Solution:** Remove the redundant fetch and `detailData`/`isLoadingDetail`/`detailError` state from `StudentsListPage.tsx` and let `StudentDetailModal` own fetching (or pass prefetched data cleanly).
- **Expected Benefit:** `50%` latency & DB reduction when opening student detail modals.
- **Implementation Risk:** Very low.
- **Validation Method:** Click a student row on `/students` and verify only `1` network request to `/api/v1/students/{id}/detail`.

### FE-003 (High — Network / Waterfall): `StudentDashboard` Duplicates Auth Profile & Fires 5 Calls Immediately Before Unmount
- **Category:** Performance / API Waterfall
- **Exact File & Function:** [App.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/App.tsx#L52-L77), [StudentDashboard.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/pages/StudentDashboard.tsx#L148-L154) (`loadDashboardData`), `handleLeaveSubmit` (`L268-L280`), `handleOdSubmit` (`L290-L300`)
- **Evidence:** On login/reload, `App.tsx` calls `/api/v1/profile` (`L52`/`L77`), then `StudentDashboard` mounts and fires `Promise.all` (`getProfile`, `getLeaves`, `getOds`, `getNotifications`, `getDashboard`) — duplicating `/profile` and `/notifications`, while `getDashboard()` + `getProfile()` compute overlapping student attendance and counts. Furthermore, after submitting a Leave or OD via dashboard modal, lines `L279` / `L299` `await loadDashboardData()` (5 GET requests!) and immediately call `onApplyLeave()`/`onApplyOd()`, which unmounts `StudentDashboard` and navigates to `/my-leaves`/`/my-ods` (triggering another GET).
- **Root Cause:** Lack of shared user profile state (`props.userProfile` exists in `App.tsx` but isn't passed to `StudentDashboard`/`ProfilePage`) and refetching before route transition.
- **User Impact:** Cold login for a student triggers `9` API requests (`POST /login` -> `GET /profile` -> `Promise.all(5)` + `2x GET /notifications`). Submitting a request fires `6` requests before navigating.
- **Proposed Solution:** Pass `userProfile` from `App.tsx` to `StudentDashboard`/`ProfilePage`, avoid duplicate `getNotifications()` inside `StudentDashboard`, and skip `await loadDashboardData()` when `onApplyLeave`/`onApplyOd` immediately navigates away.
- **Expected Benefit:** Cuts student initial load from `9` requests to `4–5`, and post-submit round-trips by `5` requests.
- **Implementation Risk:** Low.
- **Validation Method:** Network waterfall trace on login and modal submission.

### FE-004 (High — Performance): `AdminPage` Reloads All 7 Endpoints After Every Mutation & Lacks Pagination
- **Category:** Performance / Overfetching / UI Responsiveness
- **Exact File & Function:** [AdminPage.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/pages/AdminPage.tsx#L95-L121) (`loadAdminData`), mutation handlers (`L125-L305`), search/filters (`L310-L323`)
- **Evidence:** `loadAdminData` calls `Promise.all([getStats, getUsers, getDepartments, getClasses, getAllLeaves, getAllOds, getAuditLogs])` (downloading up to `~465 KB` of JSON at 500 users/1k leaves/1k ODs per [PERFORMANCE_BASELINE.md](file:///c:/Users/LEN/Desktop/leave_flask_app/audit/PERFORMANCE_BASELINE.md)). Every single action (toggle block, create department, review override, assign mentor) calls `await loadAdminData()`, re-fetching all 7 datasets, while `adminApi.getUsers(role, deptId)` query parameters are never used. Tab data is eagerly fetched even for tabs the admin never visits, and large tables + mentor-assignment checkbox lists (`L658`) render unpaginated DOM rows filtered synchronously on each keystroke (`L310-L323`, zero debounce).
- **Root Cause:** Monolithic 1,073-line `AdminPage` component storing all admin entities in top-level state.
- **User Impact:** Multi-second pauses after every admin action as table size grows.
- **Proposed Solution:** Fetch per active tab lazily (`departments`/`classes` cached in session state), refresh only affected resource + `stats` on mutations, add server-side pagination + `250–300 ms` debounced search, and wrap derived filters in `useMemo`.
- **Expected Benefit:** Cuts admin mutation traffic by ~`70–85%` and reduces DOM node count for large cohorts.
- **Implementation Risk:** Medium (requires coordinated backend pagination).
- **Validation Method:** Chrome DevTools Performance & Network recording during user creation and override review.

### FE-005 (Medium — Architecture / Bundle): Zero Code Splitting (`React.lazy`) & Dead Code Inflation
- **Category:** Bundle Size / Initial Load
- **Exact File & Function:** [App.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/App.tsx#L8-L25), [frontend/src/pages/index.ts](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/pages/index.ts), [frontend/package.json](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/package.json#L13)
- **Evidence:** All 16 pages are statically imported via barrel file `pages/index.ts` into one `363,896 B` JS chunk (`87,466 B` gzip). Dead exports (`AttendancePage.tsx`, `AppLayout.tsx`, `Skeleton.tsx`, `Dropdown.tsx`, `SectionHeader.tsx`, `tokens/theme.ts`) and unused `@vercel/analytics` remain bundled. Even students download 1,073-line `AdminPage.tsx`.
- **Root Cause:** No `React.lazy()` + `<Suspense>` route boundaries and barrel re-exports preventing tree pruning of unused routes.
- **User Impact:** Larger initial JS parse/eval time on low-end mobile devices.
- **Proposed Solution:** Convert role-specific pages (`AdminPage`, `FacultyAttendancePage`, `StudentsListPage`, `PendingApprovalsPage`, dashboards) to `React.lazy`, delete dead files/unused dependency, and replace `pages/index.ts` static imports.
- **Expected Benefit:** Splits admin/faculty pages into separate on-demand chunks (`~35–45%` smaller initial JS for students/login).
- **Implementation Risk:** Low.
- **Validation Method:** `vite build` chunk report confirming multiple role chunks in `dist/assets/`.

### FE-006 (Medium — Performance / UX): Overfetching on Role Dashboards & Auth Render Blocking
- **Category:** Latency / UX
- **Exact File & Function:** [App.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/App.tsx#L225-L234), [FacultyDashboard.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/pages/FacultyDashboard.tsx#L31-L34), [MentorDashboard.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/pages/MentorDashboard.tsx#L29-L32), [HodDashboard.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/pages/HodDashboard.tsx#L30-L33)
- **Evidence:**
  1. All 3 staff dashboards fetch `GET /api/v1/pending` (downloading full `pending_leaves` + `pending_ods` objects with `risk` factors, reasons, and URLs) **solely to read `.length`**, even though `GET /api/v1/dashboard` returns `pending_leave_reviews` and `pending_od_reviews` (`api.py:358-359`)!
  2. `App.tsx:225-234` blocks the entire viewport with a centered `Loader2` spinner until `GET /api/v1/profile` completes (10–20s during Render cold start).
- **Root Cause:** Reusing `/pending` detail endpoint for count-only cards and lack of non-blocking shell/skeleton hydration.
- **User Impact:** Unnecessarily large initial payloads and prolonged blank spinner on cold starts.
- **Proposed Solution:** Use `leavesApi.getDashboard()` for staff dashboard pending counts, and render shell/skeleton (`Skeleton.tsx`) during initial auth check.
- **Expected Benefit:** Eliminates full pending array hydration on dashboard load and improves perceived FCP/LCP.
- **Implementation Risk:** Low.
- **Validation Method:** Compare response byte sizes (`< 200 B` for `/dashboard` vs `17.5+ KB` for `/pending`).

### FE-007 (Medium — Rendering & Memory): Re-render Cascades, Inline `onClose`/`onDismiss` Listener Churn & Uncleaned Timers
- **Category:** React Rendering / Reliability
- **Exact File & Function:** [Modal.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/components/ui/Modal.tsx#L23-L35), [Toast.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/components/ui/Toast.tsx#L20-L25), [MobileDrawer.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/components/layout/MobileDrawer.tsx#L42-L54), [ApplyLeavePage.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/pages/ApplyLeavePage.tsx#L73), [ApplyOdPage.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/pages/ApplyOdPage.tsx#L57), [FacultyAttendancePage.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/pages/FacultyAttendancePage.tsx#L62-L66)
- **Evidence:** Zero uses of `useMemo`, `useCallback`, or `React.memo` anywhere in `frontend/src/`. Passing inline `onClose={() => ...}` / `onDismiss={() => ...}` causes `Modal`/`MobileDrawer`/`Toast` effects to teardown/re-register listeners or reset auto-dismiss timers on every parent render. `ApplyLeavePage`/`ApplyOdPage` leave uncanceled `setTimeout` redirects; no `AbortController` exists in any `useEffect` fetch.
- **Root Cause:** Unmemoized callbacks in effect dependency arrays and missing request/timer cancellation on unmount.
- **User Impact:** Out-of-order async state updates on fast switching and stale redirects after quick navigation.
- **Proposed Solution:** Store `onClose`/`onDismiss` in a `useRef` inside `Modal`/`Toast`/`MobileDrawer`, add `AbortController` in `useEffect` fetchers, clear `setTimeout` on unmount, and memoize filtered arrays.
- **Expected Benefit:** Eliminates listener churn, race conditions, and timer leaks.
- **Implementation Risk:** Low.
- **Validation Method:** React DevTools Profiler + rapid student/date click tests.

### FE-008 (Medium — Asset & Rendering): Duplicate `~1.25 MB` Images, Double `fixed` Background Paint, Synchronous Google Fonts & Vercel Header Gap
- **Category:** Assets / Rendering Performance
- **Exact File & Function:** [frontend/src/styles/globals.css](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/styles/globals.css#L46-L52), [AppShell.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/components/layout/AppShell.tsx#L26-L35), [frontend/index.html](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/index.html#L10), [frontend/vercel.json](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/vercel.json)
- **Evidence:** `frontend/public/` + `frontend/public/static/` ship duplicate `background.webp`, `image.webp` (unused), `title.webp` (`322.9 KB`, unused), and `logo.png` (`70.0 KB` rendered at 28–40px without dimensions). `background.webp` is painted twice with `background-attachment: fixed`. Vercel serves `/assets/*.js` with `cache-control: public, max-age=0, must-revalidate` instead of immutable caching.
- **Root Cause:** Legacy Flask `/static/` folder copied alongside Vite `public/` root without pruning unused images or configuring `vercel.json` asset headers.
- **User Impact:** Revalidation requests on hashed JS bundles and extra compositing cost on scroll.
- **Proposed Solution:** Delete unused `image.webp`/`title.webp` duplicates, optimize `logo.png` to `<10 KB` WebP/SVG with explicit width/height, remove double background layer, and add `Cache-Control: public, max-age=31536000, immutable` for `/assets/(.*)` in `vercel.json`.
- **Expected Benefit:** Instant browser cache hits on JS/CSS assets and smaller static footprint.
- **Implementation Risk:** Low.
- **Validation Method:** Inspect live HTTP headers and Lighthouse Performance report.

### FE-009 (Medium — Correctness / UX): Broken Modal Upload, Broken Admin Report Links, Flash of Empty State, Route Bugs & Missing `ErrorBoundary`
- **Category:** Functional Bugs / Reliability
- **Exact File & Function:** [StudentDashboard.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/pages/StudentDashboard.tsx#L471,L620,L658), [AdminPage.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/pages/AdminPage.tsx#L42,L844,L852), [FacultyDashboard.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/pages/FacultyDashboard.tsx#L172), [App.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/App.tsx#L27,L103-L108,L134,L180-L222), [Navbar.tsx](file:///c:/Users/LEN/Desktop/leave_flask_app/frontend/src/components/layout/Navbar.tsx#L218)
- **Evidence:**
  1. `StudentDashboard.tsx:620, 658`: `<FileUpload>` omits `onFileSelect`, silently dropping attachments uploaded via Quick Apply modals; line `L471` uses raw `<a href="/my-leaves">` causing full page reload.
  2. `AdminPage.tsx:844, 852`: CSV/PDF export links point to `/admin/reports?...` (SSR session cookie path; broken under Vercel SPA + `X-API-Token`).
  3. `FacultyDashboard.tsx:172` renders literal `$\ge$` text in UI; `App.tsx:180-202` renders identical `AdminPage` (`activeTab='users'`) for `/admin/assign-mentor` & `/admin/create-user`.
  4. `App.tsx:27, 203-221` omits `'event_coordinator'` from `RoleType` (falls back to `StudentDashboard` on `/`); `Navbar.tsx:218` hides `/attendance` from `hod` even though `App.tsx:134` permits `hod`.
  5. `MyLeavesPage`, `MyOdsPage`, `PendingApprovalsPage`, `NotificationsPage`, `StudentDashboard`, and `AdminPage` render empty states before loading finishes; `App.tsx` lacks a React `ErrorBoundary`.
  6. `frontend/src/components/layout/MobileDrawer.tsx:107` (`&rarr;`) differs from root `src/components/layout/MobileDrawer.tsx:107` (`&rrArr;`).
- **Root Cause:** UI iterations across two mirrored frontend folders without automated component/E2E tests.
- **User Impact:** Silent proof upload loss on quick modals, broken admin report exports, ugly empty-state flashes, and white-screen crashes on unhandled component exceptions.
- **Proposed Solution:** Wire `onFileSelect` in `StudentDashboard`, build authenticated `/api/v1/admin/reports` endpoint or fetch-blob download, add `ErrorBoundary` + `Skeleton` guards, fix `event_coordinator`/`hod`/subroute handling, and eliminate root `src/` duplicate.
- **Expected Benefit:** Restores broken dashboard proof uploads/exports and prevents blank-screen crashes.
- **Implementation Risk:** Low–Medium.
- **Validation Method:** Add Vitest + React Testing Library / Playwright smoke suite.
