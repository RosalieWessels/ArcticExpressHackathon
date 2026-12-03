import Link from "next/link";
import { Clapperboard } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

export default function Home() {
  return (
    <section className="landing">
      <div className="landing-copy">
        <h1>Your story.<br />Your style.<br /><span>Your creativity.</span></h1>
        <p className="lead">We handle the production.</p>
        <p className="muted">Bring your footage, references, and direction. Review each cut and decide what happens next.</p>
        <Link className={buttonVariants()} href="/dashboard">Open studio</Link>
      </div>
      <div className="viewfinder" aria-hidden="true">
        <div className="viewfinder-frame"><Clapperboard size={70} strokeWidth={1} /></div>
      </div>
    </section>
  );
}
