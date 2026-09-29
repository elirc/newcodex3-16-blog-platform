# Blog Platform Upskill Lab

This guide turns the blog platform into a full-stack interview and growth lab. It is for a junior engineer practicing toward mid-level ownership and for a mid-level engineer learning to talk about RBAC, workflow state, moderation, and data boundaries in interviews.

## Fast Track

**Inferred commands:** from [server/package.json](../server/package.json) and [client/package.json](../client/package.json).

| Goal | Command | Status |
| --- | --- | --- |
| Install all workspaces | `npm install` from repo root | Inferred, not run |
| Run API | `npm run dev -w @learning/blog-platform-server` | Inferred, not run |
| Run UI | `npm run dev -w @learning/blog-platform-client` | Inferred, not run |
| Typecheck | `npm run typecheck -w @learning/blog-platform-server` | Inferred, not run |
| Seed data | `npm run seed -w @learning/blog-platform-server` | Inferred, not run |

First ten files to open:

1. [README.md](../README.md) - project intent.
2. [schema.prisma](../server/prisma/schema.prisma#L10-L95) - roles, post status, comment status, and relationships.
3. [workflow.ts](../server/src/posts/workflow.ts#L3-L33) - editorial state machine.
4. [posts/service.ts](../server/src/posts/service.ts#L17-L105) - post creation, transitions, public listing, author pages.
5. [posts/routes.ts](../server/src/posts/routes.ts) - route validation and RBAC middleware.
6. [comments/service.ts](../server/src/comments/service.ts#L6-L43) - moderation queue.
7. [comments/routes.ts](../server/src/comments/routes.ts) - moderation endpoints.
8. [auth/session.ts](../server/src/auth/session.ts) - JWT-to-session boundary.
9. [App.tsx](../client/src/App.tsx#L20-L70) - editorial UI state.
10. [seed.ts](../server/prisma/seed.ts) - realistic examples.

Fast win: add a new workflow action called `archive` to the UI mock so editors can archive published posts. Do not change server behavior first; trace why the server already knows about `archive` at [workflow.ts](../server/src/posts/workflow.ts#L17-L18).

Teach-back exercise: explain the difference between authentication, role authorization, and resource ownership using [rbac.ts](../../../packages/shared/src/rbac.ts#L23-L48), [posts/service.ts](../server/src/posts/service.ts#L41-L69), and [workflow.ts](../server/src/posts/workflow.ts#L21-L33).

## System Map

```text
client/App.tsx
  -> server/routes
    -> shared RBAC + zod validation
      -> post/comment services
        -> Prisma models
          -> workflow history / moderation queue
```

| Layer | Owns | Real anchors | Must not own |
| --- | --- | --- | --- |
| UI | Role switcher, mock queue rendering, user actions | [App.tsx](../client/src/App.tsx#L20-L70) | Real authorization decisions |
| Routes | HTTP shape, validation, middleware composition | [posts/routes.ts](../server/src/posts/routes.ts) | Workflow invariants |
| Services | Business rules and persistence writes | [posts/service.ts](../server/src/posts/service.ts#L17-L105), [comments/service.ts](../server/src/comments/service.ts#L6-L43) | JSX or transport details |
| Domain state machine | Legal content transitions | [workflow.ts](../server/src/posts/workflow.ts#L12-L33) | Database calls |
| Persistence | Status enums, indexes, relationships | [schema.prisma](../server/prisma/schema.prisma#L10-L95) | Permission policy |

Public interfaces: HTTP routes and Prisma schema are public within the app. The private internals are `slugify`, `nextPostStatus`, and service helper choices.

## Domain Glossary

| Term | Meaning | Where it appears |
| --- | --- | --- |
| Role | Capability group such as author/editor/admin | [schema.prisma](../server/prisma/schema.prisma#L10-L15), [workflow.ts](../server/src/posts/workflow.ts#L12-L18) |
| PostStatus | Editorial lifecycle stage | [schema.prisma](../server/prisma/schema.prisma#L17-L24), [workflow.ts](../server/src/posts/workflow.ts#L3-L4) |
| WorkflowHistory | Audit trail of status changes | [schema.prisma](../server/prisma/schema.prisma#L65-L77), [posts/service.ts](../server/src/posts/service.ts#L57-L65) |
| CommentStatus | Moderation state | [schema.prisma](../server/prisma/schema.prisma#L26-L30), [comments/service.ts](../server/src/comments/service.ts#L12-L20) |
| Editorial queue | Posts needing review or publication action | [posts/service.ts](../server/src/posts/service.ts#L99-L105) |

## Key Flows

### Flow: Author Creates Draft

**Why this matters:** It shows validation, slug creation, ownership, and audit history.

| Step | Owner | File | What happens | Data shape | Risk |
| --- | --- | --- | --- | --- | --- |
| 1 | Route | [posts/routes.ts](../server/src/posts/routes.ts) | Validates title, excerpt, body | `{ title, excerpt, body }` | Schema drift between UI and API |
| 2 | RBAC | [rbac.ts](../../../packages/shared/src/rbac.ts#L27-L44) | Requires auth and author/admin role | `SessionUser` | Missing role normalization |
| 3 | Service | [posts/service.ts](../server/src/posts/service.ts#L17-L38) | Checks required fields, writes post | `Post` | Slug collision if timestamp strategy is insufficient |
| 4 | DB | [schema.prisma](../server/prisma/schema.prisma#L45-L63) | Stores post with author/status indexes | `Post` row | Missing unique constraints for new identities |

**Drill:** Add a validation rule that excerpts must be shorter than 220 characters. Self-grade: basic finds route schema; solid also updates service guard; strong explains where UI copy should surface the limit.

### Flow: Editor Approves And Publishes

| Step | Owner | File | What happens | Data shape | Risk |
| --- | --- | --- | --- | --- | --- |
| 1 | Route | [posts/routes.ts](../server/src/posts/routes.ts) | Parses `action` and optional note | `{ action, note }` | Invalid actions must fail before service |
| 2 | Service | [posts/service.ts](../server/src/posts/service.ts#L41-L69) | Loads post in transaction | `Post` | Race between two editors changing status |
| 3 | State machine | [workflow.ts](../server/src/posts/workflow.ts#L21-L33) | Rejects invalid from-state or role | `PostStatus` | State gaps if new statuses are added casually |
| 4 | Persistence | [posts/service.ts](../server/src/posts/service.ts#L51-L68) | Updates status and appends history | `WorkflowHistory` | Audit log must be created with status change |

**What seniors notice:** The transaction preserves status update plus history, but there is no optimistic concurrency token. That is a possible risk, not a confirmed bug.

### Flow: Comment Enters Moderation Queue

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Submit | Service | [comments/service.ts](../server/src/comments/service.ts#L6-L20) | Checks body and published post, creates `PENDING` comment | Spam and rate limiting are not represented |
| Review | Service | [comments/service.ts](../server/src/comments/service.ts#L23-L31) | Lists oldest pending comments | Queue can grow unbounded |
| Decide | Service | [comments/service.ts](../server/src/comments/service.ts#L34-L43) | Approves or rejects with moderator id | No status transition guard for repeated moderation |

## Stack Mastery

**TypeScript unions:** `PostStatus` and `WorkflowAction` in [workflow.ts](../server/src/posts/workflow.ts#L3-L4) are interview-ready examples of narrowing the domain vocabulary. Weak answer: "types prevent bugs." Strong answer: "the union constrains transitions, but the database enum must stay synchronized with this union."

**React state:** [App.tsx](../client/src/App.tsx#L21-L28) keeps posts locally and derives `queue` with `useMemo`. Drill: remove `useMemo`; explain whether behavior changes and when memoization matters.

**Express middleware:** [rbac.ts](../../../packages/shared/src/rbac.ts#L27-L44) demonstrates composable authorization. Failure mode: believing middleware replaces resource ownership checks. It does not; ownership is enforced at [posts/service.ts](../server/src/posts/service.ts#L45-L47).

## Pattern Cards

### Pattern: Explicit State Machine

**Problem it solves:** Keeps editorial workflow legal and reviewable.
**Real example:** [workflow.ts](../server/src/posts/workflow.ts#L12-L33).
**Failure modes:** enum drift, missing ownership guard, adding UI buttons without server transitions.
**Use it when:** a business object has a lifecycle.
**Avoid it when:** the state is simple display-only UI state.
**Drill:** Add a fake `SCHEDULED` status on paper and list every file that would need review.

### Pattern: Audit History Inside Transaction

**Problem it solves:** Keeps "what happened" with "what changed."
**Real example:** [posts/service.ts](../server/src/posts/service.ts#L51-L68).
**Second example:** Comment moderation stores moderator metadata at [comments/service.ts](../server/src/comments/service.ts#L34-L43).
**Failure modes:** side effects outside the transaction, missing actor identity.
**Drill:** Write the audit row you expect after `approve`.

### Pattern: Public Read Filter

**Problem it solves:** Prevents drafts from leaking into public surfaces.
**Real example:** [posts/service.ts](../server/src/posts/service.ts#L72-L77).
**Second example:** Author page filters posts at [posts/service.ts](../server/src/posts/service.ts#L87-L90).
**Failure modes:** forgetting the status filter in a new public endpoint.
**Drill:** Design a "related posts" query and include the status invariant.

## Code Reading Gym

Annotation drills:

1. Annotate [workflow.ts](../server/src/posts/workflow.ts#L21-L33): inputs, output, invariants, failure modes.
2. Annotate [posts/service.ts](../server/src/posts/service.ts#L41-L69): transaction boundary and ownership rule.
3. Annotate [comments/service.ts](../server/src/comments/service.ts#L6-L20): guest vs authenticated author shape.
4. Annotate [App.tsx](../client/src/App.tsx#L53-L65): what the UI allows and what the server must still verify.

Fake-code contrast:

```ts
// Illustrative fake code: not from this repo.
await prisma.post.update({ where: { id }, data: { status: "PUBLISHED" } });
```

Better shape: route through [transitionPost](../server/src/posts/service.ts#L41-L69), which validates ownership, calls [nextPostStatus](../server/src/posts/workflow.ts#L21-L33), and writes history.

Review kata: a PR adds `/api/posts/all-public` using `prisma.post.findMany()` with no `status` filter. Blocking finding: draft leak. Good review language: "Can we preserve the public visibility invariant from `listPublicPosts` here?"

## Quality Engineering

Testing strategy:

| Layer | What to test | Example target |
| --- | --- | --- |
| Unit | State transitions and rejected actions | [workflow.ts](../server/src/posts/workflow.ts#L21-L33) |
| Service | Draft creation, ownership, history creation | [posts/service.ts](../server/src/posts/service.ts#L17-L69) |
| API | RBAC middleware wiring and zod validation | [posts/routes.ts](../server/src/posts/routes.ts) |
| UI | Button visibility per role/status | [App.tsx](../client/src/App.tsx#L59-L63) |

Debug scenarios:

1. "Editor cannot approve a post." First check token roles, then [workflow.ts](../server/src/posts/workflow.ts#L28-L30).
2. "Draft appears publicly." Search for `status: "PUBLISHED"` filters; compare [listPublicPosts](../server/src/posts/service.ts#L72-L77).
3. "Comment never appears." Check queue status at [comments/service.ts](../server/src/comments/service.ts#L18-L25).
4. "Author page leaks drafts." Inspect [getAuthorPage](../server/src/posts/service.ts#L80-L97).

Security checklist:

- Auth required before draft creation: routes should use [requireAuth](../../../packages/shared/src/rbac.ts#L27-L34).
- Role checks for editor/admin actions: compare [workflow.ts](../server/src/posts/workflow.ts#L13-L18).
- IDOR/resource ownership: submit guard lives at [posts/service.ts](../server/src/posts/service.ts#L45-L47).
- Moderation queue access must stay editor/admin only.
- Add rate limiting before exposing public comments.

## Contribution Practice

Good first tickets:

1. Add excerpt length validation. Read [posts/routes.ts](../server/src/posts/routes.ts) and [posts/service.ts](../server/src/posts/service.ts#L17-L20). Checks: validation failure test.
2. Add UI archive button for published posts. Read [workflow.ts](../server/src/posts/workflow.ts#L17-L18) and [App.tsx](../client/src/App.tsx#L59-L63). Checks: button only visible for editor/admin.
3. Add moderation queue empty state. Read [comments/service.ts](../server/src/comments/service.ts#L23-L31). Checks: UI state if wired later.
4. Add workflow unit tests. Read [workflow.ts](../server/src/posts/workflow.ts#L21-L33). Checks: invalid role and invalid status.
5. Add seed post in `CHANGES_REQUESTED`. Read [seed.ts](../server/prisma/seed.ts). Checks: editorial queue includes it.

Mid-level tickets:

1. Add optimistic concurrency to post transitions. Risk: editor races. Files: [posts/service.ts](../server/src/posts/service.ts#L41-L69), [schema.prisma](../server/prisma/schema.prisma#L45-L63).
2. Add comment spam throttling. Risk: public abuse. Files: [comments/service.ts](../server/src/comments/service.ts#L6-L20), route middleware.
3. Add author-owned draft listing. Risk: draft leak. Use status and author filters.

Senior projects:

1. Design scheduled publishing. Include migration, workflow transition, background job, and rollback path.
2. Design moderation escalation. Include queue states, audit history, and reviewer workload metrics.
3. Propose an auth provider integration replacing demo JWT assumptions.

## Interview Prep From This App

Language/runtime questions:

- Explain how `asyncRoute` converts rejected promises into Express errors using [http.ts](../../../packages/shared/src/http.ts#L6-L23).
- Why is `PostStatus` a union in TypeScript and an enum in Prisma? What can drift?

Framework questions:

- In React, why is `queue` derived from `posts` instead of stored separately in [App.tsx](../client/src/App.tsx#L21-L28)?
- What does zod validation protect, and what does it not protect?

System design questions:

- Design an editorial approval workflow for a multi-tenant blog. Junior answer names statuses. Mid-level answer adds RBAC and audit logs. Senior answer discusses concurrency, rollback, migration, observability, and policy changes.

Code review questions:

- What would you block if a PR updated `status` directly without [nextPostStatus](../server/src/posts/workflow.ts#L21-L33)?

Behavioral prompts:

- "Tell me about a time you improved reliability." Use the workflow-history transaction as your example: invariant, risk, test, and tradeoff.

## Risk Register

| Risk | Evidence | Impact | Confidence | Suggested fix |
| --- | --- | --- | --- | --- |
| Workflow enum drift | TS union at [workflow.ts](../server/src/posts/workflow.ts#L3-L4), Prisma enum at [schema.prisma](../server/prisma/schema.prisma#L17-L24) | Runtime mismatch | Medium | Generate types from Prisma or add tests |
| Editor race | Transition reads then updates at [posts/service.ts](../server/src/posts/service.ts#L43-L68) | Confusing audit/history | Medium | Add version check or serializable transaction |
| Comment spam | Public submit path at [comments/service.ts](../server/src/comments/service.ts#L6-L20) | Queue flood | High | Rate limit and spam signals |

## Verification Notes

Inspected with line-numbered reads on 2026-07-04: workflow, post service, comment service, schema, client app, shared RBAC/errors/http. Commands were not run beyond file inspection. Tests are not present in this scaffold, so coverage claims are proposed strategy, not verified coverage.
