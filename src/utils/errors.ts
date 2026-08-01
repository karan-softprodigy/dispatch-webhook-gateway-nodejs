export class AppError extends Error {
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(message: string, statusCode = 400, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }

  static notFound(resource = 'Resource') {
    return new AppError(`${resource} not found.`, 404);
  }

  static badRequest(message: string, details?: unknown) {
    return new AppError(message, 400, details);
  }

  static conflict(message: string) {
    return new AppError(message, 409);
  }
}
