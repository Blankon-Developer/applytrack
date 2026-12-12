globalThis.applyTrackIndeedSnapshot = function indeedApplicationSnapshot() {
  // Smart Apply opens a separate document. Its initial data carries the
  // posting identity even when the form and confirmation replace the UI.
  for (const script of document.scripts) {
    const initialData = script.textContent?.match(/^\s*window\._initialData\s*=\s*(\{[^\r\n]*\});\s*$/m)?.[1];
    if (!initialData) continue;
    try {
      const job = JSON.parse(initialData).jobInfo;
      if (
        !/^[0-9a-f]{16}$/i.test(job?.jk ?? "") ||
        typeof job.jobTitle !== "string" ||
        typeof job.jobCompany !== "string"
      )
        continue;
      const jobTitle = job.jobTitle.trim().slice(0, 200);
      const companyName = job.jobCompany.trim().slice(0, 200);
      if (!jobTitle || !companyName) continue;
      return {
        platform: "Indeed",
        jobTitle,
        companyName,
        location: typeof job.jobLocation === "string" ? job.jobLocation.trim().slice(0, 200) : "",
        jobUrl: `https://www.indeed.com/viewjob?jk=${job.jk.toLowerCase()}`,
      };
    } catch {
      // Ignore unrecognized page data.
    }
  }
  return null;
};
