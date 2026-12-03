import { useId } from "react"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import {
  ACQUISITION_METHODS,
  AUTHENTICITY,
  SOURCE_TYPES,
  USAGE_PERMISSIONS,
  permissionNoteHint,
} from "@/lib/document-provenance.js"

/**
 * The four facts recorded for every reference document: its source, how it was acquired, how it
 * is known to be genuine and on what basis REBYU may use it.
 */
export function DocumentProvenanceFields({ value, onChange, disabled }) {
  const id = useId()
  const set = (field) => (next) => onChange({ ...value, [field]: next })
  const setText = (field) => (event) => onChange({ ...value, [field]: event.target.value })
  const noteHint = permissionNoteHint(value.usagePermission)

  return (
      <div className="grid gap-3 sm:grid-cols-2">
        <Choice id={`${id}-type`} label="Source" value={value.sourceType} options={SOURCE_TYPES}
                onChange={set("sourceType")} disabled={disabled} placeholder="Who produced it?" />

        <div className="space-y-1.5">
          <Label htmlFor={`${id}-publisher`} className="text-xs">
            Publisher or issuer{value.sourceType === "AUTHORED" ? " (optional)" : ""}
          </Label>
          <Input id={`${id}-publisher`} value={value.publisher} onChange={setText("publisher")}
                 disabled={disabled} placeholder="e.g. IPA / ITPEC" maxLength={255} />
        </div>

        <Choice id={`${id}-acq`} label="Acquisition method" value={value.acquisitionMethod}
                options={ACQUISITION_METHODS} onChange={set("acquisitionMethod")} disabled={disabled}
                placeholder="How was it obtained?" />

        <div className="space-y-1.5">
          <Label htmlFor={`${id}-url`} className="text-xs">
            Source address{value.acquisitionMethod === "PUBLIC_DOWNLOAD" ? "" : " (optional)"}
          </Label>
          <Input id={`${id}-url`} type="url" value={value.sourceUrl} onChange={setText("sourceUrl")}
                 disabled={disabled} placeholder="https://" maxLength={1000} />
        </div>

        <Choice id={`${id}-auth`} label="Authenticity" value={value.authenticity} options={AUTHENTICITY}
                onChange={set("authenticity")} disabled={disabled} placeholder="How is it known to be genuine?" />

        <div className="space-y-1.5">
          <Label htmlFor={`${id}-date`} className="text-xs">Date obtained (optional)</Label>
          <Input id={`${id}-date`} type="date" value={value.obtainedOn} onChange={setText("obtainedOn")}
                 disabled={disabled} max={new Date().toISOString().slice(0, 10)} />
        </div>

        <Choice id={`${id}-perm`} label="Usage permission" value={value.usagePermission}
                options={USAGE_PERMISSIONS} onChange={set("usagePermission")} disabled={disabled}
                placeholder="On what basis may REBYU use it?" />

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor={`${id}-note`} className="text-xs">
            Permission details{noteHint ? "" : " (optional)"}
          </Label>
          <Textarea id={`${id}-note`} rows={2} value={value.permissionNote} onChange={setText("permissionNote")}
                    disabled={disabled} placeholder={noteHint ?? "Licence, terms page, or who gave permission"} />
        </div>
      </div>
  )
}

function Choice({ id, label, value, options, onChange, disabled, placeholder }) {
  return (
      <div className="space-y-1.5">
        <Label htmlFor={id} className="text-xs">{label}</Label>
        <Select value={value || undefined} onValueChange={onChange} disabled={disabled}>
          <SelectTrigger id={id} className="w-full">
            <SelectValue placeholder={placeholder} />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
  )
}
