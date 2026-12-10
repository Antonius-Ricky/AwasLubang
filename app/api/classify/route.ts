import { classifyPhoto } from "@/lib/server/classify";
import { readForm, parseClassifyForm } from "@/lib/server/forms";
import { networkHash, requireDevice, respond } from "@/lib/server/http";
import { processPhoto, readPhoto } from "@/lib/server/photos";
import { enforceRateLimit } from "@/lib/server/rateLimit";
import { assertPhotosAccepted } from "@/lib/server/storage";

/**
 * POST /api/classify (multipart: photo, context) -> ClassificationResult.
 * Nothing is stored. A photo the server cannot take (HEIC, too large, not an
 * image) is refused here already, at the first step of /lapor.
 */
export function POST(request: Request) {
  return respond(async () => {
    const device = requireDevice(request);
    assertPhotosAccepted();
    await enforceRateLimit("classify", device, networkHash(request));
    const form = await readForm(request);
    const { context } = parseClassifyForm(form);
    const photo = await readPhoto(form);
    const jpeg = await processPhoto(photo.bytes);
    return (await classifyPhoto({ jpeg, name: photo.name }, context)).result;
  });
}
