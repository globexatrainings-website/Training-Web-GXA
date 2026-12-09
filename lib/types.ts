export type TrainingVideo = {
  id: string;
  title: string;
  description: string | null;
  part_number: number;
  country: string | null;
  visa_type: string | null;
  position: number | null;
  video_url: string;
  thumbnail_url: string;
  created_at: string;
};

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
