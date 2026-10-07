# Blog Platform Upskill Lab

This guide turns the blog platform into a full-stack interview and growth lab. It is for a junior engineer practicing toward mid-level ownership and for a mid-level engineer learning to talk about RBAC, workflow state, moderation, and data boundaries in interviews.

## Before You Start: This Repo Is Not Runnable On Its Own

This repo is a standalone copy of `apps/16-blog-platform` from the parent monorepo [elirc/newcodex3](https://github.com/elirc/newcodex3). Three things it depends on live only in that parent repo:

- `@learning/shared` (imported by every server file) is `packages/shared` in newcodex3. It provides `requireAuth`, `requireRoles`, `asyncRoute`, `errorHandler`, and the `ConflictError` / `NotFoundError` / `ValidationError` classes.
- [server/tsconfig.json](../server/tsconfig.json) extends `../../../tsconfig.base.json`, which only resolves inside the monorepo.
- The `-w` workspace commands need the monorepo root `package.json` (workspaces `apps/*/client`, `apps/*/server`, `packages/*`).

There are no tests in this repo, and no migrations. Treat it as code to read. Every exercise below is checkable by reading, `grep`, or a one-line `node -e`, with nothing installed.

**Inferred commands (not run; only work from the newcodex3 root):** from [server/package.json](../server/package.json) and [client/package.json](../client/package.json).

| Goal | Command |
| --- | --- |
| Install all workspaces | `npm install` |
| Run API (port 4016 by default) | `npm run dev -w @learning/blog-platform-server` |
| Run UI | `npm run dev -w @learning/blog-platform-client` |
| Typecheck | `npm run typecheck -w @learning/blog-platform-server` |
| Seed data (needs `DATABASE_URL` and migrations) | `npm run seed -w @learning/blog-platform-server` |

First ten files to open:

1. [README.md](../README.md) - project intent.
2. [schema.prisma](../server/prisma/schema.prisma#L10-L95) - roles, post status, comment status, and relationships.
3. [workflow.ts](../server/src/posts/workflow.ts#L3-L33) - editorial state machine.
4. [posts/service.ts](../server/src/posts/service.ts#L17-L105) - post creation, transitions, public listing, author pages, editorial queue.
5. [posts/routes.ts](../server/src/posts/routes.ts) - zod validation and RBAC middleware.
6. [comments/service.ts](../server/src/comments/service.ts#L6-L43) - moderation queue.
7. [comments/routes.ts](../server/src/comments/routes.ts) - moderation endpoints.
8. [auth/session.ts](../server/src/auth/session.ts) - JWT-to-session boundary.
9. [App.tsx](../client/src/App.tsx#L20-L70) - editorial UI mock (local state only, no API calls).
10. [seed.ts](../server/prisma/seed.ts) - 4 users, 2 posts, 2 comments, 6 workflow history rows.

Shared helpers referenced below are in the parent repo: [rbac.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/rbac.ts), [http.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/http.ts), [errors.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/errors.ts).

## System Map

```text
client/App.tsx            (mock: local useState, no fetch)

server/src/index.ts       helmet, cors, json, attachUser, routes, errorHandler
  -> posts/routes.ts, comments/routes.ts   zod + requireAuth/requireRoles
    -> posts/service.ts, comments/service.ts
      -> posts/workflow.ts (pure transition table)
      -> Prisma models (Post, WorkflowHistory, Comment, User)
```

| Layer | Owns | Real anchors | Must not own |
| --- | --- | --- | --- |
| UI | Role switcher, mock queue rendering | [App.tsx](../client/src/App.tsx#L20-L70) | Real authorization decisions |
| Routes | HTTP shape, zod validation, middleware composition | [posts/routes.ts](../server/src/posts/routes.ts#L9-L42) | Workflow invariants |
| Services | Business rules and persistence writes | [posts/service.ts](../server/src/posts/service.ts#L17-L105), [comments/service.ts](../server/src/comments/service.ts#L6-L43) | JSX or transport details |
| Domain state machine | Legal content transitions and the roles allowed to make them | [workflow.ts](../server/src/posts/workflow.ts#L12-L33) | Database calls |
| Persistence | Status enums, indexes, relationships | [schema.prisma](../server/prisma/schema.prisma#L10-L95) | Permission policy |

## Domain Glossary

| Term | Meaning | Where it appears |
| --- | --- | --- |
| Role | Capability group. Prisma stores `READER/AUTHOR/EDITOR/ADMIN`; [session.ts](../server/src/auth/session.ts#L11-L15) lowercases them into the shared `Role` type | [schema.prisma](../server/prisma/schema.prisma#L10-L15), [workflow.ts](../server/src/posts/workflow.ts#L12-L19) |
| PostStatus | Editorial lifecycle stage (6 values on the server) | [schema.prisma](../server/prisma/schema.prisma#L17-L24), [workflow.ts](../server/src/posts/workflow.ts#L3) |
| WorkflowHistory | Audit trail of status changes | [schema.prisma](../server/prisma/schema.prisma#L65-L77), [posts/service.ts](../server/src/posts/service.ts#L57-L65) |
| CommentStatus | Moderation state | [schema.prisma](../server/prisma/schema.prisma#L26-L30), [comments/service.ts](../server/src/comments/service.ts#L12-L20) |
| Editorial queue | Posts in `IN_REVIEW`, `CHANGES_REQUESTED`, or `APPROVED` | [posts/service.ts](../server/src/posts/service.ts#L99-L105) |

## Key Flows

### Flow: Author Creates Draft

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| 1 | Route | [posts/routes.ts](../server/src/posts/routes.ts#L32-L36) | `requireAuth`, `requireRoles("author", "admin")`, then zod: title min 3, excerpt min 10, body min 30 | A zod failure is not an `AppError`, so the shared `errorHandler` answers 500, not 400 |
| 2 | Service | [posts/service.ts](../server/src/posts/service.ts#L17-L38) | Re-checks title/body non-blank, slug = `slugify(title)` + `-` + `Date.now().toString(36)`, nested create of the first `DRAFT` history row | Slug collision only if two identical titles land in the same millisecond |
| 3 | DB | [schema.prisma](../server/prisma/schema.prisma#L45-L63) | `slug @unique`, indexes on `[authorId, status]` and `[status, publishedAt]` | |

### Flow: Editor Approves And Publishes

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| 1 | Route | [posts/routes.ts](../server/src/posts/routes.ts#L38-L42) | Only `requireAuth`; parses `action` (6 values) and optional note (max 1000) | Role checks happen later, in the workflow |
| 2 | Service | [posts/service.ts](../server/src/posts/service.ts#L41-L47) | Loads post inside `$transaction`; for `submit`, non-owners who are not admin are rejected | Ownership is checked for `submit` only |
| 3 | State machine | [workflow.ts](../server/src/posts/workflow.ts#L21-L33) | Rejects invalid from-state, then rejects missing role | Both failures throw `ConflictError`, which is HTTP 409. A wrong role is really a 403 situation |
| 4 | Persistence | [posts/service.ts](../server/src/posts/service.ts#L51-L68) | One `update` sets status, `publishedAt` (only when publishing), `reviewNotes`, and nests the history row | No version check: two editors can both read `IN_REVIEW` and both write |

### Flow: Comment Enters Moderation Queue

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Submit | Route + service | [comments/routes.ts](../server/src/comments/routes.ts#L19-L23), [comments/service.ts](../server/src/comments/service.ts#L6-L21) | No auth required. Checks body length and that the post is `PUBLISHED`, creates a `PENDING` comment, returns 202 | No rate limit or spam signal |
| Review | Service | [comments/service.ts](../server/src/comments/service.ts#L23-L32) | Lists all `PENDING`, oldest first, no pagination | Queue response grows unbounded |
| Decide | Service | [comments/service.ts](../server/src/comments/service.ts#L34-L43) | Sets status, `moderatedById`, `moderationNote` | No from-state guard: an approved comment can be rejected again. A missing id makes Prisma throw, which `errorHandler` turns into 500 |

## Stack Mastery

**TypeScript unions:** `PostStatus` and `WorkflowAction` in [workflow.ts](../server/src/posts/workflow.ts#L3-L4) narrow the domain vocabulary. Strong answer: "the union constrains transitions, but the Prisma enum and the client's own copy must stay synchronized by hand." In this repo they already differ: the client's `PostStatus` in [App.tsx](../client/src/App.tsx#L4) has 5 values (no `ARCHIVED`).

**`Record<WorkflowAction, Transition>`:** [workflow.ts](../server/src/posts/workflow.ts#L12) forces a transition entry for every action. Adding an action to the union without a table row is a compile error.

**React state:** [App.tsx](../client/src/App.tsx#L21-L28) keeps posts locally and derives `queue` with `useMemo`. Drill: remove `useMemo`; explain whether behavior changes and when memoization matters.

**Express middleware:** `requireAuth` and `requireRoles` (parent repo [rbac.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/rbac.ts#L27-L44)) answer 401 and 403. Middleware does not replace resource ownership checks; ownership is enforced at [posts/service.ts](../server/src/posts/service.ts#L45-L47).

## Pattern Cards

### Pattern: Explicit State Machine

**Real example:** [workflow.ts](../server/src/posts/workflow.ts#L12-L33).
**Failure modes:** enum drift, missing ownership guard, UI buttons without server transitions.
**Use it when:** a business object has a lifecycle. **Avoid it when:** the state is display-only UI state.

### Pattern: Audit History Inside Transaction

**Real example:** [posts/service.ts](../server/src/posts/service.ts#L51-L68) writes the status change and the history row in one nested write.
**Contrast:** comment moderation at [comments/service.ts](../server/src/comments/service.ts#L34-L43) stores only the latest moderator; there is no history table, so a second decision overwrites the first.

### Pattern: Public Read Filter

**Real examples:** `status: "PUBLISHED"` appears 3 times in `server/src`: [comments/service.ts](../server/src/comments/service.ts#L9), [listPublicPosts](../server/src/posts/service.ts#L72-L78), and the author page relation filter at [posts/service.ts](../server/src/posts/service.ts#L87-L91).
**Failure mode:** a new public endpoint that forgets the filter.

## Exercises

Each exercise has a **Check** you can run against the code as it is.

1. **Map the state machine.** Goal: draw every legal transition as `FROM --action (roles)--> TO`.
   **Check:** `grep -c "from: \[" server/src/posts/workflow.ts` prints `6`; your diagram has 6 arrows, `ARCHIVED` is reachable only from `PUBLISHED`, and `restoreDraft` is admin-only.

2. **Predict the status code.** Goal: an editor sends `{ "action": "submit" }` for someone else's `DRAFT`. Which line throws, and what status reaches the client?
   **Check:** ownership check at [posts/service.ts](../server/src/posts/service.ts#L45-L47) throws `ConflictError` before the workflow runs; parent [errors.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/errors.ts) maps it to 409. Then say what status you would prefer and why (403).

3. **Find what turns into a 500.** Goal: list two client mistakes that produce `INTERNAL_SERVER_ERROR` instead of a 4xx.
   **Check:** (a) any zod `parse` failure, because `ZodError` is not an `AppError`; (b) moderating a nonexistent comment id, because Prisma's `update` throws. Confirm by reading `errorHandler` in parent [http.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/http.ts#L12-L23).

4. **Run the slug function.** Goal: predict the slug for `"Hello, World!  2026"`.
   **Check:** `node -e 'const s=t=>t.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/(^-|-$)/g,"");console.log(s("Hello, World!  2026"))'` prints `hello-world-2026` (the regex is copied from [posts/service.ts](../server/src/posts/service.ts#L13-L15)). The stored slug also gets the base-36 timestamp suffix.

5. **Audit public reads.** Goal: list every query a logged-out visitor can trigger and confirm none leaks drafts.
   **Check:** `grep -rn 'status: "PUBLISHED"' server/src` returns 3 lines. Cross-check against the unauthenticated routes: `GET /public`, `GET /authors/:authorId`, `POST /api/comments`.

6. **UI vs server parity.** Goal: list the server actions the mock UI cannot trigger.
   **Check:** `grep -c "<button" client/src/App.tsx` prints `3` (Approve, Publish, Resubmit). Missing: `requestChanges`, `archive`, `restoreDraft`, and `submit` from `DRAFT`. Also notice Resubmit can never appear: no initial post is `CHANGES_REQUESTED` and nothing in the UI sets it.

7. **Count the seed.** Goal: describe the demo data without running it.
   **Check:** `grep -c "prisma.user.create" server/prisma/seed.ts` prints `4`. You should find 2 posts (one `PUBLISHED`, one `IN_REVIEW`), 2 guest comments (one `APPROVED`, one `PENDING`), 6 workflow rows, and no `READER` user.

8. **Spot the enum drift.** Goal: compare the three `PostStatus` definitions.
   **Check:** [schema.prisma](../server/prisma/schema.prisma#L17-L24) and [workflow.ts](../server/src/posts/workflow.ts#L3) have 6 values each; [App.tsx](../client/src/App.tsx#L4) has 5. Also note [session.ts](../server/src/auth/session.ts#L13) accepts `member` and `organizer`, which come from the shared `Role` type used by other apps, not from this schema.

## Code Reading Gym

1. Annotate [workflow.ts](../server/src/posts/workflow.ts#L21-L33): inputs, output, invariants, failure modes.
2. Annotate [posts/service.ts](../server/src/posts/service.ts#L41-L70): transaction boundary and ownership rule.
3. Annotate [comments/service.ts](../server/src/comments/service.ts#L6-L21): guest vs authenticated author shape (`guestName` is dropped when a user is present).
4. Annotate [App.tsx](../client/src/App.tsx#L53-L66): what the UI allows and what the server must still verify.

Fake-code contrast:

```ts
// Illustrative fake code: not from this repo.
await prisma.post.update({ where: { id }, data: { status: "PUBLISHED" } });
```

Better shape: route through [transitionPost](../server/src/posts/service.ts#L41-L70), which checks ownership, calls [nextPostStatus](../server/src/posts/workflow.ts#L21-L33), and writes history.

Review kata: a PR adds `/api/posts/all-public` using `prisma.post.findMany()` with no `status` filter. Blocking finding: draft leak. Review language: "Can we preserve the public visibility invariant from `listPublicPosts` here?"

## Quality Engineering

No tests exist (the server `test` script points at vitest, but there are no test files). Proposed strategy:

| Layer | What to test | Example target |
| --- | --- | --- |
| Unit | Every transition, wrong from-state, wrong role | [workflow.ts](../server/src/posts/workflow.ts#L21-L33) (pure, easiest place to start) |
| Service | Draft creation, ownership, history creation | [posts/service.ts](../server/src/posts/service.ts#L17-L70) |
| API | RBAC wiring, zod errors (and the current 500) | [posts/routes.ts](../server/src/posts/routes.ts) |
| UI | Button visibility per role/status | [App.tsx](../client/src/App.tsx#L60-L62) |

Debug scenarios:

1. "Editor cannot approve a post." Check the JWT `roles` claim, then [session.ts](../server/src/auth/session.ts#L11-L15) normalization, then [workflow.ts](../server/src/posts/workflow.ts#L28-L30).
2. "Draft appears publicly." Compare the new query with [listPublicPosts](../server/src/posts/service.ts#L72-L78).
3. "Comment never appears." It is `PENDING` until moderated ([comments/service.ts](../server/src/comments/service.ts#L18)); public reads of comments are not implemented at all.
4. "Author page leaks drafts." Inspect the relation filter in [getAuthorPage](../server/src/posts/service.ts#L80-L97).

Security checklist:

- [session.ts](../server/src/auth/session.ts#L25) falls back to `"dev-secret"` when `JWT_SECRET` is unset. Production must fail fast instead.
- An invalid token silently becomes anonymous ([session.ts](../server/src/auth/session.ts#L27-L29)); routes then answer 401 via `requireAuth`.
- Draft creation and both moderation routes use `requireAuth` + `requireRoles`; the transition route relies on the workflow for roles.
- Comment submission is anonymous and unthrottled.

## Contribution Practice

Good first tickets:

1. Map `ZodError` to 400. Read parent [http.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/http.ts#L12-L23). Note this touches shared code used by every app.
2. Add excerpt max length (for example 220). Read [posts/routes.ts](../server/src/posts/routes.ts#L9-L13).
3. Add UI buttons for `requestChanges` and `archive`. Read [workflow.ts](../server/src/posts/workflow.ts#L14-L17) and [App.tsx](../client/src/App.tsx#L59-L63).
4. Add workflow unit tests for invalid role and invalid status.
5. Add a seed post in `CHANGES_REQUESTED` so the queue shows every status it filters on.

Mid-level tickets:

1. Optimistic concurrency on transitions (version column or `updateMany` with `where: { id, status: previous }`). Files: [posts/service.ts](../server/src/posts/service.ts#L41-L70), [schema.prisma](../server/prisma/schema.prisma#L45-L63).
2. Moderation guard: only `PENDING` comments can be decided; return 409 otherwise.
3. Return 403 instead of 409 for role failures in the workflow.

Senior projects:

1. Design scheduled publishing: migration, transition, background job, rollback path.
2. Design moderation history and escalation.
3. Replace demo JWT assumptions with a real auth provider.

## Interview Prep From This App

- Explain how `asyncRoute` forwards rejected promises to Express error middleware (parent [http.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/http.ts#L6-L10)).
- Why is `PostStatus` a union in TypeScript and an enum in Prisma? What has already drifted here?
- Why is `queue` derived from `posts` instead of stored separately in [App.tsx](../client/src/App.tsx#L24)?
- What does zod validation protect, and what does it not protect (ownership, state, roles)?
- Design an editorial approval workflow for a multi-tenant blog. Junior names statuses; mid-level adds RBAC and audit logs; senior covers concurrency, migration, observability, and policy changes.
- What would you block if a PR updated `status` directly without [nextPostStatus](../server/src/posts/workflow.ts#L21-L33)?

## Risk Register

| Risk | Evidence | Impact | Confidence | Suggested fix |
| --- | --- | --- | --- | --- |
| Workflow enum drift | 6-value TS union and Prisma enum, 5-value client copy | Runtime mismatch | Confirmed (client) | Generate types from Prisma or share a package |
| Editor race | Read then update at [posts/service.ts](../server/src/posts/service.ts#L43-L68) with no version check | Duplicate or confusing history | Medium | Version check or conditional update |
| Validation returns 500 | `ZodError` falls through `errorHandler` | Clients cannot distinguish bad input from outages | Confirmed by reading | Map `ZodError` to 400 |
| Role failure returns 409 | `ConflictError` in [workflow.ts](../server/src/posts/workflow.ts#L28-L30) | Misleading API contract | Confirmed by reading | Add a 403 error type |
| Comment spam | Anonymous submit at [comments/routes.ts](../server/src/comments/routes.ts#L19-L23) | Queue flood | High | Rate limit and spam signals |
| Default JWT secret | [session.ts](../server/src/auth/session.ts#L25) | Forged tokens if deployed unset | High | Fail fast on missing secret |

## Verification Notes

Re-verified against the code on 2026-10-06 by reading every file in this repo plus `packages/shared` in the parent newcodex3 repo. The exercise checks above (grep counts and the `node -e` slug run) were executed. Nothing was installed, built, or run as a server. Tests do not exist, so coverage claims are proposed strategy only.
