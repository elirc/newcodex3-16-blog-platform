import { useMemo, useState } from "react";

type Role = "author" | "editor" | "admin";
type PostStatus = "DRAFT" | "IN_REVIEW" | "CHANGES_REQUESTED" | "APPROVED" | "PUBLISHED";

type Post = {
  id: string;
  title: string;
  author: string;
  status: PostStatus;
  excerpt: string;
};

const initialPosts: Post[] = [
  { id: "p1", title: "A Practical Guide to Editorial Workflows", author: "Maya Chen", status: "PUBLISHED", excerpt: "Borrow newsroom review patterns without slowing down." },
  { id: "p2", title: "Designing Author Pages That Feel Human", author: "Leo Martins", status: "IN_REVIEW", excerpt: "More than a reverse-chronological list." },
  { id: "p3", title: "Moderation Patterns for Small Communities", author: "Maya Chen", status: "DRAFT", excerpt: "Queues, trust, and escalation." }
];

export function App() {
  const [role, setRole] = useState<Role>("editor");
  const [posts, setPosts] = useState(initialPosts);

  const queue = useMemo(() => posts.filter((post) => ["IN_REVIEW", "CHANGES_REQUESTED", "APPROVED"].includes(post.status)), [posts]);

  function transition(id: string, status: PostStatus) {
    setPosts((current) => current.map((post) => (post.id === id ? { ...post, status } : post)));
  }

  return (
    <main className="shell">
      <header className="toolbar">
        <h1>Editorial Console</h1>
        <select value={role} onChange={(event) => setRole(event.target.value as Role)} aria-label="Active role">
          <option value="author">Author</option>
          <option value="editor">Editor</option>
          <option value="admin">Admin</option>
        </select>
      </header>

      <section className="grid">
        <div>
          <h2>Public Posts</h2>
          {posts.filter((post) => post.status === "PUBLISHED").map((post) => (
            <article className="card" key={post.id}>
              <strong>{post.title}</strong>
              <span>{post.author}</span>
              <p>{post.excerpt}</p>
            </article>
          ))}
        </div>

        <div>
          <h2>Review Queue</h2>
          {queue.map((post) => (
            <article className="card" key={post.id}>
              <strong>{post.title}</strong>
              <span>{post.status}</span>
              <div className="actions">
                {role !== "author" && post.status === "IN_REVIEW" && <button onClick={() => transition(post.id, "APPROVED")}>Approve</button>}
                {role !== "author" && post.status === "APPROVED" && <button onClick={() => transition(post.id, "PUBLISHED")}>Publish</button>}
                {role === "author" && post.status === "CHANGES_REQUESTED" && <button onClick={() => transition(post.id, "IN_REVIEW")}>Resubmit</button>}
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

export default App;
