import { Field, Input } from "~/components/ui/form";
import { useT } from "~/lib/i18n";
import { commissionAmount, ratePercent, type CommissionActivity } from "~/shared/marketplace";

// Prix convenu + commission AgroTrucks d'un contrat (admin) : la commission est pré-calculée selon la grille et
// suit le prix convenu tant que l'admin ne l'a pas saisie lui-même ; « Appliquer » revient au calcul automatique.
// Utilisé pour les demandes de location / vente et pour les missions de transport.

export interface CommissionDraft { agreedPrice: string; commission: string; edited: boolean }

export const draftAmount = (value: string) => (value.trim() ? Number(value.replace(/\s/g, "")) : null);

export function commissionDraft(activity: CommissionActivity, agreedPrice?: number | null, commission?: number | null): CommissionDraft {
  return {
    agreedPrice: agreedPrice?.toString() ?? "",
    commission: (commission ?? commissionAmount(activity, agreedPrice))?.toString() ?? "",
    edited: commission !== undefined && commission !== null,
  };
}

export function CommissionFields({ id, activity, commissionLabel, value, onChange }: {
  id: string; activity: CommissionActivity; commissionLabel: string; value: CommissionDraft; onChange: (value: CommissionDraft) => void;
}) {
  const t = useT();
  const suggest = (agreed: string) => commissionAmount(activity, draftAmount(agreed));
  const suggested = suggest(value.agreedPrice);
  return <>
    <Field id={`agreed-${id}`} label={t.market.agreedPrice}>
      <Input id={`agreed-${id}`} type="number" inputMode="numeric" min="0" value={value.agreedPrice} onChange={(event) => onChange({
        ...value, agreedPrice: event.target.value,
        // Tant que l'admin n'a pas saisi sa propre commission, elle suit le prix convenu.
        ...(value.edited ? {} : { commission: suggest(event.target.value)?.toString() ?? "" }),
      })} />
    </Field>
    <Field id={`commission-${id}`} label={commissionLabel}>
      <Input id={`commission-${id}`} type="number" inputMode="numeric" min="0" value={value.commission} onChange={(event) => onChange({ ...value, commission: event.target.value, edited: true })} />
      {suggested !== null && <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
        {t.market.autoCommission(t.common.price(suggested), t.pricing.rate(ratePercent(activity)))}
        {value.commission !== String(suggested) && <button type="button" className="font-semibold text-brand-700 underline"
          onClick={() => onChange({ ...value, commission: String(suggested), edited: false })}>{t.market.applyCommission}</button>}
      </p>}
    </Field>
  </>;
}
