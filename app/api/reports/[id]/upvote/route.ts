import { networkHash, notFound, requireDevice, respond } from "@/lib/server/http";
import { isReportId } from "@/lib/server/params";
import { enforceRateLimit } from "@/lib/server/rateLimit";
import { toggleUpvote } from "@/lib/server/upvotes";

/** POST /api/reports/:id/upvote -> UpvoteResult ("Saya juga kena", toggled for this device) */
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const device = requireDevice(request);
    const { id } = await params;
    if (!isReportId(id)) throw notFound("Laporan tidak ditemukan.");
    await enforceRateLimit("upvote", device, networkHash(request));
    return toggleUpvote(id, device);
  });
}
