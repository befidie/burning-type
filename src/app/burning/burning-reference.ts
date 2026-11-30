import { defineToolcraftMotionReferenceEvidence } from "../acceptance/motion-reference-evidence.mjs";
import type {
  ToolcraftMotionReferenceEvent,
  ToolcraftMotionReferenceInput,
} from "../acceptance/reference-study-types";
import studyA from "../reference-studies/motion-v1-0853415c0517c12b24b44429ae16fa381b3175d90c6387fb7ccd85532c5f21d4/evidence.json" with { type: "json" };
import studyB from "../reference-studies/motion-v1-39bf95cde0ccb8b5e4070f6c759ce52d7e8b40326f5467857c91f252ad66f47f/evidence.json" with { type: "json" };

export const BURNING_REFERENCE_ID =
  "motion-reference-v1-01fdab09a2cfb034ee3a28385dd3ffee5b1a653107f9b67052b604ff18464ffe" as const;
export const BURNING_REFERENCE_BEHAVIOR_ID = "burning-flames";

const evidenceA = defineToolcraftMotionReferenceEvidence(studyA);
const evidenceB = defineToolcraftMotionReferenceEvidence(studyB);

const FRAME_RATE_ARTIFACT =
  "Part of the 60-frame cadence of near-duplicate frames (e.g. frames 121/181/241 differ by ~1/255 with ~1 KB packets) left by Instagram's frame-rate conversion; the flames themselves change continuously at ~4/255 per frame with no discrete event.";

function classify(evidence: typeof evidenceA): ToolcraftMotionReferenceEvent[] {
  return evidence.detectedEvents.map((event) =>
    event.kind === "loop-seam"
      ? {
          behaviorIds: [],
          classification: "edit-boundary",
          evidenceEventId: event.eventId,
          id: `event-${event.eventId.replace(/[^a-z0-9]+/gi, "-")}`,
          reason:
            "The clip is cut at 10 s and restarts; the reference is not authored as a seamless loop (the product loop is seamless by contract).",
        }
      : {
          behaviorIds: [],
          classification: "encoding-artifact",
          evidenceEventId: event.eventId,
          id: `event-${event.eventId.replace(/[^a-z0-9]+/gi, "-")}`,
          reason: FRAME_RATE_ARTIFACT,
        },
  );
}

const PHASE_STATE =
  "Static bold condensed caps 'HIGH RISK / NO REWARD' (#D8D8D8 on #0B0B0B) with 1-bit flames rising from the letter tops, leaning right and curling, cut XOR into the letters, with small embers drifting up-right; flames change every frame.";

export const burningReferenceInputs: readonly ToolcraftMotionReferenceInput[] = [
  {
    behaviors: [
      {
        acceptanceId: "reference.burning-flames",
        description:
          "Continuous 1-bit flames rise from the text, densest within ~120 px above the letters, lean right ~20–30° and curl at the tips, break into embers, and XOR-cut letters they cross.",
        id: BURNING_REFERENCE_BEHAVIOR_ID,
        implementationIntent:
          "WebGL flame field: letter mask dragged along the wind, two-layer domain-warped ridged noise, hard threshold, ember fragments, XOR composite, sampled at timeline loop progress.",
        timingClaims: [{ claim: "cadence", studyId: evidenceA.studyId }],
      },
    ],
    kind: "motion-reference",
    referenceId: BURNING_REFERENCE_ID,
    studies: [
      {
        evidence: evidenceA,
        evidencePath: `src/app/reference-studies/${evidenceA.studyId}/evidence.json`,
        events: classify(evidenceA),
        phases: [
          {
            behaviorIds: [BURNING_REFERENCE_BEHAVIOR_ID],
            fromFrameId: evidenceA.overviewFrameIds[0],
            id: "burning-a",
            toFrameId: evidenceA.overviewFrameIds[evidenceA.overviewFrameIds.length - 1],
            visualState: PHASE_STATE,
          },
        ],
        studyId: evidenceA.studyId,
      },
      {
        evidence: evidenceB,
        evidencePath: `src/app/reference-studies/${evidenceB.studyId}/evidence.json`,
        events: classify(evidenceB),
        phases: [
          {
            behaviorIds: [BURNING_REFERENCE_BEHAVIOR_ID],
            fromFrameId: evidenceB.overviewFrameIds[0],
            id: "burning-b",
            toFrameId: evidenceB.overviewFrameIds[evidenceB.overviewFrameIds.length - 1],
            visualState: PHASE_STATE,
          },
        ],
        studyId: evidenceB.studyId,
      },
    ],
  },
];
