# src/app.ts

```ts
import cookieParser from "cookie-parser";
import express, { type Express } from "express";
import { configCors } from "./config/cors";
import { errorHandler, notFoundError } from "./infra/errors/error-handlers";
import router from "./routes";

const app: Express = express();
app.set("trust proxy", 1);

app.use(configCors());
app.use(cookieParser());
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true, limit: "16kb" }));

app.get("/health", async (_req, res) => {
  try {
    res.status(200).json({ success: true, message: "HEALTHY" });
  } catch (error) {
    res.status(503).json({ success: false, message: String(error) });
  }
});

app.get("/api/v1/my-ip", (req, res) => {
  return res.status(200).json({ success: true, ip: req.ip });
});

app.use("/api/v1", router);

// Not found error handler
app.use(notFoundError);

// Global Error Handler
app.use(errorHandler);

export default app;
```

# src/config/cors.ts

```ts
import type { CorsOptions } from "cors";
import cors from "cors";
import { AuthorizationError } from "../infra/errors/app-error";
import { env } from "./env";

export function configCors() {
  const origins = new Set(env.CORS_ORIGINS);

  const corsOptions: CorsOptions = {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (!origins.has(origin))
        return cb(
          new AuthorizationError(`CORS: ${origin} unauthorized or not allowed`),
          false,
        );
      return cb(null, true);
    },

    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  };

  return cors(corsOptions);
}
```

# src/config/env.ts

```ts
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  PORT: z.coerce.number().default(4000),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_EXPIRE_AT: z.string(),
  JWT_REFRESH_EXPIRE_AT: z.string(),
  CORS_ORIGINS: z.string().transform((val) => val.split(",")),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  const fieldErrors = z.flattenError(result.error).fieldErrors;
  console.error("Invalid environment variables:", fieldErrors);

  process.exit(1);
}

export const env = result.data;
```

# src/index.ts

```ts
import app from "./app";
import { env } from "./config/env";

const port = env.PORT;
let server: ReturnType<typeof app.listen> | undefined;

async function startServer() {
  try {
    server = app.listen(port, () => {
      console.log(`Prsima commerce SERVER is running on PORT: ${port}`);
    });
  } catch (error) {
    console.error(`ERROR: While starting the server!! ERROR: ${error}`);
    process.exit(1);
  }
}

async function shutdown(signal: string) {
  console.log(`${signal} received, shutting down server...`);
  await new Promise<void>((resolve) =>
    server ? server.close(() => resolve()) : resolve(),
  );
  process.exit(0);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

process.on("uncaughtException", (e) => {
  console.log(`Uncaught exception, ERROR: ${e}`);
  process.exit(1);
});

process.on("unhandledRejection", (r) => {
  console.log(`Unhandled rejection, REGECTION: ${r}`);
  process.exit(1);
});

startServer();
```

# src/infra/auth/cookies.ts

```ts
import type { CookieOptions, Response } from "express";
import { env } from "../../config/env";
import { parseDurationToMs } from "../utils/duration";

const isProduction = env.NODE_ENV === "production";
export const ACCESS_TOKEN_cookie = "accessToken" as const;
export const REFRESH_TOKEN_cookie = "refreshToken" as const;

export const baseCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: isProduction,
  sameSite: "lax",
  path: "/",
};

export const accessCookieOptions: CookieOptions = {
  ...baseCookieOptions,
  maxAge: parseDurationToMs(env.JWT_ACCESS_EXPIRE_AT, 15 * 60 * 1000),
};

export const refreshCookieOptions: CookieOptions = {
  ...baseCookieOptions,
  maxAge: parseDurationToMs(env.JWT_REFRESH_EXPIRE_AT, 7 * 24 * 60 * 60 * 1000),
};

export interface CookieDirective {
  action: "set" | "clear";
  name: string;
  value?: string;
  options: CookieOptions;
}

export function setCookie(
  name: string,
  value: string,
  options: CookieOptions,
): CookieDirective {
  return { action: "set", value, name, options };
}

export function clearCookie(
  name: string,
  options: CookieOptions,
): CookieDirective {
  return { action: "clear", name, options };
}

export function setCookies(token: {
  accessToken?: string;
  refreshToken?: string;
}): CookieDirective[] {
  const directive: CookieDirective[] = [];

  if (token.accessToken) {
    directive.push(
      setCookie(ACCESS_TOKEN_cookie, token.accessToken, accessCookieOptions),
    );
  }

  if (token.refreshToken) {
    directive.push(
      setCookie(REFRESH_TOKEN_cookie, token.refreshToken, refreshCookieOptions),
    );
  }

  return directive;
}

export function clearAuthCookies(): CookieDirective[] {
  return [
    clearCookie(ACCESS_TOKEN_cookie, accessCookieOptions),
    clearCookie(REFRESH_TOKEN_cookie, refreshCookieOptions),
  ];
}

export function applyCookieDirectives(
  res: Response,
  directives: CookieDirective[],
) {
  for (const directive of directives) {
    if (directive.action === "set") {
      res.cookie(directive.name, directive.value, directive.options);
    }

    if (directive.action === "clear") {
      res.clearCookie(directive.name, directive.options);
    }
  }
}
```

# src/infra/auth/guards.ts

```ts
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
```

# src/infra/auth/index.ts

```ts
export {
  ACCESS_TOKEN_cookie,
  accessCookieOptions,
  applyCookieDirectives,
  baseCookieOptions,
  clearAuthCookies,
  clearCookie,
  REFRESH_TOKEN_cookie,
  refreshCookieOptions,
  setCookie,
  setCookies,
  type CookieDirective,
} from "./cookies";

export { signToken, verifyToken } from "./token";
export { TOKEN_CONFIG, type TokenType } from "./token.config";

export type { AuthenticateRequest, JwtPayload, UserRole } from "./types";
```

# src/infra/auth/token.config.ts

```ts
import { env } from "../../config/env";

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
```

# src/infra/auth/token.ts

```ts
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
```

# src/infra/auth/types.ts

```ts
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
```

# src/infra/controllers/index.ts

```ts
import type { NextFunction, Request, Response } from "express";
import {
  applyCookieDirectives,
  type AuthenticateRequest,
  type CookieDirective,
  type JwtPayload,
} from "../auth";
import { generateResponse, type PaginationMeta } from "../utils/response";

export interface RequestContext<
  B = unknown,
  Q = unknown,
  P = Record<string, string>,
> {
  body: B;
  query: Q;
  params: P;
  user?: JwtPayload;
  cookies: Record<string, string> | undefined;
}

export interface ActionResult<T = unknown> {
  data: T;
  message?: string;
  status?: number;
  cookies?: CookieDirective[];
  meta?: PaginationMeta;
}

export function controller<
  B = unknown,
  Q = unknown,
  P = Record<string, string>,
>(
  handler: (ctx: RequestContext<B, Q, P>) => Promise<ActionResult | void>,
  options?: { status?: number },
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const context: RequestContext = {
      body: req.body,
      query: req.query,
      params: req.params as Record<string, string>,
      cookies: req.cookies,
      user: (req as AuthenticateRequest).user,
    };

    try {
      const result = await handler(context as RequestContext<B, Q, P>);

      if (!result) return res.status(204).send();

      if (result.cookies?.length) {
        applyCookieDirectives(res, result.cookies);
      }

      const status = result.status ?? options?.status ?? 200;
      return res
        .status(status)
        .json(
          generateResponse(
            result.data,
            result.message ?? "Success",
            result.meta,
          ),
        );
    } catch (error) {
      return next(error);
    }
  };
}
```

# src/infra/errors/app-error.ts

```ts
import { ErrorCode } from "./error-code";

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;
  public readonly code: ErrorCode;

  constructor(
    statusCode: number = 500,
    message: string = "Something went wrong!",
    code: ErrorCode = ErrorCode.InternalError,
    isOperational: boolean = true,
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = isOperational;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  public readonly errors: Array<{ field: string; message: string }>;

  constructor(
    message: string = "Validation failed",
    errors: Array<{ field: string; message: string }>,
  ) {
    super(400, message, ErrorCode.ValidationError);
    this.errors = errors;
  }
}

export class AuthenticationError extends AppError {
  constructor(message: string = "Authentication required") {
    super(401, message, ErrorCode.AuthenticationError);
  }
}

export class AuthorizationError extends AppError {
  constructor(message: string = "Access denied") {
    super(403, message, ErrorCode.AuthorizationError);
  }
}

export class NotFoundError extends AppError {
  constructor(
    resource: string = "Resource",
    identifier?: string | number,
    identifierLabel: string = "id",
  ) {
    const message = identifier
      ? `${resource} with ${identifierLabel} : ${identifier} not found!`
      : `${resource} not found!`;
    super(404, message, ErrorCode.NotFound);
  }
}

export class ConflictError extends AppError {
  constructor(message: string = "Resource already exists!") {
    super(409, message, ErrorCode.Conflict);
  }
}

export class BusinessError extends AppError {
  constructor(message: string, code: ErrorCode) {
    super(422, message, code);
  }
}
```

# src/infra/errors/error-code.ts

```ts
export const ErrorCode = {
  InternalError: "INTERNAL_ERROR",
  ValidationError: "VALIDATION_ERROR",
  AuthenticationError: "AUTHENTICATION_ERROR",
  AuthorizationError: "AUTHORIZATION_ERROR",
  NotFound: "NOT_FOUND",
  Conflict: "CONFLICT",
  BusinessError: "BUSINESS_ERROR",
  RouteNotFound: "ROUTE_NOT_FOUND",
  InvalidJson: "INVALID_JSON",
  BadRequest: "BAD_REQUEST",
  PayloadTooLarge: "PAYLOAD_TOO_LARGE",
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];
```

# src/infra/errors/error-handlers.ts

```ts
import type { NextFunction, Request, Response } from "express";
import type { ZodError } from "zod";

import { env } from "../../config/env";
import { AppError, ValidationError } from "./app-error";
import { ErrorCode } from "./error-code";

interface ErrorResponse {
  success: false;
  message: string;
  code: ErrorCode;
  errors?: Array<{ field: string; message: string }>;
  stack?: string;
}

function isZodError(error: unknown): error is {
  name: "ZodError";
  issues: Array<{ path: (string | number)[]; message: string }>;
} {
  return error instanceof Error && error.name === "ZodError";
}

function hasClientStatus(error: unknown): error is Error & { status: number } {
  if (!(error instanceof Error)) return false;
  const status = (error as { status?: unknown }).status;
  return typeof status === "number" && status >= 400 && status < 500;
}

export function formatZodErrors(error: ZodError) {
  return error.issues.map((issue) => ({
    field: issue.path.join(".") || "root",
    message: issue.message,
  }));
}

export function errorHandler(
  err: Error,
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  if (res.headersSent) return next(err);
  let statusCode = 500;
  let response: ErrorResponse = {
    success: false,
    message: "Internal server error!",
    code: ErrorCode.InternalError,
  };

  if (isZodError(err)) {
    const validationError = new ValidationError(
      "Validation failed!",
      formatZodErrors(err as ZodError),
    );

    statusCode = validationError.statusCode;
    response.message = validationError.message;
    response.code = validationError.code;
    response.errors = validationError.errors;
  } else if (err instanceof AppError) {
    statusCode = err.statusCode;
    response.message = err.message;
    response.code = err.code;

    if (err instanceof ValidationError) {
      response.errors = err.errors;
    }
  } else if (err instanceof SyntaxError && "body" in err) {
    statusCode = 400;
    response.message = "Invalid JSON payload";
    response.code = ErrorCode.InvalidJson;
  } else if (hasClientStatus(err)) {
    statusCode = err.status;
    response.code =
      err.status === 413 ? ErrorCode.PayloadTooLarge : ErrorCode.BadRequest;
    response.message = err.message;
  } else {
    console.error(err);
  }

  if (env.NODE_ENV === "development" && err.stack) {
    response.stack = err.stack;
  }

  res.status(statusCode).json(response);
}

export function notFoundError(
  req: Request,
  res: Response,
  _next: NextFunction,
): Response<any, Record<string, any>> {
  return res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.path} not found`,
    code: ErrorCode.RouteNotFound,
  });
}
```

# src/infra/middleware/index.ts

```ts
export { commonSchema, validate, z, type ValidationTarget } from "./validate";
```

# src/infra/middleware/validate.ts

```ts
import type { NextFunction, Request, Response } from "express";
import { z, ZodError } from "zod";
import { ValidationError } from "../errors/app-error";
import { formatZodErrors } from "../errors/error-handlers";

export type ValidationTarget = "body" | "query" | "params";

export function validate<T extends z.ZodType>(
  schema: T,
  target: ValidationTarget = "body",
) {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = req[target];
      const parsed = schema.parse(input);

      if (target === "query") {
        Object.defineProperty(req, "query", {
          value: parsed,
          writable: true,
          configurable: true,
        });
      } else {
        req[target] = parsed;
      }

      next();
    } catch (error) {
      if (error instanceof ZodError) {
        const err = formatZodErrors(error);
        return next(new ValidationError("Validation failed!", err));
      }

      return next(error);
    }
  };
}

export const commonSchema = {
  uuid: z.uuid("Invalid uuid"),
  pagination: z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(50).default(10),
  }),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z
    .string()
    .min(8, "Password must be 8 characters")
    .max(72, "Password must be less then 72 characters")
    .regex(/[a-zA-Z]/, "Password must contain at least one letter")
    .regex(/[0-9]/, "Password must contain at least one number"),
  nonEmptyString: z.string().trim().min(1, "This field canno"),
  noNegativeNumber: z.coerce.number().nonnegative("Must be zero or positive"),

  booleanString: z
    .union([z.string(), z.boolean()])
    .transform((val) => val === true || val === "true"),

  slug: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Invalid slug format")
    .toLowerCase(),
};

export { z };
```

# src/infra/utils/duration.ts

```ts
export type DurationUnit = "d" | "h" | "m" | "s";

export const UNIT_MS: Record<DurationUnit, number> = {
  d: 24 * 60 * 60 * 1000,
  h: 60 * 60 * 1000,
  m: 60 * 1000,
  s: 1000,
};

export function parseDurationToMs(
  value: string | undefined,
  fallbackMs: number,
): number {
  const match = value?.match(/^(\d+)([dhms])$/);
  const unit = match?.[2] as DurationUnit | undefined;
  if (!match?.length || !unit || !(unit in UNIT_MS)) return fallbackMs;

  return Number.parseInt(match[1] as string, 10) * UNIT_MS[unit];
}

export function expiresAtFromDuration(
  value: string | undefined,
  fallbackMs: number,
): Date {
  return new Date(Date.now() + parseDurationToMs(value, fallbackMs));
}
```

# src/infra/utils/response.ts

```ts
export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPage: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface ApiResponse<T = unknown> {
  success: true;
  message: string;
  data: T;
  meta?: PaginationMeta;
}

export function generateResponse<T>(
  data: T,
  message: string = "Success",
  meta?: PaginationMeta,
): ApiResponse<T> {
  return {
    success: true,
    message,
    data,
    ...(meta && { meta }),
  };
}

export function parsePagination(
  page?: number | string,
  limit?: number | string,
) {
  page = Math.floor(Number(page));
  limit = Math.floor(Number(limit));

  if (Number.isNaN(page)) page = 1;
  if (Number.isNaN(limit)) limit = 10;

  page = Math.min(Math.max(page, 1), 999);
  limit = Math.min(Math.max(limit, 10), 50);
  const skip = (page - 1) * limit;

  return { page, limit, skip };
}
```

# src/routes/index.ts

```ts
import { Router } from "express";

const router: Router = Router();

export default router;
```
