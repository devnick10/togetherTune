# TogetherTune — Full Product & Engineering Implementation Plan

## 1. Project Overview

**Project name:** TogetherTune
**Product type:** Real-time social listening web application
**Primary goal:** Let two people in different locations join a private room, share listening activity, synchronize playback state, and enjoy music together.

### The problem

Friends and couples who live far apart want to listen to music together, but coordinating songs, playback positions, and listening sessions across different locations can be difficult.

### The solution

TogetherTune provides private listening rooms with synchronized playback controls, room membership, invitations, shared queues, presence, and listening history.

### Target users

* Couples in long-distance relationships.
* Friends who want to listen together remotely.
* Small groups that want private listening sessions.

### Engineering objective

Build TogetherTune as a production-minded full-stack project that demonstrates:

* TypeScript and React engineering.
* Real-time application design.
* Authentication and authorization.
* PostgreSQL schema design.
* Distributed state synchronization.
* API and database security.
* Automated testing and CI/CD.
* Monitoring, error handling, and deployment.

Do not sacrifice security or maintainability just to finish the MVP faster.

---

## 2. Technology Stack

Use the following stack unless a technical limitation justifies changing it.

| Layer              | Technology                                   | Purpose                               |
| ------------------ | -------------------------------------------- | ------------------------------------- |
| Language           | TypeScript                                   | Frontend and backend type safety      |
| Package manager    | pnpm                                         | Dependency management                 |
| Monorepo           | Turborepo                                    | Build orchestration and caching       |
| Frontend           | React + Vite                                 | Web application                       |
| Routing            | React Router                                 | Client-side navigation                |
| Styling            | Tailwind CSS                                 | Responsive UI                         |
| UI components      | Accessible component primitives              | Consistent interface                  |
| Server state       | TanStack Query                               | Fetching, caching, mutations          |
| Client state       | Zustand, if needed                           | Local UI state                        |
| Backend services   | Supabase                                     | Authentication, PostgreSQL, Realtime  |
| Database           | PostgreSQL                                   | Persistent application data           |
| Validation         | Zod                                          | Runtime validation and shared schemas |
| Unit testing       | Vitest                                       | Unit and component tests              |
| UI testing         | React Testing Library                        | Component behavior                    |
| End-to-end testing | Playwright                                   | Critical user journeys                |
| Linting            | ESLint                                       | Static analysis                       |
| Formatting         | Prettier                                     | Consistent formatting                 |
| CI/CD              | GitHub Actions                               | Automated quality checks              |
| Frontend hosting   | Cloudflare Pages or a compatible static host | Web deployment                        |
| Backend hosting    | Supabase managed services                    | Database, authentication, realtime    |

### Architecture decisions

1. Start with Supabase instead of maintaining a custom WebSocket server.
2. Use Supabase Realtime for room presence and playback-state notifications where appropriate.
3. Use PostgreSQL as the durable source of truth for persistent application state.
4. Keep the frontend independent of provider-specific playback implementations.
5. Introduce a Node.js API only when a genuine requirement calls for server-side business logic, secret management, webhooks, or external API orchestration.
6. Never place database service-role keys, provider client secrets, or other privileged credentials in frontend environment variables.

### Music provider constraint

Spotify Free accounts cannot be assumed to support synchronized playback through a custom application. Spotify's Web Playback SDK requires Premium, and Spotify's developer terms and platform policies restrict certain forms of audio streaming and synchronization.

Therefore:

* Do not promise synchronized playback of Spotify audio for two Free accounts.
* Do not download, proxy, rebroadcast, or extract Spotify audio.
* Spotify integration may initially provide track metadata, links, or authorized provider-supported actions where permitted.
* Build and test synchronization with sample audio that we have the right to use, or a provider that explicitly supports the intended playback model.
* Verify current provider policies and API requirements before implementing a provider adapter.

The core TogetherTune experience must remain useful even when an external provider is unavailable.

---

## 3. Monorepo Architecture

Use pnpm workspaces and Turborepo from the beginning.

Target structure:

```text
togethertune/
├── apps/
│   └── web/
│       ├── public/
│       ├── src/
│       │   ├── app/
│       │   ├── components/
│       │   ├── features/
│       │   │   ├── auth/
│       │   │   ├── friends/
│       │   │   ├── rooms/
│       │   │   ├── playback/
│       │   │   ├── queue/
│       │   │   └── notifications/
│       │   ├── hooks/
│       │   ├── lib/
│       │   ├── routes/
│       │   ├── styles/
│       │   └── test/
│       ├── package.json
│       └── vite.config.ts
├── packages/
│   └── shared/
│       ├── src/
│       │   ├── schemas/
│       │   ├── types/
│       │   └── constants/
│       └── package.json
├── supabase/
│   ├── migrations/
│   ├── seed.sql
│   └── config.toml
├── docs/
│   ├── architecture.md
│   ├── database.md
│   ├── security.md
│   └── deployment.md
├── .github/
│   └── workflows/
│       └── ci.yml
├── package.json
├── pnpm-workspace.yaml
├── pnpm-lock.yaml
├── turbo.json
├── tsconfig.base.json
├── .gitignore
├── .env.example
└── README.md
```

The structure is a target, not a requirement to create every file immediately. Add folders when their functionality is implemented.

### Root package manager rules

* Use pnpm exclusively.
* Commit `pnpm-lock.yaml`.
* Do not commit `node_modules`, secrets, build output, or local environment files.
* Pin the package manager version in the root `package.json` using `packageManager`.
* Use a supported Node.js LTS version and pin the selected major version for local development and CI.
* Use workspace scripts for build, lint, type checking, testing, and formatting.
* Use Turborepo's dependency graph to build packages before their consumers.
* Use frozen lockfile installs in CI.

Example commands:

```bash
pnpm install
pnpm dev
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec turbo run build
```

Do not assume these scripts already exist; implement and verify each one.

---

## 4. Product Scope

### Phase 1: MVP

The first usable version must support:

1. User registration and login.
2. User profile and display name.
3. Private listening-room creation.
4. Invitations and room joining.
5. Maximum two members per room initially.
6. Room presence showing who is connected.
7. A shared playback state.
8. Play, pause, seek, and current-track selection for supported sample audio.
9. A shared track queue.
10. Reconnection and state recovery.
11. Basic notifications.
12. Responsive desktop and mobile interfaces.

### Phase 2: Social features

* Friend requests and friendships.
* Recent listening sessions.
* Listening history.
* Room activity feed.
* Unread notifications.
* Better room invitation management.
* Improved loading, empty, and error states.

### Phase 3: Production hardening

* Rate limiting for sensitive operations.
* Abuse prevention and input validation.
* Operational logging and error monitoring.
* Performance optimization.
* Accessibility review.
* Deployment automation.
* Backup and recovery verification.
* Security testing.

### Explicitly out of scope for the initial MVP

* Public rooms with unlimited members.
* Audio or video calling.
* Mobile native applications.
* A custom music-streaming service.
* DRM bypasses or unauthorized audio distribution.
* Complex recommendation algorithms.
* Paid subscriptions and billing.
* A microservices architecture.

---

## 5. Database Design

Use Supabase Auth for identity management and PostgreSQL for application data.

The following is a logical model. The agent must convert it into migrations, constraints, indexes, and access policies rather than creating tables blindly.

### Core tables

**1. `profiles`**

* `id`: UUID, primary key referencing `auth.users.id`.
* `username`: unique, normalized username.
* `display_name`: public display name.
* `avatar_url`: optional avatar.
* `created_at`, `updated_at`.

Create a profile automatically when a user registers, with appropriate error handling.

**2. `friendships`**

* `id`: UUID.
* `requester_id`: profile ID.
* `addressee_id`: profile ID.
* `status`: pending, accepted, rejected, or cancelled.
* `created_at`, `updated_at`.

Enforce that users cannot friend themselves and cannot create duplicate relationships by reversing the same user pair.

**3. `rooms`**

* `id`: UUID.
* `name`: room name.
* `created_by`: profile ID.
* `status`: active or closed.
* `created_at`, `updated_at`.

**4. `room_members`**

* `room_id`.
* `user_id`.
* `role`: owner or member.
* `joined_at`.
* `left_at`: nullable.

Enforce membership uniqueness and the initial two-member limit using a transaction-safe database operation, not just frontend checks.

**5. `room_invites`**

* `id`: UUID.
* `room_id`.
* `invited_by`.
* `invite_code_hash`: hash of a cryptographically random invite token.
* `expires_at`.
* `accepted_at`: nullable.
* `revoked_at`: nullable.
* `created_at`.

The raw invitation token should be shown to the intended recipient but not stored in plaintext. Apply expiry, revocation, and redemption rules.

**6. `tracks`**

* `id`: UUID.
* `provider`: provider identifier or sample-audio source.
* `provider_track_id`: nullable provider-specific ID.
* `title`, `artist`, `album_art_url`.
* `duration_ms`: nullable.
* `playback_source`: provider-specific identifier or authorized sample source.
* `created_at`.

Use a suitable uniqueness constraint for provider track IDs.

**7. `shared_tracks`**

* `id`: UUID.
* `room_id`.
* `track_id`.
* `added_by`.
* `position`.
* `created_at`.

Support deterministic queue ordering and safe concurrent queue updates.

**8. `playback_sessions`**

* `room_id`: unique room reference.
* `track_id`: nullable current track.
* `status`: paused or playing.
* `position_ms`: last known playback position.
* `playback_started_at`: nullable server timestamp.
* `revision`: monotonically increasing integer.
* `updated_by`.
* `updated_at`.

Represent the authoritative playback state in a way that supports recovery and conflict detection.

**9. `room_events`**

* `id`: UUID.
* `room_id`.
* `actor_id`.
* `event_type`.
* `payload`: validated JSON.
* `created_at`.

Use only for events that need persistence or an audit trail. Avoid storing unnecessary personal information.

**10. `notifications`**

* `id`: UUID.
* `user_id`.
* `type`.
* `payload`: validated JSON.
* `read_at`: nullable.
* `created_at`.

**11. `listening_history`**

* `id`: UUID.
* `user_id`.
* `room_id`: nullable.
* `track_id`.
* `started_at`.
* `ended_at`: nullable.

Store history only when the application has a meaningful, supported event to record. Avoid treating every client heartbeat as a separate listening session.

### Database requirements

* Use UUIDs where appropriate.
* Store timestamps consistently in PostgreSQL `timestamptz`.
* Use foreign keys and sensible delete behavior.
* Add indexes for actual query patterns.
* Add uniqueness and check constraints for invariants.
* Create incremental, version-controlled migrations.
* Keep development seed data separate from production data.
* Test migrations against a clean database.
* Avoid excessive JSON storage for fields that require strong relational constraints.

---

## 6. Authentication and Authorization

Implement Supabase Auth with email/password initially. Add OAuth only when needed.

### Requirements

* Registration and login.
* Logout.
* Session restoration on page refresh.
* Protected application routes.
* Clear expired-session behavior.
* Profile creation and updates.
* Account ownership enforcement.

### Row Level Security

Enable RLS on every exposed application table.

Policies must ensure:

* Users can read and update only permitted profile fields.
* Friendship data is visible only to the participants and other explicitly authorized viewers.
* Only room members can access private room information.
* Only authorized members can change playback state or the shared queue.
* Only authorized users can redeem invitations.
* Notifications are visible only to their recipients.
* Listening history is accessible only to the owner unless explicitly shared.

Do not rely on hiding frontend buttons for authorization.

Do not expose service-role credentials to the browser. Never assume that an RPC function is secure merely because it runs inside the database. Review its execution privileges, validation, search path, transaction behavior, and caller permissions.

For profile updates, friendship transitions, invitation redemption, and membership limits, enforce critical invariants server-side or inside appropriately secured database functions.

---

## 7. Real-Time Playback Architecture

This is the most important technical component.

### Principle

**Synchronize playback state, not audio data.**

TogetherTune manages the shared state and tells each authorized client what action to perform. Audio is played by a permitted playback source on each user's device.

### Shared state

Each room should have an authoritative playback state:

* Current track.
* Playing or paused status.
* Current playback position.
* Playback start timestamp when playing.
* State revision.
* Last update timestamp.

### Play action

1. User requests playback.
2. The action is validated and authorized.
3. The authoritative state is updated atomically.
4. A new revision is assigned.
5. Realtime updates notify room members.
6. Each client computes the expected playback position.
7. Clients start or resume playback when supported.
8. Clients periodically correct drift within reasonable bounds.

### Pause action

1. Validate the requester.
2. Calculate the authoritative position.
3. Update the state to paused.
4. Increment the revision.
5. Notify room members.
6. Pause local playback and align the displayed position.

### Seek action

1. Validate the requested position.
2. Check the track duration when known.
3. Update the playback anchor and revision.
4. Notify room members.
5. Seek locally where supported.

### Reconnection

When a client reconnects:

1. Fetch the current authoritative room state.
2. Confirm current room membership.
3. Rejoin the room's realtime channel.
4. Reconcile the latest revision.
5. Calculate the expected position.
6. Correct local playback if supported.

Handle stale events and duplicate actions idempotently.

### Conflict handling

Two users may issue commands simultaneously. Use revision checks, transactional updates, or a clearly defined last-write-wins policy backed by server-controlled timestamps.

Never use the user's local clock as the authoritative ordering mechanism.

### Synchronization limitations

Network latency, browser scheduling, and playback APIs prevent a universal guarantee of sample-accurate synchronization.

Define a measurable target for the supported sample-audio player. Test it under artificial latency and reconnection. Document the expected tolerance instead of promising perfect synchronization.

---

## 8. Frontend Pages

Build a clean, dark-themed interface with responsive layouts.

### Authentication

* `/login`
* `/register`

Include validation, loading states, error feedback, and accessible form labels.

### Home

`/`

Display:

* Current user.
* Active listening room, if any.
* Create-room action.
* Join-room action.
* Recent rooms or sessions, when available.
* Friend activity, once the social features are implemented.

### Listening room

`/rooms/:roomId`

Display:

* Room title.
* Member avatars and presence.
* Current track and artwork.
* Playback controls.
* Progress bar and seek control.
* Shared queue.
* Invite action.
* Connection status.
* Clear feedback for unsupported playback.

### Settings

`/settings`

Display:

* Profile information.
* Account settings.
* Sign-out action.
* Music-provider connection status, if implemented.

### Design requirements

* Mobile-friendly layout.
* Accessible keyboard navigation.
* Visible focus indicators.
* Proper loading and empty states.
* Recoverable error messages.
* No hardcoded fake online statuses in production.
* No controls that appear functional but have no implemented behavior.

---

## 9. Implementation Milestones

Implement one milestone at a time. Each milestone must be tested and reviewed before moving to the next.

### Milestone 0 — Repository bootstrap

Tasks:

* Create the repository.
* Initialize Turborepo with pnpm.
* Configure pnpm workspaces.
* Set up `apps/web` with React, Vite, and TypeScript.
* Add the shared package when needed.
* Configure ESLint, Prettier, and TypeScript.
* Add root scripts.
* Create `.env.example`.
* Add README instructions.

Acceptance criteria:

* Clean installation succeeds.
* The web application starts locally.
* The production build succeeds.
* Turborepo executes the build correctly.
* No secrets are committed.

### Milestone 1 — Application shell

Tasks:

* Configure routing.
* Create the dark application shell.
* Add responsive navigation.
* Implement loading, error, and empty-state components.
* Create placeholder Home, Room, and Settings pages.

Acceptance criteria:

* All routes render correctly.
* Unknown routes have a useful fallback.
* Layout works on mobile and desktop.
* Type checking and linting pass.

### Milestone 2 — Authentication

Tasks:

* Create the Supabase project.
* Configure environment variables.
* Implement registration and login.
* Implement logout and session restoration.
* Add protected routes.
* Create the profile migration and profile initialization mechanism.

Acceptance criteria:

* Users can register and log in.
* Sessions survive page refreshes.
* Protected routes reject unauthenticated users.
* Profile initialization is reliable.
* Secrets never enter the browser bundle.

### Milestone 3 — Rooms and invitations

Tasks:

* Create room and membership migrations.
* Implement room creation.
* Implement room listing and room details.
* Implement invitation generation, expiration, and redemption.
* Enforce the two-member limit atomically.
* Add RLS and database-level authorization tests.

Acceptance criteria:

* Authorized users can create and join rooms.
* Invalid and expired invitations are rejected.
* Unauthorized users cannot read private room data.
* Concurrent joins cannot exceed the room limit.
* Duplicate membership is prevented.

### Milestone 4 — Realtime presence

Tasks:

* Integrate Supabase Realtime Presence.
* Show members currently connected to a room.
* Handle channel subscriptions and cleanup.
* Handle connection loss and reconnection.

Acceptance criteria:

* Room members can see other connected participants.
* Presence updates when users connect or disconnect.
* Stale connections are handled correctly.
* Private room data is not exposed to unauthorized users.

### Milestone 5 — Shared playback

Tasks:

* Define a provider-independent playback interface.
* Implement a sample-audio adapter using audio that we are permitted to use.
* Implement authoritative playback state.
* Add revision-based conflict handling.
* Synchronize play, pause, and seek.
* Handle drift and reconnection.
* Add latency and failure simulations.

Acceptance criteria:

* Two authenticated users in the same room observe shared playback state.
* Play, pause, and seek converge correctly within the documented tolerance.
* Reconnecting clients recover the current state.
* Stale events do not overwrite newer state.
* Unsupported external playback is communicated honestly.

### Milestone 6 — Shared queue

Tasks:

* Implement track search against the supported source.
* Add tracks to the shared queue.
* Remove and reorder queue entries.
* Define behavior for the next track.
* Handle concurrent queue modifications.

Acceptance criteria:

* Queue changes appear to all room members.
* Queue order remains consistent.
* Invalid track identifiers are rejected.
* Concurrent updates do not silently corrupt queue state.

### Milestone 7 — Social features

Tasks:

* Add friend requests.
* Implement friendship transitions.
* Add notifications.
* Add basic listening history.
* Add recent sessions to the Home page.

Acceptance criteria:

* Friendship transitions follow valid state rules.
* Users cannot manipulate other users' relationships.
* Notifications are private to their recipients.
* History records are associated with the correct user.

### Milestone 8 — Security and reliability

Tasks:

* Audit RLS policies.
* Test cross-user access restrictions.
* Add validation to every mutation.
* Add sensible rate limits to sensitive operations.
* Improve transaction safety.
* Add structured error handling and operational logs.
* Review environment variables and production configuration.

Acceptance criteria:

* Unauthorized database operations are rejected.
* Invitation abuse is mitigated.
* Critical invariants are enforced outside the UI.
* Production errors do not expose secrets or sensitive database details.

### Milestone 9 — Testing and CI/CD

Tasks:

* Add unit tests.
* Add component tests.
* Add database and authorization tests.
* Add end-to-end user journeys.
* Configure GitHub Actions.
* Cache dependencies and build outputs where useful.
* Deploy the frontend and configure Supabase production settings.

Acceptance criteria:

* Pull requests run installation, lint, type checking, tests, and build.
* CI uses a frozen pnpm lockfile.
* Critical user journeys pass.
* Production environment variables are configured separately from development.
* Deployment instructions are documented.

### Milestone 10 — Final release

Tasks:

* Complete a manual acceptance test.
* Test two separate browser sessions.
* Test mobile layout.
* Test network interruptions.
* Verify account and room isolation.
* Update documentation.
* Record known limitations and future improvements.

Acceptance criteria:

* A user can register, create a room, invite another user, and join from a second session.
* Both users can see presence and synchronized sample playback state.
* The queue works.
* Reconnection restores state.
* No critical security or reliability issues remain open.
* The application can be deployed from the documented instructions.

---

## 10. Testing Strategy

Use multiple levels of testing.

### Unit tests

Test:

* Playback position calculations.
* State revision comparisons.
* Queue ordering.
* Invitation expiry rules.
* Input validation.
* Friendship transition rules.

### Component tests

Test:

* Authentication forms.
* Room member lists.
* Playback controls.
* Queue operations.
* Loading and error states.

### Database tests

Test:

* RLS policies.
* Ownership restrictions.
* Invalid membership attempts.
* Duplicate friendships.
* Invitation redemption.
* Room capacity under concurrent requests.
* Transaction and revision behavior.

### End-to-end tests

At minimum:

1. Register a user.
2. Create a room.
3. Generate an invitation.
4. Join with a second user.
5. Start sample playback.
6. Pause and seek from the other session.
7. Modify the shared queue.
8. Disconnect and reconnect a participant.
9. Attempt an unauthorized room access.
10. Confirm the unauthorized request fails.

Use isolated test users and a non-production Supabase environment for automated tests.

---

## 11. CI/CD Requirements

Create a GitHub Actions workflow that runs on pull requests and pushes to the main branch.

Recommended sequence:

1. Check out the repository.
2. Install the pinned Node.js version.
3. Install the pinned pnpm version.
4. Install dependencies using `pnpm install --frozen-lockfile`.
5. Run formatting checks.
6. Run ESLint.
7. Run TypeScript checks.
8. Run unit and component tests.
9. Run database tests when the required local services are available.
10. Build the application with Turborepo.
11. Run end-to-end tests in the appropriate CI environment.
12. Deploy only after the required checks succeed.

### Caching

* Cache pnpm's package store using the lockfile as a cache key.
* Use Turborepo build caching for compatible tasks.
* Add remote caching only if useful and properly configured.
* Never cache secrets or production data.
* Verify cache correctness before relying on cached builds for release decisions.

### Deployment

* Deploy the frontend to Cloudflare Pages or another compatible static host.
* Keep Supabase credentials and project settings environment-specific.
* Use preview deployments for pull requests when available.
* Run database migrations through a controlled deployment process.
* Verify production authentication redirect URLs and CORS configuration.
* Confirm the free-tier limits of the selected services before release.

---

## 12. Security Requirements

The coding agent must explicitly verify the following:

* No privileged API keys in frontend code.
* RLS enabled on exposed application tables.
* Ownership and membership checks on all sensitive operations.
* Strict validation of user input.
* Safe handling of invitation tokens.
* Appropriate database constraints and transaction boundaries.
* No unsafe HTML rendering.
* No sensitive data in application logs.
* Secure production configuration.
* Dependency vulnerability checks.
* Appropriate abuse controls for authentication, invitations, and room mutations.
* Clear account deletion and data-retention behavior before a public release.

Do not label the application production-ready solely because it builds or because all happy-path tests pass.

---

## 13. Observability and Operational Readiness

Add only the observability needed for the current stage, then expand it.

Track useful events such as:

* Room creation failures.
* Invitation redemption failures.
* Realtime connection errors.
* Playback synchronization errors.
* Failed state updates.
* Frontend runtime errors.

Use structured logs and error reporting that avoid storing unnecessary personal information.

Document:

* How to run the project locally.
* How to apply database migrations.
* How to deploy.
* How to roll back a bad frontend release.
* How to investigate a failed migration.
* How to verify room access and playback synchronization.

Do not build a complicated monitoring platform before the MVP exists.

---

## 14. Definition of Done

A feature is complete only when:

* Its acceptance criteria pass.
* Its implementation is typed and validated.
* Relevant tests exist and pass.
* Authorization is enforced correctly.
* Loading, empty, error, and success states are handled.
* The UI is usable on desktop and mobile where applicable.
* Linting and type checking pass.
* Documentation is updated when needed.
* The feature has been reviewed for security and maintainability.

A task is not done merely because the coding agent generated code or the page looks correct.

---

## 15. Instructions for the Coding Agent

Act as a senior full-stack engineer and technical lead.

Follow these rules:

1. **Inspect before modifying.** Check the repository, existing files, tool versions, and generated starter structure.
2. **Do not assume.** Verify installed packages, script names, file paths, and service capabilities before relying on them.
3. **Implement incrementally.** Work on one milestone or small, related group of tasks at a time.
4. **Explain important decisions.** Briefly explain architecture choices and relevant trade-offs.
5. **Prefer simple architecture.** Do not introduce microservices, a custom WebSocket server, or unnecessary abstractions without a concrete requirement.
6. **Respect platform constraints.** Never implement unsupported Spotify audio synchronization or unauthorized audio streaming.
7. **Write secure code.** Treat browser input as untrusted and enforce authorization at the appropriate server or database boundary.
8. **Add tests with features.** Do not defer all testing until the end.
9. **Verify commands.** Run relevant lint, type-check, test, and build commands after each meaningful change.
10. **Report actual results.** Distinguish commands that succeeded, failed, or were not run. Never claim a test passed without executing it.
11. **Protect existing work.** Avoid destructive commands and never overwrite user changes without permission.
12. **Keep changes reviewable.** Show which files changed and why.
13. **Stop at checkpoints.** Present the implementation summary, test results, remaining issues, and the next recommended task before starting a substantially different milestone.
14. **Avoid unnecessary dependencies.** Justify each major addition.
15. **Document limitations.** Explicitly record anything that is simulated, provider-dependent, incomplete, or unverified.

### Required report after every milestone

Provide:

* Milestone and completed tasks.
* Files created or modified.
* Architecture or security decisions.
* Commands executed and their actual results.
* Tests added and test outcomes.
* Known issues or limitations.
* Recommended next task.

Do not attempt to implement the entire product in one massive code-generation step.

---

## 16. Immediate First Task

Start with **Milestone 0 only**.

The coding agent must:

1. Inspect the current working directory and available Node.js, pnpm, and Git versions.
2. Initialize TogetherTune with Turborepo and pnpm if it has not already been initialized.
3. Inspect the generated starter before deleting or replacing any files.
4. Configure `apps/web` with React, Vite, and TypeScript.
5. Configure pnpm workspaces and the minimum required Turborepo scripts.
6. Add linting, formatting, type checking, and a production build.
7. Verify a clean installation and successful build.
8. Report the final directory structure and actual command results.

Do not implement authentication, database tables, realtime playback, or other product features during this initial task.

**First milestone success condition:** TogetherTune has a clean, reproducible pnpm/Turborepo monorepo with a working React + Vite + TypeScript frontend and verified build commands.

Once that is complete, proceed to Milestone 1.
