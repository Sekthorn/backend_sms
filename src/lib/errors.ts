export class AppError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
  }
}

export const errors = {
  authRequired: () => new AppError(401, "AUTH_REQUIRED", "Authentication required"),
  invalidCredentials: () =>
    new AppError(401, "INVALID_CREDENTIALS", "Invalid username/email or password"),
  accountDisabled: () => new AppError(403, "ACCOUNT_DISABLED", "Account is disabled"),
  accountLocked: () => new AppError(403, "ACCOUNT_LOCKED", "Account is locked"),
  forbidden: (message = "You do not have permission to perform this action") =>
    new AppError(403, "FORBIDDEN", message),
  notFound: (message = "Resource not found") => new AppError(404, "NOT_FOUND", message),
  conflict: (message: string) => new AppError(409, "CONFLICT", message),
  validation: (message: string) => new AppError(422, "VALIDATION_ERROR", message),
};
