export const ROLES = ['admin', 'teacher', 'desk'] as const
export type Role = (typeof ROLES)[number]
export const ROLE_NAMES: Record<Role, string> = { admin: 'Returning officer', teacher: 'Election teacher', desk: 'Code desk' }

