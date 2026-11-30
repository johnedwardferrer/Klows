"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FoodArt } from "@/components/food-art";
import { Icon } from "@/components/icons";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";
import { SettingRow, Switch } from "@/components/ui/switch";
import { TextAreaField, TextField } from "@/components/ui/text-field";
import { TopBar } from "@/components/ui/top-bar";
import { useVendor } from "@/components/vendor/vendor-provider";
import { CATEGORIES, categoryOf } from "@/lib/categories";
import { createClient } from "@/lib/supabase/client";
import {
  EMOJI_CHOICES,
  MAX_PHOTO_BYTES,
  PHOTO_BUCKET,
  PHOTO_TYPES,
  checkProduct,
  photoFileProblem,
  type FieldErrors,
  type ProductField,
  type ProductInput,
} from "@/lib/vendor-store";
import { toDraft, type GroupDraft, type OptionGroup } from "@/lib/product-options";
import type { Product } from "@/lib/vendors";
import { deleteProduct, discardUploadedPhoto, saveProduct } from "../actions";
import { OptionsEditor } from "./options-editor";

// Phone photos are often several MB: shrink to at most 1200 px (JPEG) before uploading.
// Falls back to the original file when the browser can't do it.
async function shrinkPhoto(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (blob && blob.size < file.size) return blob;
  } catch {
    // Use the original file.
  }
  return file;
}

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export function ProductForm({ product, groups = [] }: { product: Product | null; groups?: OptionGroup[] }) {
  const router = useRouter();
  const { userId } = useVendor();
  const [values, setValues] = useState<ProductInput>({
    name: product?.name ?? "",
    description: product?.description ?? "",
    price: product ? String(product.price) : "",
    category: product?.category ?? "rice",
    emoji: product?.emoji ?? "🍛",
    is_available: product?.is_available ?? true,
    popular: product?.popular ?? false,
  });
  const [optionGroups, setOptionGroups] = useState<GroupDraft[]>(() => groups.map(toDraft));
  const [errors, setErrors] = useState<FieldErrors<ProductField>>({});
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  // Photo: the saved URL, a newly picked file (uploaded on Save), or none.
  const [photoUrl, setPhotoUrl] = useState<string | null>(product?.photo_url ?? null);
  const [photoFile, setPhotoFile] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const set = <K extends keyof ProductInput>(key: K, value: ProductInput[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  async function pickPhoto(file: File | undefined) {
    setPhotoError("");
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      setPhotoError(photoFileProblem(file)!);
      return;
    }
    const blob = await shrinkPhoto(file);
    const problem = photoFileProblem({ type: blob.type || file.type, size: blob.size });
    if (problem) {
      setPhotoError(problem);
      return;
    }
    setPhotoFile(blob);
    setPreview(URL.createObjectURL(blob));
  }

  function removePhoto() {
    setPhotoFile(null);
    setPreview(null);
    setPhotoUrl(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    const checked = checkProduct(values);
    if (!checked.ok) {
      setErrors(checked.errors);
      setMessage("Check the fields marked in red.");
      return;
    }
    setSaving(true);
    let finalUrl = photoUrl;
    let uploaded: string | null = null;
    try {
      if (photoFile) {
        // The vendor's own folder; the Storage policy refuses any other.
        const type = photoFile.type || "image/jpeg";
        const path = `${userId}/${crypto.randomUUID()}.${EXT[type] ?? "jpg"}`;
        const supabase = createClient();
        const { error } = await supabase.storage
          .from(PHOTO_BUCKET)
          .upload(path, photoFile, { contentType: type, upsert: false });
        if (error) {
          console.error("Photo upload failed:", error.message);
          setPhotoError("We couldn't upload the photo. Try again, or save without a photo.");
          setSaving(false);
          return;
        }
        uploaded = supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;
        finalUrl = uploaded;
      }
      const res = await saveProduct(product?.id ?? null, values, finalUrl, optionGroups);
      if (!res.ok) {
        if (uploaded) void discardUploadedPhoto(uploaded);
        setErrors(res.errors ?? {});
        setMessage(res.message);
        setSaving(false);
        return;
      }
      router.push("/vendor/products");
      router.refresh();
    } catch {
      if (uploaded) void discardUploadedPhoto(uploaded).catch(() => {});
      setMessage("We couldn't save the product. Check your connection and try again.");
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!product) return;
    setSaving(true);
    try {
      const res = await deleteProduct(product.id);
      if (!res.ok) {
        setMessage(res.message);
        setSaving(false);
        setConfirmDelete(false);
        return;
      }
      router.push("/vendor/products");
      router.refresh();
    } catch {
      setMessage("We couldn't remove the product. Check your connection and try again.");
      setSaving(false);
      setConfirmDelete(false);
    }
  }

  const tone = categoryOf(values.category)?.tone ?? "mint";
  const shownPhoto = preview ?? photoUrl;

  return (
    <main>
      <TopBar title={product ? "Edit product" : "Add product"} fallback="/vendor/products" />
      <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-4 px-4 pt-4 pb-6">
        <section className="grid gap-4 rounded-card bg-surface p-4 shadow-card">
          <TextField
            label="Product name"
            name="name"
            value={values.name}
            onChange={(e) => set("name", e.target.value)}
            maxLength={60}
            placeholder="For example: Chicken adobo with rice"
            error={errors.name}
          />
          <TextAreaField
            label="Description"
            name="description"
            value={values.description}
            onChange={(e) => set("description", e.target.value)}
            maxLength={200}
            placeholder="What's in it and how big is the serving?"
            error={errors.description}
          />
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Price (₱)"
              name="price"
              inputMode="decimal"
              value={String(values.price)}
              onChange={(e) => set("price", e.target.value)}
              placeholder="120"
              error={errors.price}
            />
            <div className="grid min-w-0 gap-1.5">
              <label htmlFor="category" className="text-[13.5px] font-semibold">
                Category
              </label>
              <select
                id="category"
                name="category"
                value={values.category}
                onChange={(e) => set("category", e.target.value)}
                className="min-h-[50px] w-full min-w-0 rounded-btn border-[1.5px] border-line bg-bg px-3 text-base outline-none focus:border-primary focus:ring-4 focus:ring-primary-soft"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {errors.category && <p className="text-[12.5px] font-semibold text-error-ink">{errors.category}</p>}
            </div>
          </div>
        </section>

        <section className="grid gap-3 rounded-card bg-surface p-4 shadow-card">
          <h2 className="text-[17px] font-bold">Photo</h2>
          <div className="flex items-center gap-4">
            <FoodArt emoji={values.emoji} tone={tone} photoUrl={shownPhoto} className="w-24" />
            <div className="grid flex-1 gap-2">
              <label className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-btn bg-surface px-4 font-bold text-primary ring-[1.5px] ring-primary ring-inset">
                <Icon name="camera" className="h-5 w-5" />
                {shownPhoto ? "Change photo" : "Add photo"}
                <input
                  ref={fileInput}
                  type="file"
                  accept={PHOTO_TYPES.join(",")}
                  className="sr-only"
                  data-testid="photo-input"
                  onChange={(e) => pickPhoto(e.target.files?.[0])}
                />
              </label>
              {shownPhoto && (
                <Button type="button" variant="neutral" className="min-h-11" onClick={removePhoto}>
                  Remove photo
                </Button>
              )}
            </div>
          </div>
          {photoError ? (
            <p className="text-[13px] font-semibold text-error-ink" role="alert">
              {photoError}
            </p>
          ) : (
            <p className="text-[12.5px] text-muted">
              JPG, PNG or WebP, up to {MAX_PHOTO_BYTES / 1024 / 1024} MB. Without a photo, customers see the picture below.
            </p>
          )}
          <fieldset>
            <legend className="mb-1.5 text-[13.5px] font-semibold">Picture (when there&apos;s no photo)</legend>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-1.5">
              {EMOJI_CHOICES.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  aria-label={`Use ${emoji}`}
                  aria-pressed={values.emoji === emoji}
                  onClick={() => set("emoji", emoji)}
                  className={`grid aspect-square min-h-11 place-items-center rounded-btn text-[22px] ${
                    values.emoji === emoji ? "bg-primary-soft ring-2 ring-primary ring-inset" : "bg-bg"
                  }`}
                >
                  {emoji}
                </button>
              ))}
            </div>
            {errors.emoji && <p className="mt-1 text-[12.5px] font-semibold text-error-ink">{errors.emoji}</p>}
          </fieldset>
        </section>

        <OptionsEditor groups={optionGroups} onChange={setOptionGroups} />

        <section className="rounded-card bg-surface px-4 py-1 shadow-card">
          <SettingRow title="Available to order" text="Turn off when you run out.">
            <Switch checked={values.is_available} onChange={(v) => set("is_available", v)} label="Available to order" />
          </SettingRow>
          <SettingRow title="Popular" text="Customers nearby see it under Popular food on Home.">
            <Switch checked={values.popular} onChange={(v) => set("popular", v)} label="Popular" />
          </SettingRow>
        </section>

        {message && <Notice tone="error">{message}</Notice>}

        <Button type="submit" block disabled={saving}>
          {saving ? "Saving…" : product ? "Save changes" : "Add product"}
        </Button>
        {product && (
          <Button type="button" block variant="secondary" disabled={saving} onClick={() => setConfirmDelete(true)}>
            <Icon name="trash" className="h-5 w-5" />
            Remove product
          </Button>
        )}
      </form>

      {product && (
        <BottomSheet open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Remove this product?">
          <p className="mb-5 text-muted">
            {product.name} will be taken off your menu. Past orders keep their details. To hide it for a while
            instead, turn off &quot;Available to order&quot;.
          </p>
          <div className="grid gap-2.5">
            <Button block onClick={onDelete} disabled={saving}>
              {saving ? "Removing…" : "Yes, remove product"}
            </Button>
            <Button block variant="neutral" onClick={() => setConfirmDelete(false)}>
              Keep product
            </Button>
          </div>
        </BottomSheet>
      )}
    </main>
  );
}
