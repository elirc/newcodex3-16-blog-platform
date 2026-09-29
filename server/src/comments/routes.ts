import { Router } from "express";
import { z } from "zod";
import { asyncRoute, requireAuth, requireRoles, type AuthedRequest } from "@learning/shared";
import { listModerationQueue, moderateComment, submitComment } from "./service.js";

const router = Router();

const submitSchema = z.object({
  postId: z.string(),
  body: z.string().min(2),
  guestName: z.string().optional()
});

const moderationSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  note: z.string().optional()
});

router.post("/", asyncRoute(async (req: AuthedRequest, res) => {
  const input = submitSchema.parse(req.body);
  const comment = await submitComment(input, req.user);
  res.status(202).json({ comment, status: "queued_for_moderation" });
}));

router.get("/moderation-queue", requireAuth, requireRoles("editor", "admin"), asyncRoute(async (_req, res) => {
  res.json({ comments: await listModerationQueue() });
}));

router.post("/:commentId/moderate", requireAuth, requireRoles("editor", "admin"), asyncRoute(async (req: AuthedRequest, res) => {
  const input = moderationSchema.parse(req.body);
  const comment = await moderateComment(req.params.commentId, req.user!, input.decision, input.note);
  res.json({ comment });
}));

export default router;
