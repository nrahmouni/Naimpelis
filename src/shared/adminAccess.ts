export const DEFAULT_ADMIN_EMAILS: readonly string[] = [
  'felipeallouch@gmail.com',
  'naimrahmouni1998@gmail.com',
];

export function isAllowedAdminEmail(email: string | null | undefined): boolean {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return false;
  return DEFAULT_ADMIN_EMAILS.includes(normalized);
}

export const isDefaultAdminEmail = isAllowedAdminEmail;
