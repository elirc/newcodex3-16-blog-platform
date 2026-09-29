import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  await prisma.comment.deleteMany();
  await prisma.workflowHistory.deleteMany();
  await prisma.post.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = await bcrypt.hash("learning-password", 12);

  const [authorA, authorB, editor, admin] = await Promise.all([
    prisma.user.create({ data: { email: "maya.author@example.com", displayName: "Maya Chen", bio: "Writes about resilient engineering teams.", roles: ["AUTHOR"], passwordHash } }),
    prisma.user.create({ data: { email: "leo.author@example.com", displayName: "Leo Martins", bio: "Frontend systems and product craft.", roles: ["AUTHOR"], passwordHash } }),
    prisma.user.create({ data: { email: "erin.editor@example.com", displayName: "Erin Patel", roles: ["EDITOR"], passwordHash } }),
    prisma.user.create({ data: { email: "admin@example.com", displayName: "Platform Admin", roles: ["ADMIN"], passwordHash } })
  ]);

  await prisma.post.create({
    data: {
      title: "A Practical Guide to Editorial Workflows",
      slug: "practical-guide-editorial-workflows",
      excerpt: "How small teams can borrow newsroom review patterns without slowing down.",
      body: "Editorial systems succeed when the workflow is explicit, reversible, and visible to everyone involved.",
      status: "PUBLISHED",
      publishedAt: new Date("2026-04-18T10:00:00Z"),
      authorId: authorA.id,
      workflowItems: {
        create: [
          { to: "DRAFT", actorId: authorA.id, actorName: authorA.email },
          { from: "DRAFT", to: "IN_REVIEW", actorId: authorA.id, actorName: authorA.email },
          { from: "IN_REVIEW", to: "APPROVED", actorId: editor.id, actorName: editor.email },
          { from: "APPROVED", to: "PUBLISHED", actorId: editor.id, actorName: editor.email }
        ]
      },
      comments: {
        create: [
          { body: "This made our review process click.", guestName: "Ari", status: "APPROVED" },
          { body: "Needs a source link?", guestName: "Priya", status: "PENDING" }
        ]
      }
    }
  });

  await prisma.post.create({
    data: {
      title: "Designing Author Pages That Feel Human",
      slug: "designing-author-pages-that-feel-human",
      excerpt: "Author pages should be more than a reverse-chronological list.",
      body: "A useful author page combines credibility, voice, and a clear archive of published work.",
      status: "IN_REVIEW",
      authorId: authorB.id,
      workflowItems: {
        create: [
          { to: "DRAFT", actorId: authorB.id, actorName: authorB.email },
          { from: "DRAFT", to: "IN_REVIEW", actorId: authorB.id, actorName: authorB.email, note: "Ready for review." }
        ]
      }
    }
  });

  console.log({ authorA: authorA.email, authorB: authorB.email, editor: editor.email, admin: admin.email });
}

main().finally(async () => prisma.$disconnect());
