/**
 * Upper bound for list endpoints that return plain arrays. Lists are ordered newest-first,
 * so the cap only trims the oldest history while keeping every response bounded in size.
 */
export const LIST_LIMIT = 500;
