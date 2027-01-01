export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.toString() ?? "http://localhost:3001";

// Hides the sign-up page. The backend has its own setting (REGISTRATION_ENABLED), which is the one
// that actually rejects new accounts.
export const REGISTRATION_ENABLED = import.meta.env.VITE_REGISTRATION_ENABLED !== "false";

export const TOKEN_STORAGE_KEY = "lura.auth.token";

