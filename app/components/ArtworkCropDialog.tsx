"use client"

import { useEffect, useId, useRef, useState } from "react"
import { Check, Crop, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react"

const OUTPUT_SIZE = 3000
const DEFAULT_VIEWPORT_SIZE = 320
const MIN_ZOOM = 1
const MAX_ZOOM = 3

export interface CroppedArtworkResult {
  blob: Blob
  previewUrl: string
  width: number
  height: number
  originalName: string
}

interface ArtworkCropDialogProps {
  file: File
  imageUrl: string
  onConfirm: (result: CroppedArtworkResult) => void
  onCancel: () => void
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function getBaseDisplaySize(nat: { w: number; h: number }, vpSize: number) {
  const scale = Math.max(vpSize / nat.w, vpSize / nat.h)
  return { width: nat.w * scale, height: nat.h * scale }
}

export function ArtworkCropDialog({
  file,
  imageUrl,
  onConfirm,
  onCancel,
}: ArtworkCropDialogProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const imgElementRef = useRef<HTMLImageElement | null>(null)

  const [viewportSize, setViewportSize] = useState(DEFAULT_VIEWPORT_SIZE)
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const [isExporting, setIsExporting] = useState(false)

  const dragStartRef = useRef<{
    pointerX: number
    pointerY: number
    offsetX: number
    offsetY: number
  } | null>(null)

  // Open native modal dialog when mounted
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (!dialog.open) {
      dialog.showModal()
    }
    return () => {
      if (dialog.open) {
        dialog.close()
      }
    }
  }, [])

  // Keep viewport width in sync for responsive screens
  useEffect(() => {
    const vp = viewportRef.current
    if (!vp) return
    const updateSize = () => {
      if (vp.clientWidth > 0) {
        setViewportSize(vp.clientWidth)
      }
    }
    updateSize()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(updateSize)
    observer.observe(vp)
    return () => observer.disconnect()
  }, [])

  const clampOffset = (
    nextX: number,
    nextY: number,
    currentZoom: number,
    nat = naturalSize
  ) => {
    if (!nat) return { x: 0, y: 0 }
    const base = getBaseDisplaySize(nat, viewportSize)
    const maxX = Math.max(0, (base.width * currentZoom - viewportSize) / 2)
    const maxY = Math.max(0, (base.height * currentZoom - viewportSize) / 2)
    return {
      x: clamp(nextX, -maxX, maxX),
      y: clamp(nextY, -maxY, maxY),
    }
  }

  const handleZoomChange = (nextZoom: number) => {
    const clampedZoom = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM)
    setZoom(clampedZoom)
    setOffset(prev => clampOffset(prev.x, prev.y, clampedZoom))
  }

  const handleReset = () => {
    setZoom(1)
    setOffset({ x: 0, y: 0 })
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!naturalSize) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setIsDragging(true)
    dragStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      offsetX: offset.x,
      offsetY: offset.y,
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current) return
    const dx = e.clientX - dragStartRef.current.pointerX
    const dy = e.clientY - dragStartRef.current.pointerY
    setOffset(
      clampOffset(
        dragStartRef.current.offsetX + dx,
        dragStartRef.current.offsetY + dy,
        zoom
      )
    )
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    setIsDragging(false)
    dragStartRef.current = null
  }

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!naturalSize) return
    e.preventDefault()
    const delta = e.deltaY > 0 ? -0.1 : 0.1
    handleZoomChange(zoom + delta)
  }

  const handleDialogClose = () => {
    const dialog = dialogRef.current
    if (!dialog) return
    const value = dialog.returnValue
    dialog.returnValue = ""
    if (value !== "confirmed") {
      onCancel()
    }
  }

  const handleConfirmCrop = async () => {
    if (!naturalSize || !imgElementRef.current || isExporting) return
    setIsExporting(true)

    try {
      const base = getBaseDisplaySize(naturalSize, viewportSize)
      const dispW = base.width * zoom
      const dispH = base.height * zoom

      const imgLeft = (viewportSize - dispW) / 2 + offset.x
      const imgTop = (viewportSize - dispH) / 2 + offset.y

      const srcX = clamp((-imgLeft / dispW) * naturalSize.w, 0, naturalSize.w)
      const srcY = clamp((-imgTop / dispH) * naturalSize.h, 0, naturalSize.h)
      const srcW = clamp((viewportSize / dispW) * naturalSize.w, 1, naturalSize.w - srcX)
      const srcH = clamp((viewportSize / dispH) * naturalSize.h, 1, naturalSize.h - srcY)

      const canvas = document.createElement("canvas")
      canvas.width = OUTPUT_SIZE
      canvas.height = OUTPUT_SIZE
      const ctx = canvas.getContext("2d")
      if (!ctx) throw new Error("Canvas 2D unavailable")

      ctx.fillStyle = "#000000"
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE)
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = "high"
      ctx.drawImage(
        imgElementRef.current,
        srcX,
        srcY,
        srcW,
        srcH,
        0,
        0,
        OUTPUT_SIZE,
        OUTPUT_SIZE
      )

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          b => (b ? resolve(b) : reject(new Error("Failed to encode JPEG"))),
          "image/jpeg",
          0.94
        )
      })

      const previewCanvas = document.createElement("canvas")
      previewCanvas.width = 240
      previewCanvas.height = 240
      const pCtx = previewCanvas.getContext("2d")
      if (pCtx) {
        pCtx.drawImage(canvas, 0, 0, 240, 240)
      }
      const previewUrl = previewCanvas.toDataURL("image/jpeg", 0.85)

      if (dialogRef.current?.open) {
        dialogRef.current.close("confirmed")
      }
      onConfirm({
        blob,
        previewUrl,
        width: OUTPUT_SIZE,
        height: OUTPUT_SIZE,
        originalName: file.name,
      })
    } catch (err) {
      console.error("Crop export failed:", err)
      setIsExporting(false)
    }
  }

  const baseSize = naturalSize ? getBaseDisplaySize(naturalSize, viewportSize) : null

  return (
    <dialog
      ref={dialogRef}
      className="crop-dialog"
      aria-labelledby={titleId}
      onClose={handleDialogClose}
      dir="rtl"
      {...({ closedby: "closerequest" } as Record<string, string>)}
    >
      <div className="bg-[#121212] border border-white/10 rounded-[2rem] p-5 md:p-6 shadow-2xl text-white w-full space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Crop className="w-4 h-4 text-[#FF8800]" />
            <h1 id={titleId} className="text-sm font-black tracking-wide">
              חיתוך עטיפה ל-3000×3000 JPEG
            </h1>
          </div>
          <form method="dialog">
            <button
              type="submit"
              value="cancel"
              aria-label="סגור"
              className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/60 hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </form>
        </div>

        <p className="text-xs text-white/50 leading-relaxed">
          גרור את התמונה והגדל/הקטן כדי למסגר בדיוק לריבוע. הקובץ ייוצא אוטומטית בפורמט{" "}
          <span className="text-white/80 font-bold" dir="ltr">
            3000×3000 JPEG
          </span>{" "}
          המתאים להפי&quot;ל ולכל חנויות הסטרימינג.
        </p>

        {/* Square Interactive Crop Viewport */}
        <div className="flex justify-center">
          <div
            ref={viewportRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            className={`relative w-full max-w-[320px] aspect-square rounded-2xl overflow-hidden bg-black border-2 border-[#FF8800]/70 select-none touch-none ${
              isDragging ? "cursor-grabbing" : "cursor-grab"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgElementRef}
              src={imageUrl}
              alt="תצוגה מקדימה לחיתוך עטיפה"
              draggable={false}
              onLoad={e => {
                const img = e.currentTarget
                setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight })
                setZoom(1)
                setOffset({ x: 0, y: 0 })
              }}
              style={
                baseSize
                  ? {
                      width: `${baseSize.width * zoom}px`,
                      height: `${baseSize.height * zoom}px`,
                      transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px)`,
                    }
                  : { opacity: 0 }
              }
              className="absolute top-1/2 left-1/2 max-w-none pointer-events-none select-none"
            />

            {/* Rule-of-thirds subtle grid */}
            <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
              {Array.from({ length: 9 }).map((_, idx) => (
                <div key={idx} className="border border-white/15" />
              ))}
            </div>
          </div>
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center gap-3 px-1" dir="ltr">
          <button
            type="button"
            onClick={() => handleZoomChange(zoom - 0.15)}
            aria-label="הקטן"
            className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition-colors"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={zoom}
            onChange={e => handleZoomChange(parseFloat(e.target.value))}
            aria-label="זום"
            className="flex-1 accent-[#FF8800] cursor-pointer"
          />
          <button
            type="button"
            onClick={() => handleZoomChange(zoom + 0.15)}
            aria-label="הגדל"
            className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-white/70 hover:text-white transition-colors"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleReset}
            title="איפוס מסגור"
            aria-label="איפוס מסגור"
            className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 hover:text-white transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            autoFocus
            disabled={!naturalSize || isExporting}
            onClick={handleConfirmCrop}
            className="flex-1 py-3.5 rounded-xl bg-[#FF8800] hover:bg-[#ff941a] disabled:opacity-40 text-white font-black text-xs tracking-wide flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <Check className="w-4 h-4" />
            {isExporting ? "מייצר 3000×3000 JPEG..." : "אשר עטיפה (3000×3000)"}
          </button>
          <form method="dialog">
            <button
              type="submit"
              value="cancel"
              disabled={isExporting}
              className="px-4 py-3.5 rounded-xl bg-white/5 hover:bg-white/10 text-white/70 hover:text-white text-xs font-bold transition-colors cursor-pointer"
            >
              ביטול
            </button>
          </form>
        </div>
      </div>
    </dialog>
  )
}
