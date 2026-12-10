import { inArray } from "drizzle-orm";
import type { StaffScope, StaffUser } from "@/lib/types";
import type { Executor } from "./db/client";
import { userScopes, type UserRow } from "./db/schema";

/** Staff accounts as the API contract (lib/types.ts StaffUser). The password hash never leaves the server. */

export async function scopesOf(db: Executor, userIds: string[]): Promise<Map<string, StaffScope[]>> {
  const byUser = new Map<string, StaffScope[]>();
  if (userIds.length === 0) return byUser;
  const rows = await db.select().from(userScopes).where(inArray(userScopes.userId, userIds));
  for (const r of rows) {
    const scope: StaffScope = { region_id: r.regionId, road_authority: r.roadAuthority };
    const list = byUser.get(r.userId);
    if (list) list.push(scope);
    else byUser.set(r.userId, [scope]);
  }
  for (const list of byUser.values()) list.sort((a, b) => a.region_id.localeCompare(b.region_id) || a.road_authority.localeCompare(b.road_authority));
  return byUser;
}

export function toStaffUser(row: UserRow, scopes: StaffScope[] = []): StaffUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    scopes: row.role === "petugas" ? scopes : [],
    is_active: row.isActive,
    created_at: row.createdAt.toISOString(),
    last_login_at: row.lastLoginAt?.toISOString(),
  };
}

export async function loadStaffUser(db: Executor, row: UserRow): Promise<StaffUser> {
  return toStaffUser(row, (await scopesOf(db, [row.id])).get(row.id));
}
