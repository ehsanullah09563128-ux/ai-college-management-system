import { Flash, PageHeader, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/rbac";
import { AcademicDashboard, AdminDashboard, AdmissionsDashboard, ClaimsDashboard, CrmDashboard, FinanceDashboard, GraderDashboard, LearnerDashboard, QaDashboard } from "./dashboards";

export const dynamic = "force-dynamic";
export const metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const body = (() => {
    switch (user.role) {
      case "learner": return <LearnerDashboard user={user} />;
      case "admissions": return <AdmissionsDashboard />;
      case "academic_content": return <AcademicDashboard />;
      case "grader": return <GraderDashboard />;
      case "quality_assurer": return <QaDashboard />;
      case "claims": return <ClaimsDashboard />;
      case "finance": return <FinanceDashboard />;
      case "marketing":
      case "customer_support": return <CrmDashboard user={user} />;
      default: return <AdminDashboard />;
    }
  })();
  return (
    <>
      <PageHeader title={`Welcome back, ${user.name.split(" ")[0]}`} description={`${ROLE_LABEL[user.role]} dashboard`} />
      <Flash sp={sp} />
      {body}
    </>
  );
}
