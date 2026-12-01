import { env } from "../../../config/env";

export type TokenType = "access" | "refresh";

export const TOKEN_CONFIG: Record<
  TokenType,
  { secret: string; expiresIn: string }
> = {
  access: {
    secret: env.JWT_ACCESS_SECRET,
    expiresIn: env.JWT_ACCESS_EXPIRE_AT,
  },
  refresh: {
    secret: env.JWT_REFRESH_SECRET,
    expiresIn: env.JWT_REFRESH_EXPIRE_AT,
  },
};
