export const DB_UNAVAILABLE_CODE = "DB_UNAVAILABLE";
export const DB_UNAVAILABLE_MESSAGE =
  "Database is unavailable. Start PostgreSQL and retry the request.";

const DB_UNAVAILABLE_PATTERNS = [
  "can't reach database server",
  "connection refused",
  "timed out fetching a new connection",
  "server closed the connection unexpectedly",
  "could not connect to server",
  "connection terminated unexpectedly",
];

export const isDatabaseUnavailableError = (error: unknown): boolean => {
  const message = (error as Error)?.message?.toLowerCase() ?? "";
  return DB_UNAVAILABLE_PATTERNS.some((pattern) => message.includes(pattern));
};
