import { readForm, parseFixConfirmationForm } from "@/lib/server/forms";
import { submitFixConfirmation } from "@/lib/server/fixConfirmations";
import { networkHash, notFound, requireDevice, respond } from "@/lib/server/http";
import { isReportId } from "@/lib/server/params";
import { readPhoto } from "@/lib/server/photos";
import { enforceRateLimit } from "@/lib/server/rateLimit";
import { assertPhotosAccepted } from "@/lib/server/storage";

/**
 * POST /api/reports/:id/fix-confirmations (multipart: photo, verdict, lat, lng) -> FixConfirmationResult.
 * Refusals (not_applicable, already_confirmed, too_far, not_road) are 200 answers with ok: false.
 */
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const device = requireDevice(request);
    const { id } = await params;
    if (!isReportId(id)) throw notFound("Laporan tidak ditemukan.");
    assertPhotosAccepted();
    await enforceRateLimit("fix_confirmation", device, networkHash(request));
    const form = await readForm(request);
    const input = parseFixConfirmationForm(form);
    return submitFixConfirmation(id, input, await readPhoto(form), device);
  });
}
