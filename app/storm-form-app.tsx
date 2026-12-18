"use client"

import { useRef, useState } from "react"
import { Crop, Download, MessageCircle, Plus, Trash2 } from "lucide-react"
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
  if (!croppedArtwork) missingItems.push("עטיפה")
  if (!artistPhoto) missingItems.push("תמונת אמן")

  const canSubmit = missingItems.length === 0 && status !== "processing"

  const fieldClass =
    "w-full bg-transparent border-b border-white/15 py-3 text-sm text-white placeholder:text-white/25 focus:border-[#ea580c] outline-none transition-colors text-right"

  return (
    <main
      className="min-h-[100dvh] text-white px-5 md:px-10 pt-28 pb-20 md:pt-32 md:pb-24"
      dir="rtl"
    >
      <div className="max-w-[1060px] w-full mx-auto relative z-10 grid grid-cols-1 lg:grid-cols-[310px_1fr] gap-10 lg:gap-16 items-start">
        {/* Sticky Editorial Guide Column */}
        <aside className="lg:sticky lg:top-28 space-y-6 text-right">
          <div className="flex items-center gap-3.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/label_logo.png"
              alt="deVee Boutique Label"
              className="w-11 h-11 rounded-full object-cover ring-1 ring-white/15 shrink-0"
            />
            <div>
              <p className="font-display text-[10px] font-bold uppercase tracking-[0.28em] text-white/45">
                Storm Form
              </p>
              <p className="font-display text-[11px] font-bold tracking-wider text-white/85">
                deVee Boutique Label
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <h1 className="text-2xl md:text-[28px] font-bold tracking-tight text-white leading-snug">
              הכנת השיר להפצה
            </h1>
            <p className="text-[13.5px] text-white/60 leading-7">
              כאן מרכזים את כל הפרטים והתמונות שצריך כדי להעלות את השיר לספוטיפיי, אפל מיוזיק, טיקטוק ויוטיוב.
            </p>
            <p className="text-[13.5px] text-white/45 leading-7">
              ממלאים רק מה שיש — אם עדיין אין לכם עמודי אמן, פשוט משאירים ריק. את תמונת העטיפה מכוונים כאן לריבוע, ובסוף לוחצים לשלוח אליי קובץ אחד מסודר בוואטסאפ.
            </p>
          </div>

          <div className="w-8 h-px bg-[#ea580c]/80" />

          <ol className="space-y-2 text-xs text-white/40 leading-relaxed">
            <li>1. ממלאים שם שיר, שם אמן וקרדיטים</li>
            <li>2. מעלים עטיפה (מכוונים בריבוע) ותמונה עדכנית</li>
            <li>3. לוחצים שליחה — הכל נארז אוטומטית לוואטסאפ</li>
          </ol>
        </aside>

        {/* Minimal Studio Form Canvas */}
        <div className="bg-black/60 backdrop-blur-xl border border-white/10 rounded-2xl p-6 md:p-10 space-y-10 text-right">
          {/* Song & Artist */}
          <section className="space-y-5">
            <h2 className="text-[11px] font-bold tracking-[0.14em] text-[#ea580c]">
              פרטי השיר
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
              <input
                placeholder="שם השיר *"
                value={formData.songName}
                onChange={e => setFormData({ ...formData, songName: e.target.value })}
                className={fieldClass}
              />
              <input
                placeholder="שם האמן (כפי שיופיע בספוטיפיי)"
                value={formData.artistName}
                onChange={e => setFormData({ ...formData, artistName: e.target.value })}
                className={fieldClass}
              />
              <input
                placeholder="ז'אנר (פופ / היפ הופ / מזרחית)"
                value={formData.genre}
                onChange={e => setFormData({ ...formData, genre: e.target.value })}
                className={fieldClass}
              />
              <input
                placeholder="תזמון קטע לטיקטוק (לדוג׳ 0:35-1:08)"
                value={formData.tiktokTiming}
                onChange={e => setFormData({ ...formData, tiktokTiming: e.target.value })}
                className={fieldClass}
              />
              <label className="flex flex-col border-b border-white/15 focus-within:border-[#ea580c] transition-colors py-1.5">
                <span className="text-[11px] text-white/35">תאריך יציאה מבוקש</span>
                <input
                  type="date"
                  value={formData.releaseDate}
                  onChange={e => setFormData({ ...formData, releaseDate: e.target.value })}
                  className="bg-transparent text-sm text-white outline-none pt-1 text-right"
                />
              </label>

              {/* Quiet Explicit Checkbox */}
              <label className="flex items-center justify-between border-b border-white/15 py-3 cursor-pointer select-none">
                <span className="text-sm text-white/65">השיר מכיל מילים בוטות / קללות</span>
                <input
                  type="checkbox"
                  checked={formData.explicit}
                  onChange={e => setFormData({ ...formData, explicit: e.target.checked })}
                  className="w-4 h-4 accent-[#ea580c] cursor-pointer"
                />
              </label>
            </div>

            {/* Optional Co-Artists */}
            {additionalArtists.length > 0 && (
              <div className="space-y-6 pt-3">
                {additionalArtists.map((extra, idx) => (
                  <div
                    key={extra.id}
                    className="border-r-2 border-[#ea580c]/50 pr-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-white/70 font-medium">
                        זמר/ת נוסף בשיר ({idx + 1})
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            updateAdditionalArtist(extra.id, {
                              role: extra.role === "primary" ? "featured" : "primary",
                            })
                          }
                          className="text-[11px] text-white/55 hover:text-white underline underline-offset-4 cursor-pointer"
                        >
                          {extra.role === "primary" ? "מוגדר: אמן ראשי נוסף" : "מוגדר: מתארח/ת"}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeAdditionalArtist(extra.id)}
                          aria-label="הסר אמן נוסף"
                          className="text-white/35 hover:text-white transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3">
                      <input
                        placeholder="שם הזמר/ת הנוסף"
                        value={extra.name}
                        onChange={e => updateAdditionalArtist(extra.id, { name: e.target.value })}
                        className={fieldClass}
                      />
                      <input
                        placeholder="אינסטגרם (אם יש)"
                        value={extra.instagram}
                        onChange={e =>
                          updateAdditionalArtist(extra.id, { instagram: e.target.value })
                        }
                        className={fieldClass}
                      />
                      <input
                        placeholder="ספוטיפיי (אם יש)"
                        value={extra.spotifyPage}
                        onChange={e =>
                          updateAdditionalArtist(extra.id, { spotifyPage: e.target.value })
                        }
                        className={fieldClass}
                      />
                      <input
                        placeholder="אפל מיוזיק (אם יש)"
                        value={extra.appleMusicPage}
                        onChange={e =>
                          updateAdditionalArtist(extra.id, { appleMusicPage: e.target.value })
                        }
                        className={fieldClass}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={handleAddAdditionalArtist}
              className="inline-flex items-center gap-1.5 text-xs text-white/45 hover:text-white transition-colors pt-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#ea580c]" />
              יש עוד זמר/ת בשיר?
            </button>
          </section>

          {/* Artist Pages */}
          <section className="space-y-5 border-t border-white/[0.07] pt-8">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[11px] font-bold tracking-[0.14em] text-[#ea580c]">
                קישורים לעמודים שלך
              </h2>
              <span className="text-[11px] text-white/30">אופציונלי — השאירו ריק אם אין</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
              <input
                placeholder="אינסטגרם"
                value={formData.instagram}
                onChange={e => setFormData({ ...formData, instagram: e.target.value })}
                className={fieldClass}
              />
              <input
                placeholder="ספוטיפיי"
                value={formData.spotifyPage}
                onChange={e => setFormData({ ...formData, spotifyPage: e.target.value })}
                className={fieldClass}
              />
              <input
                placeholder="אפל מיוזיק"
                value={formData.appleMusicPage}
                onChange={e => setFormData({ ...formData, appleMusicPage: e.target.value })}
                className={fieldClass}
              />
              <input
                placeholder="טיקטוק"
                value={formData.tiktokPage}
                onChange={e => setFormData({ ...formData, tiktokPage: e.target.value })}
                className={fieldClass}
              />
              <input
                placeholder="יוטיוב"
                value={formData.youtubePage}
                onChange={e => setFormData({ ...formData, youtubePage: e.target.value })}
                className={`${fieldClass} md:col-span-2`}
              />
            </div>
          </section>

          {/* Credits & Lyrics */}
          <section className="space-y-5 border-t border-white/[0.07] pt-8">
            <h2 className="text-[11px] font-bold tracking-[0.14em] text-[#ea580c]">
              קרדיטים ומילים
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-x-8 gap-y-4">
              <input
                placeholder="כותבי המילים (שמות מלאים)"
                value={formData.writer}
                onChange={e => setFormData({ ...formData, writer: e.target.value })}
                className={fieldClass}
              />
              <input
                placeholder="מלחינים (שמות מלאים)"
                value={formData.composer}
                onChange={e => setFormData({ ...formData, composer: e.target.value })}
                className={fieldClass}
              />
              <input
                placeholder="עיבוד והפקה"
                value={formData.arranger}
                onChange={e => setFormData({ ...formData, arranger: e.target.value })}
                className={fieldClass}
              />
            </div>
            <textarea
              placeholder="הדביקו כאן את מילות השיר..."
              value={formData.lyrics}
              onChange={e => setFormData({ ...formData, lyrics: e.target.value })}
              rows={5}
              className="w-full bg-white/[0.025] border border-white/10 rounded-xl p-4 text-sm text-white outline-none focus:border-[#ea580c] transition-colors resize-y placeholder:text-white/25 text-right leading-relaxed"
            />
          </section>

          {/* Artwork & Artist Photo */}
          <section className="space-y-5 border-t border-white/[0.07] pt-8">
            <h2 className="text-[11px] font-bold tracking-[0.14em] text-[#ea580c]">
              עטיפה ותמונת אמן
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Cover Artwork Tile */}
              <div className="border border-white/12 rounded-xl p-4 bg-white/[0.02] flex flex-col justify-between gap-4">
                <input
                  ref={artworkInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleArtworkSelect}
                  className="hidden"
                />
                {croppedArtwork ? (
                  <>
                    <div className="flex items-center gap-3.5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={croppedArtwork.previewUrl}
                        alt="עטיפת הסינגל"
                        className="w-16 h-16 rounded-lg object-cover ring-1 ring-white/15 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">תמונת עטיפה</p>
                        <p className="text-xs text-white/45">מכוונת ומוכנה להפצה</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 text-xs pt-1 border-t border-white/[0.06]">
                      {rawArtworkFile && (
                        <button
                          type="button"
                          onClick={() => openCropSession(rawArtworkFile)}
                          className="text-white/70 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Crop className="w-3.5 h-3.5" /> כוון שוב
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => artworkInputRef.current?.click()}
                        className="text-white/45 hover:text-white cursor-pointer"
                      >
                        החלף תמונה
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => artworkInputRef.current?.click()}
                    className="w-full py-5 text-center space-y-1.5 hover:text-white transition-colors cursor-pointer"
                  >
                    <p className="text-sm font-medium text-white/85">העלאת תמונת עטיפה *</p>
                    <p className="text-xs text-white/35">ייפתח חלון קטן לכוון אותה לריבוע</p>
                  </button>
                )}
              </div>

              {/* Artist Photo Tile */}
              <div className="border border-white/12 rounded-xl p-4 bg-white/[0.02] flex flex-col justify-between gap-4">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleArtistPhotoSelect}
                  className="hidden"
                />
                {artistPhoto ? (
                  <>
                    <div className="flex items-center gap-3.5">
                      {artistPhoto.previewUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={artistPhoto.previewUrl}
                          alt="תמונת אמן"
                          className="w-16 h-16 rounded-lg object-cover ring-1 ring-white/15 shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-lg bg-white/10 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white">תמונת אמן עדכנית</p>
                        <p className="text-xs text-white/45">מוכנה להפצה</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 text-xs pt-1 border-t border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => photoInputRef.current?.click()}
                        className="text-white/45 hover:text-white cursor-pointer"
                      >
                        החלף תמונה
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={isProcessingPhoto}
                    onClick={() => photoInputRef.current?.click()}
                    className="w-full py-5 text-center space-y-1.5 hover:text-white transition-colors cursor-pointer"
                  >
                    <p className="text-sm font-medium text-white/85">
                      {isProcessingPhoto ? "מעבד תמונה..." : "העלאת תמונת אמן עדכנית *"}
                    </p>
                    <p className="text-xs text-white/35">תמונה שלך לפרופיל בחנויות</p>
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Submit */}
          <div className="space-y-3 pt-2">
            <button
              type="button"
              onClick={handlePackAndShare}
              disabled={!canSubmit}
              className="w-full py-4 rounded-xl font-bold text-sm tracking-wide transition-colors bg-[#ea580c] hover:bg-[#f97316] text-white cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed"
            >
              {status === "processing" ? "אורז את החבילה..." : "ארוז ושלח לדייויד בוואטסאפ"}
            </button>

            {missingItems.length > 0 && (
              <p className="text-center text-xs text-white/35">
                נדרש להשלים: {missingItems.join(" · ")}
              </p>
            )}

            {lastZip && (status === "downloaded" || status === "shared") && (
              <div className="border-t border-white/10 pt-5 space-y-3">
                <p className="text-xs text-white/65 leading-relaxed">
                  {status === "downloaded" ? (
                    <>
                      הקובץ <span className="text-white font-medium" dir="ltr">{lastZip.filename}</span> ירד למחשב.
                      פתחו את הוואטסאפ של דייויד למטה וצרפו את הקובץ.
                    </>
                  ) : (
                    <>
                      הקובץ <span className="text-white font-medium" dir="ltr">{lastZip.filename}</span> נארז ונפתח לשיתוף.
                    </>
                  )}
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <a
                    href={lastZip.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-w-[180px] py-3 px-4 rounded-xl bg-white text-black hover:bg-white/90 text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    פתח וואטסאפ לדייויד
                  </a>
                  <button
                    type="button"
                    onClick={() => downloadBlob(lastZip.blob, lastZip.filename)}
                    className="py-3 px-4 rounded-xl border border-white/15 hover:border-white/30 text-white/80 hover:text-white text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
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
