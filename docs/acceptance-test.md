# Manual acceptance test

Status: **Automated coverage executed locally; hosted run pending.** The
Playwright suite (`pnpm e2e`) now drives the real UI against a local Supabase
stack with isolated browser sessions, covering registration, rooms, invites,
live membership/presence, playback and queue sync, room chat and reactions,
activity updates, reconnection, mobile layout, non-member isolation, the invite
cap, and social requests. The manual checklist below is still the release gate for
a **hosted** project and for audible audio between two devices. Run it before
tagging a release and record the result in the final column.

## Automated coverage (local)

Run `pnpm dlx supabase@latest start`, `pnpm dlx supabase@latest db reset`, then
`pnpm e2e`. The suite passes four specs:

- registration, settings, sign-out, sign-in, and the skip-link focus target;
- two-user room journey: create, invite, join, membership/presence, playback
  play/pause/track switch with 400 ms artificial RPC latency, 1-second drift
  sampling, paused-position restore after reload, keyboard queue reordering, queue
  add/reorder/remove, end-of-track auto-advance, playlist management, chat and
  like/replay reactions, activity items, additional reload restoration, 375px
  no-overflow check, and a third user denied by URL;
- five-invite cap and the sixth-request error;
- friend request, notification, and acceptance across two sessions.

The gated `pnpm e2e:audius` and `pnpm e2e:audius:expiry` specs additionally cover
two-browser Audius playback and client-TTL stream refresh.

This verifies Realtime policy enforcement, RLS, and sync logic. It cannot confirm
that audio is audible on two separate physical output devices, so keep the manual
audio steps below.

## Prerequisites

1. Apply every migration to the target project
   (`pnpm dlx supabase@latest db push --remote`) — the hosted
   project still needs the social, pgcrypto, security-hardening, Realtime,
   playlist, queue, and room-chat migrations.
2. Complete the hosted Realtime settings described in `supabase/README.md`:
   - Realtime → Settings → **"Allow public access to channels" = Disabled**.
   - **RLS enabled on `realtime.messages`** (dashboard-only; the schema is
     locked against DDL).
3. Configure production `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`
   in the hosting provider. Do **not** configure a service-role key.
4. Use two isolated browser sessions (two profiles, or one normal + one private
   window) signed in as two different accounts.

## Journeys

### 1. Registration and account isolation

| #   | Steps                                           | Expected                                               | Result  |
| --- | ----------------------------------------------- | ------------------------------------------------------ | ------- |
| 1.1 | Register a first user and confirm the session.  | Land on the home page, no raw database error.          | Pending |
| 1.2 | Register a second user in the other session.    | Independent session; neither sees the other's rooms.   | Pending |
| 1.3 | As user 2, open `/people` and `/notifications`. | Only user 2's relationships/notifications are visible. | Pending |
| 1.4 | Reload both sessions.                           | Sessions persist; data is unchanged.                   | Pending |

### 2. Room, invite, and join

| #   | Steps                                                       | Expected                                                             | Result  |
| --- | ----------------------------------------------------------- | -------------------------------------------------------------------- | ------- |
| 2.1 | User 1 creates a room.                                      | Navigates into the room; user 1 is the owner.                        | Pending |
| 2.2 | User 1 generates an invite code.                            | Code is shown once and copyable.                                     | Pending |
| 2.3 | User 1 clicks "Generate invite code" six times.             | The sixth request shows the outstanding-invite cap error.            | Pending |
| 2.4 | User 2 joins with the code.                                 | User 2 enters the same room; both see each other in the member list. | Pending |
| 2.5 | User 3 (a third session) opens the invite code again.       | "Invite already used" (one-time code).                               | Pending |
| 2.6 | Attempt to open user 1's room URL directly as a non-member. | Room is not accessible; no row data leaks.                           | Pending |

### 3. Presence and playback sync

| #   | Steps                                                     | Expected                                                 | Result  |
| --- | --------------------------------------------------------- | -------------------------------------------------------- | ------- |
| 3.1 | With both users in the room, check presence.              | Both appear online; count updates on join/leave.         | Pending |
| 3.2 | User 1 starts sample playback.                            | User 2's player follows the same track and position.     | Pending |
| 3.3 | User 2 pauses, then seeks.                                | User 1 reflects pause/seek within a moment.              | Pending |
| 3.4 | User 1 starts a different track mid-playback.             | User 2 switches track and restarts at the new position.  | Pending |
| 3.5 | Simulate a stale write (two conflicting actions quickly). | One wins; the other resyncs instead of corrupting state. | Pending |

### 4. Queue

| #   | Steps                                       | Expected                                                      | Result  |
| --- | ------------------------------------------- | ------------------------------------------------------------- | ------- |
| 4.1 | User 1 enqueues a few tracks.               | User 2 sees the queue update in order.                        | Pending |
| 4.2 | User 2 reorders entries.                    | Both sessions show the new order with dense positions.        | Pending |
| 4.3 | User 2 removes a middle entry.              | Remaining positions renumber with no gaps.                    | Pending |
| 4.4 | Let a track finish naturally.               | Playback advances to the next queue entry (or pauses at end). | Pending |
| 4.5 | Both users act on the queue simultaneously. | Revision conflict is surfaced, then state resyncs cleanly.    | Pending |

### 5. Chat, reactions, and activity

| #   | Steps                                                        | Expected                                                              | Result  |
| --- | ------------------------------------------------------------ | --------------------------------------------------------------------- | ------- |
| 5.1 | Each user sends several chat messages.                       | Both see sender names, timestamps, and messages in real time.         | Pending |
| 5.2 | User 1 reacts like to a queued track; user 2 reacts dislike. | Counts update live; like and dislike are mutually exclusive per user. | Pending |
| 5.3 | User 2 adds replay on the same track.                        | Replay is independent of like/dislike and persists after reload.      | Pending |
| 5.4 | Change playback and queue order.                             | System activity appears separately from human chat messages.          | Pending |
| 5.5 | Send more than one page of messages, then load older.        | Older messages append without duplicates or gaps.                     | Pending |
| 5.6 | Reload a participant and open the room as a non-member.      | Chat/reactions restore; non-member access is denied.                  | Pending |

### 6. Reconnection

| #   | Steps                                              | Expected                                                                | Result  |
| --- | -------------------------------------------------- | ----------------------------------------------------------------------- | ------- |
| 6.1 | Toggle user 2's network offline, then back online. | Presence re-registers and playback/queue resync to the latest revision. | Pending |
| 6.2 | Put user 2's tab to sleep and wake it.             | State catches up without manual reload.                                 | Pending |
| 6.3 | Reload user 2 mid-session.                         | Room, playback, queue, chat, reactions, and presence restore.           | Pending |

### 7. Mobile layout

| #   | Steps                                                            | Expected                                                      | Result  |
| --- | ---------------------------------------------------------------- | ------------------------------------------------------------- | ------- |
| 7.1 | Use a ~375 px viewport on home, room, people, and notifications. | No horizontal scrolling; nav wraps; controls remain tappable. | Pending |
| 7.2 | Rotate to landscape and back.                                    | Layout adapts without clipped content.                        | Pending |
| 7.3 | Check focus outlines and skip-link with keyboard only.           | Visible focus; skip-link reaches main content.                | Pending |

### 8. Failure and security behavior

| #   | Steps                                                       | Expected                                                    | Result  |
| --- | ----------------------------------------------------------- | ----------------------------------------------------------- | ------- |
| 8.1 | Stop the API (or use an expired session) and trigger loads. | Friendly error states, never raw Postgres/PostgREST text.   | Pending |
| 8.2 | Hammer "create room" past 10 in an hour.                    | `rate_limited` maps to a friendly message; no room created. | Pending |
| 8.3 | Attempt a direct table write via the browser console.       | Denied by RLS/grants.                                       | Pending |
| 8.4 | Inspect the built bundle for secrets.                       | Only the publishable key is present; no service-role key.   | Pending |

## Sign-off

- [ ] All journeys pass.
- [ ] No critical security or reliability issues remain open.
- [ ] Deployment steps in `README.md` reproduced from a clean checkout.
