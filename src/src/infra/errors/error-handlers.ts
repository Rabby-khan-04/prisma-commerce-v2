import type { NextFunction, Request, Response } from "express";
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

function formatZodErrors(error: {
  issues: Array<{ path: (string | number)[]; message: string }>;
}) {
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
      formatZodErrors(err),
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
