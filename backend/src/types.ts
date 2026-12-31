import type { Role, UserPermissions } from './lib/permissions';

export type { Role, UserPermissions };
export type Lang = 'en' | 'bn';

export interface Env {
  DB: D1Database;
  JWT_SECRET: string;
  CUSTOMER_PORTAL_URL?: string;
  PORTAL_SYNC_SECRET?: string;
  CUSTOMER_PORTAL?: Fetcher;
}

export interface JwtUser {
  id: number;
  username: string;
  name: string;
  role: Role;
  lang: Lang;
  permissions: UserPermissions;
}

export interface AppVariables {
  user: JwtUser;
}
