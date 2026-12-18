"use client"

import { useRef, useState } from "react"
import {
  Share2,
  Check,
  Crop,
  Plus,
  Trash2,
  MessageCircle,
  Download,
  Image as ImageIcon,
  User,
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

  const [rawArtworkFile, setRawArtworkFile] = useState<File | null>(null)
  const [cropSession, setCropSession] = useState<{
    id: number
    file: File
    url: string
  } | null>(null)
  const [croppedArtwork, setCroppedArtwork] = useState<CroppedArtworkResult | null>(null)

  const [artistPhoto, setArtistPhoto] = useState<ProcessedArtistPhoto | null>(null)
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false)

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
      const shareMessage = `היי דייויד, מצורפים החומרים להפצת השיר "${songTitle}"`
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
  if (!artistPhoto) missingItems.push("תמונת אמן")

  const canSubmit = missingItems.length === 0 && status !== "processing"

  const inputClass =
    "w-full bg-white/[0.035] border border-white/[0.09] rounded-xl px-4 py-3.5 text-sm text-white focus:border-[#ea580c] focus:bg-white/[0.05] outline-none transition-colors placeholder:text-white/30 text-right"

  return (
    <main
      className="min-h-[100dvh] flex flex-col justify-center text-white px-4 md:px-6 pt-28 pb-20 md:py-24"
      dir="rtl"
    >
      <div className="max-w-[880px] w-full mx-auto space-y-8 relative z-10">
        {/* Editorial Studio Header + Artist Guide */}
        <section className="space-y-5 px-1">
          <div className="space-y-2 text-center">
            <p className="font-display text-[10px] font-bold uppercase tracking-[0.3em] text-[#ea580c]">
              deVee Boutique Label
            </p>
            <h1 className="font-display text-3xl md:text-5xl font-black uppercase tracking-[0.06em] text-white">
              STORM FORM
            </h1>
            <p className="text-sm md:text-base text-white/55 font-normal">
              הכנת חומרים לשחרור סינגל לפלטפורמות הסטרימינג
            </p>
          </div>

          {/* Concise, Practical Guide for Artists */}
          <div className="bg-black/55 border border-white/[0.08] backdrop-blur-md rounded-2xl p-5 md:p-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6 text-right">
              <div className="space-y-1">
                <p className="text-xs font-bold text-white/90">למה צריך את הטופס?</p>
                <p className="text-xs text-white/50 leading-relaxed">
                  כדי להעלות את השיר שלכם לספוטיפיי, אפל מיוזיק, טיקטוק ויוטיוב בצורה מדויקת ולחבר אותו לעמודים שלכם.
                </p>
              </div>
              <div className="space-y-1 md:border-r md:border-white/[0.07] md:pr-6">
                <p className="text-xs font-bold text-white/90">מה צריך למלא?</p>
                <p className="text-xs text-white/50 leading-relaxed">
                  רק מה שידוע לכם. אם עדיין אין עמוד אמן בספוטיפיי או בטיקטוק — פשוט השאירו ריק, נפתח לכם חדש.
                </p>
              </div>
              <div className="space-y-1 md:border-r md:border-white/[0.07] md:pr-6">
                <p className="text-xs font-bold text-white/90">איך שולחים בסוף?</p>
                <p className="text-xs text-white/50 leading-relaxed">
                  מכוונים את העטיפה בריבוע (המערכת מסדרת את האיכות לבד), ולוחצים לשליחה — הכל נארז לקובץ אחד לדייויד בוואטסאפ.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Main Form Surface */}
        <div className="bg-[#0d0d0d]/90 border border-white/[0.08] rounded-3xl p-6 md:p-9 shadow-2xl backdrop-blur-xl space-y-9 text-right">
          {/* Section 1: Song & Artist */}
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <h2 className="text-xs font-bold tracking-wider text-white">פרטי השיר והאמן</h2>
              <span className="font-display text-[10px] tracking-[0.2em] text-white/25 uppercase">
                01
              </span>
            </div>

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
                placeholder="סגנון השיר (לדוג׳ פופ / היפ הופ / מזרחית)"
                value={formData.genre}
                onChange={e => setFormData({ ...formData, genre: e.target.value })}
                className={inputClass}
              />

              {/* Subtle Monochrome Explicit Toggle */}
              <div className="flex items-center justify-between gap-3 bg-white/[0.035] border border-white/[0.09] rounded-xl px-4 py-2.5">
                <span className="text-sm text-white/70">יש קללות או מילים בוטות בשיר?</span>
                <div className="flex items-center bg-black/50 p-1 rounded-lg border border-white/[0.07]">
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, explicit: false })}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                      !formData.explicit
                        ? "bg-white text-black"
                        : "text-white/45 hover:text-white"
                    }`}
                  >
                    לא
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormData({ ...formData, explicit: true })}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                      formData.explicit
                        ? "bg-[#ea580c] text-white"
                        : "text-white/45 hover:text-white"
                    }`}
                  >
                    כן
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
                placeholder="עמוד אמן בספוטיפיי (אם יש)"
                value={formData.spotifyPage}
                onChange={e => setFormData({ ...formData, spotifyPage: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="עמוד אמן באפל מיוזיק (אם יש)"
                value={formData.appleMusicPage}
                onChange={e => setFormData({ ...formData, appleMusicPage: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="עמוד טיקטוק (אם יש)"
                value={formData.tiktokPage}
                onChange={e => setFormData({ ...formData, tiktokPage: e.target.value })}
                className={inputClass}
              />
              <input
                placeholder="ערוץ יוטיוב (אם יש)"
                value={formData.youtubePage}
                onChange={e => setFormData({ ...formData, youtubePage: e.target.value })}
                className={`${inputClass} md:col-span-2`}
              />
            </div>

            {additionalArtists.length > 0 && (
              <div className="space-y-3 pt-2">
                {additionalArtists.map((extra, idx) => (
                  <div
                    key={extra.id}
                    className="bg-white/[0.025] border border-white/[0.08] rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white/80">
                        זמר/ת נוסף בשיר ({idx + 1})
                      </span>
                      <div className="flex items-center gap-2">
                        <div className="flex items-center bg-black/50 p-0.5 rounded-lg border border-white/[0.07]">
                          <button
                            type="button"
                            onClick={() => updateAdditionalArtist(extra.id, { role: "primary" })}
                            className={`px-3 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                              extra.role === "primary"
                                ? "bg-white text-black"
                                : "text-white/45 hover:text-white"
                            }`}
                          >
                            אמן ראשי נוסף
                          </button>
                          <button
                            type="button"
                            onClick={() => updateAdditionalArtist(extra.id, { role: "featured" })}
                            className={`px-3 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                              extra.role === "featured"
                                ? "bg-white text-black"
                                : "text-white/45 hover:text-white"
                            }`}
                          >
                            מתארח/ת
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeAdditionalArtist(extra.id)}
                          aria-label="הסר אמן נוסף"
                          className="p-1.5 rounded-lg text-white/40 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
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
                        placeholder="עמוד בספוטיפיי (אם יש)"
                        value={extra.spotifyPage}
                        onChange={e =>
                          updateAdditionalArtist(extra.id, { spotifyPage: e.target.value })
                        }
                        className={inputClass}
                      />
                      <input
                        placeholder="עמוד באפל מיוזיק (אם יש)"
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
              className="inline-flex items-center gap-2 text-xs text-white/55 hover:text-white border border-white/[0.09] hover:border-white/25 rounded-xl px-4 py-2.5 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#ea580c]" />
              יש עוד זמר/ת בשיר?
            </button>
          </div>

          {/* Section 2: Credits & Lyrics */}
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <h2 className="text-xs font-bold tracking-wider text-white">קרדיטים ומילות השיר</h2>
              <span className="font-display text-[10px] tracking-[0.2em] text-white/25 uppercase">
                02
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                placeholder="כותבי המילים (שמות מלאים)"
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
                placeholder="עיבוד והפקה מוזיקלית"
                value={formData.arranger}
                onChange={e => setFormData({ ...formData, arranger: e.target.value })}
                className={inputClass}
              />
            </div>
            <textarea
              placeholder="הדביקו כאן את מילות השיר..."
              value={formData.lyrics}
              onChange={e => setFormData({ ...formData, lyrics: e.target.value })}
              className="w-full h-36 bg-white/[0.035] border border-white/[0.09] rounded-xl p-4 text-sm text-white outline-none focus:border-[#ea580c] focus:bg-white/[0.05] transition-colors resize-y placeholder:text-white/30 text-right"
            />
          </div>

          {/* Section 3: Artwork, Photo & Timing */}
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
              <h2 className="text-xs font-bold tracking-wider text-white">תמונות ותאריך יציאה</h2>
              <span className="font-display text-[10px] tracking-[0.2em] text-white/25 uppercase">
                03
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Cover Artwork */}
              <div
                className={`rounded-xl border border-dashed p-3.5 transition-colors ${
                  croppedArtwork
                    ? "border-[#ea580c]/70 bg-[#ea580c]/[0.05]"
                    : "border-white/15 hover:border-white/30 bg-white/[0.02]"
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
                        <p className="text-[11px] text-white/55 flex items-center gap-1">
                          <Check className="w-3 h-3 text-[#ea580c]" /> מוכנה להפצה
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {rawArtworkFile && (
                        <button
                          type="button"
                          onClick={() => openCropSession(rawArtworkFile)}
                          className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] font-medium text-white flex items-center gap-1 cursor-pointer"
                        >
                          <Crop className="w-3 h-3" /> כוון
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => artworkInputRef.current?.click()}
                        className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-[11px] font-medium text-white/65 hover:text-white cursor-pointer"
                      >
                        החלף
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => artworkInputRef.current?.click()}
                    className="w-full min-h-[46px] flex items-center justify-between gap-3 text-right cursor-pointer px-1"
                  >
                    <div>
                      <p className="text-sm text-white/80 font-medium">העלאת תמונת עטיפה *</p>
                      <p className="text-[11px] text-white/35">תוכלו לכוון אותה לריבוע מיד אחרי הבחירה</p>
                    </div>
                    <ImageIcon className="w-4 h-4 text-[#ea580c] shrink-0" />
                  </button>
                )}
              </div>

              {/* Artist Photo */}
              <div
                className={`rounded-xl border border-dashed p-3.5 transition-colors ${
                  artistPhoto
                    ? "border-[#ea580c]/70 bg-[#ea580c]/[0.05]"
                    : "border-white/15 hover:border-white/30 bg-white/[0.02]"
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
                        <p className="text-[11px] text-white/55 flex items-center gap-1">
                          <Check className="w-3 h-3 text-[#ea580c]" /> מוכנה
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-[11px] font-medium text-white/65 hover:text-white shrink-0 cursor-pointer"
                    >
                      החלף
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isProcessingPhoto}
                    onClick={() => photoInputRef.current?.click()}
                    className="w-full min-h-[46px] flex items-center justify-between gap-3 text-right cursor-pointer px-1"
                  >
                    <div>
                      <p className="text-sm text-white/80 font-medium">
                        {isProcessingPhoto ? "מעבד תמונה..." : "העלאת תמונת אמן עדכנית *"}
                      </p>
                      <p className="text-[11px] text-white/35">לפרופיל האמן בחנויות הסטרימינג</p>
                    </div>
                    <User className="w-4 h-4 text-white/40 shrink-0" />
                  </button>
                )}
              </div>

              {/* Release Date */}
              <div className="bg-white/[0.035] border border-white/[0.09] rounded-xl px-4 py-2.5 flex flex-col justify-center focus-within:border-[#ea580c] transition-colors">
                <span className="text-[11px] text-white/40 mb-0.5">תאריך יציאה מבוקש</span>
                <input
                  type="date"
                  value={formData.releaseDate}
                  onChange={e => setFormData({ ...formData, releaseDate: e.target.value })}
                  className="w-full bg-transparent text-sm text-white outline-none text-right"
                />
              </div>

              {/* TikTok Timing */}
              <div className="bg-white/[0.035] border border-white/[0.09] rounded-xl px-4 py-2.5 flex flex-col justify-center focus-within:border-[#ea580c] transition-colors">
                <span className="text-[11px] text-white/40 mb-0.5">תזמון קטע לטיקטוק</span>
                <input
                  placeholder="לדוג׳ 0:35-1:08"
                  value={formData.tiktokTiming}
                  onChange={e => setFormData({ ...formData, tiktokTiming: e.target.value })}
                  className="w-full bg-transparent text-sm text-white outline-none placeholder:text-white/25 text-right"
                />
              </div>
            </div>
          </div>

          {/* Submit */}
          <div className="space-y-3 pt-2">
            <button
              type="button"
              onClick={handlePackAndShare}
              disabled={!canSubmit}
              className="w-full py-4.5 rounded-2xl font-bold text-sm tracking-wide transition-all flex items-center justify-center gap-2.5 bg-[#ea580c] hover:bg-[#f97316] text-white cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed"
            >
              {status === "processing" ? (
                "אורז את החבילה..."
              ) : (
                <>
                  <Share2 className="w-4 h-4" /> ארוז ושלח לדייויד בוואטסאפ
                </>
              )}
            </button>

            {missingItems.length > 0 && (
              <p className="text-center text-xs text-white/35">
                שדות חובה שנותרו: <span className="text-white/60">{missingItems.join(" · ")}</span>
              </p>
            )}

            {/* Clean Monochrome Post-Pack Panel */}
            {lastZip && (status === "downloaded" || status === "shared") && (
              <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-4 space-y-3">
                <p className="text-xs text-white/75 leading-relaxed">
                  {status === "downloaded" ? (
                    <>
                      החבילה <span className="font-bold text-white" dir="ltr">{lastZip.filename}</span> ירדה להורדות.
                      פתחו את הוואטסאפ של דייויד למטה וצרפו את הקובץ.
                    </>
                  ) : (
                    <>
                      החבילה <span className="font-bold text-white" dir="ltr">{lastZip.filename}</span> מוכנה לשליחה.
                    </>
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={lastZip.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-w-[180px] py-3 px-4 rounded-xl bg-white text-black hover:bg-white/90 text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    פתח וואטסאפ לדייויד
                  </a>
                  <button
                    type="button"
                    onClick={() => downloadBlob(lastZip.blob, lastZip.filename)}
                    className="py-3 px-4 rounded-xl bg-white/[0.07] hover:bg-white/12 text-white text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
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
