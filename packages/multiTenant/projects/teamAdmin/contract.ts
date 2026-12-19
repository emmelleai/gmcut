export type TeamItem = {
  id: string; name: string; revision: number;
  ownerUserId: string; ownerName: string; memberCount: number; createdAt: number; disbanded: boolean;
};
export type TeamMember = {
  userId: string; userName: string; limitMicros: number | null;
  spentMicros: number | null; reservedMicros: number | null;
};
export type TeamProject = { id: string; name: string; shared: boolean; ownerUserId: string; ownerName: string };
export type TeamDashboard = {
  userId: string;
  /** gmcut：本人所在 GateMux 企业已有团队、但本人不在其中时，企业团队的名称。 */
  enterpriseHint?: string;
  team: (Omit<TeamItem, "memberCount" | "createdAt" | "disbanded"> & {
    /** gmcut：由 GateMux 企业自动管理的团队。 */
    enterprise: boolean;
    inviteCode?: string;
    members: TeamMember[];
    projects: TeamProject[];
    transfer?: { userId: string; memberCount: number; unlimitedCount: number };
  }) | null;
};
export type TeamPage<T> = { items: T[]; page: number; pageSize: number; total: number };

export function formatCredits(micros: number | null) {
  if (micros === null) return "—";
  const digits = String(micros).padStart(7, "0");
  const decimal = digits.slice(-6).replace(/0+$/, "");
  return digits.slice(0, -6) + (decimal ? "." + decimal : "");
}
