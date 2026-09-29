import { PrismaClient } from "@prisma/client";
import { NotFoundError, ValidationError, type SessionUser } from "@learning/shared";

const prisma = new PrismaClient();

export async function submitComment(input: { postId: string; body: string; guestName?: string }, user?: SessionUser) {
  if (input.body.trim().length < 2) throw new ValidationError("Comment body is too short");

  const post = await prisma.post.findFirst({ where: { id: input.postId, status: "PUBLISHED" } });
  if (!post) throw new NotFoundError("Published post");

  return prisma.comment.create({
    data: {
      postId: input.postId,
      body: input.body,
      authorId: user?.id,
      guestName: user ? undefined : input.guestName ?? "Guest",
      status: "PENDING"
    }
  });
}

export async function listModerationQueue() {
  return prisma.comment.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    include: {
      post: { select: { id: true, title: true, slug: true } },
      author: { select: { id: true, displayName: true } }
    }
  });
}

export async function moderateComment(commentId: string, moderator: SessionUser, decision: "APPROVED" | "REJECTED", note?: string) {
  return prisma.comment.update({
    where: { id: commentId },
    data: {
      status: decision,
      moderatedById: moderator.id,
      moderationNote: note
    }
  });
}
