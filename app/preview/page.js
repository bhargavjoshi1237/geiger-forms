import { PreviewFrame } from "@/components/forms/ai-builder/preview-frame";

// The AI builder's live preview, in a window of its own so phone layouts behave as they do for a respondent. It shows only what the builder sends it.
export const metadata = {
  title: "Form Preview - Geiger Forms",
  robots: { index: false, follow: false },
};

export default function PreviewPage() {
  return <PreviewFrame />;
}
