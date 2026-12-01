import type { NextFunction, Request, Response } from "express";
import { AuthenticationError } from "../errors/app-error";
import { ACCESS_TOKEN_cookie } from "./cookies";
import { verifyToken } from "./token";
import type { AuthenticateRequest, UserRole } from "./types";

export function authenticate() {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const token = req.cookies[ACCESS_TOKEN_cookie];
      if (!token) throw new AuthenticationError("Invalid token");
      const decoded = verifyToken(token, "access");
      (req as AuthenticateRequest).user = decoded;
      next();
    } catch (error) {
      if (error instanceof AuthenticationError) throw error;
      throw new AuthenticationError("Validation failed");
    }
  };
}

export function authorize(...roles: UserRole[]) {
  return async (
    req: AuthenticateRequest,
    res: Response,
    next: NextFunction,
  ) => {
    if (!req.user) throw new AuthenticationError("Validation failed");
  };
}
