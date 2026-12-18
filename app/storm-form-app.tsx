"use client"

import { useRef, useState } from "react"
import { ArrowRight, Check, Crop, Download, MessageCircle, Plus, Trash2 } from "lucide-react"
import JSZip from "jszip"
import { ArtworkCropDialog, type CroppedArtworkResult } from "./components/ArtworkCropDialog"

const DEVEE_WHATSAPP_NUMBER = "972542021618"
const TOTAL_STEPS = 4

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
    const pScale = 240 / Math.max(targetW, targetH)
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

const STEP_COPY: Record<number, { title: string; subtitle: string }> = {
  1: {
    title: "בואו נכין את השיר להפצה.",
    subtitle: "כמה שאלות קצרות כדי שנוכל להעלות את השיר שלכם בצורה מושלמת לחנויות (Spotify, Apple Music, TikTok וכו׳).",
  },
  2: {
    title: "איפה כבר אפשר למצוא אתכם?",
    subtitle: "הדביקו קישורים לעמודים הקיימים שלכם — אם עדיין אין, פשוט דלגו והמשיכו.",
  },
  3: {
    title: "מי יצר את השיר?",
    subtitle: "שמות מלאים של הכותבים והמלחינים + מילות השיר לקרדיטים בחנויות (Spotify, Apple Music וכו׳).",
  },
  4: {
    title: "תמונות ותאריך יציאה.",
    subtitle: "מעלים עטיפה (מכוונים אותה לריבוע), תמונה עדכנית ושולחים לדייויד בקליק.",
  },
}

export default function StormFormApp() {
  const artworkInputRef = useRef<HTMLInputElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)

  const [step, setStep] = useState(1)
  const [hasExtraArtists, setHasExtraArtists] = useState(false)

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

  const createEmptyExtraArtist = (): AdditionalArtist => ({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: "",
    role: "primary",
    instagram: "",
    spotifyPage: "",
    appleMusicPage: "",
  })

  const toggleHasExtraArtists = () => {
    setHasExtraArtists(prev => {
      const next = !prev
      if (next && additionalArtists.length === 0) {
        setAdditionalArtists([createEmptyExtraArtist()])
      }
      return next
    })
  }

  const addAnotherArtist = () => {
    setAdditionalArtists(prev => [...prev, createEmptyExtraArtist()])
  }

  const updateAdditionalArtist = (id: string, patch: Partial<AdditionalArtist>) => {
    setAdditionalArtists(prev => prev.map(a => (a.id === id ? { ...a, ...patch } : a)))
  }

  const removeAdditionalArtist = (id: string) => {
    setAdditionalArtists(prev => {
      const next = prev.filter(a => a.id !== id)
      if (next.length === 0) setHasExtraArtists(false)
      return next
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

  const downloadBlob = (blob: Blob, filename: string) => {
    const link = document.createElement("a")
    const url = URL.createObjectURL(blob)
    link.href = url
    link.download = filename
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1500)
  }

  const goNext = () => {
    if (step === 1 && !formData.songName.trim()) return
    setStep(prev => Math.min(TOTAL_STEPS, prev + 1))
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const goBack = () => {
    setStep(prev => Math.max(1, prev - 1))
    window.scrollTo({ top: 0, behavior: "smooth" })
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

      const validExtraArtists = hasExtraArtists
        ? additionalArtists.filter(a => a.name.trim().length > 0)
        : []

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

  const labelClass = "block text-[13.5px] font-bold text-white/90 mb-2"
  const inputClass =
    "w-full bg-[#161616] border border-white/15 rounded-md px-3.5 py-3 text-sm text-white placeholder:text-white/30 focus:border-[#ea580c] outline-none transition-colors text-right"

  const missingFinal: string[] = []
  if (!croppedArtwork) missingFinal.push("תמונת עטיפה")
  if (!artistPhoto) missingFinal.push("תמונת אמן")

  const currentCopy = STEP_COPY[step]

  return (
    <main
      className="min-h-[100dvh] flex flex-col items-center justify-center text-white px-4 pt-24 pb-16"
      dir="rtl"
    >
      <div className="w-full max-w-[540px] mx-auto relative z-10 space-y-6">
        {/* Top Centered Header (WordPress-style calm focus, deVee dark luxury) */}
        <div className="text-center space-y-2.5 px-2">
          <div className="flex items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/label_logo.png"
              alt="deVee Boutique Label"
              className="w-12 h-12 rounded-full object-cover ring-1 ring-white/20"
            />
          </div>

          <h1 className="text-2xl md:text-[28px] font-bold text-white tracking-tight">
            {currentCopy.title}
          </h1>
          <p className="text-sm text-white/60 leading-relaxed max-w-[440px] mx-auto">
            {currentCopy.subtitle}
          </p>
        </div>

        {/* Centered Single-Focus Card */}
        <div className="bg-[#101010]/95 border border-white/12 rounded-xl shadow-2xl overflow-hidden">
          {/* Top Progress Bar + Step Counter */}
          <div className="px-6 md:px-8 pt-5 pb-3 flex items-center justify-between border-b border-white/[0.06]">
            <span className="text-xs font-medium text-white/50">
              שלב {step} מתוך {TOTAL_STEPS}
            </span>
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {[1, 2, 3, 4].map(n => (
                <span
                  key={n}
                  className={`h-1 rounded-full transition-all duration-300 ${
                    n <= step ? "w-6 bg-[#ea580c]" : "w-3 bg-white/15"
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Step Body */}
          <div className="p-6 md:p-8 space-y-6 text-right">
            {step === 1 && (
              <>
                <div>
                  <label htmlFor="sf-song" className={labelClass}>
                    איך קוראים לשיר? *
                  </label>
                  <input
                    id="sf-song"
                    autoFocus
                    placeholder="לדוג׳: באסה, זוהר ארגוב, Love's On Fire"
                    value={formData.songName}
                    onChange={e => setFormData({ ...formData, songName: e.target.value })}
                    onKeyDown={e => {
                      if (e.key === "Enter" && formData.songName.trim()) goNext()
                    }}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="sf-artist" className={labelClass}>
                    איך שם האמן שלך יופיע בחנויות (Spotify, Apple Music וכו׳)?
                  </label>
                  <input
                    id="sf-artist"
                    placeholder="לדוג׳: קוקו, Yalí, ZOHAR"
                    value={formData.artistName}
                    onChange={e => setFormData({ ...formData, artistName: e.target.value })}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="sf-genre" className={labelClass}>
                    מה הסגנון של השיר?
                  </label>
                  <input
                    id="sf-genre"
                    placeholder="לדוג׳: פופ, היפ הופ, אלקטרוני, מזרחית"
                    value={formData.genre}
                    onChange={e => setFormData({ ...formData, genre: e.target.value })}
                    className={inputClass}
                  />
                </div>

                {/* Stacked Bordered Checkboxes (Reference Pattern) */}
                <div>
                  <p className={labelClass}>עוד משהו שחשוב שנדע על השיר?</p>
                  <div className="border border-white/15 rounded-md divide-y divide-white/10 overflow-hidden bg-[#141414]">
                    <label className="flex items-center gap-3.5 px-4 py-3.5 cursor-pointer hover:bg-white/[0.03] transition-colors select-none">
                      <input
                        type="checkbox"
                        checked={formData.explicit}
                        onChange={e => setFormData({ ...formData, explicit: e.target.checked })}
                        className="w-4 h-4 accent-[#ea580c] shrink-0 cursor-pointer"
                      />
                      <span className="text-sm text-white/80">
                        השיר מכיל מילים בוטות או קללות
                      </span>
                    </label>

                    <label className="flex items-center gap-3.5 px-4 py-3.5 cursor-pointer hover:bg-white/[0.03] transition-colors select-none">
                      <input
                        type="checkbox"
                        checked={hasExtraArtists}
                        onChange={toggleHasExtraArtists}
                        className="w-4 h-4 accent-[#ea580c] shrink-0 cursor-pointer"
                      />
                      <span className="text-sm text-white/80">
                        יש עוד זמר/ת ששרים איתי בשיר
                      </span>
                    </label>
                  </div>
                </div>

                {hasExtraArtists && (
                  <div className="space-y-4 pt-1">
                    {additionalArtists.map((extra, idx) => (
                      <div
                        key={extra.id}
                        className="border border-white/12 rounded-md p-4 bg-[#141414] space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white/80">
                            זמר/ת נוסף #{idx + 1}
                          </span>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                updateAdditionalArtist(extra.id, {
                                  role: extra.role === "primary" ? "featured" : "primary",
                                })
                              }
                              className="text-xs text-[#ea580c] hover:underline cursor-pointer"
                            >
                              {extra.role === "primary" ? "אמן ראשי נוסף" : "מתארח/ת"}
                            </button>
                            <button
                              type="button"
                              onClick={() => removeAdditionalArtist(extra.id)}
                              aria-label="הסר"
                              className="text-white/40 hover:text-white cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <input
                          placeholder="שם הזמר/ת הנוסף (כפי שיופיע ב-Spotify, Apple Music וכו׳)"
                          value={extra.name}
                          onChange={e => updateAdditionalArtist(extra.id, { name: e.target.value })}
                          className={inputClass}
                        />
                        <input
                          placeholder="קישור לאינסטגרם או ספוטיפיי שלו/ה (אופציונלי)"
                          value={extra.spotifyPage}
                          onChange={e =>
                            updateAdditionalArtist(extra.id, { spotifyPage: e.target.value })
                          }
                          className={inputClass}
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={addAnotherArtist}
                      className="inline-flex items-center gap-1.5 text-xs text-white/55 hover:text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#ea580c]" />
                      הוסף עוד אמן
                    </button>
                  </div>
                )}
              </>
            )}

            {step === 2 && (
              <>
                <div>
                  <label htmlFor="sf-ig" className={labelClass}>
                    אינסטגרם
                  </label>
                  <input
                    id="sf-ig"
                    placeholder="https://instagram.com/..."
                    value={formData.instagram}
                    onChange={e => setFormData({ ...formData, instagram: e.target.value })}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="sf-sp" className={labelClass}>
                    עמוד אמן בספוטיפיי
                  </label>
                  <input
                    id="sf-sp"
                    placeholder="הדביקו קישור אם קיים"
                    value={formData.spotifyPage}
                    onChange={e => setFormData({ ...formData, spotifyPage: e.target.value })}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="sf-am" className={labelClass}>
                    עמוד אמן באפל מיוזיק
                  </label>
                  <input
                    id="sf-am"
                    placeholder="הדביקו קישור אם קיים"
                    value={formData.appleMusicPage}
                    onChange={e => setFormData({ ...formData, appleMusicPage: e.target.value })}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="sf-tt" className={labelClass}>
                    טיקטוק
                  </label>
                  <input
                    id="sf-tt"
                    placeholder="הדביקו קישור אם קיים"
                    value={formData.tiktokPage}
                    onChange={e => setFormData({ ...formData, tiktokPage: e.target.value })}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="sf-yt" className={labelClass}>
                    יוטיוב
                  </label>
                  <input
                    id="sf-yt"
                    placeholder="הדביקו קישור אם קיים"
                    value={formData.youtubePage}
                    onChange={e => setFormData({ ...formData, youtubePage: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <div>
                  <label htmlFor="sf-writer" className={labelClass}>
                    מי כתב את המילים?
                  </label>
                  <input
                    id="sf-writer"
                    placeholder="שמות מלאים (לדוג׳: ישראל ישראלי, דוד בן דוד)"
                    value={formData.writer}
                    onChange={e => setFormData({ ...formData, writer: e.target.value })}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="sf-composer" className={labelClass}>
                    מי הלחין את השיר?
                  </label>
                  <input
                    id="sf-composer"
                    placeholder="שמות מלאים"
                    value={formData.composer}
                    onChange={e => setFormData({ ...formData, composer: e.target.value })}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="sf-arranger" className={labelClass}>
                    עיבוד והפקה מוזיקלית
                  </label>
                  <input
                    id="sf-arranger"
                    value={formData.arranger}
                    onChange={e => setFormData({ ...formData, arranger: e.target.value })}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="sf-lyrics" className={labelClass}>
                    מילות השיר
                  </label>
                  <textarea
                    id="sf-lyrics"
                    rows={5}
                    placeholder="הדביקו כאן את מילות השיר..."
                    value={formData.lyrics}
                    onChange={e => setFormData({ ...formData, lyrics: e.target.value })}
                    className={`${inputClass} resize-y leading-relaxed`}
                  />
                </div>
              </>
            )}

            {step === 4 && (
              <>
                {/* Cover Artwork */}
                <div>
                  <label className={labelClass}>תמונת עטיפה לשיר *</label>
                  <input
                    ref={artworkInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleArtworkSelect}
                    className="hidden"
                  />
                  <div className="border border-white/15 rounded-md bg-[#161616] p-4">
                    {croppedArtwork ? (
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3.5 min-w-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={croppedArtwork.previewUrl}
                            alt="עטיפת השיר"
                            className="w-14 h-14 rounded object-cover ring-1 ring-white/15 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white">העטיפה מוכנה</p>
                            <p className="text-xs text-white/45 inline-flex items-center gap-1">
                              <Check className="w-3.5 h-3.5 text-[#ea580c]" /> מכוונת לריבוע באיכות מלאה
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {rawArtworkFile && (
                            <button
                              type="button"
                              onClick={() => openCropSession(rawArtworkFile)}
                              className="px-2.5 py-1.5 rounded bg-white/10 hover:bg-white/15 text-xs text-white inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Crop className="w-3.5 h-3.5" /> כוון
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => artworkInputRef.current?.click()}
                            className="px-2.5 py-1.5 rounded bg-white/5 hover:bg-white/15 text-xs text-white/65 hover:text-white cursor-pointer"
                          >
                            החלף
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => artworkInputRef.current?.click()}
                        className="w-full py-3 text-center space-y-1 cursor-pointer hover:text-white transition-colors"
                      >
                        <p className="text-sm font-medium text-white/85">בחרו תמונת עטיפה מהמכשיר</p>
                        <p className="text-xs text-white/40">ייפתח חלון קטן לכוון אותה לריבוע</p>
                      </button>
                    )}
                  </div>
                </div>

                {/* Artist Photo */}
                <div>
                  <label className={labelClass}>תמונה עדכנית שלך (לפרופיל ב-Spotify, Apple Music וכו׳) *</label>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleArtistPhotoSelect}
                    className="hidden"
                  />
                  <div className="border border-white/15 rounded-md bg-[#161616] p-4">
                    {artistPhoto ? (
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3.5 min-w-0">
                          {artistPhoto.previewUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={artistPhoto.previewUrl}
                              alt="תמונת אמן"
                              className="w-14 h-14 rounded object-cover ring-1 ring-white/15 shrink-0"
                            />
                          ) : (
                            <div className="w-14 h-14 rounded bg-white/10 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-white">תמונת האמן מוכנה</p>
                            <p className="text-xs text-white/45 inline-flex items-center gap-1">
                              <Check className="w-3.5 h-3.5 text-[#ea580c]" /> נטענה בהצלחה
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => photoInputRef.current?.click()}
                          className="px-2.5 py-1.5 rounded bg-white/5 hover:bg-white/15 text-xs text-white/65 hover:text-white shrink-0 cursor-pointer"
                        >
                          החלף
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isProcessingPhoto}
                        onClick={() => photoInputRef.current?.click()}
                        className="w-full py-3 text-center space-y-1 cursor-pointer hover:text-white transition-colors"
                      >
                        <p className="text-sm font-medium text-white/85">
                          {isProcessingPhoto ? "מעבד תמונה..." : "בחרו תמונת אמן עדכנית"}
                        </p>
                        <p className="text-xs text-white/40">תמונה איכותית שלך לעמוד האמן</p>
                      </button>
                    )}
                  </div>
                </div>

                {/* Release Date & TikTok */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="sf-date" className={labelClass}>
                      מתי תרצו שהשיר ייצא?
                    </label>
                    <input
                      id="sf-date"
                      type="date"
                      value={formData.releaseDate}
                      onChange={e => setFormData({ ...formData, releaseDate: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="sf-tt-time" className={labelClass}>
                      קטע לסאונד בטיקטוק
                    </label>
                    <input
                      id="sf-tt-time"
                      placeholder="לדוג׳: 0:35 - 1:08"
                      value={formData.tiktokTiming}
                      onChange={e => setFormData({ ...formData, tiktokTiming: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                </div>
              </>
            )}

            {/* Primary Action Button (Bold Single CTA like Reference) */}
            <div className="pt-2 space-y-3">
              {step < TOTAL_STEPS ? (
                <button
                  type="button"
                  onClick={goNext}
                  disabled={step === 1 && !formData.songName.trim()}
                  className="w-full py-3.5 rounded-md bg-[#ea580c] hover:bg-[#f97316] disabled:opacity-30 text-white font-bold text-sm transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  המשך
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handlePackAndShare}
                  disabled={!croppedArtwork || !artistPhoto || status === "processing"}
                  className="w-full py-3.5 rounded-md bg-[#ea580c] hover:bg-[#f97316] disabled:opacity-30 text-white font-bold text-sm transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  {status === "processing" ? "אורז את החבילה..." : "ארוז ושלח לדייויד בוואטסאפ"}
                </button>
              )}

              {step === 4 && missingFinal.length > 0 && (
                <p className="text-center text-xs text-white/40">
                  כדי לשלוח חסר רק: {missingFinal.join(" ו-")}
                </p>
              )}

              {/* Post-Pack WhatsApp Handoff */}
              {step === 4 && lastZip && (status === "downloaded" || status === "shared") && (
                <div className="border-t border-white/10 pt-4 space-y-3">
                  <p className="text-xs text-white/70 leading-relaxed">
                    {status === "downloaded" ? (
                      <>
                        הקובץ <span className="text-white font-medium" dir="ltr">{lastZip.filename}</span> ירד אליכם.
                        לחצו למטה לפתיחת הוואטסאפ של דייויד וצרפו אותו:
                      </>
                    ) : (
                      <>
                        הקובץ <span className="text-white font-medium" dir="ltr">{lastZip.filename}</span> נארז ונשלח לשיתוף.
                      </>
                    )}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={lastZip.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 min-w-[180px] py-3 px-4 rounded-md bg-white text-black hover:bg-white/90 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" />
                      פתח וואטסאפ לדייויד
                    </a>
                    <button
                      type="button"
                      onClick={() => downloadBlob(lastZip.blob, lastZip.filename)}
                      className="py-3 px-4 rounded-md border border-white/15 hover:border-white/30 text-white/80 hover:text-white text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      הורד שוב
                    </button>
                  </div>
                </div>
              )}

              {step > 1 && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={goBack}
                    className="inline-flex items-center gap-1.5 text-xs text-white/45 hover:text-white transition-colors cursor-pointer"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                    חזרה לשלב הקודם
                  </button>
                </div>
              )}
            </div>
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
