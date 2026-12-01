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
