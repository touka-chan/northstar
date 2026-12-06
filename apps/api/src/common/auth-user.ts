/** The authenticated principal attached to each request by JwtAuthGuard. */
export interface AuthUser {
  id: string;
  email: string;
  companyId: string;
  sessionId: string;
  roles: string[];
  permissions: string[];
  branchIds: string[];
}
