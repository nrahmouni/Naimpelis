export const DEFAULT_ADMIN_EMAILS: readonly string[] = [
  'felipeallouch@gmail.com',
  'naimrahmouni@gmail.com',
  'naimrahmouni1998@gmail.com',
];

export const OWNER_EXCLUSIVE_EMAILS: readonly string[] = [
  'naimrahmouni@gmail.com',
  'naimrahmouni1998@gmail.com',
];

export function isAllowedAdminEmail(email: string | null | undefined): boolean {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return false;
  return DEFAULT_ADMIN_EMAILS.includes(normalized);
}

/**
 * Full creator/pro workspace access (CineStudio Pro, Movie Recaps, My Drive, Games, VIP Servers, Specials).
 * Strictly restricted to the owner account (`naimrahmouni@gmail.com` / `naimrahmouni1998@gmail.com`).
 */
export function isOwnerFullAccessEmail(email: string | null | undefined): boolean {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return false;
  return OWNER_EXCLUSIVE_EMAILS.includes(normalized);
}

export const isDefaultAdminEmail = isAllowedAdminEmail;
