import type { Request, Response } from "express";
import { prisma } from "../db/prisma.js";
import { DB_UNAVAILABLE_CODE, DB_UNAVAILABLE_MESSAGE, isDatabaseUnavailableError } from "../utils/dbErrors.js";

export const getFeed = async (_req: Request, res: Response): Promise<void> => {
  try {
    const creators = await prisma.creator.findMany({
      orderBy: { createdAt: "desc" },
      take: 24,
      select: {
        id: true,
        creatorFieldId: true,
        handle: true,
        displayName: true,
        bio: true,
        avatarObjectKey: true,
        subscriptionPriceMicrocredits: true,
        isVerified: true,
        createdAt: true,
      },
    });

    const contents = await prisma.content.findMany({
      orderBy: { createdAt: "desc" },
      take: 24,
      where: { isPublished: true },
      select: {
        id: true,
        contentFieldId: true,
        title: true,
        description: true,
        kind: true,
        ppvPriceMicrocredits: true,
        thumbObjectKey: true,
        createdAt: true,
        creator: {
          select: { handle: true, displayName: true, creatorFieldId: true, isVerified: true },
        },
      },
    });

    res.json({ creators, contents });
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      res.status(503).json({
        error: DB_UNAVAILABLE_MESSAGE,
        code: DB_UNAVAILABLE_CODE,
      });
      return;
    }

    res.status(400).json({ error: (error as Error).message });
  }
};

export const search = async (req: Request, res: Response): Promise<void> => {
  try {
    const q = String(req.query.q ?? "").trim();
    if (!q) {
      res.json({ creators: [], contents: [] });
      return;
    }

    const creators = await prisma.creator.findMany({
      where: {
        OR: [
          { handle: { contains: q.toLowerCase() } },
          { displayName: { contains: q, mode: "insensitive" } },
        ],
      },
      take: 20,
      select: {
        id: true,
        creatorFieldId: true,
        handle: true,
        displayName: true,
        bio: true,
        avatarObjectKey: true,
        subscriptionPriceMicrocredits: true,
        isVerified: true,
        createdAt: true,
      },
    });

    const contents = await prisma.content.findMany({
      where: {
        isPublished: true,
        OR: [{ title: { contains: q, mode: "insensitive" } }, { description: { contains: q, mode: "insensitive" } }],
      },
      take: 20,
      select: {
        id: true,
        contentFieldId: true,
        title: true,
        description: true,
        kind: true,
        ppvPriceMicrocredits: true,
        thumbObjectKey: true,
        createdAt: true,
        creator: {
          select: { handle: true, displayName: true, creatorFieldId: true, isVerified: true },
        },
      },
    });

    res.json({ creators, contents });
  } catch (error) {
    if (isDatabaseUnavailableError(error)) {
      res.status(503).json({
        error: DB_UNAVAILABLE_MESSAGE,
        code: DB_UNAVAILABLE_CODE,
      });
      return;
    }

    res.status(400).json({ error: (error as Error).message });
  }
};
