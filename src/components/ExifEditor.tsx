"use client";

import React, { useCallback, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  FileImage,
  MapPin,
  RotateCcw,
  Share,
  ShieldOff,
  Sliders,
  Smartphone,
  Tag,
  Upload,
} from "lucide-react";
import type { ExifDict } from "piexifjs";
import {
  EMPTY_EXIF_FORM,
  applyExifToDataUrl,
  dataUrlToBlob,
  formatFileSize,
  generateTimestampFilename,
  getNowInputDateTime,
  loadFileAsJpegDataUrl,
  readExifFromDataUrl,
  stripExifFromDataUrl,
  type ExifFormData,
  type RawExifEntry,
} from "@/lib/exif";
import type { PhonePreset } from "@/lib/phonePresets";
import PhonePresetSelect from "@/components/PhonePresetSelect";

type TabId = "phone" | "datetime" | "exposure" | "raw";

interface LoadedPhoto {
  fileName: string;
  fileSize: number;
  width: number;
  height: number;
  dataUrl: string;
  convertedFrom: string | null;
  originalExifObj: ExifDict;
  originalFormData: ExifFormData;
  originalRawEntries: RawExifEntry[];
}

const TABS: {
  id: TabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "phone", label: "Phone & Camera", icon: Smartphone },
  { id: "datetime", label: "Date & GPS", icon: MapPin },
  { id: "exposure", label: "Exposure", icon: Sliders },
  { id: "raw", label: "Raw", icon: Tag },
];

const emptySubscribe = () => () => {};
let cachedCanShareFiles: boolean | null = null;
function getCanShareFilesSnapshot(): boolean {
  if (cachedCanShareFiles !== null) return cachedCanShareFiles;
  try {
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.canShare === "function"
    ) {
      const probe = new File([new Uint8Array([0xff, 0xd8])], "test.jpg", {
        type: "image/jpeg",
      });
      cachedCanShareFiles = navigator.canShare({ files: [probe] });
      return cachedCanShareFiles;
    }
  } catch {
    // ignore
  }
  cachedCanShareFiles = false;
  return false;
}

export default function ExifEditor() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [photo, setPhoto] = useState<LoadedPhoto | null>(null);
  const [formData, setFormData] = useState<ExifFormData>(EMPTY_EXIF_FORM);
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);
  const [rawEntries, setRawEntries] = useState<RawExifEntry[]>([]);
  const [activeTab, setActiveTab] = useState<TabId>("phone");
  const [isDragging, setIsDragging] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [isStripped, setIsStripped] = useState(false);
  const canShareFiles = useSyncExternalStore(
    emptySubscribe,
    getCanShareFilesSnapshot,
    () => false
  );
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const hasUserEditedCamera =
    selectedPresetId !== null ||
    formData.make.trim() !== "" ||
    formData.model.trim() !== "" ||
    formData.lensModel.trim() !== "" ||
    formData.software.trim() !== "";

  const handleFile = useCallback(
    async (file: File) => {
      setStatusMessage(null);
      if (!file.type.startsWith("image/")) {
        setStatusMessage({
          type: "error",
          text: "Please upload an image file (JPEG, PNG, or WebP).",
        });
        return;
      }

      try {
        const { dataUrl, convertedFrom, width, height } =
          await loadFileAsJpegDataUrl(file);
        const loaded = readExifFromDataUrl(dataUrl);

        setPhoto({
          fileName: file.name,
          fileSize: file.size,
          width,
          height,
          dataUrl,
          convertedFrom,
          originalExifObj: loaded.exifObj,
          originalFormData: loaded.formData,
          originalRawEntries: loaded.rawEntries,
        });

        // If user already picked a phone preset or typed camera details before uploading, keep them
        if (!hasUserEditedCamera) {
          setFormData({
            ...loaded.formData,
            dateTimeOriginal:
              loaded.formData.dateTimeOriginal || getNowInputDateTime(),
          });
        } else {
          setFormData((prev) => ({
            ...prev,
            dateTimeOriginal:
              prev.dateTimeOriginal ||
              loaded.formData.dateTimeOriginal ||
              getNowInputDateTime(),
            latitude: prev.latitude || loaded.formData.latitude,
            longitude: prev.longitude || loaded.formData.longitude,
            altitude: prev.altitude || loaded.formData.altitude,
          }));
        }

        setRawEntries(loaded.rawEntries);
        setIsStripped(false);

        if (convertedFrom) {
          setStatusMessage({
            type: "info",
            text: `Converted ${convertedFrom} to high-quality JPEG so EXIF metadata can be embedded.`,
          });
        }
      } catch (err) {
        setStatusMessage({
          type: "error",
          text: err instanceof Error ? err.message : "Could not load image.",
        });
      }
    },
    [hasUserEditedCamera]
  );

  const onFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleFile(file);
    e.target.value = "";
  };

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const updateField = (key: keyof ExifFormData, value: string) => {
    setIsStripped(false);
    setStatusMessage(null);
    if (
      key === "make" ||
      key === "model" ||
      key === "lensModel" ||
      key === "software"
    ) {
      setSelectedPresetId(null);
    }
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleSelectPreset = (preset: PhonePreset | null) => {
    setIsStripped(false);
    setStatusMessage(null);
    if (!preset) {
      setSelectedPresetId(null);
      return;
    }
    setSelectedPresetId(preset.id);
    setFormData((prev) => ({
      ...prev,
      make: preset.make,
      model: preset.model,
      lensModel: preset.lensModel,
      software: preset.software,
      focalLength: preset.focalLength,
      fNumber: preset.fNumber,
      exposureTime: preset.exposureTime,
      iso: preset.iso,
      dateTimeOriginal: prev.dateTimeOriginal || getNowInputDateTime(),
    }));
  };

  const handleReset = () => {
    setSelectedPresetId(null);
    setIsStripped(false);
    if (!photo) {
      setFormData(EMPTY_EXIF_FORM);
      setStatusMessage(null);
      return;
    }
    setFormData(photo.originalFormData);
    setRawEntries(photo.originalRawEntries);
    setStatusMessage({
      type: "info",
      text: "Restored original EXIF metadata from uploaded photo.",
    });
  };

  const handleStripAll = () => {
    setSelectedPresetId(null);
    setFormData(EMPTY_EXIF_FORM);
    setRawEntries([]);
    setIsStripped(true);
    setStatusMessage({
      type: "info",
      text: "All EXIF fields cleared. Save to export a clean photo with 0 EXIF tags.",
    });
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      setStatusMessage({
        type: "error",
        text: "Geolocation is not supported in this browser.",
      });
      return;
    }
    setIsLocating(true);
    setStatusMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        setIsStripped(false);
        setFormData((prev) => ({
          ...prev,
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
          altitude:
            pos.coords.altitude !== null
              ? pos.coords.altitude.toFixed(1)
              : prev.altitude,
        }));
      },
      () => {
        setIsLocating(false);
        setStatusMessage({
          type: "error",
          text: "Location permission denied or unavailable.",
        });
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const buildOutputFile = (): {
    blob: Blob;
    fileName: string;
    verifiedCount: number;
  } | null => {
    if (!photo) {
      setStatusMessage({
        type: "error",
        text: "Please choose a photo first before saving.",
      });
      return null;
    }

    let outputDataUrl: string;
    let verifiedCount = 0;

    if (isStripped) {
      outputDataUrl = stripExifFromDataUrl(photo.dataUrl);
      verifiedCount = readExifFromDataUrl(outputDataUrl).tagCount;
      setRawEntries([]);
    } else {
      const result = applyExifToDataUrl(
        photo.dataUrl,
        formData,
        photo.originalExifObj
      );
      outputDataUrl = result.dataUrl;
      verifiedCount = result.verifiedTagCount;
      setRawEntries(result.rawEntries);
    }

    return {
      blob: dataUrlToBlob(outputDataUrl),
      fileName: generateTimestampFilename(),
      verifiedCount,
    };
  };

  const handleDownload = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const built = buildOutputFile();
      if (!built) return;

      const url = URL.createObjectURL(built.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = built.fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      setStatusMessage({
        type: "success",
        text: isStripped
          ? `Downloaded ${built.fileName} with all EXIF removed (${built.verifiedCount} tags).`
          : `Downloaded ${built.fileName} with ${built.verifiedCount} EXIF tags verified inside the file.`,
      });
    } catch (err) {
      setStatusMessage({
        type: "error",
        text:
          err instanceof Error
            ? `Failed to save EXIF: ${err.message}`
            : "Failed to save EXIF metadata.",
      });
    }
  };

  const handleSaveToPhotos = async () => {
    try {
      const built = buildOutputFile();
      if (!built) return;

      const file = new File([built.blob], built.fileName, {
        type: "image/jpeg",
      });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: built.fileName,
        });
        setStatusMessage({
          type: "success",
          text: `Shared ${built.fileName} (${built.verifiedCount} EXIF tags verified). Tap "Save Image" on iPhone to save straight to Photos.`,
        });
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
      setStatusMessage({
        type: "error",
        text: "Share sheet unavailable — use Download File instead.",
      });
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col items-center justify-center px-4 py-8 sm:py-12">
      <div className="w-full max-w-[660px]">
        {/* Main Neobrutalist Card (Saweria-inspired) */}
        <main className="neo-card px-5 py-7 sm:px-9 sm:py-9">
          {/* Header / Brand */}
          <div className="flex flex-col items-center text-center mb-7">
            <div className="w-14 h-14 rounded-xl bg-[#F3EEFF] border-2 border-[#1E1B2E] shadow-[4px_4px_0px_#1E1B2E] flex items-center justify-center mb-4">
              <Camera className="w-7 h-7 text-[#7C6BF0]" strokeWidth={2.2} />
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#1E1B2E]">
              exif.edit
            </h1>
            <p className="font-display text-base sm:text-lg text-[#1E1B2E]/80 mt-1.5">
              Phone Photo EXIF Editor
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/jpg,image/png,image/webp"
            onChange={onFileInputChange}
            className="hidden"
          />

          <form onSubmit={handleDownload} className="space-y-6">
            {/* Upload Zone or Compact Loaded Photo Bar */}
            {!photo ? (
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={onDrop}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className={`cursor-pointer rounded-xl border-2 border-dashed border-[#1E1B2E] px-5 py-7 text-center transition-colors ${
                  isDragging
                    ? "bg-[#E9E1FF]"
                    : "bg-[#F3EEFF]/70 hover:bg-[#F3EEFF]"
                }`}
              >
                <div className="mx-auto w-10 h-10 rounded-lg bg-[#FFFDF9] border-2 border-[#1E1B2E] shadow-[3px_3px_0px_#1E1B2E] flex items-center justify-center mb-2.5">
                  <Upload className="w-4 h-4 text-[#1E1B2E]" />
                </div>
                <p className="text-sm font-medium text-[#1E1B2E]">
                  Tap to choose a photo or drop it here
                </p>
                <p className="text-xs text-[#1E1B2E]/60 mt-1">
                  JPEG (lossless) · PNG / WebP (auto-converted to JPEG)
                </p>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-3.5 rounded-xl bg-[#F3EEFF]/65 border-2 border-[#1E1B2E]">
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.dataUrl}
                    alt={photo.fileName}
                    className="w-16 h-16 rounded-lg object-cover border-2 border-[#1E1B2E] shrink-0 bg-white"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold truncate text-[#1E1B2E]">
                      {photo.fileName}
                    </p>
                    <p className="text-xs text-[#1E1B2E]/65 mt-0.5">
                      {photo.width}×{photo.height} · {formatFileSize(photo.fileSize)}
                    </p>
                    <div className="flex flex-wrap gap-1.5 mt-1.5">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded-md bg-[#FFFDF9] border border-[#1E1B2E] text-[#1E1B2E]">
                        <FileImage className="w-3 h-3 text-[#7C6BF0]" />
                        {isStripped
                          ? "0 tags (stripped)"
                          : `${rawEntries.length} EXIF tags`}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="neo-btn bg-[#FFFDF9] hover:bg-[#F3EEFF] px-3.5 py-2 text-xs font-medium text-[#1E1B2E] shrink-0 self-start sm:self-center cursor-pointer"
                >
                  Change Photo
                </button>
              </div>
            )}

            {/* Category Tabs */}
            <div className="flex flex-wrap gap-2">
              {TABS.map(({ id, label, icon: Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border-2 border-[#1E1B2E] transition-all cursor-pointer ${
                      active
                        ? "bg-[#7C6BF0] text-white shadow-[3px_3px_0px_#1E1B2E]"
                        : "bg-[#FFFDF9] text-[#1E1B2E] hover:bg-[#F3EEFF]"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {label}
                    {id === "raw" && (
                      <span className="opacity-80">({rawEntries.length})</span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Tab Content */}
            <div className="pt-1">
              {activeTab === "phone" && (
                <div className="space-y-5">
                  <PhonePresetSelect
                    selectedId={selectedPresetId}
                    onSelect={handleSelectPreset}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5 pt-1">
                    <div>
                      <label className="block text-xs font-medium text-[#1E1B2E] mb-1">
                        Camera Make:
                      </label>
                      <input
                        type="text"
                        value={formData.make}
                        onChange={(e) => updateField("make", e.target.value)}
                        placeholder="e.g. Apple, samsung, Google"
                        className="neo-input"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1E1B2E] mb-1">
                        Camera Model:
                      </label>
                      <input
                        type="text"
                        value={formData.model}
                        onChange={(e) => updateField("model", e.target.value)}
                        placeholder="e.g. iPhone 16 Pro, SM-S928B"
                        className="neo-input"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-[#1E1B2E] mb-1">
                        Lens Model:
                      </label>
                      <input
                        type="text"
                        value={formData.lensModel}
                        onChange={(e) =>
                          updateField("lensModel", e.target.value)
                        }
                        placeholder="e.g. iPhone 16 Pro back triple camera 6.765mm f/1.78"
                        className="neo-input"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-medium text-[#1E1B2E] mb-1">
                        Software / OS Version:
                      </label>
                      <input
                        type="text"
                        value={formData.software}
                        onChange={(e) =>
                          updateField("software", e.target.value)
                        }
                        placeholder="e.g. 18.2, S928BXXS3AXK4"
                        className="neo-input"
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "datetime" && (
                <div className="space-y-5">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-medium text-[#1E1B2E]">
                        Date &amp; Time Taken:
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          updateField("dateTimeOriginal", getNowInputDateTime())
                        }
                        className="inline-flex items-center gap-1 text-xs text-[#7C6BF0] hover:underline cursor-pointer"
                      >
                        <Clock className="w-3 h-3" />
                        Set to now
                      </button>
                    </div>
                    <input
                      type="datetime-local"
                      step="1"
                      value={formData.dateTimeOriginal}
                      onChange={(e) =>
                        updateField("dateTimeOriginal", e.target.value)
                      }
                      className="neo-input"
                    />
                  </div>

                  <div className="pt-2 border-t border-dashed border-[#1E1B2E]/20">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <span className="text-xs font-medium text-[#1E1B2E]">
                        GPS Coordinates (optional):
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={handleUseCurrentLocation}
                          disabled={isLocating}
                          className="inline-flex items-center gap-1 text-xs text-[#7C6BF0] hover:underline cursor-pointer disabled:opacity-50"
                        >
                          <MapPin className="w-3 h-3" />
                          {isLocating ? "Locating..." : "Use my location"}
                        </button>
                        {(formData.latitude ||
                          formData.longitude ||
                          formData.altitude) && (
                          <button
                            type="button"
                            onClick={() => {
                              updateField("latitude", "");
                              updateField("longitude", "");
                              updateField("altitude", "");
                            }}
                            className="text-xs text-[#D9465F] hover:underline cursor-pointer"
                          >
                            Clear GPS
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-5 gap-y-4">
                      <div>
                        <label className="block text-[11px] text-[#1E1B2E]/70 mb-1">
                          Latitude (-90 to 90):
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={formData.latitude}
                          onChange={(e) =>
                            updateField("latitude", e.target.value)
                          }
                          placeholder="-6.208800"
                          className="neo-input"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#1E1B2E]/70 mb-1">
                          Longitude (-180 to 180):
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={formData.longitude}
                          onChange={(e) =>
                            updateField("longitude", e.target.value)
                          }
                          placeholder="106.845600"
                          className="neo-input"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#1E1B2E]/70 mb-1">
                          Altitude (meters):
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={formData.altitude}
                          onChange={(e) =>
                            updateField("altitude", e.target.value)
                          }
                          placeholder="12"
                          className="neo-input"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "exposure" && (
                <div className="space-y-4">
                  <p className="text-[11px] text-[#1E1B2E]/60">
                    Auto-filled when you pick a phone model above — optional to
                    edit manually.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
                    <div>
                      <label className="block text-xs font-medium text-[#1E1B2E] mb-1">
                        Focal Length (mm):
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={formData.focalLength}
                        onChange={(e) =>
                          updateField("focalLength", e.target.value)
                        }
                        placeholder="e.g. 6.76"
                        className="neo-input"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1E1B2E] mb-1">
                        Aperture (f-number):
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={formData.fNumber}
                        onChange={(e) => updateField("fNumber", e.target.value)}
                        placeholder="e.g. 1.78"
                        className="neo-input"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1E1B2E] mb-1">
                        Shutter Speed (sec):
                      </label>
                      <input
                        type="text"
                        value={formData.exposureTime}
                        onChange={(e) =>
                          updateField("exposureTime", e.target.value)
                        }
                        placeholder="e.g. 1/120"
                        className="neo-input"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#1E1B2E] mb-1">
                        ISO Speed:
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={formData.iso}
                        onChange={(e) => updateField("iso", e.target.value)}
                        placeholder="e.g. 64"
                        className="neo-input"
                      />
                    </div>
                  </div>
                </div>
              )}

              {activeTab === "raw" && (
                <div className="rounded-lg border-2 border-[#1E1B2E] bg-[#FAF7F2] max-h-64 overflow-y-auto">
                  {rawEntries.length === 0 ? (
                    <p className="p-4 text-xs text-[#1E1B2E]/60 text-center">
                      No EXIF tags yet. Upload a photo, pick a phone preset, and
                      save to inspect the written tags here.
                    </p>
                  ) : (
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="sticky top-0 bg-[#F3EEFF] border-b-2 border-[#1E1B2E]">
                        <tr>
                          <th className="py-2 px-3 font-semibold">IFD</th>
                          <th className="py-2 px-3 font-semibold">Tag</th>
                          <th className="py-2 px-3 font-semibold">Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rawEntries.map((entry, idx) => (
                          <tr
                            key={`${entry.ifd}-${entry.tag}-${idx}`}
                            className="border-b border-[#1E1B2E]/10 last:border-b-0"
                          >
                            <td className="py-1.5 px-3 text-[#7C6BF0] font-medium whitespace-nowrap">
                              {entry.ifd}
                            </td>
                            <td className="py-1.5 px-3 font-medium whitespace-nowrap">
                              {entry.tag}
                            </td>
                            <td className="py-1.5 px-3 text-[#1E1B2E]/75 break-all">
                              {entry.value}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}
            </div>

            {/* Status Banner */}
            {statusMessage && (
              <div
                className={`flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg border-2 border-[#1E1B2E] text-xs ${
                  statusMessage.type === "success"
                    ? "bg-[#E6F9F0]"
                    : statusMessage.type === "error"
                      ? "bg-[#FFE8EC]"
                      : "bg-[#F3EEFF]"
                }`}
              >
                {statusMessage.type === "success" ? (
                  <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-[#1E1B2E] shrink-0 mt-0.5" />
                )}
                <span>{statusMessage.text}</span>
              </div>
            )}

            {/* Bottom Action Bar */}
            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-4 pt-2">
              <div className="flex items-center gap-4 text-xs">
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 text-[#1E1B2E]/80 hover:text-[#7C6BF0] underline underline-offset-4 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={handleStripAll}
                  className="inline-flex items-center gap-1.5 text-[#1E1B2E]/80 hover:text-[#D9465F] underline underline-offset-4 cursor-pointer"
                >
                  <ShieldOff className="w-3.5 h-3.5" />
                  Strip EXIF
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                {canShareFiles && (
                  <button
                    type="button"
                    disabled={!photo}
                    onClick={() => void handleSaveToPhotos()}
                    className="neo-btn bg-[#7C6BF0] hover:bg-[#6A58E5] text-white font-medium text-sm px-5 py-2.5 inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Share className="w-4 h-4" />
                    Save to Photos
                  </button>
                )}
                <button
                  type="submit"
                  disabled={!photo}
                  className="neo-btn bg-[#FF8A65] hover:bg-[#FF7448] text-[#1E1B2E] font-medium text-sm px-6 py-2.5 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  {canShareFiles ? "Download File" : "Save & Download"}
                </button>
              </div>
            </div>

            {canShareFiles && (
              <p className="text-[11px] text-[#1E1B2E]/60 text-right">
                iPhone: tap <strong>Save to Photos</strong> →{" "}
                <strong>Save Image</strong> to save directly to your Photos
                gallery with EXIF intact.
              </p>
            )}
          </form>
        </main>

        {/* Footer below the card (Saweria-inspired) */}
        <footer className="mt-6 px-1 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs text-[#1E1B2E]/75">
          <div className="space-y-1">
            <p>100% client-side — photos never leave your device</p>
            <p className="text-[#1E1B2E]/55">
              Saved as YYYYMMDDHHMMSS.jpg with EXIF intact
            </p>
          </div>
          <div className="flex sm:flex-col sm:items-end gap-3 sm:gap-1 underline underline-offset-4 decoration-[#1E1B2E]/30">
            <span>JPEG Lossless</span>
            <span>Ready for Vercel</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
