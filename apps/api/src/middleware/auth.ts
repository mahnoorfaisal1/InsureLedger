import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { db } from '../db/client.js';

export interface SessionPayload {
  userId: string;
  email: string;
  displayName: string;
  activeRole: string;
  activeInsurerId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: SessionPayload;
    }
  }
}

export function signSessionToken(payload: SessionPayload): string {
  return jwt.sign(payload, config.sessionSecret, { expiresIn: '12h' });
}

export function authenticate(req: Request, res: Response, next: NextFunction): void {
  const cookieToken = req.cookies?.insureledger_token as string | undefined;
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
  const token = cookieToken || bearerToken;

  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  try {
    const decoded = jwt.verify(token, config.sessionSecret) as SessionPayload;
    req.user = decoded;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session' });
  }
}

export function requireRole(...allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    if (!allowedRoles.includes(req.user.activeRole)) {
      res.status(403).json({
        error: `Forbidden: role '${req.user.activeRole}' cannot perform this action`,
      });
      return;
    }
    next();
  };
}

export async function requireActiveInsurer(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  if (!req.user.activeInsurerId) {
    res.status(403).json({ error: 'Active insurer context is required' });
    return;
  }

  const result = await db.query<{ status: string }>(
    'SELECT status FROM insurers WHERE id = $1',
    [req.user.activeInsurerId]
  );
  const insurer = result.rows[0];
  if (!insurer || insurer.status !== 'active') {
    res.status(403).json({
      error: `Insurer is not active (status: ${insurer?.status ?? 'unknown'})`,
    });
    return;
  }
  next();
}
