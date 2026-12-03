"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { api } from "@/components/api";
import { billingUpdatedEvent, money, SplitBadge, type SplitStatus } from "./style-marketplace";

interface StyleEarnings {
  id: string;
  name: string;
  sales: number;
  /** Minor units. */
  grossPaid: number;
  /** Minor units. */
  estimatedEarnings: number;
  currency: string;
  splitStatus: SplitStatus;
}

export function EarningsPanel() {
  const [styles, setStyles] = useState<StyleEarnings[]>([]);

  const load = useCallback(async () => {
    try {
      setStyles((await api<{ styles: StyleEarnings[] }>("/api/styles/earnings")).styles);
    } catch {
      // Earnings are secondary: the panel stays hidden when they cannot be loaded.
    }
  }, []);

  useEffect(() => {
    load();
    const refresh = () => { load(); };
    window.addEventListener(billingUpdatedEvent, refresh);
    return () => window.removeEventListener(billingUpdatedEvent, refresh);
  }, [load]);

  if (styles.length === 0) return null;
  return (
    <section className="panel earnings-panel" aria-labelledby="earnings-title">
      <div className="section-intro">
        <h2 id="earnings-title">Your style earnings</h2>
        <p className="muted">Sales of the styles you list, and your estimated share after the Creem split.</p>
      </div>
      <div className="earnings-table-wrap">
        <table className="earnings-table">
          <thead>
            <tr>
              <th scope="col">Style</th>
              <th scope="col" className="num">Sales</th>
              <th scope="col" className="num">Gross</th>
              <th scope="col" className="num">Est. earnings</th>
              <th scope="col">Split</th>
            </tr>
          </thead>
          <tbody>
            {styles.map((style) => (
              <tr key={style.id}>
                <th scope="row">{style.name}</th>
                <td data-label="Sales" className="num">{style.sales}</td>
                <td data-label="Gross" className="num">{money(style.grossPaid, style.currency)}</td>
                <td data-label="Est. earnings" className="num earnings-amount">{money(style.estimatedEarnings, style.currency)}</td>
                <td data-label="Split"><SplitBadge status={style.splitStatus} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <small className="earnings-note">
        Estimated: Creem pays the author&apos;s share after Creem&apos;s fees, tax and the 2% split fee. Payouts show in the{" "}
        <a href="https://www.creem.io/dashboard" target="_blank" rel="noopener noreferrer">
          Creem dashboard<ExternalLink size={13} aria-hidden="true" className="inline-icon" /><span className="sr-only"> (opens in a new tab)</span>
        </a>{" "}under SplitsHub.
      </small>
    </section>
  );
}
