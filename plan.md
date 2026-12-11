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

---

## 17. Post-Milestone-10 Roadmap: Free Music, Shared Playlists, Queue, and Chat

Milestones 0–10 are considered implemented and tested by the project owner. The
following milestones are planned next. These product decisions are the current
direction; do not silently revert to a Spotify-first product.

### Product direction and agreed decisions

TogetherTune's primary purpose is to let two people in different locations listen
to music together without either person needing to pay for a music subscription.

- **Shared listening is the core experience.** Do not optimize for private,
  individual listening; users already have personal music apps.
- **Shared playlists only.** Both room members collaborate on the same playlists.
  Do not add personal/private playlists as a product feature.
- A **playlist** is the room's shared collection of songs saved for future listening.
- The **queue** is the ordered list for the current listening session.
- Both members can add, remove, and reorder songs in shared playlists and the queue.
- Queue actions:
  - **Add to queue:** append the song to the end.
  - **Play next:** put it immediately after the currently playing song.
  - **Play now:** request an immediate room-wide switch to that song.
  - **Drag and drop:** change the shared queue order for both listeners.
- Chat is for conversation while listening. Song selection should primarily happen
  through the shared playlist and queue, not by treating chat as the music catalog.
- Chat can include lightweight song feedback (like, dislike, replay) and automatic
  room activity updates (song added, playback changed, queue reordered).
- Keep the application free to use. Do not make paid services or subscriptions a
  requirement for the core experience.

### Milestone 11 — Free music provider research and validation

**Goal:** Identify a legitimate music source that can support the intended free,
full-track, two-listener experience before committing to an integration.

Tasks:

1. Create a provider comparison document covering candidate sources.
2. For each candidate, verify official API/player availability, developer terms,
   content licenses, embedding rules, attribution requirements, geographic
   restrictions, account requirements, rate limits, and free-tier limits.
3. Determine whether both users can legally play full tracks independently without
   either user needing a paid subscription.
4. Record ad behavior, autoplay/user-gesture requirements, background playback
   restrictions, and whether interruptions make synchronization unreliable.
5. Confirm whether the provider permits the intended synchronized/social listening
   use case. Do not infer permission from the existence of an embed player.
6. Build a small proof of concept only for candidates whose official terms permit
   the intended use.
7. Record a go/no-go decision, limitations, source links, and date checked.

Acceptance criteria:

- At least one candidate is evaluated against every requirement, or the document
  explicitly concludes that no candidate currently meets the goal.
- No unofficial/private API, audio extraction, stream proxying, DRM bypass, ad
  blocking, or unauthorized rebroadcasting is proposed.
- No provider is selected merely because search or embedding is free.
- The plan states honestly whether free full-track playback is feasible.

**Outcome (2026-12-08):** Conditional **go** for Audius as the primary provider,
with Jamendo as a non-commercial fallback. Audius documents a free API plan, and
its Open Music License grants music-player applications streaming/public-performance
rights. A read-only POC confirmed search, stream resolution, CORS, and HTTP range
streaming without credentials. Jamendo is viable only for a non-commercial app and
requires per-track Creative Commons compliance, attribution, backlinks, and no
offline caching. Spotify, YouTube/YouTube Music, Deezer, Apple Music, SoundCloud,
Bandcamp, Free Music Archive, and Internet Archive are not suitable as the free
full-track foundation. Neither Audius nor Jamendo explicitly names synchronized
listening, so legal review is required before production; the app will use two
independent official streams rather than one shared stream or rebroadcast. Persistent
provider metadata caching also needs review because Audius limits caching to the
session and Jamendo prohibits offline caching. See
`docs/music-provider-comparison.md` and `scripts/provider-poc/audius.mjs`.

### Milestone 12 — Collaborative shared playlists

**Goal:** Give both room members one shared place to collect and manage songs.

Tasks:

1. Implement persistent room-owned playlists and playlist tracks. Playlists are
   shared resources, not personal/private user libraries.
2. Support creating, renaming, and deleting a shared playlist.
3. Allow either room member to add and remove tracks.
4. Allow both members to reorder playlist tracks.
5. Store provider-neutral metadata snapshots and stable provider/catalog identifiers;
   validate them through the registered provider. Apply the M11 caching finding:
   persist only what the selected provider allows, prefer stable IDs, and re-resolve
   provider metadata when the terms require session-only caching.
6. Record who added each track and when.
7. Enforce room membership and playlist permissions with constraints and RLS.
8. Publish playlist changes through the room's authorized Realtime channel.
9. Handle simultaneous edits with database-controlled ordering or revision checks.
10. Add loading, empty, error, and optimistic-update rollback states.

Suggested data model:

- `playlists`: `id`, `room_id`, `name`, `created_by`, `created_at`, `updated_at`.
- `playlist_tracks`: `id`, `playlist_id`, `position`, `provider`, `catalog_key`,
  metadata snapshot, `added_by`, `created_at`.

Acceptance criteria:

- Both members see the same shared playlists and track order.
- Either member can add, remove, and reorder tracks.
- Non-members cannot read or modify room playlists.
- Concurrent changes do not silently duplicate, lose, or corrupt entries.
- No personal/private playlist feature is introduced.

**Outcome (2026-12-08):** Complete. Added the `playlists`, `playlist_tracks`, and
`room_playlist_state` tables plus playlist RPCs in migration
`20261208000000_create_playlists.sql`. Shared playlists are room-owned, capped at 20
per room and 100 tracks per playlist, and use case-insensitive unique names. RPCs
run under a per-room advisory lock with a room revision; stale revisions return a
conflict instead of silently overwriting newer edits. RLS gives members read access
only, direct writes are blocked, and playlist changes publish through the
authorized `playlists:<room-id>` Realtime topic. The room UI supports create,
rename, two-step delete, add, remove, and reorder with optimistic updates that
refresh and roll back on failure. Track adds persist provider-neutral metadata
snapshots after registry validation; only the sample provider is registered, so the
provider caching terms from Milestone 11 still need review before real-provider
integration. Database tests cover playlist RPC behavior, caps, RLS visibility,
direct-write denial, concurrent mutations, and topic authorization. Playwright
covers a two-session create/add/reorder/rename/remove/delete journey including
Realtime propagation and the mobile layout. Verification: `pnpm typecheck`,
`pnpm lint`, `pnpm test` (40 shared + 132 web tests), `pnpm build`,
`pnpm format:check`, `bash scripts/db-tests/run.sh`, and `pnpm e2e` (4 Playwright
tests) all passed. The migration was applied to the local Supabase database only;
hosted application still requires explicit confirmation.

### Milestone 13 — Collaborative queue and playback choices

**Goal:** Make queue management natural for two people sharing one listening session.

**Scope guardrails:** This milestone changes the current-session queue only. Do not
integrate a real music provider, apply hosted migrations, merge playlists with the
queue, add personal playlists, add the chat/activity feed from Milestone 14, add an
offline mutation queue, or try to fix local Realtime cold starts. Play now uses the
existing authoritative playback RPC and playback revision; queue mutations keep
their separate queue revision. Play next inserts after the first queue entry that
matches the authoritative playing track, and at the front when nothing is playing
or the playing track is not in the queue. Keep the existing up/down controls as the
keyboard-accessible reorder alternative when adding pointer drag-and-drop.

Tasks:

1. Keep the current-session queue separate from saved shared playlists.
2. Implement **Add to queue** to append a track.
3. Implement **Play next** to insert a track immediately after the current track.
4. Implement **Play now** as an authorized room-wide command that switches both
   listeners to the selected track.
5. Add drag-and-drop queue reordering with an accessible keyboard alternative.
6. Allow either member to remove queued tracks.
7. Define behavior when the current track ends, is removed, or is unavailable.
8. Keep queue order authoritative in the database and synchronize it through
   Supabase Realtime.
9. Use transactional updates/revisions for simultaneous adds, removals, reorders,
   and Play now commands.
10. Show who added each item and provide feedback when the other member changes
    the queue.

Acceptance criteria:

- Both listeners see the same queue and order.
- Add to queue, Play next, Play now, remove, and reorder behave as documented.
- Play now changes authoritative room playback state, not only the requesting
  user's local player.
- Concurrent operations cannot silently corrupt queue order.
- Reconnecting clients recover the latest queue and playback state.
- Drag-and-drop has a keyboard-accessible alternative.

**Outcome (2026-12-08):** Complete. Added migration
`20261208010000_queue_play_next.sql` with `enqueue_track_next`, which inserts after
the first queue entry matching the authoritative playback track and falls back to
the front when nothing is playing or the playing track is not queued. The queue
snapshot now includes added-by names and the last editor, and the UI shows both.
Queue rows support Play now through the existing authoritative playback RPC, native
drag-and-drop reordering, the existing up/down buttons as the keyboard alternative,
and removal. Queue mutations keep the queue revision and per-room advisory lock;
Play now keeps the separate playback revision. Shared `moveQueueEntryTo` is covered
by unit tests, QueuePanel covers author feedback, play next/now, button reorder, and
drag-and-drop, database tests cover play-next fallback/insertion/stale/invalid/cap
behavior, and Playwright covers append, play next, reorder, Play now, removal,
author/editor feedback, reconnect, and mobile layout. Verification:
`pnpm typecheck`, `pnpm lint`, `pnpm test` (43 shared + 136 web tests), `pnpm build`,
`pnpm format:check`, `bash scripts/db-tests/run.sh`, and `pnpm e2e` (4 Playwright
tests) all passed. The first E2E run hit the documented local Realtime cold start at
the presence assertion; an immediate rerun passed. The migration was applied to the
local Supabase database and recorded in `supabase_migrations.schema_migrations`;
hosted application still requires explicit confirmation.

### Milestone 14 — Room chat, song feedback, and activity updates

**Goal:** Let both people talk and react while listening without turning chat into
a separate music-selection system.

Tasks:

1. Implement room-scoped text messages with pagination.
2. Enforce room membership, message length limits, input validation, and sensible
   rate limits through database policies and trusted mutation paths.
3. Show sender identity and message timestamps.
4. Add lightweight song feedback/reactions such as like, dislike, and replay.
5. Allow reactions to the currently playing song or a song in the shared playlist
   or queue without requiring users to send the song as a chat message.
6. Add automatic activity items for meaningful events: a member added a song,
   changed queue order, selected Play next/Play now, or started/paused playback.
7. Visually distinguish system activity from messages written by a person.
8. Add Realtime delivery, pagination, loading/error states, and reconnect recovery.
9. Define message retention and moderation/abuse handling for a private room.

Suggested data model:

- `room_messages`: `id`, `room_id`, `user_id`, `body`, `created_at`.
- `song_feedback` or `room_song_reactions`: `id`, `room_id`, `track_id`,
  `user_id`, `reaction`, `created_at`, `updated_at`.
- Reuse the existing room event/activity model where appropriate; avoid duplicating
  the same event across multiple tables without a reason.

Acceptance criteria:

- Both members can exchange messages in real time.
- Users cannot read or write messages in rooms they do not belong to.
- Song feedback belongs to the correct room, track, and user.
- Activity updates are clearly distinguished from chat messages.
- Reconnect and pagination do not lose or duplicate visible messages.
- Chat is not required to add songs to playlists or the queue.

**Outcome (2026-12-08):** Complete. Added migration
`20261208020000_room_chat_social.sql` with a unified `room_feed_items` stream for
messages and system activity, plus `room_song_reactions` with per-room, per-track,
per-user like/dislike/replay feedback. Messages are trimmed, capped at 500
characters, paginated newest-first (30 default, 50 max), rate-limited to 20 per
minute, and pruned to the newest 200 items per room. Reactions are rate-limited to
60 per minute; like and dislike are mutually exclusive while replay is independent.
The migration adds `list_room_feed`, `send_room_message`,
`list_room_reactable_tracks`, `list_room_song_reactions`, and
`toggle_room_song_reaction` RPCs, with member-only RLS, no direct client writes, and
a new authorized `chat:<room-id>` Realtime topic. Playback triggers record precise
start/pause/resume/stop activity; queue triggers record generic `queue_updated`
activity because the existing queue RPCs do not expose operation metadata. The room
UI adds a single `RoomSocialPanel` for reactions, chat composition, paginated
history, activity styling, load/error/live states, and reconnect recovery. Unit
tests cover parsers, feed merging, activity descriptions, and panel interactions;
database tests cover message validation/pagination/retention/rate limits, reaction
toggle/mutual-exclusion/viewer flags, activity triggers, RLS visibility,
direct-write denial, and topic authorization; Playwright covers two-session chat,
reaction propagation, activity visibility, reload persistence, and mobile layout.
Verification: `pnpm typecheck`, `pnpm lint`, `pnpm test` (44 shared + 147 web
tests), `pnpm build`, `pnpm format:check`, `bash scripts/db-tests/run.sh`, and
`pnpm e2e` (4 Playwright tests) all passed. One earlier E2E run hit the documented
local Realtime cold start at the presence assertion; the final run passed. The
migration was applied to the local Supabase database and recorded in
`supabase_migrations.schema_migrations`; hosted application still requires explicit
confirmation.

### Milestone 15 — Implement the selected free music provider

**Goal:** Add full-track playback only if Milestone 11 identifies a provider whose
official terms and technical capabilities support the intended use.

Tasks:

1. Document verified provider constraints and the permitted playback flow before
   implementation.
2. Implement the provider as a `MusicProvider` and `PlaybackAdapter` behind the
   existing provider-neutral interfaces.
3. Keep provider-specific API calls and credentials out of the browser where
   required; never expose privileged secrets in `VITE_*` variables.
4. Implement catalog search/resolve and the provider's official playback method.
5. Handle unavailable tracks, geographic restrictions, account requirements,
   autoplay restrictions, rate limits, and provider errors.
6. Preserve the sample-audio adapter for deterministic development and tests.
7. Do not make an integration requiring paid subscriptions the foundation of the
   free two-person experience. Optional integrations must be labeled honestly.

Acceptance criteria:

- The provider's official terms support the implemented use case.
- Both members can access the same supported full track without a required paid
  subscription if it is presented as the free solution.
- No audio is extracted, proxied, rebroadcast, or distributed outside the
  provider-authorized player.
- Provider failures are visible and recoverable.
- Sample-audio tests continue to pass independently of the external provider.

If no provider meets the goal, stop this milestone and document the limitation
rather than implementing a non-compliant workaround or claiming the requirement
has been met.

**Outcome (2026-12-09, M15.2 partial):** Implemented the Audius technical path
behind the existing provider interfaces without claiming production clearance.
Added migration `20261209000000_audius_reference_tracks.sql` for Option A
IDs-only persistence: `tracks` and `playlist_tracks` now allow reference-only
Audius rows with all display metadata `NULL`, sample rows still require metadata,
and provider checks reject unknown providers or mixed metadata shapes. Internal
`ensure_track_reference` helpers create Audius reference rows on demand and are
revoked from client roles. Queue, playback, playlist, feed, reactable-track, and
listening-history paths were updated to accept reference-only Audius IDs and to
left-join nullable metadata. The client registers an Audius `MusicProvider` with
search, in-memory session metadata/stream caches, a just-in-time `HTMLAudioElement`
adapter, lazy stream resolution, non-seekable handling, and an Audius search picker
in the queue and playlist panels. Sample Audio remains the default and fallback.
Verification: `pnpm typecheck`, `pnpm lint`, `pnpm test` (44 shared + 158 web
tests), `pnpm build`, `pnpm format:check`, and `bash scripts/db-tests/run.sh`
passed. The migration was applied to the local Supabase database and recorded in
`supabase_migrations.schema_migrations`; no hosted database change was made.
`pnpm e2e` passed on rerun after the documented local Realtime presence cold-start
flake.

**Outcome (2026-12-10, M15.3 partial):** Added typed Audius API errors and
actionable playback messages for unavailable, gated/region-restricted,
rate-limited, network, server, autoplay-blocked, and invalid tracks. Signed stream
URLs now carry their expiry into the adapter; stale/near-expiry URLs are refreshed
before use. Media load/play failures retry the stream once per track load, while
autoplay rejection does not trigger a pointless refresh. Obsolete metadata/stream
requests are aborted on track change or adapter destroy, stale responses cannot
overwrite a newer track, and pausing during a refresh preserves the paused intent.
Non-seekable streams continue to ignore seek requests. Verification:
`pnpm typecheck`, `pnpm lint`, `pnpm test` (44 shared + 178 web tests), `pnpm build`,
and `pnpm format:check` passed. `pnpm e2e` passed 4/4 on rerun after the documented
local Realtime presence cold-start flake. Remaining M15 work: two-browser Audius
playback validation, attribution polish, and legal/product review before any
production synchronized-listening claim.

**Plan (2026-12-10, M15.4 completed):** Validate the committed M15.2-M15.3
foundation with real browsers and finish user-facing attribution. Do not add more
retry architecture unless real testing exposes a concrete defect.

Workstream A — real two-browser Audius playback:

- Use two independent authenticated browser sessions, both room members, with a
  known playable Audius search result.
- Verify both members independently load the same track, play, pause, seek, change
  tracks, reach the end, refresh, and re-enter the room.
- Record observed drift, autoplay behavior, buffering/end-of-track behavior, and
  any provider-node differences. Manual evidence is acceptable where headless
  audio is not meaningful; add automation only for deterministic assertions.
- Acceptance: both clients converge on the same track and playback intent; stale
  events do not overwrite newer state; reconnect restores track, queue, and
  position; provider limitations are documented.

Workstream B — client-TTL stream refresh:

- Capture a real signed stream resolution without logging or persisting the full
  URL, wait past the client's 5-minute TTL, then trigger playback.
- Verify the adapter fetches a fresh signed URL before reusing the stream, starts
  from the intended position, and still preserves pause intent.
- If refresh cannot recover, verify the user sees an actionable error rather than a
  silent failure or retry loop.
- Finding (2026-12-10): Audius content nodes accept `cidstream` signatures for up to
  48 hours (`go-openaudio` `serve_blob.go`), so a 5-minute server-side expiry cannot
  be reproduced. The client's 5-minute TTL is a conservative refresh policy.
- Acceptance: playback after the client TTL uses a new signed URL; the stale URL is
  not reused once the client TTL passes; the retry-once boundary remains covered by
  unit tests.

Workstream C — attribution and source-link polish:

- Show Audius title, creator, and a clear “via Audius”/source link in playback,
  queue, playlists, room social/reactable labels, and recent listening where the
  metadata is available.
- Use the resolved `sourceUrl` with safe external-link attributes and accessible
  labels; omit the link when metadata is unavailable or the provider is Sample.
- Keep nullable-metadata fallbacks readable and avoid exposing signed stream URLs.
- Acceptance: attribution is visible and keyboard accessible in all track surfaces;
  Sample Audio presentation is unchanged; no persisted provider metadata is added.

Guardrails: keep the Sample provider unchanged; no audio proxying, downloading, or
persistent stream URLs; no hosted Supabase changes or production deployment; test
both partners with independent browser sessions; document limitations found; keep
Audius marked conditional until legal/product review.

Out of scope: new retry/refresh mechanisms beyond fixing defects proven by M15.4
testing, durable Audius metadata, and any claim that technical validation equals
legal clearance. M15.4 passing does not make Audius production-ready for
synchronized listening.

**Outcome (2026-12-10, M15.4):** Live two-browser headless validation passed:
both independent sessions loaded the same Audius track, play/pause and seek
propagated, and reload restored track and playing state. The expiry workstream
found that Audius content nodes accept `cidstream` signatures for up to 48 hours
(`go-openaudio` `serve_blob.go`), so the client keeps a conservative 5-minute TTL;
the gated live test now waits past that TTL and verifies a new signed URL is
fetched and used. Added reusable `TrackSourceLink` attribution with safe
external-link attributes across playback, shared queue, playlists, room reactions,
Audius search, and recent listening; Sample presentation is unchanged.
Verification: typecheck, lint, 44 shared + 181 web tests, build, format, default
Playwright 4/4, live two-browser 1/1, and live client-TTL refresh 1/1 passed (the
refresh test took 5.2 minutes). No hosted Supabase changes or production
deployment were made; Audius remains conditional pending legal/product review.

### Milestone 16 — Real-provider synchronization and two-user reliability

**Goal:** Make the existing two-person listening experience reliable under real
network conditions, without adding new product features.

**Status (2026-12-10, completed):** M15.4 already validated provider-neutral
two-browser playback with Audius. M16 therefore focused only on the reliability
gaps below; completed Audius search, attribution, and stream refresh work was not
repeated as new scope.

Already covered by M15.2-M15.4:

- Authoritative revisioned room playback and the provider-neutral adapter boundary.
- Real Audius search, metadata resolution, signed stream playback, bounded stream
  refresh, autoplay/error mapping, and safe attribution.
- Two-browser live Audius play, pause, seek, track convergence, and reload restore.
- Sample-audio two-user queue, playlist, chat, reaction, presence, and isolation
  journeys.

M16 delta:

1. Reconcile pause and reconnect positions correctly. Pausing must freeze the
   current authoritative playhead so a reload does not jump back to the last
   play/seek anchor.
2. Avoid reloading or re-resolving an unchanged track when only playback intent
   changes. Play, pause, and seek should reuse the loaded adapter state.
3. Sample local drift once per second while playing. Compare the adapter position
   with the clock-skew-corrected authoritative estimate, expose a visible sync
   state, and correct locally only beyond the hard threshold.
4. Resync on `online` and when a hidden tab becomes visible again, in addition to
   Realtime resubscribe and manual retry.
5. Add deterministic artificial-latency coverage to the two-user Playwright
   journey and assert convergence after the delay.
6. Keep the control policy explicit: either member may control playback; the
   server revision and last-write-wins policy resolve conflicts. No host/DJ mode
   is introduced because the selected providers do not require it.
7. Show a concise experimental-provider disclosure when a non-Sample track is
   active. Audius has no ad model in this path; buffering, autoplay rejection,
   provider errors, and non-seekable streams remain documented limitations.
8. Document the measured tolerance, test conditions, and remaining provider
   verification gaps. Do not claim sample-accurate playback.

Acceptance criteria:

- Both clients converge on the same track and playback intent after play, pause,
  seek, track change, and end-of-track/queue advance.
- A pause followed by reload restores the frozen position within 2 seconds.
- Reload, tab visibility return, and network reconnection restore the latest
  track, queue, and playback position without requiring a manual retry.
- Drift is sampled while playing; normal sample playback stays within a 1-second
  healthy target, and local correction occurs only when drift exceeds 2 seconds.
- A 400 ms artificial delay on a controller’s playback RPC still converges within
  the documented 2-second tolerance and does not regress the room revision.
- Stale events and simultaneous controls never overwrite a newer revision; the
  losing client resyncs rather than corrupting state.
- Unchanged tracks are not torn down or re-resolved for play/pause/seek updates.
- The active non-Sample provider disclosure and the 2-second tolerance are visible
  in the room, and the limitations are recorded in docs.
- Unit tests cover drift math, pause positioning, and revision races; the default
  two-browser E2E covers latency and reconnect position; gated live Audius tests
  remain the provider path.

**Outcome (2026-12-10, M16 completed):** Pausing now snapshots the estimated
playhead through the existing seek RPC, so paused reloads restore the frozen
position instead of the last play/seek anchor. Reconciliation reuses an unchanged
provider track instead of reloading or re-resolving it for play/pause/seek, seeks
to the clock-skew-corrected position on reconnect, and resyncs on `online` and
hidden-to-visible transitions. Clients sample local drift every second, show
“In sync”/“Resyncing,” and locally correct only beyond 2 seconds while the healthy
target is 1 second. Non-Sample tracks show an experimental-provider notice.
The default two-browser journey now injects 400 ms latency into one controller’s
playback RPC and verifies finite drift within 1 second, remote pause within 2
seconds, paused-position restore after reload within 2 seconds, and end-of-track
queue auto-advance on both clients. Verification: typecheck, lint, 44 shared + 186
web tests, build, format, default Playwright 4/4, live two-browser Audius 1/1, and
live client-TTL refresh 1/1 passed. No database migrations, hosted Supabase changes,
or production deployment were made. Known gaps: physical-device audibility, live
Audius end-of-track behavior, and drift beyond the target while Audius buffers or
returns a non-seekable stream remain documented limitations.

### Milestone 17 — Product polish and release validation

**Goal:** Finish the shared listening experience and verify it end to end.

**Status (2026-12-11, in progress — automated scope done, owner post-deploy
checks pending):** Automated diagnostics and accessibility polish are
implemented. The browser emits privacy-bounded operational events for
playback/provider, queue, playlist, chat, room-channel, and provider failures,
with recovery documented in `docs/operations.md` and the architecture summarized
in `docs/architecture.md`. Keyboard queue reordering, slider value text, polite
track announcements, and a focusable skip-link target are covered by the
two-session E2E. Room membership/header sync now refetches on Realtime subscribe
(including reconnect) and logs channel errors, fixing an intermittent stale
member list. A production deployment runbook is ready in `docs/deployment.md`.
The hosted two-device manual acceptance and production provider/legal review
remain open gates; the owner will perform the two-user checks after deployment.

Tasks:

1. Review the room experience on desktop and mobile.
2. Verify shared playlists, queue, chat, song feedback, and activity updates with
   two separate authenticated users.
3. Review keyboard accessibility, drag-and-drop alternatives, focus states, and
   screen-reader labels.
4. Review RLS, mutation validation, rate limits, and room isolation for all new
   tables and operations.
5. Add operational logs for provider failures, queue conflicts, chat delivery,
   and playback synchronization without logging secrets or unnecessary personal
   information.
6. Update architecture, database, security, provider, and deployment docs.
7. Record free-tier limits, provider dependencies, known issues, and recovery
   procedures.
8. Run the full test suite and a manual two-user acceptance test.

Acceptance criteria:

- Both members can manage the same shared playlists.
- Both members can manage one synchronized queue using Add to queue, Play next,
  Play now, and drag-and-drop reorder.
- Both members can chat and give song feedback.
- Both members see relevant room activity updates.
- Playback uses only a verified, permitted provider or the existing sample-audio
  path.
- Security, mobile usability, reconnect behavior, and limitations are reviewed.
- The project does not claim free full-track playback unless provider and two-user
  tests demonstrate it.

**Progress verification (2026-12-11):** Re-ran the full local suite on
`5237cb2` + the room-channel reliability fix: `pnpm typecheck`, `pnpm lint`,
`pnpm format:check`, `pnpm build`, `pnpm test` (44 shared + 191 web),
`bash scripts/db-tests/run.sh` (all RLS/RPC/security assertions), and
`pnpm e2e` (4 passed, 2 gated Audius skipped). The two-user journey also passed
4 consecutive runs, including 3 repeats after the fix. Security review confirmed
all `SECURITY DEFINER` functions set `search_path`, no views are exposed, and no
`anon`/`public` grants exist. Remaining gates are owner actions after release:
hosted Realtime dashboard settings (explicit approval), two-device audible audio,
and a separate Audius legal/product decision. No new milestones are planned; the
project is in completion mode.

### Existing provider research notes

Earlier Spotify and YouTube investigation remains useful background, but neither
provider should be assumed to satisfy the core free full-track requirement.

- Spotify Web Playback SDK requires Premium for full playback. Spotify search and
  preview metadata may be useful as optional catalog functionality, but short
  previews do not satisfy the full-song goal.
- YouTube's official IFrame Player is video-based and can include ads and playback
  interruptions. A free embed does not establish that synchronized social
  listening is permitted or reliable. Verify current official policies before
  implementation.
- Do not use unofficial/private endpoints, audio extraction, stream proxying, DRM
  bypasses, or ad blocking.
- Re-check current provider documentation and terms during Milestone 11; provider
  capabilities and policies can change.
- The completed comparison, source links, dated terms review, POC result, and
  conditional decision are in `docs/music-provider-comparison.md`.

### Required report after each new milestone

Use the required milestone report format from Section 15. Do not begin the next
milestone until the current milestone's acceptance criteria, tests, known issues,
and review have been reported.
