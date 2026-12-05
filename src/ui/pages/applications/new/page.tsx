import { PageHeader } from "@/ui/components/ui/primitives";
import { ApplicationForm } from "@/ui/components/applications/application-form";

export default async function NewApplicationPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Add Application"
        description="Log a job you've applied to manually."
      />
      <ApplicationForm mode="create" />
    </div>
  );
}
