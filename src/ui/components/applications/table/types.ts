import type { ApplicationStatus } from "@/applications/status";

/** One application as the table shows it. */
export type ApplicationTableRow = {
  id: string;
  jobTitle: string;
  companyName: string;
  platform: string;
  location: string | null;
  companyLocation?: string;
  employmentType?: string;
  salary?: string;
  jobUrl: string | null;
  appliedAt: string;
  appliedAtUnknown?: boolean;
  status: ApplicationStatus;
  source: "MANUAL" | "EXTENSION" | "IMPORT";
  jobClosed: boolean;
  jobFlag: string | null;
};
