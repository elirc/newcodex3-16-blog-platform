import type { NextFunction, Response } from "express";
import jwt from "jsonwebtoken";
import type { AuthedRequest, Role, SessionUser } from "@learning/shared";

type JwtPayload = {
  sub: string;
  email: string;
  roles: string[];
};

function normalizeRoles(roles: string[]): Role[] {
  return roles.map((role) => role.toLowerCase()).filter((role): role is Role => {
    return ["reader", "author", "editor", "admin", "member", "organizer"].includes(role);
  });
}

export function attachUser(req: AuthedRequest, _res: Response, next: NextFunction) {
  const token = req.header("authorization")?.replace("Bearer ", "");
  if (!token) {
    next();
    return;
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET ?? "dev-secret") as JwtPayload;
    req.user = { id: payload.sub, email: payload.email, roles: normalizeRoles(payload.roles) } satisfies SessionUser;
  } catch {
    req.user = undefined;
  }

  next();
}
