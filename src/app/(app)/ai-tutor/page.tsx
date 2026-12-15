import { AiChat } from "@/components/ai-chat";
import { PageHeader } from "@/components/ui";
import { requireLearner } from "@/lib/auth";

export const metadata = { title: "AI Tutor" };

export default async function AiTutorPage() {
  await requireLearner();
  return (
    <>
      <PageHeader title="AI Tutor" description="Ask questions about your course. Answers are restricted to the content of units you have unlocked." />
      <AiChat />
    </>
  );
}
