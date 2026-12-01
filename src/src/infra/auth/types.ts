import type { Request } from "express";

export type UserRole = "CUSTOMER" | "VENDOR" | "ADMIN";

export interface JwtPayload {
  id: string;
  email: string;
  phone: string;
  iat?: number;
  exp?: number;
  jti?: string;
}

export interface AuthenticateRequest extends Request {
  user?: JwtPayload;
}
