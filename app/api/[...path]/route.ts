import { errorResponse } from "@/lib/server/http";

/**
 * Any other /api path: a JSON 404 the UI can show, instead of the HTML 404 page.
 * Covers the endpoints of later phases too (upvote, fix confirmation, classify,
 * places, route check) until they exist.
 */
const missing = () => errorResponse(404, "not_found", "Alamat API ini tidak ada atau fiturnya belum tersedia di server.");

export function GET() {
  return missing();
}
export function POST() {
  return missing();
}
export function PUT() {
  return missing();
}
export function PATCH() {
  return missing();
}
export function DELETE() {
  return missing();
}
