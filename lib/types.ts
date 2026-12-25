export type TrainingVideo = {
  id: string;
  title: string;
  description: string | null;
  part_number: number;
  pipeline: string;
  country: string | null;
  visa_type: string | null;
  position: number | null;
  video_url: string;
  thumbnail_url: string;
  resources_url: string | null;
  created_at: string;
};

export const PIPELINES = [
  { value: "hr", label: "HR" },
  { value: "finance", label: "Finance" },
  { value: "visa", label: "Visa" },
  { value: "marketing", label: "Marketing" },
  { value: "sales", label: "Sales" },
  { value: "common", label: "Common for all" },
] as const;

export type Pipeline = (typeof PIPELINES)[number]["value"];

export function pipelineLabel(value: string | null | undefined) {
  return PIPELINES.find((item) => item.value === value)?.label ?? "Common for all";
}

// Common lessons show in every pipeline.
export function inPipeline(videoPipeline: string, selected: string) {
  return videoPipeline === selected || (selected !== "common" && videoPipeline === "common");
}

export const COUNTRIES = ["Canada", "UK", "Germany"] as const;

export const VISA_TYPES = [
  "Study Visa",
  "Spouse Open Work Permit",
  "PGWP",
  "Extension",
  "PR",
  "Germany Opportunity Card",
] as const;

export type Country = (typeof COUNTRIES)[number];
export type VisaType = (typeof VISA_TYPES)[number];

export const PARTS = Array.from({ length: 10 }, (_, index) => ({
  number: index + 1,
  label: `Part ${index + 1}`
}));

export function partLabel(number: number) {
  return PARTS.find((part) => part.number === number)?.label ?? `Part ${number}`;
}
