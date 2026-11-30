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
