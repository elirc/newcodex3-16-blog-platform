import { ConflictError, type Role } from "@learning/shared";

export type PostStatus = "DRAFT" | "IN_REVIEW" | "CHANGES_REQUESTED" | "APPROVED" | "PUBLISHED" | "ARCHIVED";
export type WorkflowAction = "submit" | "requestChanges" | "approve" | "publish" | "archive" | "restoreDraft";

type Transition = {
  from: PostStatus[];
  to: PostStatus;
  roles: Role[];
};

const transitions: Record<WorkflowAction, Transition> = {
  submit: { from: ["DRAFT", "CHANGES_REQUESTED"], to: "IN_REVIEW", roles: ["author", "admin"] },
  requestChanges: { from: ["IN_REVIEW"], to: "CHANGES_REQUESTED", roles: ["editor", "admin"] },
  approve: { from: ["IN_REVIEW"], to: "APPROVED", roles: ["editor", "admin"] },
  publish: { from: ["APPROVED"], to: "PUBLISHED", roles: ["editor", "admin"] },
  archive: { from: ["PUBLISHED"], to: "ARCHIVED", roles: ["editor", "admin"] },
  restoreDraft: { from: ["ARCHIVED"], to: "DRAFT", roles: ["admin"] }
};

export function nextPostStatus(current: PostStatus, action: WorkflowAction, roles: Role[]): PostStatus {
  const transition = transitions[action];

  if (!transition.from.includes(current)) {
    throw new ConflictError(`Cannot ${action} a post from ${current}`, { current, action });
  }

  if (!transition.roles.some((role) => roles.includes(role))) {
    throw new ConflictError(`Role cannot perform ${action}`, { action, requiredRoles: transition.roles });
  }

  return transition.to;
}
