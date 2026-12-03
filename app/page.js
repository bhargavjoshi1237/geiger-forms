import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  ClipboardList,
  Eye,
  FileText,
  Flag,
  LayoutGrid,
  MousePointerClick,
  Redo2,
  SkipForward,
  Smartphone,
  Users,
} from "lucide-react";
import Footer from "@geiger/ui/footer";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@geiger/ui/accordion";
import { Header } from "@/components/header";
import { withPrefix } from "@/lib/workspace/base-path";
import LandingFormShowcase from "@/components/LandingFormShowcase";

export const metadata = {
  title: "Geiger Forms: form builder with conditional logic",
  description:
    "Build forms and surveys with conditional logic, scoring, file uploads and signatures, then manage every response in one inbox.",
  alternates: { canonical: "https://geiger.studio/forms" },
};

const showcaseBackgroundImages = [
  "https://200rfrtp5x71tlmk.public.blob.vercel-storage.com/geiger-dash/cursor-assets/asset-00a586c62c8782e65c0a.jpg",
  "https://200rfrtp5x71tlmk.public.blob.vercel-storage.com/geiger-dash/cursor-assets/internal-brand-023-3291bb4c.jpg",
  "https://200rfrtp5x71tlmk.public.blob.vercel-storage.com/geiger-dash/cursor-assets/asset-0ec1f3ba625f482c9dc3.jpg",
  "https://200rfrtp5x71tlmk.public.blob.vercel-storage.com/geiger-dash/cursor-assets/asset-85923e7fafe00c9c0d1f.jpg",
  "https://200rfrtp5x71tlmk.public.blob.vercel-storage.com/geiger-dash/cursor-assets/asset-8e2e88cff7f33224ddd7.jpg",
  "https://200rfrtp5x71tlmk.public.blob.vercel-storage.com/geiger-dash/cursor-assets/asset-0a66efa21dd4b7e6c526.jpg",
  "https://200rfrtp5x71tlmk.public.blob.vercel-storage.com/geiger-dash/cursor-assets/asset-cc24ca462279ca23250c.jpg",
];

function pickRandomShowcaseBackground() {
  return showcaseBackgroundImages[Math.floor(Math.random() * showcaseBackgroundImages.length)];
}

const utilityCards = [
  {
    title: "Works with your workflows",
    description:
      "Build intake, feedback, registration, and approval flows around the way your team already works.",
    icon: LayoutGrid,
  },
  {
    title: "Clean filler experience",
    description:
      "Share focused form links that are separate from the admin workspace and easy to complete on any device.",
    icon: Smartphone,
  },
  {
    title: "Response operations",
    description:
      "Review submissions, track status, and keep follow-up work visible after every response comes in.",
    icon: ClipboardList,
  },
  {
    title: "Form Playground",
    description:
      "Design questions, preview the filler view, and tune the collection flow in one focused interface.",
    icon: FileText,
  },
  {
    title: "Structured Analytics",
    description:
      "Watch response volume, completion rates, and recent activity without leaving the forms workspace.",
    icon: BarChart3,
  },
  {
    title: "Team Collaboration",
    description:
      "Share forms with your team, organize templates, and keep draft-to-published work controlled.",
    icon: Users,
  },
];

// Rule types as shipped in lib/forms/logic.js; keep in step with the builder before changing copy.
const logicRules = [
  {
    title: "Show or hide a field",
    description:
      "A follow-up appears only when an earlier answer calls for it, such as \"Please specify\" after \"Other\".",
    icon: Eye,
  },
  {
    title: "Skip a whole page",
    description:
      "Page conditions skip a section that doesn't apply, and its answers are left out of the response.",
    icon: SkipForward,
  },
  {
    title: "Jump ahead or to the end",
    description:
      "Jump rules send people to a later question, a later page or the end. The first matching rule wins.",
    icon: Redo2,
  },
  {
    title: "Give each path its own ending",
    description:
      "Named outcomes tag the response, set its priority and status, and show a custom ending, including by score.",
    icon: Flag,
  },
];

const faqs = [
  {
    value: "item-1",
    question: "Does Geiger Forms have conditional logic?",
    answer:
      "Yes. Fields and pages can have conditions, jump rules skip ahead, and named outcomes pick an ending. Conditions test earlier answers with equals, does not equal, contains, starts with, is empty, greater than, at least, less than and at most, matched on any or all of them.",
  },
  {
    value: "item-2",
    question: "What happens to answers from questions that get hidden?",
    answer:
      "They are removed before the response is stored, and a required question is only enforced while it is visible. The same logic runs in the browser and again when the form is submitted.",
  },
  {
    value: "item-3",
    question: "What can't the conditional logic do yet?",
    answer:
      "Conditions can't be nested, so (A and B) or C isn't one rule. A condition compares an answer to a fixed value rather than to another answer, and jumps only go forward.",
  },
  {
    value: "item-4",
    question: "What can I build with Geiger Forms?",
    answer:
      "Client intake, internal requests, event registrations, applications, quizzes and feedback surveys. Responses land in one inbox with statuses, scores and approvals.",
  },
];

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((faq) => ({
    "@type": "Question",
    name: faq.question,
    acceptedAnswer: { "@type": "Answer", text: faq.answer },
  })),
};

export default function FormsLandingPage() {
  const ctaHref = "/org";
  const showcaseBg = pickRandomShowcaseBackground();

  return (
    <div className="flex min-h-screen w-full flex-col bg-background font-sans text-foreground selection:bg-indigo-500/30">
      <div className="pointer-events-none fixed inset-0 z-0 bg-[linear-gradient(to_right,#80808030_1px,transparent_1px),linear-gradient(to_bottom,#80808030_1px,transparent_1px)] bg-[size:24px_24px] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)]" />

      <Header />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />

      <main className="relative z-10 flex flex-1 flex-col pt-12 sm:pt-16">
        <section className="mx-auto mb-10 mt-10 flex w-full max-w-6xl items-start justify-start px-4 sm:mt-16 sm:px-6">
          <div className="max-w-3xl">
            <h1 className="mb-4 text-2xl font-semibold text-foreground dark:text-white sm:text-3xl">
              A form builder with conditional logic that asks only what applies.
            </h1>
            <p className="mb-6 max-w-xl text-sm text-muted-foreground sm:text-base">
              Show follow-ups, skip pages and send each respondent to the right ending, then
              manage every response with scoring, approvals and analytics in one workspace.
            </p>
            <Link
              href={ctaHref}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-zinc-900 px-6 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white sm:text-base"
            >
              Open Forms Workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>

        <div className="mx-auto my-10 w-[94%] sm:my-20 md:w-[80%]">
          <LandingFormShowcase
            ctaHref={ctaHref}
            ctaLabel="Checkout Forms"
            backgroundImage={showcaseBg}
          />
        </div>

        <section className="mx-auto mb-10 w-full max-w-6xl px-4 sm:mb-16 sm:px-6">
          <div className="mb-6 max-w-3xl">
            <h2 className="text-2xl font-semibold text-foreground dark:text-white sm:text-3xl">
              Conditional logic, four ways
            </h2>
            <p className="mt-3 text-sm text-muted-foreground sm:text-base">
              Pick the smallest rule that does the job. Required questions count only while
              they are visible, and answers to hidden questions never reach your data.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {logicRules.map(({ title, description, icon: Icon }) => (
              <article
                key={title}
                className="rounded-sm border border-border bg-surface-subtle p-5 dark:bg-[#191919]"
              >
                <Icon className="mb-3 h-5 w-5 text-muted-foreground" />
                <h3 className="font-medium text-foreground">{title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{description}</p>
              </article>
            ))}
          </div>
          {/* Plain anchors: these pages live on the suite hub, not in this app. */}
          <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <a
              href="/blog/conditional-logic-in-forms"
              className="inline-flex items-center gap-1.5 text-foreground underline-offset-4 hover:underline"
            >
              Seven conditional logic examples to copy
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
            <a
              href="/apps/forms/builder"
              className="inline-flex items-center gap-1.5 text-foreground underline-offset-4 hover:underline"
            >
              Tour the form builder
              <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </section>

        <section className="mx-auto grid w-full max-w-6xl gap-4 px-4 sm:px-6 md:grid-cols-3">
          {utilityCards.map(({ title, description, icon: Icon }) => (
            <article
              key={title}
              className="rounded-sm border border-border bg-surface-subtle p-5 dark:bg-[#191919]"
            >
              <Icon className="mb-3 h-5 w-5 text-muted-foreground" />
              <h2 className="font-medium text-foreground">{title}</h2>
              <p className="mt-2 text-sm text-muted-foreground">{description}</p>
            </article>
          ))}
        </section>

        <section className="mx-auto mt-10 flex w-full max-w-6xl flex-col gap-6 px-4 sm:px-6 md:mt-16 md:flex-row">
          <div className="md:w-[35%]">
            <h2 className="text-3xl font-semibold text-foreground dark:text-white">Questions & Answers</h2>
          </div>
          <div className="md:w-[65%]">
            <Accordion type="single" collapsible className="w-full">
              {faqs.map((faq) => (
                <AccordionItem
                  key={faq.value}
                  value={faq.value}
                  className="border-border"
                >
                  <AccordionTrigger className="text-foreground hover:text-foreground hover:no-underline">
                    {faq.question}
                  </AccordionTrigger>
                  <AccordionContent className="text-muted-foreground">
                    {faq.answer}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </section>

        <section className="relative z-20 overflow-hidden px-4 py-16 sm:px-6 sm:py-24 lg:py-32">
          <div className="container relative z-10 mx-auto flex flex-col items-center text-center">
            <h3 className="mb-4 text-xs font-semibold uppercase tracking-widest text-muted-foreground sm:text-sm">
              Open source from day one
            </h3>
            <h2 className="mb-8 bg-gradient-to-b from-zinc-900 to-zinc-500 dark:from-white bg-clip-text text-3xl font-black tracking-tighter text-transparent drop-shadow-lg sm:mb-10 sm:text-5xl lg:text-6xl">
              TRY GEIGER NOW
            </h2>
            <div className="flex w-full max-w-md flex-col items-center justify-center gap-3 sm:flex-row sm:gap-4">
              <Link
                href="/org"
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-6 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white sm:w-auto"
              >
                Forms
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href={withPrefix("/form/demo")}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-full bg-zinc-900 px-6 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-white sm:w-auto"
              >
                Preview Filler
                <MousePointerClick className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
