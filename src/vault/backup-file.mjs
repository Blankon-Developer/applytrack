export async function readBackupFile(file) {
  if (!file?.size || file.size > 50_000_000) throw new Error("Choose an ApplyTrack file smaller than 50 MB.");
  try {
    return JSON.parse(await file.text());
  } catch {
    throw new Error("This file is not valid JSON.");
  }
}
