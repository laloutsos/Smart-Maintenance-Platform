import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { createAsset, updateAsset } from "../services/api";
import type { Asset, AssetInput } from "../services/api";

const assetFields = [
  { name: "name", label: "Name", maxLength: 100 },
  { name: "asset_type", label: "Equipment type", maxLength: 50 },
  { name: "location", label: "Location", maxLength: 100 },
] as const;

export function AssetForm({ asset, onSaved }: { asset?: Asset; onSaved: (asset: Asset) => void }) {
  const nameInput = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    nameInput.current?.focus();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) {
      return;
    }

    const form = new FormData(event.currentTarget);
    const data: AssetInput = {
      name: String(form.get("name") ?? "").trim(),
      asset_type: String(form.get("asset_type") ?? "").trim(),
      location: String(form.get("location") ?? "").trim(),
    };
    if (assetFields.some(({ name }) => !data[name])) {
      setError("Enter a name, equipment type, and location.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const saved = asset ? await updateAsset(asset.id, data) : await createAsset(data);
      onSaved(saved);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not save equipment.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="asset-form" onSubmit={submit} onChange={() => setError("")}>
      <fieldset disabled={saving}>
        {assetFields.map(({ name, label, maxLength }) => (
          <label key={name}>
            {label}
            <input
              ref={name === "name" ? nameInput : undefined}
              name={name}
              defaultValue={asset?.[name] ?? ""}
              maxLength={maxLength}
              required
            />
          </label>
        ))}
        <button type="submit" className="button button-primary">
          {saving ? "Saving..." : asset ? "Save changes" : "Add asset"}
        </button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
