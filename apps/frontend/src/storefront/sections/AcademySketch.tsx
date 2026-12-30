import React from "react";
import { SketchAgeHero } from "./academy-sketch/SketchAgeHero";
import { SketchBooking } from "./academy-sketch/SketchBooking";
import { SketchBranches } from "./academy-sketch/SketchBranches";
import { SketchCampDates } from "./academy-sketch/SketchCampDates";
import { SketchLevels } from "./academy-sketch/SketchLevels";
import { SketchParents } from "./academy-sketch/SketchParents";
import { SketchStage } from "./academy-sketch/SketchStage";
import { SketchThreeWords } from "./academy-sketch/SketchThreeWords";

interface AcademySketchProps {
  section?: { variant?: string; [key: string]: unknown };
  settings?: Record<string, unknown>;
}

const PARTS: Record<string, React.FC<{ settings?: Record<string, unknown> }>> = {
  "age-hero": SketchAgeHero,
  camp: SketchCampDates,
  words: SketchThreeWords,
  levels: SketchLevels,
  stage: SketchStage,
  parents: SketchParents,
  branches: SketchBranches,
  booking: SketchBooking,
};

/** The coloured-pencil academy page, one part per section so a merchant can order and hide them. */
const AcademySketch: React.FC<AcademySketchProps> = ({ section, settings }) => {
  const Part = PARTS[section?.variant ?? ""] ?? SketchAgeHero;
  return <Part settings={settings} />;
};

export default AcademySketch;
