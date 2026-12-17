import type { RequirementComparison, TraderRequirement } from '@/types/tarkov';
/** One level in the public PvP hideout requirements document. */
export interface PublicHideoutRequirementLevel {
  level: number;
  anchor: string;
  items: { id: string; name: string; count: number; fir: boolean | undefined }[];
  stations: { id: string; name: string; level: number; anchor: string | undefined }[];
  skills: { id: string; name: string | undefined; level: number }[];
  traders: {
    id: string;
    name: string;
    type: TraderRequirement['requirementType'];
    comparison: RequirementComparison;
    value: number;
  }[];
}
