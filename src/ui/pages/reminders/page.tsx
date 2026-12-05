import { applyAutoStatusRule, generateFollowUpReminders, listReminders } from "@/ui/data";
import { PageHeader } from "@/ui/components/ui/primitives";
import { ReminderList } from "@/ui/components/reminders/reminder-list";
import { AutoRejectCard } from "@/ui/components/reminders/auto-reject-card";

export default async function RemindersPage() {
  await generateFollowUpReminders();
  // Apply the inactivity rule when Reminders opens.
  await applyAutoStatusRule();
  const reminders = await listReminders();

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Reminders"
        description="Follow-up prompts for applications that have gone quiet."
      />
      <ReminderList reminders={reminders} />

      <div className="mt-6">
        <AutoRejectCard />
      </div>
    </div>
  );
}
