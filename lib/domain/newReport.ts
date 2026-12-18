import type {
  ClassificationResult,
  Detection,
  DamageType,
  DangerLevel,
  DurationEstimate,
  LanePosition,
  ReviewReason,
  RoadAuthority,
  Severity,
} from "@/lib/types";
import { deriveSeverityAndDanger } from "./classification";

/**
 * The stored fields of a new report, from what the citizen sent and how the
 * photo was classified. The mock store and the server both build new reports
 * with this, so a report gets the same type, severity, danger and defaults in
 * either mode. Who sent it, where it is filed and the photo are up to the caller.
 */

/** What the citizen fills in at /lapor (SubmitReportPayload without the photo and the browser's classification). */
export type NewReportInput = {
  lat: number;
  lng: number;
  duration_estimate: DurationEstimate | null;
  causes_accidents: boolean;
  is_lit: boolean;
  road_authority: RoadAuthority;
  lane_position?: LanePosition;
  description?: string;
};

export type NewReportFields = {
  lat: number;
  lng: number;
  damage_type: DamageType;
  severity: Severity;
  danger_level: DangerLevel;
  duration_estimate: DurationEstimate | null;
  causes_accidents: boolean;
  is_lit: boolean;
  lane_position: LanePosition;
  road_authority: RoadAuthority;
  description: string | undefined;
  needs_human_review: boolean;
  review_reasons: ReviewReason[];
};

/** Coordinates are kept to 6 decimals (about 11 cm). */
const round6 = (n: number) => +n.toFixed(6);

/**
 * The danger level once staff confirmed the report (staff.ts isVerified): the
 * reporter's "causes accidents" and "unlit road" answers may now raise it.
 * Until then only the photo decides (newReportFields), so a made-up answer
 * cannot inflate a report nobody has checked.
 */
export function verifiedDanger(detections: Detection[], answers: Pick<NewReportInput, "causes_accidents" | "is_lit">): DangerLevel {
  return deriveSeverityAndDanger(detections, { causesAccidents: answers.causes_accidents, isUnlit: !answers.is_lit }).danger_level;
}

/**
 * `reasons` are the hold reasons the caller found (lib/domain/reportHold.ts
 * reviewReasons, which also covers the classifier's flag). Without them only
 * the classifier's flag holds the report.
 */
export function newReportFields(
  input: NewReportInput,
  classification: ClassificationResult,
  reasons: ReviewReason[] = classification.needs_human_review ? ["classifier"] : [],
): NewReportFields {
  // The classifier alone gives severity and danger; the reporter's answers count only after verification (verifiedDanger).
  const { severity, danger_level } = deriveSeverityAndDanger(classification.detections);
  return {
    lat: round6(input.lat),
    lng: round6(input.lng),
    // The first detection names the damage; a photo without one is filed as a pothole.
    damage_type: classification.detections[0]?.type ?? "pothole",
    severity,
    danger_level,
    duration_estimate: input.duration_estimate,
    causes_accidents: input.causes_accidents,
    is_lit: input.is_lit,
    lane_position: input.lane_position ?? "left",
    road_authority: input.road_authority,
    description: input.description?.trim() || undefined,
    needs_human_review: reasons.length > 0,
    review_reasons: reasons,
  };
}
