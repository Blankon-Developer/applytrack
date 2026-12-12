import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(date: Date | string) {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function formatDateTime(date: Date | string) {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatAppliedDate(
  application: { appliedAt: Date | string; platform: string; appliedAtUnknown?: boolean },
  includeTime = false,
) {
  if (application.appliedAtUnknown) return "Date unavailable";
  return includeTime && application.platform !== "LinkedIn"
    ? formatDateTime(application.appliedAt)
    : formatDate(application.appliedAt);
}

export function toPercent(value: number) {
  return `${Math.round(value * 100)}%`;
}

export function daysAgo(date: Date | string) {
  const d = typeof date === "string" ? new Date(date) : date;
  return Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
}
