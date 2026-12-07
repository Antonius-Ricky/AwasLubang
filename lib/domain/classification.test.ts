import { describe, expect, it } from "vitest";
import { deriveSeverityAndDanger, type DangerModifiers } from "@/lib/domain/classification";
import type { DangerLevel, Detection, Severity } from "@/lib/types";
import fixtures from "./classification.fixtures.json";

// Same cases are checked by the Python service (ml/service/tests/test_severity.py),
// so the TS and Python severity rules cannot drift apart.
type Case = {
  name: string;
  detections: Detection[];
  modifiers?: DangerModifiers;
  expected: { severity: Severity; danger_level: DangerLevel };
};

describe("deriveSeverityAndDanger (shared fixture)", () => {
  for (const c of fixtures.cases as Case[]) {
    it(c.name, () => {
      expect(deriveSeverityAndDanger(c.detections, c.modifiers)).toEqual(c.expected);
    });
  }
});
