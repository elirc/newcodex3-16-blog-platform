import cors from "cors";
import express from "express";
import helmet from "helmet";
import { errorHandler } from "@learning/shared";
import { attachUser } from "./auth/session.js";
import commentRoutes from "./comments/routes.js";
import postRoutes from "./posts/routes.js";

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.WEB_ORIGIN ?? "http://localhost:5173", credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(attachUser);

app.get("/health", (_req, res) => res.json({ ok: true, service: "blog-platform" }));
app.use("/api/posts", postRoutes);
app.use("/api/comments", commentRoutes);
app.use(errorHandler);

app.listen(process.env.PORT ?? 4016, () => {
  console.log("Blog platform API listening");
});
