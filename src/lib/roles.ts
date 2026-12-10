// Employee roles. The order is from most to least power.
export const ROLES = ["superadmin", "admin", "manager", "accountant", "agent", "staff"] as const;

export type Role = (typeof ROLES)[number];

// Roles that can open the Staff page.
export const canManageStaff = (role: Role) => role === "superadmin" || role === "admin";

export const isAdminRole = (role: string) => role === "superadmin" || role === "admin";

// Returns the role with the most power from a list of roles.
export const topRole = (roles: string[]): Role =>
  ROLES.find((role) => roles.includes(role)) ?? "staff";

// Roles the given caller may give to another person.
export const rolesForCaller = (caller: Role): Role[] =>
  caller === "superadmin" ? [...ROLES] : ROLES.filter((role) => role !== "superadmin");
