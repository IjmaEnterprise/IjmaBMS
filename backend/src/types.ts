export type Role = 'admin' | 'sales' | 'accounts';
export type Lang = 'en' | 'bn';

export interface Env {
  DB: D1Database;
  JWT_SECRET: string;
  CUSTOMER_PORTAL_URL?: string;
  PORTAL_SYNC_SECRET?: string;
}

export interface JwtUser {
  id: number;
  username: string;
  name: string;
  role: Role;
  lang: Lang;
}

export interface AppVariables {
  user: JwtUser;
}
