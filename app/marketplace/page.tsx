import { PageHeader } from "@/components/home/page-header";
import { EarningsPanel } from "@/components/marketplace/earnings-panel";
import { SellStyleDialog } from "@/components/marketplace/sell-style-dialog";
import { StyleMarketplace } from "@/components/marketplace/style-marketplace";

export const metadata = { title: "Style marketplace" };

/** Other creators' editing styles to unlock and use in edits, plus what your own listed styles earn. */
export default function MarketplacePage() {
  return (
    <div className="mx-auto grid max-w-6xl gap-6">
      <PageHeader
        title="Style marketplace"
        description="Unlock editing styles from other creators and use them in your edits, or sell your own."
        actions={<SellStyleDialog />}
      />
      <StyleMarketplace />
      <EarningsPanel />
    </div>
  );
}
