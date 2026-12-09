import { respond } from "@/lib/server/http";
import { parseLeaderboardQuery } from "@/lib/server/params";
import { leaderboard } from "@/lib/server/stats";

/** GET /api/leaderboard?metric=&view=&province=&minReports=&search= */
export function GET(request: Request) {
  return respond(() => leaderboard(parseLeaderboardQuery(new URL(request.url).searchParams)));
}
