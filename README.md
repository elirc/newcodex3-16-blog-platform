# 16. Multi-User Blog Platform

Enterprise patterns demonstrated:

- Registration/login boundary with role-aware session middleware.
- RBAC for `author`, `editor`, and `admin` access.
- State machine for draft -> review -> approved/rejected -> published content workflow.
- Comment moderation queue with approve/reject actions.
- Per-author public page data model and API.
- Realistic seed data for authors, editors, posts, comments, and workflow history.

The server code is intentionally dependency-light and follows a production layering style: route modules validate and authorize, services own business rules, and Prisma owns persistence.
