import { PrismaClient } from "@prisma/client";
import { ConflictError, NotFoundError, ValidationError, type SessionUser } from "@learning/shared";
import { nextPostStatus, type WorkflowAction, type PostStatus } from "./workflow.js";

const prisma = new PrismaClient();

export type CreatePostInput = {
  title: string;
  excerpt: string;
  body: string;
};

function slugify(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export async function createDraft(author: SessionUser, input: CreatePostInput) {
  if (!input.title.trim() || !input.body.trim()) {
    throw new ValidationError("Title and body are required");
  }

  return prisma.post.create({
    data: {
      title: input.title,
      excerpt: input.excerpt,
      body: input.body,
      slug: `${slugify(input.title)}-${Date.now().toString(36)}`,
      authorId: author.id,
      workflowItems: {
        create: {
          to: "DRAFT",
          actorId: author.id,
          actorName: author.email,
          note: "Draft created"
        }
      }
    }
  });
}

export async function transitionPost(postId: string, actor: SessionUser, action: WorkflowAction, note?: string) {
  return prisma.$transaction(async (tx) => {
    const post = await tx.post.findUnique({ where: { id: postId } });
    if (!post) throw new NotFoundError("Post");
    if (action === "submit" && post.authorId !== actor.id && !actor.roles.includes("admin")) {
      throw new ConflictError("Authors can only submit their own drafts");
    }

    const nextStatus = nextPostStatus(post.status as PostStatus, action, actor.roles);

    return tx.post.update({
      where: { id: postId },
      data: {
        status: nextStatus,
        publishedAt: nextStatus === "PUBLISHED" ? new Date() : post.publishedAt,
        reviewNotes: note ?? post.reviewNotes,
        workflowItems: {
          create: {
            from: post.status,
            to: nextStatus,
            actorId: actor.id,
            actorName: actor.email,
            note
          }
        }
      },
      include: { workflowItems: { orderBy: { createdAt: "desc" } } }
    });
  });
}

export async function listPublicPosts() {
  return prisma.post.findMany({
    where: { status: "PUBLISHED" },
    orderBy: { publishedAt: "desc" },
    include: { author: { select: { id: true, displayName: true, bio: true } } }
  });
}

export async function getAuthorPage(authorId: string) {
  const author = await prisma.user.findUnique({
    where: { id: authorId },
    select: {
      id: true,
      displayName: true,
      bio: true,
      posts: {
        where: { status: "PUBLISHED" },
        orderBy: { publishedAt: "desc" },
        select: { id: true, slug: true, title: true, excerpt: true, publishedAt: true }
      }
    }
  });

  if (!author) throw new NotFoundError("Author");
  return author;
}

export async function listEditorialQueue() {
  return prisma.post.findMany({
    where: { status: { in: ["IN_REVIEW", "CHANGES_REQUESTED", "APPROVED"] } },
    orderBy: [{ status: "asc" }, { updatedAt: "asc" }],
    include: { author: { select: { id: true, displayName: true } } }
  });
}
