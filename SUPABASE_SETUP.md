# Supabase setup

Dirtworks and Five Star use separate Supabase projects.

## Local review demo

Run `node local-preview\server.js` from the repository root and open `http://127.0.0.1:18742/`. Contact Us and the owner-area preview are review-only: they use fictional examples, discard form entries, and keep sample messages and customers in memory only until reload. The server blocks network connections and does not serve Supabase configuration or accept sign-in credentials. Do not enter real information.

The demo is injected only by this loopback server and is not included in the live application. It is not a functional contact inbox or customer system and must not be deployed as one.

## Ground Breakers customer portal (review branch)

The portal is available locally at `http://127.0.0.1:18742/?page=ground-breakers`; the disabled username/password sign-in preview is at `http://127.0.0.1:18742/?page=ground-breakers-login`. Both URLs can be bookmarked and opened directly. Future hosting must serve the site's index at the chosen path while preserving the `page` query parameter. No accounts can sign in or be provisioned from BBB management yet. Dedicated Ground Breakers authentication, authorization, and BBB-managed account provisioning must be designed, configured, and tested before enabling sign-in.

The local sign-in page offers explicitly fictional Foreman and Truck Driver previews; these controls are injected only by the loopback preview server, not the public portal. The local contact and quote forms and Foreman inbox use fictional samples only: entered values are discarded when a sample is added or the form is closed, photo contents are never read or uploaded, and only the number of selected photo placeholders is kept until reload. Use fictional information and images. Unread badges, read checkboxes and request details simulate the Five Star flow, but no real notification or delivery occurs. Invoice inputs are a preview only; lookup, verification codes and online payment are unavailable. Outside the loopback preview the inputs are disabled and inbox buttons cannot open samples.

Real operation requires a dedicated, securely configured Ground Breakers service, server-side input and five-photo type/size/count validation, protected file storage, an authorized foreman inbox with server-enforced access controls, abuse protection, and tested unread/notification handling. Invoice lookup additionally requires a dedicated invoice source and verified-customer access; payment requires an authorized payment provider. Do not reuse another company's accounts or data, or enable these capabilities without independent end-to-end testing and a separate release decision.

#### Message and quote release prerequisites

The review branch contains a disabled-by-default submission route, server-side text and decoded image validation, a Friendly Captcha / Supabase adapter, an authenticated owner/foreman inbox route, and a separately gated form and inbox UI in `ground-breakers-live.js`. They require explicitly supplied server dependencies and frontend configuration; no listener, live configuration, sign-in or delivery is enabled by these files. The fictional preview remains separate. Run `npm ci --prefix server` and `npm test --prefix server` locally; tests use fictional data, fake provider interfaces and a local PostgreSQL-compatible engine, **not** Supabase itself.

`server/ground-breakers-host.mjs` provides an opt-in loopback host using the same cleanup freshness checks as Five Star. It requires a real injected gateway that authenticates every incoming request and enforces a trusted per-visitor limit; loopback binding and caller-supplied headers do not establish that boundary. The separate unapplied `supabase/ground_breakers_contact_budget_preparation.sql` adds a service-only global budget of 120 attempts per ten minutes; it is an additional capacity safeguard, not per-visitor protection, and an attacker could exhaust it. The host, gateway, captcha, budget and reconciler are not configured or verified with actual providers.

`supabase/ground_breakers_contact_preparation.sql` is an **unapplied draft** for dedicated requests, metadata, membership, RLS and upload-attempt journaling. Photos are intended for a private object bucket, not database bytes: the server generates per-attempt keys, journals attempts before upload and finalizes metadata transactionally. Duplicate or failed attempts are cleaned, while an uncertain finalization is left for reconciliation so committed objects are not deleted. `server/ground-breakers-photo-cleanup.mjs` is a callable reconciler, not a running scheduled job; it retains cleanup records and repeats sweeps to handle delayed uploads. Real provider behavior, cleanup ordering, retries, retention and monitoring require independent verification before accepting traffic.

##### Existing project: preparation without website release

The user says Dirt Works is not being used and intends to retire it. The former Dirtworks project's display name is Ground Breakers, but its project identity has not changed and its existing site still points to it. Do not infer that existing users, records, objects, policies, integrations, or backups are disposable. Confirm the exact project in the dashboard and inspect its backup/restore coverage and dependencies first; do not reveal project credentials or customer information. The user chose local testing only, not remote test submissions or a paid staging project.

**Dashboard status, November 25, 2026:** The coordinator reports that read-only preflight found no `public.ground_breakers_` relations or functions, no `storage.objects` policies, and no direct role memberships for `anon`, `authenticated`, or `service_role`. The coordinator created and verified an empty private `ground-breakers-quote-photos` bucket in the renamed project; its dashboard settings show a 50 MB limit, any MIME type, and no policies. No existing data, Auth settings or objects were changed. These are point-in-time observations, not proof of effective privileges across all roles or real-provider integration. The SQL draft has **not** been applied.

The bucket defaults do not enforce the application's limit of five JPEG, PNG or WebP photos of at most 2 MiB each. The server validates and re-encodes photos locally, but its route is disabled and actual provider behavior remains untested. The private bucket alone does not configure uploads or authorize inbox users.

The remaining steps below are a future checklist, not evidence that they have been performed. Repeat preflight immediately before any database change:

1. In the confirmed project's SQL Editor, run the following read-only inventory. The first result must be empty; any existing Ground Breakers object name requires manual review rather than overwriting it. The second shows existing Storage policies, which may be broad enough to grant access to new buckets. Review those policies and inherited/custom role privileges before proceeding. No records are displayed.

   ```sql
   select 'relation' as object_type, c.relname as name
   from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and left(c.relname, 16) = 'ground_breakers_'
   union all
   select 'function', p.proname
   from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and left(p.proname, 16) = 'ground_breakers_'
   order by object_type, name;

   select policyname, roles, cmd, qual, with_check
   from pg_catalog.pg_policies
   where schemaname = 'storage' and tablename = 'objects'
   order by policyname;
   ```

2. **Hold:** Do not apply `supabase/ground_breakers_contact_preparation.sql` or the separate budget, staff-materials, properties, loads and crew drafts yet. The identity model, effective privileges, real Supabase compatibility and rollback have not been verified. Once those prerequisites and the specific database change are approved, review the complete file before running it **once** in the SQL Editor. The contact draft alone creates four new tables, seven functions, and three policies, with RLS and no inbox members; it does not delete or modify existing Dirtworks tables, Auth users, Storage objects or settings. The service role can execute its write/cleanup functions, so existing service-role access must be reviewed as well. Its transaction should roll back if a statement fails; inspect the error and inventory before retrying, rather than editing around conflicts. Do not grant a legacy account membership merely because it exists.
3. If only the contact draft is approved and applied, verify the resulting schema in the SQL Editor with the read-only queries below: four tables should report RLS enabled, the membership count should be zero, all displayed anonymous privileges should be false, authenticated request/photo SELECT and request `is_read` UPDATE should be true, and authenticated membership/journal access should be false. Authenticated INSERT and DELETE must be false for all four tables. Inspect the displayed routine privileges: anonymous must have no execute; authenticated must have execute only on the two inbox identity/read functions; service role must have execute on the five write/cleanup functions. If other drafts have been separately approved and applied, review their additional functions and policies separately rather than expecting these counts. Also inspect any custom or inherited role grants and RLS policies; these checks alone cannot prove end-to-end authorization.

   ```sql
   select c.relname, c.relrowsecurity
   from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname in
     ('ground_breakers_inbox_members', 'ground_breakers_requests',
      'ground_breakers_request_photos', 'ground_breakers_photo_attempts')
   order by c.relname;
   select count(*) as inbox_members from public.ground_breakers_inbox_members;
   select t.name, has_table_privilege('anon', t.name, 'SELECT') as anon_select,
     has_table_privilege('anon', t.name, 'INSERT') as anon_insert,
     has_table_privilege('anon', t.name, 'UPDATE') as anon_update,
     has_table_privilege('anon', t.name, 'DELETE') as anon_delete,
     has_table_privilege('authenticated', t.name, 'SELECT') as authenticated_select,
     has_table_privilege('authenticated', t.name, 'INSERT') as authenticated_insert,
     has_table_privilege('authenticated', t.name, 'DELETE') as authenticated_delete,
     has_column_privilege('authenticated', t.name, t.column_name, 'UPDATE') as authenticated_update_column
   from (values
     ('public.ground_breakers_inbox_members', 'role'),
     ('public.ground_breakers_requests', 'is_read'),
     ('public.ground_breakers_request_photos', 'object_key'),
     ('public.ground_breakers_photo_attempts', 'state')
   ) as t(name, column_name);
   select p.proname, has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
     has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
     has_function_privilege('service_role', p.oid, 'EXECUTE') as service_execute
   from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and left(p.proname, 16) = 'ground_breakers_'
   order by p.proname;
   select policyname, tablename, roles, cmd, qual, with_check
   from pg_catalog.pg_policies
   where schemaname = 'public' and left(tablename, 16) = 'ground_breakers_'
   order by tablename, policyname;
   ```

4. The new private `ground-breakers-quote-photos` bucket has already been created; do not create it again. Before future use, recheck its privacy setting and effective Storage policies; a private flag does not cancel an overly broad policy. No anonymous or authenticated direct object-access policy is needed by this draft: the server checks the request's photo metadata under the caller's RLS identity and then retrieves the object with a server-only credential. Bucket creation by itself neither uploads photos nor proves isolation.

The bucket creation was additive but changed the existing project; the schema would be another change. Reversal would remove the newly created schema or bucket and any data later placed in them; it is not a tested recovery plan. No further remote mutation is recommended until identity, privileges, rollback and provider-verification arrangements are resolved. Do not drop legacy data, users or project resources, change Auth settings, provision privileged memberships, configure secrets, expose an endpoint, or deploy the website as part of these steps. If a collision, unexpected privilege or policy is found, stop and investigate. The bucket can be inspected without enabling the feature, but this cannot prove the real provider integration, captcha, gateway, scheduled cleanup, authentication bridge or cross-role behavior works; those require the separate decisions and testing below.

Before any enablement, configure and verify a genuinely private Supabase bucket, service-only upload/finalization and cleanup credentials, a durable scheduled reconciler with an operational readiness check, and host the server behind a non-bypassable trusted gateway enforcing shared rate limits and request limits. Configure and verify the chosen captcha provider and server-only secrets. The service must fail closed if these protections are unavailable; caller-supplied forwarding headers are not a trusted limiter. Configure same-origin API routing and a tested browser captcha integration. Establish verified Ground Breakers identities and explicitly provision only authorized owner/foreman membership; implement and test the BBB owner bridge, sign-in/logout and session revocation before invoking the inbox UI. The UI's badges are in-app counts refreshed on access, not an external notification delivery service.

Before enabling real delivery, obtain separate authorization for an isolated Ground Breakers test environment and confirm its dedicated identity, database and private file storage; establish a server-verifiable BBB owner bridge and Foreman authorization. Enforce and verify deny-by-default company- and role-scoped access to inbox reads, read-state changes, notification counts and photo access, with no access for anonymous users, other companies or unapproved roles. Decide and verify the required anti-abuse provider and non-bypassable shared rate limits; missing or failed verification, storage or authorization must reject requests.

Verify request size, actual image content and decoding, MIME/type, per-file size and the five-photo limit against the real host and provider. Test private object access, idempotent retries, concurrent requests, partial failures and cleanup against the actual selected storage provider. Validate persistence, read/unread counts, company and role denial, photo access and logout using fictional records in the isolated environment without logging personal information or exposing server credentials. Local tests alone do not configure or verify these providers or protections; a later explicit release decision is required.

If considering repurposing the existing Dirtworks project, changing its display name does not isolate it or change the URL used by the live Dirtworks app. Do not copy its users or records into Ground Breakers, or change its existing schema, credentials, data or app while planning. A safe cutover requires all of the following:

1. The project owner inventories live consumers and confirms which Dirtworks data and sign-ins must be retained, retired or separately migrated. Privately check the project plan, recent activity, available backup and recovery points, Storage, Auth, Edge Functions and integrations. A backup listing alone is not proof of a complete, usable restore; database backups do not include Storage objects.
2. With separate authorization and after reviewing costs and external jobs that could run, verify rollback in an isolated environment, including database, Auth, files, functions, configuration and integrations. Do not create a clone or export sensitive data without authorization. The ability to restore separately depends on the plan and backup type.
3. Implement and test Ground Breakers independently in an authorized isolated staging environment using fictional records. If the existing project is ultimately shared, enforce separate server-verified company and role boundaries for every operation and test denial across both companies; a display name, table prefix or client flag is not an isolation boundary. Do not reuse Dirtworks privileges or bypass the BBB owner bridge.
4. Agree on the intended retirement or coexistence of Dirtworks, exact data disposition, verified rollback coverage, costs, downtime and hosting cutover. Obtain explicit authorization for the specific production changes and a separate release decision; until then leave the public Ground Breakers forms disabled and legacy resources untouched.

The simpler isolation option is a separate Ground Breakers project and staging environment, preserving Dirtworks. Neither option is configured or approved by these instructions.

**Release hold:** The former Dirtworks project's display name was changed to Ground Breakers; its project identity and the live Dirtworks app's dependency were not changed. The user says Dirt Works is unused and intends to retire it and reuse the project, but has selected local testing only for now. Only the empty private bucket has been added; the database draft and real integration are not applied or verified. Do not alter legacy data, credentials, Auth, integrations or deployment. Verify backups and an authorized rollback, confirm the fate of Dirtworks data and users, and complete the security, hosting and provider prerequisites above before a separately authorized cutover. The user plans one combined live release after the other company is also finished. Preserve all E-Buckle code; no E-Buckle project, data, replacement company or cutover has been authorized by this plan.

### Ground Breakers crew management (local preview only)

In the fictional BBB owner preview, the Ground Breakers bubble opens a sample Crew and Foremen panel with Add, View / Edit, position, username, login-status and simulated password-reset controls. It substitutes fixed examples for typed names and usernames, never requests passwords, and keeps changes only in memory until exiting the owner preview or reloading. The separate fictional Foreman crew form also shows the position selector and retains its fictional entries until reload. The Truck Driver preview has fictional New Load and Today's Loads screens. These controls do not create or modify any account. Outside the local preview the BBB owner bubble remains disabled and Ground Breakers sign-in remains unavailable.

In the local Foreman preview, Dashboard contains Resources, Work, Financials and Reports. Resources has a fictional Materials list and Reports has a fictional PID Loads report; Work and Financials remain unconfigured. Crew Management, Load History and Property Management remain on the Foreman screen, along with the fictional Quotes and Messages shortcuts.

The requested positions are **Foreman, Admin, Truck Driver, Operator, and Laborer**. The intended access rules below remain requirements; the separate, unapplied staff drafts described below enforce only the implemented operations:

- Foreman: the BBB owner's equivalent management access, limited exclusively to Ground Breakers. This does not confer BBB owner status or access to BBB or other companies.
- Admin: view and print everything within Ground Breakers, but change only properties and crew.
- Truck Driver: a signed-in home with New Load and Today's Loads bubbles. Real sign-in, load submission and Today's Loads are not configured.
- Operator and Laborer: access has not been specified; do not grant default permissions.

The position selector and sample screens are illustrative only. Real access must be denied by default and enforced independently on the server for every company-scoped read, print, and modification; hiding buttons or choosing a preview position is not authorization. Test each position against its permitted and prohibited operations, including cross-company and BBB owner access, before enabling sign-in.

`supabase/ground_breakers_staff_materials_preparation.sql` is an **unapplied** local-only draft for explicit, inactive-by-default staff membership and a persistent materials list. RLS allows active owner/foreman/admin/truck-driver members to read materials; anonymous, unassigned, inactive and all other identities are denied. Active owner/foreman members can add materials through the trusted server only; the service-only database function rechecks membership. The server computes the preview's NFC and JavaScript-lowercase uniqueness key, enforced by a binary-collated database constraint; authenticated clients cannot supply or bypass that key. No authenticated user can grant themselves membership, directly insert, update or delete materials. Isolated PostgreSQL-compatible tests exercise these restrictions, revocation and Unicode duplicates. Its staff membership is separate from the existing inbox membership and must not be provisioned independently without a verified identity and a deliberate revocation/synchronization design. Verify the trusted runtime's Unicode behavior and database collation in the chosen provider before real use. Review inherited privileges and RLS on the real provider before applying it, and plan rollback/export before it contains data.

The dependent, unapplied `supabase/ground_breakers_properties_preparation.sql` adds PID/property tables, manager-scoped reads, an active-destination projection for drivers and service-only write functions. `server/ground-breakers-staff.mjs` verifies the user's provider identity and membership, validates literal PIDs using `Intl.Segmenter`, then passes that verified identity to the service-only functions, which recheck active membership. Direct authenticated property writes are denied. Saving a PID draft and its property is atomic; stored PID links survive edits. The separate `ground_breakers_loads_preparation.sql` draft records server-derived driver/truck and current PID/material snapshots, checks active destination and assignment inside the authenticated write transaction, and restricts load reads to managers or the submitting driver. It does not itself provision assignments or accounts. Local pickup/drop-off values are stored without timezone conversion; the host's `staffTimeZone` must be explicitly configured before the Today's Loads route works. Operating timezone, timestamp meaning and day-boundary behavior still require confirmation and real-provider tests.

The dependent, unapplied `supabase/ground_breakers_crew_preparation.sql` stores crew profiles without creating accounts or granting permissions. Active owner/foreman/admin managers can read them and use the service-only save operation after identity verification. An explicitly provisioned active truck-driver membership may be linked to a profile and truck; the transaction creates or updates its driver assignment without trusting a load submission's driver details. It refuses to overwrite an unrelated assignment. Unlinking or changing an assigned driver's position first requires trusted provisioning to suspend that membership, preventing a former driver from retaining access. Suspending, reprovisioning and synchronizing identities and inbox access are **not implemented**; a trusted provisioning system must enforce those invariants when activating or changing membership.

For a future separately approved isolated trial only, review and apply the staff drafts in dependency order: `ground_breakers_staff_materials_preparation.sql`, `ground_breakers_properties_preparation.sql`, `ground_breakers_loads_preparation.sql`, then `ground_breakers_crew_preparation.sql`. Contact and budget drafts are separate. Do not retry failed transactions without checking which drafts exist. Removing the staff objects after use would also remove or orphan business records; establish and verify backup, export, dependency-order rollback and recovery before any application.

`ground-breakers-live.js` also contains separately gated staff screens for materials, PID and property editing, crew profiles, new loads, Today's Loads, load history and PID totals/printing. They are disabled unless an integrator supplies `GROUND_BREAKERS_LIVE_CONFIG.staff === true`, a same-origin API and `getAccessToken`, calls `groundBreakersLiveStaff.start()` and then `.open()` after verified sign-in, and calls `.stop()` on logout or session invalidation. The host independently requires `staffEnabled: true`. There is no such sign-in integration yet. New-load Today/Now buttons use the device's local time; Today's Loads uses the explicitly configured server operating timezone. PID/property/crew writes with an unconfirmed response require checking the list before trying again. A new load's random retry ID is retained in tab-scoped session storage, keyed to the verified user, through navigation and reload; no load details are stored there. The driver can check a prior committed load before clearing that ID. Tab closure or cleared storage loses it, so unresolved submissions must still be checked before starting another. Browser checks use fictional mock responses, not a real provider.

These are not a complete staff system: account provisioning, BBB-owner bridge, linking or unlinking driver accounts in the UI, and end-to-end sign-in remain unimplemented. Reports cover the new load schema only; no legacy loads are imported. A manager report is read in one database statement rather than assembled from paginated reads; it fails explicitly above 10,000 loads, with a date filter available. Provider-specific concurrency, resource limits and completeness still require verification. Today's Loads and choice lists remain paginated and can change between requests. Never expose the service role or let a client supply the verified user ID or material key for service-only functions. The draft's service-side text bounds and email checks are additional limits and must be reviewed against intended workflows. Confirm the full staff permissions, including whether Admin may see the owner/foreman-only inbox, before enabling. The fictional preview remains separate and unchanged.

The fictional Foreman Load History preview groups sample loads by driver and PID. Older examples use pickup date and group by pickup and drop-off PID; newly submitted sample loads use their entered load date and selected PID, without claiming the PID is a pickup or drop-off. Choose a date and select Refresh to display its samples. Select individual drivers or all drivers to print their displayed PID groups, or print an individual driver/PID group. The browser print dialog can save these fictional printouts as PDF. Changing the date or refreshing clears the driver selection. No actual loads are fetched, stored or printed by the demo.

The local PID Loads report derives its PID counts, material totals and driver/date details from the same fictional load examples and tab-only submissions as Foreman Load History. It counts a sample once per PID even when the example's pickup and drop-off match. PID summaries and driver/date views print only their selected scope via the browser. The report includes all sample dates; new submissions use their entered load date, whereas the older examples use pickup date. Today's Loads independently uses submission day and only the preview driver. These date and PID interpretations require confirmation for real use.

Real Load History and PID reporting require a dedicated persistent Ground Breakers load source and verified server-side authorization enforcing Ground Breakers company and role boundaries for both viewing and printing. Date filtering, complete driver/PID grouping, timestamp handling, counts and print scope must be tested with fictional records in an isolated test environment before release.

The fictional Foreman Property Management preview has PID, Add Property and View Properties bubbles. The PID grid shows a PID and company name, with Add and View / Edit controls for the PID, company, contact details and up to 250 words of comments. Existing property PIDs without company details show Not set. Renaming a PID in its editor updates linked sample properties; changing a property's PID links it to the matching sample PID or updates/creates a sample PID record. The property list groups entries by Haul, Construction, SOD, EPA and Space-Force. Each sample has one category, an editable PID of up to 10 characters, and one status: Active, Inactive or Not set. PIDs are treated as literal text, preserving characters and case, and exact duplicates are rejected within the preview. Property and contact details entered here must be fictional and remain only in memory until reload; no real records are saved. The active-destination preview includes only Active samples.

The PID editor's Create Property button opens a new sample property form with the PID and matching contact name, phone and email prefilled; company and PID comments remain in the PID draft because the property form has no matching fields. Nothing is saved when opening the form. Saving the completed sample property also saves its PID draft in tab memory; canceling returns to the intact PID draft. A PID already linked to a sample property cannot create a duplicate property.

The local New Load preview shows a fixed fictional driver and truck, a PID selector using the same in-memory Active properties, an editable date with a local Today button, editable pickup/drop-off timestamps with Now buttons, and fictional material choices. Foreman Resources can add fictional material names to the shared tab-only list; duplicate names are rejected case-insensitively and the list resets on reload. New Load refreshes its choices on opening and checks that the selected material remains in that list when submitted. Submitted sample loads retain their original material labels. The two timestamp labels follow existing Five Star and Dirtworks examples; their relationship to the separate load date and the real Ground Breakers materials are not yet confirmed. Submitting a complete sample rechecks the property's Active status, keeps the sample in tab memory until reload, and returns to the driver screen; nothing is sent to a server and no account is signed in. Today's Loads shows only that fictional driver's samples submitted during the current local day, grouped by the selected PID, with a browser Print / Save as PDF control per group. The separately entered load date remains visible in each row. Choices refresh when the form opens, removing any selected sample property that has become inactive.

Real property management needs dedicated storage and server-side validation and authorization before use: BBB owner and Ground Breakers Foreman may manage Ground Breakers properties, and Ground Breakers Admin may change properties and crew only. Enforce the category, status and PID rules and uniqueness server-side, preserve the literal PID rather than converting it to a number, and expose only Active properties as destination choices. Also recheck the selected properties' Active status when saving a load, since a property can become inactive after choices are displayed. Resolve the storage/Unicode comparison policy and test it against the chosen provider in isolation before enabling real data or log submission.

Real New Load operation additionally requires verified server-side crew identity and truck assignment, authorized persistent Ground Breakers material data, confirmation of load-date and timestamp semantics, secure load storage and company-scoped permissions. Do not trust a browser-supplied driver, truck, property status or material; revalidate them against current company-scoped records server-side at submission. Test authentication, assignment, destination status changes, time zones, save failures and cross-company access with fictional records in an isolated environment before release.

Before real account management can be implemented, choose a dedicated Ground Breakers authentication and storage provider and an isolated test environment. Design a server-side, verifiable bridge from the existing BBB owner identity to that service; neither a browser flag nor a token accepted by another company's project establishes Ground Breakers owner authorization. The provisioning service must independently verify owner authority on every create, update, suspend and reset operation, restrict access to Ground Breakers accounts, and enforce crew and foreman permissions on the server and in data/storage policies. Do not copy users, tenant credentials, or privileges from other companies.

Use the chosen provider's secure password authentication and reset/provisioning mechanisms with server-only administrative credentials, no public self-registration, appropriate password policy, rate limiting, audit events, and tested session revocation when access is suspended. Never store passwords in application tables, preview data, browser storage, logs, or repository files. Test provisioning, username/password sign-in, resets and revocation end to end using fictional accounts in staging, including anonymous, non-owner, cross-company, crew and foreman authorization failures. No Ground Breakers auth provider, owner bridge or production credentials are configured by this preview; choosing those prerequisites and a later release require separate authorization.

## BBB owner customers and prospects (review only)

The Customers and Workflow buttons are in the review branch, not the public release. Workflow has no page yet. The local demo uses fixed fictional records: changing a status is simulated, while entered names, contact details, and post text are discarded and replaced by fixed examples. Nothing is transmitted or retained after reload.

The real Customers view is disabled by default; it displays a setup message until `window.BBB_CUSTOMERS_ENABLED = true` is deliberately added to the ignored `bbb-customers-config.js`. This flag is not an authorization control. For independent Customers storage, also set `window.BBB_CUSTOMERS_STORAGE = "standalone"` after the test migration is ready. The unapplied `supabase\bbb_owner_customers_standalone.sql` creates separate customer and post tables and does not create, change, or depend on the Messages schema. Records created through Messages will not automatically appear here; standalone Customers fails closed if the Messages inbox is enabled, until an integration is designed and authorized. With the standalone flag absent, the existing Messages-linked customer behavior and its original migration remain unchanged. The standalone migration requires an existing `public.bbb_owners` table with verified owner-only access in the same project as the customer tables. Only BBB owners can read, add, or edit records and add or read posts; other authenticated users and anonymous visitors cannot. The database supplies post timestamps and enforces the 250-word limit. No deletes or edits of posts are granted.

The existing BBB sign-in uses the Five Star Supabase project. Separate tables and RLS restrict application users, but they are not a separate project: project administrators and privileged service roles can bypass RLS. A dedicated customer project would also need a secure server-side way to verify BBB owner identities; the current BBB access token cannot simply be sent to a different project. Choose and authorize the production isolation and identity design before enabling this feature.

For review, apply the standalone migration only to a separate Supabase **test project** with test-only BBB owner authorization, run `supabase\tests\bbb_owner_customers_standalone.sql`, and configure a test-only public Supabase URL/key and the Customers opt-in flags. Test end to end with fictional records and authorized owner, non-owner, and anonymous test accounts. The local database checks do not replace testing the actual Supabase API, authentication, backup and recovery. No live schema, data, or service has been changed. Do not enable the inbox, apply migrations to production, or publish this feature without a separate release decision.

The current selective public-release bundle excludes Customers and Messages. Do not enable Customers in a future release without updating and independently verifying the release builder and keeping deferred features excluded.

## BBB Logistics contact inbox (review branch)

The separate real inbox is **off by default** and has not been connected to a project or deployed. The browser flag is only a display switch, not a security boundary. The Edge Function also requires `BBB_CONTACT_BACKEND_ENABLED=true` and valid Friendly Captcha settings; missing configuration, verification failures and service outages fail closed. Do not apply or enable it in a live project while reviewing.

1. Use a separate Supabase **test project**, not the live Five Star project, with the BBB owner prerequisites and an explicitly authorized test owner from the existing owner setup. Create test accounts in Supabase; do not share passwords or service-role keys in chat or browser files.
2. In the test project's SQL Editor, apply `supabase\bbb_contact_inbox.sql` after `supabase\five_star_owner_foremen.sql`. This new migration is intended to be applied once. Neither anonymous nor authenticated visitors can insert messages directly: only the server-side service role can do so. Authenticated accounts can read or mark messages and create customers only when their user ID belongs to `public.bbb_owners`. The database enforces required fields, a formatted ten-digit phone number, a valid email, field lengths, and the 250-word message limit.
3. In Friendly Captcha, create a **v2** site with the test website's allowed hostname and create an API key. In the Supabase test project's Edge Function secrets settings, set `FRIENDLY_CAPTCHA_SITE_KEY` to that site's public site key and `FRIENDLY_CAPTCHA_API_KEY` to the private API key. Keep the API key out of chat, Git, and browser files. Supabase supplies `SUPABASE_URL` and its server-only service-role/secret key to Edge Functions; never expose the latter to the browser. Leave `BBB_CONTACT_BACKEND_ENABLED` unset until the project, migration and secrets are ready.
4. With separate authorization to deploy **only to the test project**, deploy `bbb-contact-submit` with gateway JWT verification disabled (as specified in `supabase\config.toml`); the function must accept unauthenticated visitors and independently verifies each one-use response against Friendly Captcha's v2 `siteverify` API, including the configured site key. Set the test project's `BBB_CONTACT_BACKEND_ENABLED` secret to `true` only when ready to test. No production function, secrets or hosting configuration have been changed.
5. Use a test-only `five-star-config.js` containing the test project's URL and public publishable/anon key. Create the ignored, non-secret `bbb-contact-config.js` alongside `index.html` containing `window.BBB_CONTACT_INBOX_ENABLED = true;` and `window.BBB_FRIENDLY_CAPTCHA_SITE_KEY = "YOUR_TEST_SITE_KEY";`, substituting the public site key from the same Friendly Captcha site. The host must allow the pinned Friendly Captcha SDK, its frames and the Supabase API in its content security policy; see [Friendly Captcha CSP guidance](https://developer.friendlycaptcha.com/docs/v2/guides/csp). The isolated `local-preview\server.js` deliberately does not serve these configs and continues to show its fictional, no-network demo instead.
6. In the test project, run `supabase\tests\bbb_contact_inbox.sql` with database administrator access. The script creates fictional users and entries and rolls the transaction back. Test the website against the test project with fictional information, including missing/invalid/replayed CAPTCHA, a failed submission and the owner's read/customer flow; confirm direct anonymous and authenticated database inserts are denied. Do not test against live data.
7. The Edge Function reserves an atomic, shared budget of 120 attempts per ten-minute window before parsing or verifying a submission; failures count toward the budget. The budget stores no IP addresses or contact information and fails closed if unavailable. This caps provider calls, but it is **not a per-visitor limit**: heavy traffic or an attack can temporarily block all visitors. Before production, configure and verify a non-bypassable per-visitor rate limit at a trusted gateway/WAF, plus alerting for limit exhaustion; do not assume client-supplied forwarding headers identify visitors. Review the Friendly Captcha site/domain settings, service key access, privacy and retention practices, provider quotas and hosting configuration. A missing or lost response can leave submission or customer-creation status uncertain; check the inbox/customers before retrying. Do not enable this in production until integration testing and a separate release decision are complete.

Deploying the review branch, applying the migration to a live project, and adding hosting configuration require separate authorization. Netlify is not currently connected to this repository.

When a browser tab remains open, switching apps or temporarily losing the connection does not intentionally sign out the user or clear the current entry. The app shows an offline message and does not submit forms while the device reports no connection; after reconnecting, review and submit them manually. Refreshing load choices preserves entered values, including after a failed refresh. Browser reloads, tab closure, or a phone discarding the page can still end the in-memory session and erase unsaved entries; the app is not an offline queue.

## Dirtworks foreman (separate setup)

Use a separate Dirtworks Supabase project, not the Five Star project. The app rejects the configured Five Star project URL for Dirtworks.

1. Run `supabase/dirtworks_foreman.sql` in the Dirtworks project's SQL Editor.
2. In **Authentication → Users**, create a Dirtworks foreman account with a dedicated email and strong password. Confirm the email if needed. Do not put passwords or service-role keys in browser files or chat.
3. Copy the account's UUID from the Users list. In the Dirtworks SQL Editor, run:

   ```sql
   insert into public.dirtworks_foremen (user_id)
   values ('PASTE-FOREMAN-USER-UUID-HERE'::uuid);
   ```

4. Put the Dirtworks project URL and its public publishable (or legacy anon) key in `dirtworks-config.js`. Open the app over HTTP/HTTPS and select Dirtworks → Foreman. Reloading signs the foreman out.

After the foreman setup, run `supabase/dirtworks_crew_resources.sql` in the Dirtworks SQL Editor. Foremen can add, view and edit trucks under Equipment Management → Trucks, and crew members under Crew Management. A crew member's truck is optional; its current DOT number comes from the selected truck. Comments are edited only from the crew member's View screen. Only authorized Dirtworks foremen can access these records.

Run `supabase/dirtworks_equipment.sql` after the foreman setup to enable the Equipment and Miscellaneous lists in Equipment Management. Each item has a name and is visible only to authorized Dirtworks foremen.

Run `supabase/dirtworks_truck_details.sql` after the crew and resources setup. Trucks can record make, model and license plate, and foremen can add service comments of up to 250 words. Comments are shown in the truck's View screen with the signed-in user's email and server timestamp. Existing trucks retain their existing numbers and have blank new fields until edited.

Run `supabase/dirtworks_equipment_details.sql` after the equipment setup. Equipment and Miscellaneous items can record type, brand, model and serial number, with the same dated, user-attributed service comments. Existing item names become their equipment types, and the new details remain blank until edited.

Run `supabase/dirtworks_properties.sql` after the foreman setup. Property PIDs are unique six-digit strings, including leading zeroes. Only explicitly designated property admins can create properties or change PIDs; authorized foremen can view properties, edit their other details, and post comments of up to 250 words. Posted comments appear in the property's View section with the author's user ID and server date and time. An admin must also have foreman access to sign in. To designate an account, run this in the Dirtworks SQL Editor using its user UUID:

```sql
insert into public.dirtworks_property_admins (user_id)
values ('PASTE-ADMIN-USER-UUID-HERE'::uuid);
```

Run `supabase/dirtworks_property_form_comments.sql` after `dirtworks_properties.sql` to allow a comment to be saved atomically with a new or edited property. Previous comments are also displayed in the edit form.

Run `supabase/dirtworks_property_status.sql` after `dirtworks_properties.sql` to enable the Not set status alongside Active and Unactive.

Run `supabase/dirtworks_crew_login.sql` after the crew and property setup. Each account can be linked to only one profile. Existing linked email accounts can continue to use the crew sign-in's email option.

For admin-created username/PIN sign-in, apply `supabase/dirtworks_crew_pin.sql` in the Dirtworks project, set the Edge Function secret `DIRTWORKS_PIN_PEPPER` to a securely generated random value of at least 32 characters, and deploy `supabase/functions/dirtworks-crew-auth/index.ts` as `dirtworks-crew-auth` with gateway JWT verification disabled. The function checks the admin session itself for account management. Keep the pepper private and backed up; changing it invalidates existing PINs. Never put it or a service-role key in browser files or chat.

An admin can open a crew profile's View section and create or update its unique username and four-digit PIN. Existing linked accounts retain their identity and log history; admin and foreman accounts cannot use PIN sign-in. Leave an existing PIN blank to keep it. PINs are salted and hashed with a server-only pepper, and login attempts are rate-limited. Four-digit PINs have limited entropy: avoid reuse and protect project access. Resetting a PIN prevents new sign-ins with the old PIN but does not sign out an existing session. To revoke crew data access immediately, remove the corresponding row from `dirtworks_crew_accounts` in the Dirtworks SQL Editor; this also removes its PIN credentials.

Linked crew members can sign in and choose Log Load or Operator regardless of their profile category. Operator provides a basic notes-based log. Only the linked account can read its own logs; designated admins with foreman access can read all crew logs from crew profiles. The database enforces this access and derives log ownership from the signed-in account.

Run `supabase/dirtworks_crew_assignments.sql` after crew sign-in and equipment details. Assign an optional truck and equipment resource in each crew profile; their current details are captured in new logs when saved, so later assignment changes do not alter historical logs.

Run `supabase/dirtworks_materials.sql` after the foreman and crew login scripts. Foremen can add, view and edit materials under Resources. Then run `supabase/dirtworks_load_logs.sql` after crew assignments, property setup and materials; re-run it after upgrading an existing load setup. Log Load shows the signed-in driver and assigned truck, linked pickup and drop-off PID/destination selectors, editable dates and times with Set to Now buttons, and a material dropdown populated from Resources. Only Active properties are selectable. The load stores snapshots of the driver, destinations, material and assigned resources; renaming a material does not change older loads. Existing notes-based load logs remain visible.

In Foreman → Load History, designated admins can review detailed loads by their device's local pickup date, grouped by driver and PID. A load appears under both pickup and drop-off PIDs if they differ; each driver/PID group has its own Print / Save as PDF button. Earlier notes-only loads remain visible in crew profiles. The preview button does not sign in or access company data.

## Five Star Admin (separate setup)

The Five Star Admin login uses Supabase email and password, separate from Dirtworks.

Use the separate Five Star Supabase project; its browser configuration is separate from `dirtworks-config.js`.

1. In the chosen Supabase project's **SQL Editor**, run `supabase/five_star_admin.sql`. This creates the initial Admin-access table with Row Level Security. The owner/foreman migration below extends it to multiple explicitly authorized managers while preserving the original Admin.
2. In **Authentication → Users**, add the Admin using a dedicated email address and a strong password. Confirm the user's email as part of setup if the dashboard offers that option. Do not share the password or any service-role key in chat or browser files.
3. Copy that user's UUID from the Users list. In the SQL Editor, run the following query, replacing only the placeholder with that UUID:

   ```sql
   insert into public.five_star_admins (user_id)
   values ('PASTE-ADMIN-USER-UUID-HERE'::uuid);
   ```

   The initial Admin schema allows one Admin; the later owner/foreman migration supports multiple explicitly authorized managers. Do not change assignments without verifying the current schema and authority.
4. Configure `five-star-config.js` with that project's URL and public publishable (or legacy anon) key. Open the app on HTTP/HTTPS, select **Five Star → Sign In → Admin Sign In**, and sign in with the dedicated email and password. Reloading the page signs this Admin out.

This setup creates the login and Admin authorization only; it does not deploy the site or create the business tables below.

### Five Star lawn-care properties

After the Five Star Admin setup, run `supabase/five_star_lawn_care.sql` in the Five Star project's SQL Editor when ready. Re-run the updated script if it was previously applied; it adds customer profile fields and work payment fields without deleting existing data. Existing work has no payment status or amount until an Admin sets them. An Admin can add and edit customer profiles and work details, including recording completion later. Crew access requires the separate setup below.

The Lawn-Care menu lists only properties categorized as Lawn Care. The Admin's Foreman → Manage Properties view retains all property categories so Haul and uncategorized properties can still be managed.

After `five_star_crew_auth.sql` and `five_star_property_categories.sql`, apply `supabase\five_star_property_comments.sql` in the Five Star project. The Admin and crew with Lawn-Care access can open a saved property and post dated, attributed comments of up to 250 words. Crew comments are limited to Lawn Care properties; the Admin can comment on any category. The app displays an error if this script has not been applied.

New work defaults to Not set. The customer list shows Unpaid if any work is unpaid, Paid if all work is paid, and Not set if there is no work or any remaining work has no status.

After setting up crew sign-in below, run `supabase/five_star_work_order_updates.sql` in the Five Star SQL Editor. Work orders require one to three distinct crew members. Existing orders remain unassigned until edited; earlier comments are preserved as unattributed history. New comments record the signed-in user and time. Crew members see their own unfinished orders scheduled for the current local day in Today's to-dos, even if they have no Lawn-Care section access.

After the Admin, lawn-care and crew-auth scripts, run `supabase/five_star_property_pids.sql` in the Five Star SQL Editor. This initial setup assigns unique random nine-digit PIDs to existing properties. The editable PID migration below replaces automatic assignment for new properties.

Then run `supabase/five_star_loads.sql` followed by `supabase/five_star_load_details.sql` in the Five Star SQL Editor. Re-run the updated load-details script even if it was previously applied, and after re-running the crew or load setup scripts. Grant drivers Load Log access in Crew. The Admin's Load Log shows all submitted loads. Crew's Today's Loads shows only their own loads submitted during the device's current local day; filter by either pickup or drop-off PID and use Print / Save as PDF for that view. Earlier destination-only loads remain visible with missing details marked as not recorded. If a save cannot be confirmed, retry the same load in the current session or check the Admin Load Log before submitting another.

Run `supabase/five_star_load_history.sql` after the load-details script. The Five Star Admin's Load History bubble shows loads for a selected pickup date, using each device's local day, in a grid with one box per driver. Inside each box, loads are grouped by PID. A load appears under both PIDs when its pickup and drop-off PIDs differ. Older loads without a pickup time use their submitted time. Each PID has its own Print / Save as PDF button. The driver print button prints each PID on a separate page. Load History is Admin-only and is not a crew permission.

Run `supabase/five_star_fleet.sql` after the load-details script, and re-run it after re-running load details. The Five Star Admin can add and edit trucks and equipment under Foreman → Resources. Each truck needs a truck number and DOT number. Crew with Load Log access select a Five Star truck on each load; its DOT number fills automatically, and the signed-in crew profile supplies the driver. Truck and DOT numbers are recorded with the load even if the truck is edited later.

Run `supabase/five_star_materials.sql` after the load-details script, and re-run it after re-running load details. It adds Topsoil, Rock and Trash to Five Star's separate material list on initial setup. The Admin can add or edit materials under Foreman → Resources. Each submitted load records the selected material; editing a material does not change older loads.

Run `supabase/five_star_property_categories.sql` after the property PID and load-details scripts, and re-run it after re-running the lawn-care or property PID scripts. Manage Properties groups entries as Lawn Care, Haul, or Not categorized. Existing properties stay Not categorized until edited; select Haul for each property that should appear as a pickup or drop-off destination. Only Haul properties are accepted for new loads, while earlier loads remain visible.

Run `supabase/five_star_editable_pids.sql` after the property PID and load-details scripts, and re-run it after re-running the lawn-care or load-details scripts. The property form requires a unique six-digit PID, including leading zeroes, on creation and editing. Existing nine-digit PIDs stay unchanged until a profile is edited and assigned a six-digit PID. Load reports retain the PID recorded before a change; historical loads are initialized with their current property PIDs when this script first runs.

### Five Star crew profiles

Run `supabase/five_star_crew.sql` in the Five Star project's SQL Editor after the Admin setup. The Admin privileges checkbox records an intended permission only and does not grant access; the Admin assigns section access separately on each crew profile.

### BBB Logistics owner and company foremen

Apply `supabase\five_star_owner_foremen.sql` in Five Star and `supabase\dirtworks_owner_foremen.sql` in Dirtworks after their existing crew sign-in migrations. These preserve existing company data and independently assigned managers. Reapply these migrations last if earlier crew/admin setup scripts are rerun.

BBB Sign In uses email/password authentication in the Five Star project as the owner identity provider. An email address alone does not grant access: an administrator must explicitly add the verified Auth user UUID to `public.bbb_owners`. Do not allow public sign-up or browser writes to this table. The existing account password is unchanged.

In each connected company, an administrator must populate `public.bbb_owner_accounts` with the central owner UUID and the corresponding local Auth user UUID, and explicitly grant that local user company management access. Five Star uses `five_star_admins`; Dirtworks requires both `dirtworks_foremen` and `dirtworks_property_admins`. Dirtworks can use a dedicated local account with a random, private password; the owner never needs that password.

Deploy `supabase\functions\bbb-owner-access\index.ts` as `bbb-owner-access` in both projects with gateway JWT verification disabled. Set `BBB_OWNER_AUTH_URL` and `BBB_OWNER_AUTH_PUBLIC_KEY` to the central identity project's URL and public key. The function verifies the central user's identity and owner-table membership server-side, uses only the administrator-provisioned local mapping, records the access, and returns a separate company session. Company sign-out therefore does not sign the owner out of BBB. Never put service-role keys in browser configuration.

Select **Foreman** in a Five Star crew profile's Position or a Dirtworks crew profile's Category, then create or link its sign-in. The database grants complete management of that company, including crew accounts. Five Star foremen use Crew Sign In; Dirtworks foremen created with username/PIN also use Crew Sign In and are routed to the management menu. Existing Dirtworks email-based foreman sign-ins still work. Ordinary crew cannot self-promote; removing the Foreman assignment or its linked sign-in revokes only the grants created by that assignment. No company role grants BBB owner access, and owner accounts cannot be attached to crew PIN logins.

BBB Home returns the owner to company management; BBB Sign Out signs out of both the current company and the central owner session. Reloading requires sign-in again. Ground Breakers remains an unchanged, unconnected preview. Reports and other unfinished sections remain unavailable; this feature does not add online payments.

Run the rollback-only authorization checks with:

```powershell
npx.cmd supabase db query --remote=FIVE_STAR_PROJECT_REF --yes --file supabase\tests\five_star_owner_foremen.sql
npx.cmd supabase db query --remote=DIRTWORKS_PROJECT_REF --yes --file supabase\tests\dirtworks_owner_foremen.sql
```

### Customer messages and quotes

The checked-in `supabase/five_star_customer_requests.sql` describes the Five Star customer request schema. Customers can submit messages and quote requests; read and read-status access are restricted to users in `five_star_admins`, which may include explicitly authorized Five Star foremen and mapped owners. In-app unread counts refresh while signed in; there are no email or text notifications. The forms accept up to 250 words. **Do not apply or rerun this script in the live project without review and a separate change decision.** The previous version changed the crew position constraint and could reject or disable Foreman assignments; the review-branch fix leaves that constraint untouched.

On November 25, 2026, the public site's served `app.js` was checked read-only: it sends messages and quotes directly to `five_star_customer_requests`; quote photos are base64 data URLs stored in its database JSONB `photos` column, not in a Storage bucket. Its browser form permits up to three JPEG, PNG or WebP photos of at most 2 MiB each. The checked-in SQL limits photo count and data URL shape but does not decode or verify image contents. The coordinator observed a separate private `Quote Photos` bucket and no `storage.objects` policies in the live Five Star project; this app code does not reference that bucket. Its other uses and contents were not examined. Do not change or delete it on this evidence.

On the same date, the coordinator's read-only metadata check found RLS enabled on `five_star_customer_requests`, `five_star_admins` and `five_star_invoices`. The live request INSERT policy allows anonymous and authenticated INSERT with `WITH CHECK (true)`; anonymous INSERT is granted for the form fields and photos but not ID, creation time or read status, and anonymous SELECT is not granted. Authenticated SELECT is granted on request columns and UPDATE only on `is_read`; RLS restricts reads and updates to members of `five_star_admins`. The validated live photo constraint matches the three-photo, data-URL length and pattern checks described above, without decoding content. The checked-in direct insert path has no application-level captcha or trusted gateway limiter; browser-only checks are bypassable. Establish and test non-bypassable abuse protection and content validation before claiming the public path is protected; a gateway alone cannot protect a still-reachable direct insert.

The observed database was approximately 18.2 MB, including approximately 4.9 MB for the request relation, at that point in time; these figures are not quotas or capacity guarantees. Photos consume database capacity, and listing requests retrieves their photo data. Provider settings, quota, backups and end-to-end operation remain unverified; monitor actual usage and test backup/restore and large-inbox behavior in an authorized isolated environment. No live records were read or submitted during this assessment.

##### Five Star private photo transition (review only)

The review branch prepares, but does not enable, a private-bucket and protected-submission transition. `supabase/five_star_private_quote_preparation.sql` is an unapplied additive draft for new photo metadata, idempotency and upload journals. It leaves existing request rows and their JSONB photos untouched; new protected submissions would store photo bytes in the existing private `Quote Photos` bucket under generated `five-star/` keys. The Five Star inbox continues rendering legacy photos and, when explicitly configured, loads new private photos through a server route after verifying the user's Five Star admin membership and RLS. Mapped Five Star managers and foremen use their existing explicitly granted access. No legacy photos are moved or deleted.

`server/five-star-private-routes.mjs` provides disabled-by-default submission and authorized photo routes. `fiveStarContactDependencies` in `server/ground-breakers-contact-adapter.mjs` targets only `Quote Photos` and journals before upload; `reconcileFiveStarPhotos` in `server/ground-breakers-photo-cleanup.mjs` supports repeat cleanup of abandoned attempts without deleting uncertain commits. The shared handler decodes and re-encodes up to three JPEG, PNG or WebP images of at most 2 MiB each, verifies a supplied captcha and requires a trusted limiter. `five-star-private-quotes.js` remains inactive unless explicit `window.FIVE_STAR_PRIVATE_QUOTE_CONFIG` is provided; enabled configuration requires a same-origin API base and either a captcha callback or a public `captchaSiteKey` for the pinned Friendly Captcha browser SDK. The site key must be configured for the actual host, and the site's CSP must permit the SDK and its required connections/frames. No browser configuration, credentials or listener is enabled by default.

`server/five-star-private-host.mjs` provides an opt-in host factory, not a configured deployment or a standalone production launcher. It requires an explicitly supplied Supabase client factory, server-only project credentials, captcha settings, and a trusted gateway adapter implementing both `authorizeIncoming` and `reserveAttempt`. It binds only to loopback, performs a private-bucket reconciliation before listening, repeats the sweep every five minutes and fails submission closed after a failed or 15-minute-stale sweep. Its gateway-protected `/cleanup-health` reports only cleanup readiness, not complete application, gateway or provider health. The draft database also supplies a service-only atomic global budget of 120 permitted attempts per ten minutes before captcha verification. This shared cap is not a per-visitor limiter; heavy traffic or abuse can exhaust it for everyone. Monitor exhaustion and cleanup backlog, including retained cleanup journal records, and review capacity before any release.

The gateway adapter is **not implemented or configured** here. A deployed gateway must authenticate requests to the loopback service, reject untrusted direct access, establish visitor identity using trusted infrastructure rather than caller-supplied forwarding headers, apply shared per-visitor limits, and fail closed. Binding to loopback alone is not proof of isolation from other local processes. The host needs a real Supabase client package and deployment-specific bootstrap, a provider-backed captcha, reliable hosting and monitoring; the local tests use fictional adapters. The in-process sweep must be kept running or reliably replaced by an independently monitored scheduler; a successful sweep is not a guarantee of no backlog or eventual cleanup of delayed uploads. No real captcha, Supabase, gateway, scheduler or production-host integration has been verified.

For a future test host, supply the opt-in browser configuration before `five-star-private-quotes.js` loads: `enabled: true`, a same-origin `apiBase` such as `/api/five-star`, and the captcha provider's **public** `captchaSiteKey`. Route that prefix through the trusted gateway to the loopback host, stripping the prefix so it receives `/contact`, `/photos/...` and `/cleanup-health`. Keep provider API keys, Supabase secret/service keys and gateway credentials server-side only; the site key and a UI flag do not establish authorization or abuse protection. Do not add this configuration to the live website until the provider, gateway and rollback gates are satisfied.

**Not protected or ready yet:** The live form still writes directly to the database. The additive preparation alone does not close that path. `supabase/five_star_private_quote_cutover.sql` is a separate **unapplied** draft to remove direct anonymous/authenticated request inserts; it will break the existing live form and open old tabs if applied before the protected client and service are ready. Do not apply either draft, change policies or deploy until separately authorized.

Before any cutover, inspect the exact Five Star project's effective grants, inherited roles, existing Storage policies and `Quote Photos` consumers, then verify private bucket settings, backup/restore and database/object retention. Decide and configure the server host, a verified captcha integration, a non-bypassable shared gateway limiter, server-only credentials, same-origin routing that strips the configured API prefix, and a durable monitored cleanup scheduler with readiness checks. Test the actual Supabase SQL/RLS, verified-admin and non-admin access, photo content/size/count limits, duplicate retries, interrupted uploads, delayed cleanup, old/new photo display, old tabs and logout with fictional accounts and files in an authorized isolated environment. Confirm quotas and large-inbox behavior. The user currently chose local testing only; no real-provider integration or isolated environment has been tested.

Plan an authorized coordinated cutover, including a way to serve the new client and route before revoking direct inserts and a response for old cached tabs. Test rollback without deleting existing requests or private objects. Restoring legacy direct inserts as a rollback would reopen the unprotected public path and may not display newly stored photos in an old client; it is not a safe automatic rollback. Backing up metadata and bucket objects, preserving both photo representations, monitoring failures, and retaining the protected photo reader are prerequisites for any rollback. No combined website release has been authorized.

Re-run the same script after adding read-status support. Admins can mark requests read or unread and use Create Customer to prefill a lawn-care profile; saving it requires review and an address.

After Admin sign-in, the Quotes and Messages shortcuts show unread counts from the database. Counts refresh every 30 seconds and when the page becomes visible; they update after a read status is saved. These are in-app alerts, not email, text, or background notifications.

The Owner position is available in Crew after the script is applied. Edit Mark Morgan's existing profile to select Owner, or add his profile if needed. This is a profile category, not an automatic login or permission change.

### Five Star crew sign-in

This requires a server-side Edge Function; running SQL alone is not enough. Keep these steps in the **Five Star** project, never the Dirtworks project.

1. Apply `supabase/five_star_crew_auth.sql` in the Five Star SQL Editor after the Admin, crew, and lawn-care scripts. Reapply it if the other scripts are rerun. It preserves existing data and enforces crew section permissions.
2. In the Five Star project's **Edge Functions → Secrets**, set a secret named `FIVE_STAR_PIN_PEPPER` to a securely generated random value of at least 32 characters. Keep it private and backed up; changing it invalidates existing crew PINs, which must then be reset by the Admin. Never put it in browser files or chat.
3. Deploy `supabase/functions/five-star-crew-auth/index.ts` to the Five Star project as `five-star-crew-auth` with gateway JWT verification disabled (the function validates the Admin session itself for provisioning). For example, with the Supabase CLI installed and authenticated, run `supabase functions deploy five-star-crew-auth --project-ref FIVE_STAR_PROJECT_REF --no-verify-jwt`, replacing the placeholder with the Five Star project reference. Supabase supplies `SUPABASE_URL` and its project keys; the function supports both its newer publishable/secret key environment variables and legacy anon/service-role variables.
4. In Five Star Admin → Crew, add or edit a profile and enter a unique username and four-digit PIN. Choose its allowed sections; existing and new profiles default to Lawn-Care. A crew member with Lawn-Care access can use the same customer, work history, and payment controls as the Admin. Crew access permits editing crew profiles, but only the Admin can change section permissions or create/reset logins. Crew with Load Log access can submit loads after the load scripts are applied; Reports are not set up. Leave the PIN blank when editing an existing login to keep it. Existing six-digit PINs continue working until reset to four digits. Crew should sign out and back in to see permission changes; revocations are enforced immediately. Reloading the page signs the current user out.
5. Apply `supabase/five_star_work_order_updates.sql` as described above before using work orders or crew to-dos.

PINs are salted and hashed with a server-only pepper, and sign-in attempts are rate-limited. Four-digit PINs have limited entropy; protect the pepper, restrict access to the project, and avoid reusing PINs. Redeploy the crew authentication function after changing its code.
Resetting a PIN prevents new sign-ins with the old PIN, but does not immediately sign out an existing crew session. To immediately remove a crew member's data access, remove that member's row from `five_star_crew_accounts` in the Five Star SQL Editor; their login will need to be provisioned again.

### BBB owner password recovery

The main BBB Sign In screen includes **Forgot Password?**. The central Five Star project's Auth Site URL must be `https://bbblogistics.org`, with `https://bbblogistics.org/?page=bbb-reset` allowed as a redirect. These fields are declared in `supabase/config.toml`; review `supabase config diff --remote=FIVE_STAR_PROJECT_REF`, then push only to the central Five Star project. Ensure the recovery email template includes `{{ .ConfirmationURL }}` and configure working email delivery. The link opens the owner-only password-reset screen, validates the recovery session and owner membership, and removes tokens from the address bar before verifying them. New passwords require at least 12 characters and confirmation; successful recovery returns to email/password sign-in. Missing, expired or non-owner links cannot use the owner reset form. Two-factor authentication is not configured.

### BBB company management dashboard

BBB owners open each connected company from their company bubbles. Each company has one management page with list/grid boxes and inline Add/Edit controls for crew/Foremen, properties/customers, trucks, equipment, materials and loads. Five Star also includes work orders, recorded financials, invoices and customer requests. Ordinary company sign-ins retain their existing screens; Ground Breakers is unchanged. Dirtworks work orders, financials and invoices are explicitly marked as not configured.

Reports, Financials and Messages shortcuts sit beside Back to Companies with matching button styling. Five Star Financials opens the existing summary/QR screen inline, and Messages opens the message inbox inline. Reports and unavailable Dirtworks sections display an explicit not-configured notice.

After the owner/Foreman setup, apply `supabase/five_star_owner_load_management.sql` to Five Star and `supabase/dirtworks_owner_load_management.sql` to Dirtworks. These owner-only RPCs permit load additions and corrections with a required reason. Corrections preserve the original submission date and driver/log type, reject stale versions, and retain before/after snapshots in the protected `bbb_load_changes` audit table. Foremen do not receive these owner-only historical-correction permissions. Operator additions snapshot the assigned truck and equipment; Operator edits preserve historical load/resource snapshots.

Run `supabase/tests/five_star_owner_load_management.sql` and `supabase/tests/dirtworks_owner_load_management.sql` using database administration access; both roll back their fixtures. Publish `owner-dashboard.js` alongside the existing static app files. Save or cancel an open editor before changing boxes; Refresh All reloads the company overview. Financial and invoice edits use the associated work order, and customer submissions remain read-only. Online payment collection is still not configured.

### Five Star financials

After the preceding scripts, apply `supabase/five_star_financials.sql` in the Five Star SQL Editor. Only the Admin and crew granted the Financials section can use the financial summary. The optional date range uses work scheduled dates, not payment dates. Totals sum recorded work-order amounts marked Paid or Unpaid; they are not verified payments and the printable summary is not a tax form or invoice. Missing amounts are counted separately. Customer lists apply the same combined-status rules as the customer grid to the selected date range and omit Not set customers.

The Admin opens Financials and the not-yet-configured Reports from Foreman. Crew members with those assigned sections retain their menu access.

### Five Star invoice lookup

After the Admin, lawn-care, crew-auth and work-order scripts, run `supabase/five_star_invoices.sql` in the Five Star SQL Editor. Existing work orders are assigned invoice numbers in creation order; new work orders receive the next number automatically. Numbers display as `0001` through `9999`, are not reused, and invoice allocation stops when the four-digit range is exhausted. Re-running the script preserves assigned numbers. Work orders cannot be created if allocation has reached its limit.

The Five Star Admin can view invoice numbers and recorded payment statuses in Foreman → Invoices.

Invoice lookup requires the customer's verified email to match the email on the customer profile. Enable email sign-in and sign-up in Supabase Auth, and include `{{ .Token }}` in both the signup and magic-link email templates so customers receive a numeric code. Configure production email delivery and appropriate Auth rate limits or CAPTCHA before making lookup public. Email verification may create a Supabase Auth user for a customer; invoice sessions are separate from Admin and crew sessions.

Lookup shows the recorded amount and status, which are not verified payments. There is no payment processor or online payment collection configured.

