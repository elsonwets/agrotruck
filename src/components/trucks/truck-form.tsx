import { useState } from "react";
import { Tractor, Truck as TruckIcon } from "~/components/ui/icons";
import { useAction, useMutation } from "convex/react";
import { Camera, CircleCheck, ShieldCheck, X } from "~/components/ui/icons";
import type { FunctionReturnType } from "convex/server";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { Card } from "~/components/ui/card";
import { Chips, Field, FormMessage, Input, Select, Textarea } from "~/components/ui/form";
import { CategoryPicker } from "./category-picker";
import { cn } from "~/lib/cn";
import { errorMessage } from "~/lib/errors";
import { useT } from "~/lib/i18n";
import { useToken } from "~/lib/session";
import { AVAILABILITIES, isVehicleCategory, LISTING_MODES, typesOfClass, VEHICLE_CLASSES, type Availability, type ListingMode, type VehicleClass, type VehicleType } from "~/shared/domain";
import { FormActions, LeavePrompt, useLeaveGuard } from "~/components/ui/form-actions";
import { PayoutLine } from "./market-parts";
import { commissionActivity, CONDITIONS, isMarketplace, meterUnit, MIN_MARKETPLACE_PHOTOS, missingForMarketplace, PHOTO_GUIDES, type Condition } from "~/shared/marketplace";
import { zones, type Zone } from "~/shared/zones";

export type OwnedTruck = FunctionReturnType<typeof api.trucks.mine>[number];
type Photo = { id: Id<"_storage">; url: string };

const MAX_PHOTOS = 6;
const numberText = (value: number | undefined) => (value === undefined ? "" : String(value));
const toNumber = (value: string) => (value.trim() ? Number(value.replace(/[\s.]/g, "").replace(",", ".")) : undefined);

const classIcons = { truck: TruckIcon, machine: Tractor } as const;

// Repère d'étape des annonces de location / vente : 1 offre et véhicule, 2 photos, 3 description, 4 état, 5 lieu,
// 6 prix. Le formulaire reste sur une page, découpé en blocs courts.
const STEPS = 6;
function Step({ n }: { n: number }) {
  const t = useT();
  return <p className="mb-3 inline-flex w-fit items-center gap-2 rounded-full bg-harvest-100 px-2.5 py-1 text-xs font-semibold text-harvest-700">{t.market.step(n, STEPS)}</p>;
}

// `modes` : types d'offre du profil (Transporteur : transport ; Propriétaire : location et vente).
// Location / vente : on choisit d'abord la catégorie (camion ou engin), puis le type ; les champs suivent
// (kilométrage et charge utile pour un camion, heures d'utilisation pour un engin).
// `onBack` : bouton « Retour » ; `onDelete` : bouton « Supprimer » (édition). Quitter avec des modifications non
// enregistrées demande confirmation.
export function TruckForm({ truck, onSaved, onBack, onDelete, deleteLabel, modes = LISTING_MODES, defaultZones = [] }: {
  truck?: OwnedTruck; onSaved: () => void; onBack?: () => void; onDelete?: () => Promise<void>; deleteLabel?: string;
  modes?: readonly ListingMode[]; defaultZones?: Zone[];
}) {
  const t = useT();
  const token = useToken();
  const create = useMutation(api.trucks.create);
  const update = useMutation(api.trucks.update);
  const uploadUrl = useMutation(api.trucks.generateUploadUrl);
  const registerUpload = useAction(api.uploads.register);
  const [mode, setMode] = useState<ListingMode>(truck?.listingMode ?? modes[0] ?? "transport");
  const [form, setForm] = useState({
    name: truck?.name ?? "", brand: truck?.brand ?? "", model: truck?.model ?? "", plate: truck?.plate ?? "",
    availability: truck?.availability ?? "available",
    capacityTons: truck ? String(truck.capacityTons) : "", zone: truck?.zone ?? "", location: truck?.location ?? "",
    goods: truck?.goods.join(", ") ?? "", description: truck?.description ?? "", whatsapp: truck?.whatsapp ?? "",
    conditionNotes: truck?.conditionNotes ?? "", year: numberText(truck?.year), meter: numberText(truck?.meter),
    priceDay: numberText(truck?.priceDay), priceWeek: numberText(truck?.priceWeek), priceMonth: numberText(truck?.priceMonth), salePrice: numberText(truck?.salePrice),
  });
  const [vehicleClass, setVehicleClass] = useState<VehicleClass | undefined>(truck?.vehicleClass ?? undefined);
  const [category, setCategory] = useState<VehicleType | undefined>(truck?.category);
  const [condition, setCondition] = useState<Condition | undefined>(truck?.condition);
  const [negotiable, setNegotiable] = useState(truck?.negotiable ?? false);
  const [serviceZones, setServiceZones] = useState<Zone[]>(truck?.serviceZones ?? defaultZones);
  const [photos, setPhotos] = useState<Photo[]>(truck ? truck.photoIds.map((id, index) => ({ id, url: truck.photoUrls[index] ?? "" })) : []);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: event.target.value });
  const marketplace = isMarketplace(mode);
  const machine = marketplace && vehicleClass === "machine";
  const unit = meterUnit(machine ? "machine" : "truck");
  // Modifications non enregistrées : comparées à l'état de départ du formulaire.
  const snapshot = JSON.stringify({ mode, form, vehicleClass, category, condition, negotiable, serviceZones, photos: photos.map((photo) => photo.id) });
  const [initial] = useState(snapshot);
  const { blocker, allow } = useLeaveGuard(snapshot !== initial);

  const chooseClass = (value: VehicleClass) => {
    setVehicleClass(value);
    if (category && !typesOfClass(value).includes(category)) setCategory(undefined);
  };
  const chooseMode = (value: ListingMode) => {
    setMode(value);
    // Le transport n'a que ses propres types (pas d'engins).
    if (!isMarketplace(value) && category && !isVehicleCategory(category)) setCategory(undefined);
  };

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    setError(null);
    try {
      for (const file of [...files].slice(0, MAX_PHOTOS - photos.length)) {
        const response = await fetch(await uploadUrl({ token }), { method: "POST", headers: { "Content-Type": file.type }, body: file });
        const { storageId } = (await response.json()) as { storageId: Id<"_storage"> };
        // Vérification côté serveur (vraie image, 5 Mo max) et inscription au nom du compte (audit H4).
        await registerUpload({ token, storageId });
        setPhotos((current) => [...current, { id: storageId, url: URL.createObjectURL(file) }]);
      }
    } catch (reason) {
      setError(errorMessage(reason, t));
    } finally {
      setUploading(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (marketplace && !vehicleClass) { setError(t.errors.incomplete_class ?? t.common.genericError); return; }
    if (!category) { setError(t.transporter.category); return; }
    const fields = {
      token, name: form.name, category, vehicleClass: marketplace ? vehicleClass : undefined, listingMode: mode, availability: form.availability as Availability,
      brand: form.brand || undefined, model: form.model || undefined, plate: form.plate || undefined, capacityTons: Number(form.capacityTons || 0),
      zone: form.zone as Zone, location: form.location, serviceZones,
      goods: mode === "sale" || machine ? [] : form.goods.split(",").map((good) => good.trim()).filter(Boolean),
      description: form.description, photoIds: photos.map((photo) => photo.id), // plus de champ WhatsApp : messagerie interne
      condition, conditionNotes: form.conditionNotes || undefined, year: toNumber(form.year), meter: toNumber(form.meter),
      priceDay: mode === "rental" ? toNumber(form.priceDay) : undefined,
      priceWeek: mode === "rental" ? toNumber(form.priceWeek) : undefined,
      priceMonth: mode === "rental" ? toNumber(form.priceMonth) : undefined,
      salePrice: mode === "sale" ? toNumber(form.salePrice) : undefined,
      negotiable: marketplace ? negotiable : undefined,
    };
    // Même contrôle que le serveur, pour un message immédiat.
    const [missing] = missingForMarketplace(fields);
    if (missing) { setError(t.errors[`incomplete_${missing}`] ?? t.common.genericError); return; }
    setBusy(true);
    setError(null);
    try {
      if (truck) await update({ ...fields, truckId: truck._id });
      else await create(fields);
      allow();
      onSaved();
    } catch (reason) {
      setError(errorMessage(reason, t));
    } finally {
      setBusy(false);
    }
  };

  const photoCard = <Card className="p-5 sm:p-6">
      {marketplace && <Step n={2} />}
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <p className="text-sm font-semibold">{marketplace ? t.market.photosTitle : t.transporter.photos}</p>
      {marketplace && <p className={cn("text-sm font-semibold", photos.length >= MIN_MARKETPLACE_PHOTOS ? "text-brand-700" : "text-harvest-700")}>
        {t.market.photoProgress(photos.length, MIN_MARKETPLACE_PHOTOS)}
      </p>}
    </div>
    {marketplace && <>
      <p className="mt-1 text-sm text-muted">{t.market.photosHint(MIN_MARKETPLACE_PHOTOS)}</p>
      <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {PHOTO_GUIDES.map((guide, index) => (
          <li key={guide} className={cn("flex items-center gap-2 rounded-xl border px-3 py-2 text-sm", index < photos.length ? "border-brand-200 bg-brand-50 text-brand-800" : "border-dashed border-line text-muted")}>
            {index < photos.length ? <CircleCheck className="size-4 shrink-0" aria-hidden="true" /> : <Camera className="size-4 shrink-0" aria-hidden="true" />}{t.market.photoGuides[guide]}
          </li>
        ))}
      </ul>
    </>}
    <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-6">
      {photos.map((photo, index) => (
        <div key={photo.id} className="relative overflow-hidden rounded-xl border border-line bg-brand-50">
          {photo.url && <img src={photo.url} alt="" width={160} height={160} decoding="async" className="aspect-square w-full object-cover" />}
          <button type="button" onClick={() => setPhotos(photos.filter((_, other) => other !== index))} aria-label={t.transporter.removePhoto}
            className="absolute right-1 top-1 grid size-8 place-items-center rounded-full bg-white text-ink shadow"><X className="size-4" aria-hidden="true" /></button>
        </div>
      ))}
      {photos.length < MAX_PHOTOS && <label className="grid aspect-square cursor-pointer place-items-center rounded-xl border border-dashed border-brand-200 bg-white text-center text-xs font-semibold text-brand-700 hover:bg-brand-50">
        <span className="grid place-items-center gap-1 p-2"><Camera className="size-6" aria-hidden="true" />{uploading ? t.transporter.uploading : t.transporter.addPhotos}</span>
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={uploading} onChange={(event) => void addPhotos(event.target.files)} />
      </label>}
    </div>
  </Card>;

  return <form onSubmit={submit} className="grid gap-6">
    {modes.length > 1 && <Card className="p-5 sm:p-6">
      <Step n={1} />
      <fieldset>
        <legend className="text-sm font-semibold">{t.market.modeTitle}</legend>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {modes.map((value) => (
            <button key={value} type="button" aria-pressed={mode === value} onClick={() => chooseMode(value)}
              className={cn("rounded-xl border p-4 text-left", mode === value ? "border-brand-800 bg-brand-800 text-white" : "border-line bg-white hover:border-brand-200")}>
              <span className="block font-semibold">{t.modes[value]}</span>
              <span className={cn("mt-1 block text-xs", mode === value ? "text-white/80" : "text-muted")}>{t.market.modeHints[value]}</span>
            </button>
          ))}
        </div>
      </fieldset>
      {marketplace && <p className="mt-4 flex gap-2 rounded-xl bg-brand-50 p-3 text-sm text-brand-900"><ShieldCheck className="size-5 shrink-0 text-brand-700" aria-hidden="true" />{t.market.privacyNote}</p>}
    </Card>}

    {/* Location / vente : « Camion » ou « Engin » (obligatoire), puis le type de cette catégorie. */}
    {marketplace && <Card className="p-5 sm:p-6">
      <fieldset>
        <legend className="text-sm font-semibold">{t.market.classTitle}</legend>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {VEHICLE_CLASSES.map((value) => {
            const Icon = classIcons[value];
            const selected = vehicleClass === value;
            return <button key={value} type="button" aria-pressed={selected} onClick={() => chooseClass(value)}
              className={cn("flex items-start gap-3 rounded-xl border p-4 text-left", selected ? "border-brand-800 bg-brand-800 text-white" : "border-line bg-white hover:border-brand-200")}>
              <Icon className={cn("mt-0.5 size-6 shrink-0", selected ? "text-harvest-300" : "text-brand-700")} aria-hidden="true" />
              <span>
                <span className="block font-semibold">{t.classes[value].one}</span>
                <span className={cn("mt-1 block text-xs", selected ? "text-white/80" : "text-muted")}>{t.market.classHints[value]}</span>
              </span>
            </button>;
          })}
        </div>
      </fieldset>
    </Card>}

    {marketplace
      ? vehicleClass && <Card className="p-5 sm:p-6">
          <CategoryPicker key={vehicleClass} types={typesOfClass(vehicleClass)} value={category} onChange={setCategory}
            title={t.catalog.typeTitle[vehicleClass]} hint={t.market.typeHint} />
        </Card>
      : <Card className="p-5 sm:p-6"><CategoryPicker value={category && isVehicleCategory(category) ? category : undefined} onChange={setCategory} /></Card>}

    {marketplace && photoCard}

    <Card className="grid gap-5 p-5 sm:p-6">
      {marketplace && <Step n={3} />}
      <Field id="truck-name" label={t.transporter.truckName}><Input id="truck-name" placeholder={t.transporter.truckNamePlaceholder} value={form.name} onChange={set("name")} required /></Field>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field id="truck-brand" label={`${t.transporter.brand} (${t.common.optional})`}><Input id="truck-brand" value={form.brand} onChange={set("brand")} /></Field>
        <Field id="truck-model" label={`${t.transporter.model} (${t.common.optional})`}><Input id="truck-model" value={form.model} onChange={set("model")} /></Field>
        <Field id="truck-plate" label={`${t.transporter.plate} (${t.common.optional})`}><Input id="truck-plate" value={form.plate} onChange={set("plate")} autoCapitalize="characters" /></Field>
        {/* Charge utile : camions seulement. */}
        {!machine && <Field id="truck-capacity" label={t.transporter.capacity}><Input id="truck-capacity" type="number" min="0" max="100" step="0.5" value={form.capacityTons} onChange={set("capacityTons")} required /></Field>}
      </div>
      <Field id="truck-availability" label={t.admin.status} className="sm:max-w-xs">
        <Select id="truck-availability" value={form.availability} onChange={set("availability")}>{AVAILABILITIES.map((value) => <option key={value} value={value}>{t.availability[value]}</option>)}</Select>
      </Field>
    </Card>

    {marketplace && <Card className="grid gap-5 p-5 sm:p-6">
      <Step n={4} />
      <fieldset>
        <legend className="text-sm font-semibold">{t.market.conditionTitle}</legend>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {CONDITIONS.map((value) => (
            <button key={value} type="button" aria-pressed={condition === value} onClick={() => setCondition(value)}
              className={cn("rounded-xl border p-3 text-left", condition === value ? "border-brand-800 bg-brand-50 ring-1 ring-brand-800" : "border-line bg-white hover:border-brand-200")}>
              <span className="block font-semibold">{t.market.conditions[value]}</span>
              <span className="block text-xs text-muted">{t.market.conditionHints[value]}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <Field id="truck-condition-notes" label={`${t.market.conditionNotes} (${t.common.optional})`}>
        <Textarea id="truck-condition-notes" rows={3} maxLength={1000} placeholder={t.market.conditionNotesPlaceholder} value={form.conditionNotes} onChange={set("conditionNotes")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="truck-year" label={`${t.market.year} (${t.common.optional})`}><Input id="truck-year" type="number" inputMode="numeric" min="1950" max="2100" value={form.year} onChange={set("year")} /></Field>
        <Field id="truck-meter" label={`${t.market.meterField[unit]} (${t.common.optional})`}><Input id="truck-meter" type="number" inputMode="numeric" min="0" value={form.meter} onChange={set("meter")} /></Field>
      </div>
    </Card>}

    <Card className="grid gap-5 p-5 sm:p-6">
      {marketplace && <Step n={5} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="truck-zone" label={t.transporter.zone}>
          <Select id="truck-zone" value={form.zone} onChange={set("zone")} required>
            <option value="">{t.producer.regionPlaceholder}</option>
            {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.label}</option>)}
          </Select>
        </Field>
        <Field id="truck-location" label={t.transporter.location}><Input id="truck-location" value={form.location} onChange={set("location")} required /></Field>
      </div>
      <Chips label={marketplace ? t.market.regionsField[mode === "sale" ? "sale" : "rental"] : t.transporter.serviceZones} options={zones} selected={serviceZones}
        onToggle={(zone) => setServiceZones(serviceZones.includes(zone) ? serviceZones.filter((item) => item !== zone) : [...serviceZones, zone])} />
      {mode !== "sale" && !machine && <Field id="truck-goods" label={t.transporter.goods}><Input id="truck-goods" value={form.goods} onChange={set("goods")} /></Field>}
      <Field id="truck-description" label={t.transporter.description}><Textarea id="truck-description" rows={4} value={form.description} onChange={set("description")} /></Field>
    </Card>

    {marketplace && <Card className="grid gap-4 p-5 sm:p-6">
      <Step n={6} />
      <p className="text-sm font-semibold">{t.market.priceTitle}</p>
      {mode === "rental"
        ? <><div className="grid gap-4 sm:grid-cols-3">
            <Field id="truck-price-day" label={t.market.priceDay}><Input id="truck-price-day" type="number" inputMode="numeric" min="0" step="500" value={form.priceDay} onChange={set("priceDay")} required /></Field>
            <Field id="truck-price-week" label={`${t.market.priceWeek} (${t.common.optional})`}><Input id="truck-price-week" type="number" inputMode="numeric" min="0" step="500" value={form.priceWeek} onChange={set("priceWeek")} /></Field>
            <Field id="truck-price-month" label={`${t.market.priceMonth} (${t.common.optional})`}><Input id="truck-price-month" type="number" inputMode="numeric" min="0" step="500" value={form.priceMonth} onChange={set("priceMonth")} /></Field>
          </div>
          <label className="flex min-h-12 items-center gap-3 rounded-xl border border-line bg-white px-4 text-sm font-semibold">
            <input type="checkbox" className="size-5 accent-[var(--color-brand-800)]" checked={negotiable} onChange={(event) => setNegotiable(event.target.checked)} />
            {t.market.negotiableRentalField}
          </label></>
        : <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
            <Field id="truck-sale-price" label={t.market.salePrice}><Input id="truck-sale-price" type="number" inputMode="numeric" min="0" step="1000" value={form.salePrice} onChange={set("salePrice")} required /></Field>
            <label className="flex min-h-12 items-center gap-3 rounded-xl border border-line bg-white px-4 text-sm font-semibold">
              <input type="checkbox" className="size-5 accent-[var(--color-brand-800)]" checked={negotiable} onChange={(event) => setNegotiable(event.target.checked)} />
              {t.market.negotiableField}
            </label>
          </div>}
      {/* Prix demandé − commission AgroTrucks = ce que reçoit le propriétaire (location : par jour). */}
      <PayoutLine activity={commissionActivity(mode === "sale" ? "sale" : "rental", vehicleClass)} price={toNumber(mode === "sale" ? form.salePrice : form.priceDay)} />
    </Card>}

    {!marketplace && photoCard}

    {error && <FormMessage>{error}</FormMessage>}
    <FormActions busy={busy || uploading} saveLabel={truck ? t.common.save : t.transporter.publishTruck} onBack={onBack}
      deleteLabel={deleteLabel} confirmDeleteLabel={t.transporter.confirmDelete}
      onDelete={onDelete && (async () => { allow(); await onDelete(); })} />
    <LeavePrompt blocker={blocker} />
  </form>;
}
