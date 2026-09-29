import { Router } from "express";
import { z } from "zod";
import { asyncRoute, requireAuth, requireRoles, type AuthedRequest } from "@learning/shared";
import { createDraft, getAuthorPage, listEditorialQueue, listPublicPosts, transitionPost } from "./service.js";
import type { WorkflowAction } from "./workflow.js";

const router = Router();

const draftSchema = z.object({
  title: z.string().min(3),
  excerpt: z.string().min(10),
  body: z.string().min(30)
});

const transitionSchema = z.object({
  action: z.enum(["submit", "requestChanges", "approve", "publish", "archive", "restoreDraft"]),
  note: z.string().max(1000).optional()
});

router.get("/public", asyncRoute(async (_req, res) => {
  res.json({ posts: await listPublicPosts() });
}));

router.get("/authors/:authorId", asyncRoute(async (req, res) => {
  res.json(await getAuthorPage(req.params.authorId));
}));

router.get("/editorial-queue", requireAuth, requireRoles("editor", "admin"), asyncRoute(async (_req, res) => {
  res.json({ posts: await listEditorialQueue() });
}));

router.post("/drafts", requireAuth, requireRoles("author", "admin"), asyncRoute(async (req: AuthedRequest, res) => {
  const input = draftSchema.parse(req.body);
  const post = await createDraft(req.user!, input);
  res.status(201).json({ post });
}));

router.post("/:postId/transitions", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  const input = transitionSchema.parse(req.body);
  const post = await transitionPost(req.params.postId, req.user!, input.action as WorkflowAction, input.note);
  res.json({ post });
}));

export default router;
