"use client"

import { useRef, useState } from "react"
import {
  Music,
  User,
  Calendar,
  Share2,
  Upload,
  CheckCircle2,
  Crop,
  Plus,
  Trash2,
  ShieldAlert,
} from "lucide-react"
import JSZip from "jszip"
import { ArtworkCropDialog, type CroppedArtworkResult } from "./components/ArtworkCropDialog"

interface AdditionalArtist {
  id: string
  name: string
  englishSpelling: string
  role: "primary" | "featured"
  instagram: string
  spotifyPage: string
  appleMusicPage: string
}

interface ProcessedArtistPhoto {
  blob: Blob
  previewUrl: string
  ext: string
  originalName: string
}

function sanitizeFilename(input: string, fallback: string) {
  const cleaned = input
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
    .replace(/\s+/g, " ")
  return cleaned || fallback
}

function formatDateHebrew(isoDate: string) {
  if (!isoDate || !isoDate.includes("-")) return isoDate || "לא צוין"
  const [y, m, d] = isoDate.split("-")
  return `${d}.${m}.${y} (${isoDate})`
}

async function convertImageToJpeg(file: File, maxDimension = 3000): Promise<ProcessedArtistPhoto> {
  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error("Image decode failed"))
      el.src = objectUrl
    })

    const longest = Math.max(img.naturalWidth, img.naturalHeight)
    const scale = longest > maxDimension ? maxDimension / longest : 1
    const targetW = Math.max(1, Math.round(img.naturalWidth * scale))
    const targetH = Math.max(1, Math.round(img.naturalHeight * scale))

    const canvas = document.createElement("canvas")
    canvas.width = targetW
    canvas.height = targetH
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("Canvas 2D unavailable")

    ctx.fillStyle = "#000000"
    ctx.fillRect(0, 0, targetW, targetH)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = "high"
    ctx.drawImage(img, 0, 0, targetW, targetH)

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        b => (b ? resolve(b) : reject(new Error("JPEG encode failed"))),
        "image/jpeg",
        0.92
      )
    })

    const previewCanvas = document.createElement("canvas")
    const pScale = 160 / Math.max(targetW, targetH)
    previewCanvas.width = Math.max(1, Math.round(targetW * pScale))
    previewCanvas.height = Math.max(1, Math.round(targetH * pScale))
    const pCtx = previewCanvas.getContext("2d")
    if (pCtx) {
      pCtx.drawImage(canvas, 0, 0, previewCanvas.width, previewCanvas.height)
    }

    return {
      blob,
      previewUrl: previewCanvas.toDataURL("image/jpeg", 0.85),
      ext: "jpg",
      originalName: file.name,
    }
  } catch {
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg"
    return {
      blob: file,
      previewUrl: "",
      ext,
      originalName: file.name,
    }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

export default function StormFormApp() {
  const artworkInputRef = useRef<HTMLInputElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)

  const [formData, setFormData] = useState({
    songName: "",
    artistName: "",
    artistEnglishSpelling: "",
    genre: "",
    explicit: false,
    instagram: "",
    spotifyPage: "",
    appleMusicPage: "",
    tiktokPage: "",
    youtubePage: "",
    writer: "",
    composer: "",
    arranger: 'דייויד "deVee" בן דוד',
    lyrics: "",
    releaseDate: "",
    tiktokTiming: "",
  })

  const [additionalArtists, setAdditionalArtists] = useState<AdditionalArtist[]>([])

  // Cover artwork state (original file kept so user can re-crop anytime)
  const [rawArtworkFile, setRawArtworkFile] = useState<File | null>(null)
  const [cropSession, setCropSession] = useState<{
    id: number
    file: File
    url: string
  } | null>(null)
  const [croppedArtwork, setCroppedArtwork] = useState<CroppedArtworkResult | null>(null)

  // Artist photo state
  const [artistPhoto, setArtistPhoto] = useState<ProcessedArtistPhoto | null>(null)
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false)

  const [status, setStatus] = useState<"idle" | "processing" | "done">("idle")

  const handleAddAdditionalArtist = () => {
    setAdditionalArtists(prev => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: "",
        englishSpelling: "",
        role: "primary",
        instagram: "",
        spotifyPage: "",
        appleMusicPage: "",
      },
    ])
  }

  const updateAdditionalArtist = (id: string, patch: Partial<AdditionalArtist>) => {
    setAdditionalArtists(prev => prev.map(a => (a.id === id ? { ...a, ...patch } : a)))
  }

  const removeAdditionalArtist = (id: string) => {
    setAdditionalArtists(prev => prev.filter(a => a.id !== id))
  }

  const openCropSession = (file: File) => {
    setCropSession(prev => {
      if (prev) URL.revokeObjectURL(prev.url)
      return { id: Date.now(), file, url: URL.createObjectURL(file) }
    })
  }

  const closeCropSession = () => {
    setCropSession(prev => {
      if (prev) URL.revokeObjectURL(prev.url)
      return null
    })
  }

  const handleArtworkSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0]
    e.target.value = ""
    if (!selected) return
    setRawArtworkFile(selected)
    openCropSession(selected)
  }

  const handleArtistPhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0]
    e.target.value = ""
    if (!selected) return
    setIsProcessingPhoto(true)
    try {
      const processed = await convertImageToJpeg(selected, 3000)
      setArtistPhoto(processed)
    } finally {
      setIsProcessingPhoto(false)
    }
  }

  const handlePackAndShare = async () => {
    if (!croppedArtwork || !artistPhoto) {
      return alert("אח שלי, חובה להעלות גם עטיפה (חתוכה ל-3000×3000) וגם תמונת אמן!")
    }
    setStatus("processing")

    try {
      const zip = new JSZip()
      const safeSong = sanitizeFilename(formData.songName, "New_Song")
      const safeArtist = sanitizeFilename(formData.artistName, "Artist")
      const folderName = `${safeSong} - deVee Distro`

      const validExtraArtists = additionalArtists.filter(a => a.name.trim().length > 0)
      const primaryNames = [
        formData.artistName.trim(),
        ...validExtraArtists.filter(a => a.role === "primary").map(a => a.name.trim()),
      ].filter(Boolean)
      const featuredNames = validExtraArtists
        .filter(a => a.role === "featured")
        .map(a => a.name.trim())

      const displayArtists =
        featuredNames.length > 0
          ? `${primaryNames.join(", ")} (feat. ${featuredNames.join(", ")})`
          : primaryNames.join(", ")

      const englishNames = [
        formData.artistEnglishSpelling.trim() || formData.artistName.trim(),
        ...validExtraArtists.map(a => a.englishSpelling.trim() || a.name.trim()),
      ].filter(Boolean)

      const coverFilename = `Cover - ${safeSong} (3000x3000).jpg`
      const photoFilename = `Artist Photo - ${safeArtist}.${artistPhoto.ext}`

      const extraLinksLines = validExtraArtists
        .map(a => {
          const lines = [
            a.instagram.trim() ? `אינסטגרם (${a.name.trim()}): ${a.instagram.trim()}` : null,
            a.spotifyPage.trim() ? `ספוטיפיי (${a.name.trim()}): ${a.spotifyPage.trim()}` : null,
            a.appleMusicPage.trim() ? `אפל מיוזיק (${a.name.trim()}): ${a.appleMusicPage.trim()}` : null,
          ].filter(Boolean)
          return lines.join("\n")
        })
        .filter(Boolean)

      const linksBlock = [
        `אינסטגרם (${formData.artistName.trim() || "אמן ראשי"}): ${formData.instagram.trim() || "לא צוין"}`,
        `ספוטיפיי: ${formData.spotifyPage.trim() || "לא צוין"}`,
        `אפל מיוזיק: ${formData.appleMusicPage.trim() || "לא צוין"}`,
        `טיקטוק: ${formData.tiktokPage.trim() || "לא צוין"}`,
        `יוטיוב: ${formData.youtubePage.trim() || "לא צוין"}`,
        ...extraLinksLines,
      ].join("\n")

      const pilInfo = [
        "שלום מחלקת ניו מדיה ותמלוגים (PIL),",
        "",
        "מצורפים חומרים להפצת סינגל חדש תחת שם הלייבל: deVee Boutique Label",
        "",
        "--- קבצים מצורפים בחבילה ---",
        `- עטיפת השיר (3000x3000 JPEG): ${coverFilename}`,
        `- תמונת אמן עדכנית: ${photoFilename}`,
        "",
        "--- פרטי השיר ---",
        `שם השיר: ${formData.songName.trim()}`,
        `שמות האמנים בפלטפורמות (Primary Artist): ${primaryNames.join(", ") || formData.artistName.trim()}`,
        ...(featuredNames.length > 0 ? [`אמנים מתארחים (Featured): ${featuredNames.join(", ")}`] : []),
        `איות באנגלית: ${englishNames.join(" / ") || "לא צוין"}`,
        `תצוגה מבוקשת בחנויות: ${displayArtists} - ${formData.songName.trim()}`,
        `ז'אנר: ${formData.genre.trim() || "לא צוין"}`,
        `תוכן בוטה (Explicit): ${formData.explicit ? "כן (Explicit)" : "לא"}`,
        "שם הלייבל להפצה: deVee Boutique Label",
        "",
        "--- קישורים ---",
        linksBlock,
        "",
        "--- קרדיטים ---",
        `כותבים: ${formData.writer.trim() || "לא צוין"}`,
        `מלחינים: ${formData.composer.trim() || "לא צוין"}`,
        `עיבוד והפקה: ${formData.arranger.trim() || 'דייויד "deVee" בן דוד'}`,
        "בעלים של המאסטר: deVee Boutique Label (לפי הסכם המאסטר)",
        "",
        "--- תזמון ---",
        `תאריך הוצאה מבוקש: ${formatDateHebrew(formData.releaseDate)}`,
        `תזמון סאונד טיקטוק: ${formData.tiktokTiming.trim() || "לא צוין"}`,
        "",
        "--- מילים ---",
        formData.lyrics.trim() || "לא צוין",
        "",
        "בברכה,",
        'deVee Boutique Label - דייויד "deVee" בן דוד',
      ].join("\n")

      const structuredRelease = {
        schemaVersion: 2,
        generatedAt: new Date().toISOString(),
        label: "deVee Boutique Label",
        songTitle: formData.songName.trim(),
        displayFormat: `${displayArtists} - ${formData.songName.trim()}`,
        genre: formData.genre.trim(),
        explicit: formData.explicit,
        releaseDate: formData.releaseDate || null,
        tiktokTiming: formData.tiktokTiming.trim() || null,
        primaryArtist: {
          name: formData.artistName.trim(),
          englishSpelling: formData.artistEnglishSpelling.trim() || null,
          links: {
            instagram: formData.instagram.trim() || null,
            spotify: formData.spotifyPage.trim() || null,
            appleMusic: formData.appleMusicPage.trim() || null,
            tiktok: formData.tiktokPage.trim() || null,
            youtube: formData.youtubePage.trim() || null,
          },
        },
        additionalArtists: validExtraArtists.map(a => ({
          name: a.name.trim(),
          englishSpelling: a.englishSpelling.trim() || null,
          role: a.role,
          links: {
            instagram: a.instagram.trim() || null,
            spotify: a.spotifyPage.trim() || null,
            appleMusic: a.appleMusicPage.trim() || null,
          },
        })),
        credits: {
          writers: formData.writer.trim(),
          composers: formData.composer.trim(),
          arranger: formData.arranger.trim() || 'דייויד "deVee" בן דוד',
        },
        lyrics: formData.lyrics.trim(),
        assets: {
          coverArtwork: {
            filename: coverFilename,
            width: croppedArtwork.width,
            height: croppedArtwork.height,
            mimeType: "image/jpeg",
          },
          artistPhoto: {
            filename: photoFilename,
            mimeType: artistPhoto.ext === "jpg" ? "image/jpeg" : "image/*",
          },
        },
      }

      zip.file("PIL_INFO.txt", pilInfo)
      zip.file("release.json", JSON.stringify(structuredRelease, null, 2))
      zip.file(coverFilename, croppedArtwork.blob)
      zip.file(photoFilename, artistPhoto.blob)

      const content = await zip.generateAsync({ type: "blob" })
      const file = new File([content], `${folderName}.zip`, { type: "application/zip" })

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: folderName,
            text: `אח שלי, מצורפת חבילת הפצה לשיר: ${formData.songName.trim()}`,
          })
          setStatus("done")
          setTimeout(() => setStatus("idle"), 3000)
        } catch (error: unknown) {
          if (error instanceof DOMException && error.name === "AbortError") {
            setStatus("idle")
          } else {
            triggerDownload(content, folderName)
          }
        }
      } else {
        triggerDownload(content, folderName)
      }
    } catch (error) {
      console.error(error)
      setStatus("idle")
    }
  }

  const triggerDownload = (blob: Blob, name: string) => {
    const link = document.createElement("a")
    const url = URL.createObjectURL(blob)
    link.href = url
    link.download = `${name}.zip`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    alert("התיקייה ירדה להורדות - פשוט שלח אותה לדייויד בוואטסאפ!")
    setStatus("done")
    setTimeout(() => setStatus("idle"), 5000)
  }

  const inputClass =
    "w-full bg-white/5 border border-white/10 rounded-xl p-4 text-sm focus:border-[#FF8800] outline-none transition-all placeholder:text-white/25 text-right"

  return (
    <main
      className="min-h-[100dvh] flex flex-col justify-center text-white px-4 md:px-6 pt-32 pb-24 md:py-12"
      dir="rtl"
    >
      <div className="fixed inset-0 pointer-events-none z-0">
        <div className="absolute top-[-10%] left-1/2 -translate-x-1/2 w-full h-[400px] bg-[#FF8800]/10 blur-[120px]" />
      </div>

      <div className="max-w-[950px] w-full px-4 mx-auto space-y-8 relative z-10">
        <div className="bg-[#121212] border border-white/5 rounded-[2.5rem] p-6 md:p-8 shadow-2xl backdrop-blur-md space-y-8 text-right">
          {/* 1. Song & Artist Details */}
          <div className="space-y-4">
            <label className="text-[10px] font-black uppercase tracking-widest text-[#FF8800] flex items-center gap-2 px-1">
              <Music className="w-3.5 h-3.5" /> פרטי השיר והאמן
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                placeholder="שם השיר (בדיוק כפי שיופיע בחנויות)"
                value={formData.songName}
                onChange={e => setFormData({ ...formData, songName: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="שם האמן (כפי שיופיע בחנויות, לדוג׳ Yalí / קוקו)"
                value={formData.artistName}
                onChange={e => setFormData({ ...formData, artistName: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="איות האמן באנגלית (אם שונה)"
                value={formData.artistEnglishSpelling}
                onChange={e => setFormData({ ...formData, artistEnglishSpelling: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="ז'אנר (לדוג׳ פופ / היפ הופ / אלקטרוני)"
                value={formData.genre}
                onChange={e => setFormData({ ...formData, genre: e.target.value })}
                className={inputClass}
              />

              {/* Explicit Toggle */}
              <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 bg-white/5 border border-white/10 rounded-xl px-4 py-3">
                <div className="flex items-center gap-2 text-sm text-white/70">
                  <ShieldAlert className="w-4 h-4 text-[#FF8800]" />
                  <span>האם השיר מכיל מילים בוטות / קללות (Explicit)?</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, explicit: false })}
                    className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      !formData.explicit
                        ? "bg-[#FF8800] text-white"
                        : "bg-white/5 text-white/50 hover:text-white"
                    }`}
                  >
                    לא (נקי)
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, explicit: true })}
                    className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      formData.explicit
                        ? "bg-red-600 text-white"
                        : "bg-white/5 text-white/50 hover:text-white"
                    }`}
                  >
                    כן (Explicit)
                  </button>
                </div>
              </div>

              <input
                placeholder="קישור לאינסטגרם"
                value={formData.instagram}
                onChange={e => setFormData({ ...formData, instagram: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="עמוד אמן ספוטיפיי (במידה ויש)"
                value={formData.spotifyPage}
                onChange={e => setFormData({ ...formData, spotifyPage: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="אמן אפל מיוזיק (במידה ויש)"
                value={formData.appleMusicPage}
                onChange={e => setFormData({ ...formData, appleMusicPage: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="עמוד טיקטוק (במידה ויש)"
                value={formData.tiktokPage}
                onChange={e => setFormData({ ...formData, tiktokPage: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="עמוד יוטיוב (במידה ויש)"
                value={formData.youtubePage}
                onChange={e => setFormData({ ...formData, youtubePage: e.target.value })}
                className={`${inputClass} md:col-span-2`}
              />
            </div>

            {/* Optional Additional / Featured Artists */}
            {additionalArtists.length > 0 && (
              <div className="space-y-3 pt-2">
                {additionalArtists.map((extra, idx) => (
                  <div
                    key={extra.id}
                    className="bg-white/[0.03] border border-white/10 rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#FF8800]">
                        אמן נוסף #{idx + 1}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateAdditionalArtist(extra.id, { role: "primary" })}
                          className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                            extra.role === "primary"
                              ? "bg-[#FF8800] text-white"
                              : "bg-white/5 text-white/50"
                          }`}
                        >
                          אמן ראשי
                        </button>
                        <button
                          type="button"
                          onClick={() => updateAdditionalArtist(extra.id, { role: "featured" })}
                          className={`px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                            extra.role === "featured"
                              ? "bg-[#FF8800] text-white"
                              : "bg-white/5 text-white/50"
                          }`}
                        >
                          מתארח (Feat.)
                        </button>
                        <button
                          type="button"
                          onClick={() => removeAdditionalArtist(extra.id)}
                          aria-label="הסר אמן נוסף"
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-red-500/20 text-white/50 hover:text-red-400 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      <input
                        placeholder="שם האמן הנוסף (כפי שיופיע בחנויות)"
                        value={extra.name}
                        onChange={e => updateAdditionalArtist(extra.id, { name: e.target.value })}
                        className={inputClass}
                      />
                      <input
                        placeholder="איות באנגלית (אם שונה)"
                        value={extra.englishSpelling}
                        onChange={e =>
                          updateAdditionalArtist(extra.id, { englishSpelling: e.target.value })
                        }
                        className={inputClass}
                      />
                      <input
                        placeholder="אינסטגרם (אופציונלי)"
                        value={extra.instagram}
                        onChange={e =>
                          updateAdditionalArtist(extra.id, { instagram: e.target.value })
                        }
                        className={inputClass}
                      />
                      <input
                        placeholder="ספוטיפיי (אופציונלי)"
                        value={extra.spotifyPage}
                        onChange={e =>
                          updateAdditionalArtist(extra.id, { spotifyPage: e.target.value })
                        }
                        className={inputClass}
                      />
                      <input
                        placeholder="אפל מיוזיק (אופציונלי)"
                        value={extra.appleMusicPage}
                        onChange={e =>
                          updateAdditionalArtist(extra.id, { appleMusicPage: e.target.value })
                        }
                        className={`${inputClass} md:col-span-2`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={handleAddAdditionalArtist}
              className="inline-flex items-center gap-2 text-xs font-bold text-white/60 hover:text-[#FF8800] bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl px-4 py-2.5 transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              הוסף אמן נוסף / מתארח בשיר (אופציונלי)
            </button>
          </div>

          {/* 2. Credits & Lyrics */}
          <div className="space-y-4">
            <label className="text-[10px] font-black uppercase tracking-widest text-[#FF8800] flex items-center gap-2 px-1">
              <User className="w-3.5 h-3.5" /> קרדיטים ומילים
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                placeholder="כותבים (שמות מלאים)"
                value={formData.writer}
                onChange={e => setFormData({ ...formData, writer: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="מלחינים (שמות מלאים)"
                value={formData.composer}
                onChange={e => setFormData({ ...formData, composer: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="מעבד ומפיק מוזיקלי"
                value={formData.arranger}
                onChange={e => setFormData({ ...formData, arranger: e.target.value })}
                className={inputClass}
              />
            </div>
            <textarea
              placeholder="הדבק כאן את מילות השיר..."
              value={formData.lyrics}
              onChange={e => setFormData({ ...formData, lyrics: e.target.value })}
              className="w-full h-32 bg-white/5 border border-white/10 rounded-xl p-4 text-sm outline-none focus:border-[#FF8800] transition-all resize-y placeholder:text-white/25 text-right"
            />
          </div>

          {/* 3. Files & Scheduling */}
          <div className="space-y-4">
            <label className="text-[10px] font-black uppercase tracking-widest text-[#FF8800] flex items-center gap-2 px-1">
              <Upload className="w-3.5 h-3.5" /> קבצים ותזמון
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Cover Artwork Upload + Built-in 3000x3000 Cropper */}
              <div
                className={`rounded-xl border-2 border-dashed p-3.5 transition-all ${
                  croppedArtwork
                    ? "border-[#FF8800] bg-[#FF8800]/5"
                    : "border-white/10 hover:border-white/20"
                }`}
              >
                <input
                  ref={artworkInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleArtworkSelect}
                  className="hidden"
                />
                {croppedArtwork ? (
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={croppedArtwork.previewUrl}
                        alt="תצוגה מקדימה של עטיפה"
                        className="w-12 h-12 rounded-lg object-cover border border-white/15 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">
                          {croppedArtwork.originalName}
                        </p>
                        <p className="text-[11px] text-emerald-400 font-bold" dir="ltr">
                          3000×3000 JPEG ✓
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {rawArtworkFile && (
                        <button
                          type="button"
                          onClick={() => openCropSession(rawArtworkFile)}
                          className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer"
                        >
                          <Crop className="w-3 h-3" /> חתוך
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => artworkInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-[11px] font-bold text-white/70 hover:text-white cursor-pointer"
                      >
                        החלף
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => artworkInputRef.current?.click()}
                    className="w-full min-h-[44px] flex items-center justify-between gap-2 text-right cursor-pointer"
                  >
                    <span className="text-sm text-white/50">
                      בחר תמונת עטיפה (תיחתך ל-3000×3000 JPEG)
                    </span>
                    <Crop className="w-4 h-4 text-[#FF8800] shrink-0" />
                  </button>
                )}
              </div>

              {/* Artist Photo Upload (Auto-converted to JPEG) */}
              <div
                className={`rounded-xl border-2 border-dashed p-3.5 transition-all ${
                  artistPhoto
                    ? "border-[#FF8800] bg-[#FF8800]/5"
                    : "border-white/10 hover:border-white/20"
                }`}
              >
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleArtistPhotoSelect}
                  className="hidden"
                />
                {artistPhoto ? (
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {artistPhoto.previewUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={artistPhoto.previewUrl}
                          alt="תצוגה מקדימה של תמונת אמן"
                          className="w-12 h-12 rounded-lg object-cover border border-white/15 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                          <User className="w-5 h-5 text-white/60" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">
                          {artistPhoto.originalName}
                        </p>
                        <p className="text-[11px] text-emerald-400 font-bold" dir="ltr">
                          {artistPhoto.ext.toUpperCase()} ✓
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-[11px] font-bold text-white/70 hover:text-white shrink-0 cursor-pointer"
                    >
                      החלף
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isProcessingPhoto}
                    onClick={() => photoInputRef.current?.click()}
                    className="w-full min-h-[44px] flex items-center justify-between gap-2 text-right cursor-pointer"
                  >
                    <span className="text-sm text-white/50">
                      {isProcessingPhoto ? "מעבד תמונת אמן..." : "בחר תמונת אמן עדכנית"}
                    </span>
                    <User className="w-4 h-4 text-white/40 shrink-0" />
                  </button>
                )}
              </div>

              {/* Release Date */}
              <div className="relative">
                <input
                  type="date"
                  value={formData.releaseDate}
                  onChange={e => setFormData({ ...formData, releaseDate: e.target.value })}
                  className="w-full bg-white/5 border border-white/10 rounded-xl p-4 text-sm outline-none focus:border-[#FF8800] text-right appearance-none min-h-[52px]"
                />
                {!formData.releaseDate && (
                  <div className="absolute inset-0 flex items-center justify-between px-4 pointer-events-none text-white/25 text-sm">
                    <Calendar className="w-4 h-4 shrink-0 ml-2" />
                    <span>תאריך הפצה מבוקש</span>
                  </div>
                )}
              </div>

              {/* TikTok Timing */}
              <input
                placeholder="תזמון סאונד טיקטוק (לדוג׳ 0:35-1:08)"
                value={formData.tiktokTiming}
                onChange={e => setFormData({ ...formData, tiktokTiming: e.target.value })}
                className={`${inputClass} min-h-[52px]`}
              />
            </div>
          </div>

          {/* Submit / Pack Button */}
          <button
            type="button"
            onClick={handlePackAndShare}
            disabled={
              !formData.songName.trim() ||
              !croppedArtwork ||
              !artistPhoto ||
              status === "processing"
            }
            className={`w-full py-5 rounded-2xl font-black uppercase text-[11px] tracking-[0.2em] transition-all flex items-center justify-center gap-3 shadow-2xl cursor-pointer disabled:cursor-not-allowed ${
              status === "done"
                ? "bg-green-600"
                : "bg-[#FF8800] text-white hover:scale-[1.01] active:scale-95 disabled:opacity-20"
            }`}
          >
            {status === "processing" ? (
              "אורז חבילה..."
            ) : status === "done" ? (
              <>
                <CheckCircle2 className="w-4 h-4" /> סיימנו!
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4" /> ארוז ושתף בוואטסאפ
              </>
            )}
          </button>
        </div>
      </div>

      {/* Built-in Release Ready style 3000x3000 Artwork Crop Dialog */}
      {cropSession && (
        <ArtworkCropDialog
          key={cropSession.id}
          file={cropSession.file}
          imageUrl={cropSession.url}
          onConfirm={result => {
            setCroppedArtwork(result)
            closeCropSession()
          }}
          onCancel={closeCropSession}
        />
      )}
    </main>
  )
}
