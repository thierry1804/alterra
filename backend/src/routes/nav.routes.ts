import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { getNavCounts } from "../services/nav/counts.service.js";

export const navRouter = Router();

const countsQuery = z.object({ siteId: z.guid().optional() });

navRouter.get(
  "/nav/counts",
  requireAuth,
  validate(countsQuery, "query"),
  async (req, res, next) => {
    try {
      const { siteId } = req.query as z.infer<typeof countsQuery>;
      res.json(await getNavCounts(req.user!, siteId));
    } catch (err) {
      next(err);
    }
  },
);
