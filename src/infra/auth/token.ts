import {
  JsonWebTokenError,
  sign,
  TokenExpiredError,
  verify,
  type SignOptions,
} from "jsonwebtoken";
import { AuthenticationError } from "../errors/app-error";
import { TOKEN_CONFIG, type TokenType } from "./token.config";
import type { JwtPayload } from "./types";

export function signToken(
  payload: Omit<JwtPayload, "exp" | "iat" | "jti">,
  type: TokenType,
) {
  return sign(payload, TOKEN_CONFIG[type].secret, {
    expiresIn: TOKEN_CONFIG[type].expiresIn,
    algorithm: "HS256",
    jwtid: crypto.randomUUID(),
  } as SignOptions);
}

export function verifyToken(token: string, type: TokenType): JwtPayload {
  try {
    const decoded = verify(token, TOKEN_CONFIG[type].secret, {
      algorithms: ["HS256"],
    });

    if (typeof decoded === "string")
      throw new AuthenticationError("Invalid token");

    return decoded as JwtPayload;
  } catch (error) {
    if (error instanceof AuthenticationError) throw error;
    if (error instanceof TokenExpiredError)
      throw new AuthenticationError("Token is expired");
    if (error instanceof JsonWebTokenError)
      throw new AuthenticationError("Invalid token");
    throw new AuthenticationError("Token validation failed");
  }
}
