import JsBarcode from "jsbarcode"
import QRCode from "qrcode"

/** Label stock size. Change both values to match the sticker roll in the printer. */
const STICKER_WIDTH_MM = 100
const STICKER_HEIGHT_MM = 75

export type StickerData = {
  batchId: string
  drumNumber?: string
  customer?: string
  cableProfile?: string
  fiberType?: string
  sfgStage?: string
  otdrLengthKm?: string | number | null
  status: "PASS" | "PENDING"
  operator?: string
  remarks?: string
  printedAt: string
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")

const hasValue = (value?: string | number | null): value is string | number =>
  value !== undefined && value !== null && value !== ""

const show = (value?: string | number | null) => (hasValue(value) ? escapeHtml(String(value)) : "-")

/** Code 128 barcode of the batch id as SVG markup. Throws if the id has characters Code 128 cannot hold. */
function batchBarcodeSvg(batchId: string): string {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
  JsBarcode(svg, batchId, {
    format: "CODE128",
    width: 1.6,
    height: 38,
    margin: 0,
    displayValue: false,
  })
  return svg.outerHTML
}

/** Plain text so any phone or handheld scanner can read it without our app. */
function qrText(data: StickerData): string {
  return [
    `Batch: ${data.batchId}`,
    data.drumNumber && `Drum: ${data.drumNumber}`,
    data.customer && `Customer: ${data.customer}`,
    data.cableProfile && `Cable Profile: ${data.cableProfile}`,
    data.fiberType && `Fiber Type: ${data.fiberType}`,
    data.sfgStage && `SFG Stage: ${data.sfgStage}`,
    hasValue(data.otdrLengthKm) && `OTDR Length: ${data.otdrLengthKm} km`,
    `Status: ${data.status}`,
    data.operator && `Operator: ${data.operator}`,
    `Printed: ${data.printedAt}`,
    data.remarks && `Remarks: ${data.remarks}`,
  ]
    .filter(Boolean)
    .join("\n")
}

async function stickerHtml(data: StickerData): Promise<string> {
  const barcode = batchBarcodeSvg(data.batchId)
  const qr = await QRCode.toString(qrText(data), { type: "svg", margin: 0, errorCorrectionLevel: "M" })

  const row = (label: string, value?: string | number | null) =>
    `<div class="row"><span class="k">${label}</span><span class="v">${show(value)}</span></div>`

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Sticker ${escapeHtml(data.batchId)}</title>
<style>
  @page { size: ${STICKER_WIDTH_MM}mm ${STICKER_HEIGHT_MM}mm; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${STICKER_WIDTH_MM}mm; height: ${STICKER_HEIGHT_MM}mm; }
  body {
    font-family: Arial, Helvetica, sans-serif;
    color: #000;
    padding: 2.5mm 3mm;
    display: flex;
    flex-direction: column;
    gap: 1.5mm;
    overflow: hidden;
  }
  .head { display: flex; justify-content: space-between; align-items: center; border-bottom: 0.3mm solid #000; padding-bottom: 1mm; }
  .title { font-size: 3.4mm; font-weight: 700; }
  .status { font-size: 3mm; font-weight: 700; border: 0.3mm solid #000; padding: 0.3mm 1.5mm; }
  .main { display: flex; gap: 2.5mm; flex: 1; min-height: 0; }
  .info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.6mm; }
  .batch { font-size: 3.6mm; font-weight: 700; }
  .barcode svg { width: 100%; height: 9mm; display: block; }
  .row { display: flex; font-size: 2.6mm; line-height: 1.25; }
  .k { width: 19mm; flex-shrink: 0; font-weight: 700; }
  .v { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .qr svg { width: 26mm; height: 26mm; display: block; }
  .remarks { font-size: 2.6mm; line-height: 1.25; border-top: 0.3mm solid #000; padding-top: 1mm; max-height: 9mm; overflow: hidden; }
  .remarks b { margin-right: 1mm; }
</style>
</head>
<body>
  <div class="head">
    <span class="title">HFCL - OTDR Test</span>
    <span class="status">${data.status}</span>
  </div>
  <div class="main">
    <div class="info">
      <div class="batch">BATCH ID: ${escapeHtml(data.batchId)}</div>
      <div class="barcode">${barcode}</div>
      ${row("Drum No.", data.drumNumber)}
      ${row("Customer", data.customer)}
      ${row("Cable Profile", data.cableProfile)}
      ${row("Fiber / Stage", [data.fiberType, data.sfgStage].filter(Boolean).join(" / "))}
      ${row("OTDR Length", hasValue(data.otdrLengthKm) ? `${data.otdrLengthKm} km` : "")}
      ${row("Operator", data.operator)}
      ${row("Date", data.printedAt)}
    </div>
    <div class="qr">${qr}</div>
  </div>
  <div class="remarks"><b>Remarks:</b>${show(data.remarks)}</div>
</body>
</html>`
}

/**
 * Prints the sticker from a hidden iframe so the app page itself is not
 * restyled for print. The browser's print dialog lets the operator pick the
 * label printer.
 */
export async function printSticker(data: StickerData): Promise<void> {
  const html = await stickerHtml(data)

  await new Promise<void>((resolve, reject) => {
    const iframe = document.createElement("iframe")
    iframe.setAttribute("aria-hidden", "true")
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0"

    let removed = false
    const remove = () => {
      if (removed) return
      removed = true
      iframe.remove()
    }

    iframe.onload = () => {
      const win = iframe.contentWindow
      if (!win) {
        remove()
        reject(new Error("Could not open the print view."))
        return
      }
      win.addEventListener("afterprint", () => setTimeout(remove, 500), { once: true })
      win.focus()
      win.print()
      // Fallback for browsers that never fire afterprint.
      setTimeout(remove, 60000)
      resolve()
    }

    iframe.srcdoc = html
    document.body.appendChild(iframe)
  })
}
