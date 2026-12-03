import { BeforeAfter } from "@/components/landing/before-after";
import { Closing } from "@/components/landing/closing";
import { Features } from "@/components/landing/features";
import { Hero, StudioShowcase } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Pricing } from "@/components/landing/pricing";

export default function Home() {
  return (
    <>
      <Hero />
      <StudioShowcase />
      <BeforeAfter />
      <HowItWorks />
      <Features />
      <Pricing />
      <Closing />
    </>
  );
}
