export const DEFAULT_ADMIN_EMAILS = [
  'felipeallouch@gmail.com',
  'naimrahmouni1998@gmail.com',
];

export const CREATOR_STUDIO_OWNER_EMAIL = 'naimrahmouni1998@gmail.com';

export function isDefaultAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return DEFAULT_ADMIN_EMAILS.includes(normalized);
}

export function isCreatorStudioOwner(email?: string | null): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === CREATOR_STUDIO_OWNER_EMAIL;
}
