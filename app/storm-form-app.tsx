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
  MessageCircle,
  Download,
  Sparkles,
} from "lucide-react"
import JSZip from "jszip"
import { ArtworkCropDialog, type CroppedArtworkResult } from "./components/ArtworkCropDialog"

const DEVEE_WHATSAPP_NUMBER = "972542021618"

interface AdditionalArtist {
  id: string
  name: string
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

const HEBREW_TRANSLIT: Record<string, string> = {
  א: "a", ב: "b", ג: "g", ד: "d", ה: "h", ו: "o", ז: "z", ח: "h", ט: "t",
  י: "y", כ: "k", ך: "k", ל: "l", מ: "m", ם: "m", נ: "n", ן: "n", ס: "s",
  ע: "a", פ: "p", ף: "f", צ: "tz", ץ: "tz", ק: "k", ר: "r", ש: "sh", ת: "t",
}

function toCleanAsciiSlug(input: string, fallback: string) {
  const transliterated = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .split("")
    .map(ch => HEBREW_TRANSLIT[ch] ?? ch)
    .join("")

  const slug = transliterated
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)

  return slug || fallback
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

  // Cover artwork state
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

  // Export & share state
  const [status, setStatus] = useState<"idle" | "processing" | "shared" | "downloaded">("idle")
  const [lastZip, setLastZip] = useState<{
    blob: Blob
    filename: string
    whatsappUrl: string
  } | null>(null)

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

  const handleAddAdditionalArtist = () => {
    setAdditionalArtists(prev => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: "",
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

  const downloadBlob = (blob: Blob, filename: string) => {
    const link = document.createElement("a")
    const url = URL.createObjectURL(blob)
    link.href = url
    link.download = filename
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1500)
  }

  const handlePackAndShare = async () => {
    if (!formData.songName.trim() || !croppedArtwork || !artistPhoto) return
    setStatus("processing")

    try {
      const zip = new JSZip()
      const songTitle = formData.songName.trim()
      const mainArtist = formData.artistName.trim()
      const songSlug = toCleanAsciiSlug(songTitle, "New-Song")
      const artistSlug = toCleanAsciiSlug(mainArtist, "Artist")

      // Clean ASCII-only filename so WhatsApp/iOS never garbles Hebrew characters
      const zipFilename = mainArtist
        ? `deVee-Release-${artistSlug}-${songSlug}.zip`
        : `deVee-Release-${songSlug}.zip`

      const validExtraArtists = additionalArtists.filter(a => a.name.trim().length > 0)
      const primaryNames = [
        mainArtist,
        ...validExtraArtists.filter(a => a.role === "primary").map(a => a.name.trim()),
      ].filter(Boolean)
      const featuredNames = validExtraArtists
        .filter(a => a.role === "featured")
        .map(a => a.name.trim())

      const displayArtists =
        featuredNames.length > 0
          ? `${primaryNames.join(", ")} (feat. ${featuredNames.join(", ")})`
          : primaryNames.join(", ")

      const coverFilename = `Cover-${songSlug}-3000x3000.jpg`
      const photoFilename = `Artist-Photo-${artistSlug}.${artistPhoto.ext}`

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
        `אינסטגרם (${mainArtist || "אמן ראשי"}): ${formData.instagram.trim() || "לא צוין"}`,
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
        `שם השיר: ${songTitle}`,
        `שמות האמנים בפלטפורמות (Primary Artist): ${primaryNames.join(", ") || mainArtist}`,
        ...(featuredNames.length > 0 ? [`אמנים מתארחים (Featured): ${featuredNames.join(", ")}`] : []),
        `תצוגה מבוקשת בחנויות: ${displayArtists ? `${displayArtists} - ` : ""}${songTitle}`,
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
        songTitle,
        displayFormat: `${displayArtists ? `${displayArtists} - ` : ""}${songTitle}`,
        genre: formData.genre.trim(),
        explicit: formData.explicit,
        releaseDate: formData.releaseDate || null,
        tiktokTiming: formData.tiktokTiming.trim() || null,
        primaryArtist: {
          name: mainArtist,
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
      const shareMessage = `היי דייויד, מצורפים החומרים להפצת השיר "${songTitle}" 🎧`
      const whatsappUrl = `https://wa.me/${DEVEE_WHATSAPP_NUMBER}?text=${encodeURIComponent(shareMessage)}`
      const file = new File([content], zipFilename, { type: "application/zip" })

      setLastZip({ blob: content, filename: zipFilename, whatsappUrl })

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: `${songTitle} — חומרים להפצה`,
            text: shareMessage,
          })
          setStatus("shared")
        } catch (error: unknown) {
          if (error instanceof DOMException && error.name === "AbortError") {
            setStatus("idle")
          } else {
            downloadBlob(content, zipFilename)
            setStatus("downloaded")
          }
        }
      } else {
        downloadBlob(content, zipFilename)
        setStatus("downloaded")
      }
    } catch (error) {
      console.error(error)
      setStatus("idle")
    }
  }

  const missingItems: string[] = []
  if (!formData.songName.trim()) missingItems.push("שם השיר")
  if (!croppedArtwork) missingItems.push("תמונת עטיפה")
  if (!artistPhoto) missingItems.push("תמונה עדכנית שלך")

  const canSubmit = missingItems.length === 0 && status !== "processing"

  const inputClass =
    "w-full bg-white/5 border border-white/10 rounded-xl p-4 text-sm focus:border-[#FF8800] outline-none transition-all placeholder:text-white/30 text-right"

  return (
    <main
      className="min-h-[100dvh] flex flex-col justify-center text-white px-4 md:px-6 pt-32 pb-24 md:py-12"
      dir="rtl"
    >
      <div className="fixed inset-0 pointer-events-none z-0">
        <div className="absolute top-[-10%] left-1/2 -translate-x-1/2 w-full h-[400px] bg-[#FF8800]/10 blur-[120px]" />
      </div>

      <div className="max-w-[900px] w-full px-2 md:px-4 mx-auto space-y-6 relative z-10">
        {/* Warm Welcome Header */}
        <div className="text-center space-y-2 px-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FF8800]/10 border border-[#FF8800]/25 text-[#FF8800] text-[11px] font-bold">
            <Sparkles className="w-3.5 h-3.5" />
            טופס הכנה לשחרור שיר — 2 דקות וסיימנו
          </div>
          <p className="text-sm text-white/60">
            ממלאים רק מה שיודעים, בוחרים תמונות, ולוחצים לשליחה ישירות לדייויד.
          </p>
        </div>

        <div className="bg-[#121212] border border-white/5 rounded-[2.5rem] p-6 md:p-8 shadow-2xl backdrop-blur-md space-y-8 text-right">
          {/* Step 1: Song & Artist Details */}
          <div className="space-y-4">
            <label className="text-xs font-black tracking-wide text-[#FF8800] flex items-center gap-2 px-1">
              <Music className="w-4 h-4" /> 1. פרטים על השיר
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                placeholder="שם השיר *"
                value={formData.songName}
                onChange={e => setFormData({ ...formData, songName: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="שם האמן (בדיוק כמו שיופיע בספוטיפיי)"
                value={formData.artistName}
                onChange={e => setFormData({ ...formData, artistName: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="סגנון השיר (לדוג׳ פופ / ראפ / מזרחית)"
                value={formData.genre}
                onChange={e => setFormData({ ...formData, genre: e.target.value })}
                className={inputClass}
              />

              {/* Simple Explicit Toggle */}
              <div className="flex items-center justify-between gap-3 bg-white/5 border border-white/10 rounded-xl px-4 py-3">
                <span className="text-sm text-white/75">יש קללות בשיר?</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, explicit: false })}
                    className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      !formData.explicit
                        ? "bg-[#FF8800] text-white"
                        : "bg-white/5 text-white/50 hover:text-white"
                    }`}
                  >
                    לא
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
                    כן
                  </button>
                </div>
              </div>

              <input
                placeholder="קישור לאינסטגרם שלך"
                value={formData.instagram}
                onChange={e => setFormData({ ...formData, instagram: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="קישור לעמוד ספוטיפיי (אם יש)"
                value={formData.spotifyPage}
                onChange={e => setFormData({ ...formData, spotifyPage: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="קישור לאפל מיוזיק (אם יש)"
                value={formData.appleMusicPage}
                onChange={e => setFormData({ ...formData, appleMusicPage: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="קישור לטיקטוק (אם יש)"
                value={formData.tiktokPage}
                onChange={e => setFormData({ ...formData, tiktokPage: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="קישור ליוטיוב (אם יש)"
                value={formData.youtubePage}
                onChange={e => setFormData({ ...formData, youtubePage: e.target.value })}
                className={`${inputClass} md:col-span-2`}
              />
            </div>

            {/* Optional Additional Artists */}
            {additionalArtists.length > 0 && (
              <div className="space-y-3 pt-2">
                {additionalArtists.map((extra, idx) => (
                  <div
                    key={extra.id}
                    className="bg-white/[0.03] border border-white/10 rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#FF8800]">
                        זמר/ת נוסף בשיר #{idx + 1}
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
                          אמן ראשי נוסף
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
                          מתארח/ת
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
                        placeholder="שם הזמר/ת הנוסף (כפי שיופיע בחנויות)"
                        value={extra.name}
                        onChange={e => updateAdditionalArtist(extra.id, { name: e.target.value })}
                        className={inputClass}
                      />
                      <input
                        placeholder="קישור לאינסטגרם (אם יש)"
                        value={extra.instagram}
                        onChange={e =>
                          updateAdditionalArtist(extra.id, { instagram: e.target.value })
                        }
                        className={inputClass}
                      />
                      <input
                        placeholder="קישור לספוטיפיי (אם יש)"
                        value={extra.spotifyPage}
                        onChange={e =>
                          updateAdditionalArtist(extra.id, { spotifyPage: e.target.value })
                        }
                        className={inputClass}
                      />
                      <input
                        placeholder="קישור לאפל מיוזיק (אם יש)"
                        value={extra.appleMusicPage}
                        onChange={e =>
                          updateAdditionalArtist(extra.id, { appleMusicPage: e.target.value })
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={handleAddAdditionalArtist}
              className="inline-flex items-center gap-2 text-xs font-bold text-white/65 hover:text-[#FF8800] bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl px-4 py-2.5 transition-all cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              יש עוד זמר/ת בשיר? (לא חובה)
            </button>
          </div>

          {/* Step 2: Credits & Lyrics */}
          <div className="space-y-4">
            <label className="text-xs font-black tracking-wide text-[#FF8800] flex items-center gap-2 px-1">
              <User className="w-4 h-4" /> 2. מי כתב והלחין?
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                placeholder="מי כתב את המילים? (שמות מלאים)"
                value={formData.writer}
                onChange={e => setFormData({ ...formData, writer: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="מי הלחין? (שמות מלאים)"
                value={formData.composer}
                onChange={e => setFormData({ ...formData, composer: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="הפקה ועיבוד מוזיקלי"
                value={formData.arranger}
                onChange={e => setFormData({ ...formData, arranger: e.target.value })}
                className={inputClass}
              />
            </div>
            <textarea
              placeholder="הדביקו כאן את מילות השיר..."
              value={formData.lyrics}
              onChange={e => setFormData({ ...formData, lyrics: e.target.value })}
              className="w-full h-32 bg-white/5 border border-white/10 rounded-xl p-4 text-sm outline-none focus:border-[#FF8800] transition-all resize-y placeholder:text-white/30 text-right"
            />
          </div>

          {/* Step 3: Photos & Release Timing */}
          <div className="space-y-4">
            <label className="text-xs font-black tracking-wide text-[#FF8800] flex items-center gap-2 px-1">
              <Upload className="w-4 h-4" /> 3. תמונות ותאריך יציאה
            </label>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Cover Artwork Upload */}
              <div
                className={`rounded-xl border-2 border-dashed p-3.5 transition-all ${
                  croppedArtwork
                    ? "border-[#FF8800] bg-[#FF8800]/5"
                    : "border-white/15 hover:border-white/30"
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
                        <p className="text-xs font-bold text-white truncate">תמונת עטיפה</p>
                        <p className="text-[11px] text-emerald-400 font-bold">מוכנה להפצה ✓</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {rawArtworkFile && (
                        <button
                          type="button"
                          onClick={() => openCropSession(rawArtworkFile)}
                          className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-bold text-white flex items-center gap-1 cursor-pointer"
                        >
                          <Crop className="w-3 h-3" /> כוון שוב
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
                    <span className="text-sm text-white/65">לחצו להעלאת תמונת עטיפה *</span>
                    <Crop className="w-4 h-4 text-[#FF8800] shrink-0" />
                  </button>
                )}
              </div>

              {/* Artist Photo Upload */}
              <div
                className={`rounded-xl border-2 border-dashed p-3.5 transition-all ${
                  artistPhoto
                    ? "border-[#FF8800] bg-[#FF8800]/5"
                    : "border-white/15 hover:border-white/30"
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
                        <p className="text-xs font-bold text-white truncate">תמונת אמן</p>
                        <p className="text-[11px] text-emerald-400 font-bold">מוכנה ✓</p>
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
                    <span className="text-sm text-white/65">
                      {isProcessingPhoto ? "מעבד תמונה..." : "לחצו להעלאת תמונה עדכנית שלך *"}
                    </span>
                    <User className="w-4 h-4 text-white/45 shrink-0" />
                  </button>
                )}
              </div>

              {/* Release Date with clear non-overlapping label */}
              <div className="bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 flex flex-col justify-center focus-within:border-[#FF8800] transition-all">
                <span className="text-[11px] text-white/45 flex items-center gap-1.5 mb-1">
                  <Calendar className="w-3 h-3 text-[#FF8800]" /> תאריך יציאה מבוקש
                </span>
                <input
                  type="date"
                  value={formData.releaseDate}
                  onChange={e => setFormData({ ...formData, releaseDate: e.target.value })}
                  className="w-full bg-transparent text-sm text-white outline-none text-right"
                />
              </div>

              {/* TikTok Timing */}
              <input
                placeholder="איזה חלק בשיר לשים בסאונד טיקטוק? (לדוג׳ 0:35-1:08)"
                value={formData.tiktokTiming}
                onChange={e => setFormData({ ...formData, tiktokTiming: e.target.value })}
                className={`${inputClass} min-h-[60px]`}
              />
            </div>
          </div>

          {/* Action Button + Clear Missing Helper */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={handlePackAndShare}
              disabled={!canSubmit}
              className={`w-full py-5 rounded-2xl font-black text-sm tracking-wide transition-all flex items-center justify-center gap-2.5 shadow-2xl cursor-pointer disabled:cursor-not-allowed ${
                status === "shared" || status === "downloaded"
                  ? "bg-emerald-600 text-white"
                  : "bg-[#FF8800] hover:bg-[#ff941a] text-white hover:scale-[1.01] active:scale-95 disabled:opacity-25"
              }`}
            >
              {status === "processing" ? (
                "מכין את הקובץ..."
              ) : status === "shared" ? (
                <>
                  <CheckCircle2 className="w-5 h-5" /> נשלח בהצלחה!
                </>
              ) : status === "downloaded" ? (
                <>
                  <CheckCircle2 className="w-5 h-5" /> הקובץ ירד למחשב!
                </>
              ) : (
                <>
                  <Share2 className="w-4 h-4" /> שמור ושלח לדייויד בוואטסאפ
                </>
              )}
            </button>

            {missingItems.length > 0 && (
              <p className="text-center text-xs text-white/45">
                כדי להמשיך, חסר רק: <span className="text-white/75 font-bold">{missingItems.join(" · ")}</span>
              </p>
            )}

            {/* Clean Post-Download / Share Card (no ugly alert popups) */}
            {lastZip && (status === "downloaded" || status === "shared") && (
              <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-2xl p-4 space-y-3">
                <p className="text-xs text-emerald-200 leading-relaxed">
                  {status === "downloaded" ? (
                    <>
                      הקובץ <span className="font-bold text-white" dir="ltr">{lastZip.filename}</span> ירד אליכם להורדות.
                      לחצו למטה כדי לפתוח את הוואטסאפ של דייויד ולצרף את הקובץ:
                    </>
                  ) : (
                    <>
                      הקובץ <span className="font-bold text-white" dir="ltr">{lastZip.filename}</span> מוכן! אם צריך לשלוח שוב, אפשר ללחוץ למטה:
                    </>
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={lastZip.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-w-[180px] py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-2 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    פתח וואטסאפ לדייויד
                  </a>
                  <button
                    type="button"
                    onClick={() => downloadBlob(lastZip.blob, lastZip.filename)}
                    className="py-3 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    הורד שוב
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Built-in Square Cover Crop Dialog */}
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
