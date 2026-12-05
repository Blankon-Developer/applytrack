import { notFound } from "@/ui/navigation";
import { getApplication } from "@/ui/data";
import { PageHeader } from "@/ui/components/ui/primitives";
import { ApplicationForm } from "@/ui/components/applications/application-form";

export default async function EditApplicationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const app = await getApplication(id);
  if (!app) return notFound();

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Edit Application" description={app.jobTitle} />
      <ApplicationForm mode="edit" application={app} />
    </div>
  );
}
