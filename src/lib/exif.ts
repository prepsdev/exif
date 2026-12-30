import piexif, { type ExifDict, type GpsCoordinate, type Rational } from "piexifjs";

export interface ExifFormData {
  make: string;
  model: string;
  lensModel: string;
  software: string;
  dateTimeOriginal: string;
  focalLength: string;
  fNumber: string;
  exposureTime: string;
  iso: string;
  latitude: string;
  longitude: string;
  altitude: string;
  artist: string;
  copyright: string;
  imageDescription: string;
}

export interface RawExifEntry {
  ifd: string;
  tag: string;
  value: string;
}

export interface LoadedExifResult {
  formData: ExifFormData;
  rawEntries: RawExifEntry[];
  tagCount: number;
  exifObj: ExifDict;
}

export const EMPTY_EXIF_FORM: ExifFormData = {
  make: "",
  model: "",
  lensModel: "",
  software: "",
  dateTimeOriginal: "",
  focalLength: "",
  fNumber: "",
  exposureTime: "",
  iso: "",
  latitude: "",
  longitude: "",
  altitude: "",
  artist: "",
  copyright: "",
  imageDescription: "",
};

function sanitizeAscii(value: string): string {
  return value.replace(/[^\x20-\x7E]/g, "").trim();
}

function readStringTag(val: unknown): string {
  if (typeof val !== "string") return "";
  return val.replace(/\0+$/, "").trim();
}

function isRational(val: unknown): val is Rational {
  return (
    Array.isArray(val) &&
    val.length === 2 &&
    typeof val[0] === "number" &&
    typeof val[1] === "number" &&
    val[1] !== 0
  );
}

function isGpsCoord(val: unknown): val is GpsCoordinate {
  return Array.isArray(val) && val.length === 3 && val.every(isRational);
}

function formatDecimal(num: number, maxDecimals = 2): string {
  return Number(num.toFixed(maxDecimals)).toString();
}

function rationalToDecimalString(val: unknown, maxDecimals = 2): string {
  if (!isRational(val)) return "";
  return formatDecimal(val[0] / val[1], maxDecimals);
}

function formatExposureTime(val: unknown): string {
  if (!isRational(val)) return "";
  const [num, den] = val;
  if (num === 0) return "";
  const seconds = num / den;
  if (seconds < 1) {
    const reciprocal = Math.round(den / num);
    if (reciprocal > 0) return `1/${reciprocal}`;
  }
  return formatDecimal(seconds, 4);
}

function parsePositiveRational(input: string, scale = 100): Rational | null {
  const cleaned = input.trim();
  if (!cleaned) return null;
  if (cleaned.includes("/")) {
    const [nStr, dStr] = cleaned.split("/");
    const n = Number(nStr);
    const d = Number(dStr);
    if (Number.isFinite(n) && Number.isFinite(d) && n > 0 && d > 0) {
      return [Math.round(n), Math.round(d)];
    }
    return null;
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return [Math.round(num * scale), scale];
}

function parseExposureTime(input: string): Rational | null {
  const cleaned = input.trim().replace(/s$/i, "");
  if (!cleaned) return null;
  if (cleaned.includes("/")) {
    const [nStr, dStr] = cleaned.split("/");
    const n = Number(nStr);
    const d = Number(dStr);
    if (Number.isFinite(n) && Number.isFinite(d) && n > 0 && d > 0) {
      return [Math.round(n), Math.round(d)];
    }
    return null;
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  if (num < 1) {
    const den = Math.round(1 / num);
    if (den > 0 && Math.abs(1 / den - num) < 0.0005) {
      return [1, den];
    }
  }
  return [Math.round(num * 10000), 10000];
}

export function exifDateToInputValue(exifDate: string): string {
  const match = exifDate
    .trim()
    .match(/^(\d{4}):(\d{2}):(\d{2})\s+(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return "";
  const [, y, m, d, hh, mm, ss] = match;
  return `${y}-${m}-${d}T${hh}:${mm}${ss ? `:${ss}` : ":00"}`;
}

export function inputValueToExifDate(inputValue: string): string | null {
  const match = inputValue
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return null;
  const [, y, m, d, hh, mm, ss] = match;
  return `${y}:${m}:${d} ${hh}:${mm}:${ss ?? "00"}`;
}

export function getNowInputDateTime(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

export function isJpegDataUrl(dataUrl: string): boolean {
  return /^data:image\/jpe?g;base64,/i.test(dataUrl);
}

export function loadFileAsJpegDataUrl(file: File): Promise<{
  dataUrl: string;
  convertedFrom: string | null;
  width: number;
  height: number;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error("Invalid file data."));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error("Unsupported image format."));
      img.onload = () => {
        if (isJpegDataUrl(result)) {
          resolve({
            dataUrl: result,
            convertedFrom: null,
            width: img.naturalWidth,
            height: img.naturalHeight,
          });
          return;
        }

        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas not available."));
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        const jpegDataUrl = canvas.toDataURL("image/jpeg", 0.96);
        const sourceType = file.type ? file.type.replace("image/", "").toUpperCase() : "image";
        resolve({
          dataUrl: jpegDataUrl,
          convertedFrom: sourceType,
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

function formatRawValue(val: unknown): string {
  if (typeof val === "string") {
    const cleaned = val.replace(/\0+$/, "");
    return cleaned.length > 80 ? `${cleaned.slice(0, 80)}...` : cleaned;
  }
  if (typeof val === "number") return String(val);
  if (isRational(val)) return `${val[0]}/${val[1]}`;
  if (Array.isArray(val)) {
    const str = JSON.stringify(val);
    return str.length > 80 ? `${str.slice(0, 80)}...` : str;
  }
  return String(val ?? "");
}

export function readExifFromDataUrl(dataUrl: string): LoadedExifResult {
  let exifObj: ExifDict;
  try {
    exifObj = piexif.load(dataUrl);
  } catch {
    exifObj = { "0th": {}, Exif: {}, GPS: {}, Interop: {}, "1st": {} };
  }

  const zeroth = exifObj["0th"] ?? {};
  const exif = exifObj.Exif ?? {};
  const gps = exifObj.GPS ?? {};

  let latitude = "";
  const latVal = gps[piexif.GPSIFD.GPSLatitude];
  const latRef = readStringTag(gps[piexif.GPSIFD.GPSLatitudeRef]);
  if (isGpsCoord(latVal)) {
    const deg = piexif.GPSHelper.dmsRationalToDeg(latVal, latRef || "N");
    if (Number.isFinite(deg)) latitude = formatDecimal(deg, 6);
  }

  let longitude = "";
  const lonVal = gps[piexif.GPSIFD.GPSLongitude];
  const lonRef = readStringTag(gps[piexif.GPSIFD.GPSLongitudeRef]);
  if (isGpsCoord(lonVal)) {
    const deg = piexif.GPSHelper.dmsRationalToDeg(lonVal, lonRef || "E");
    if (Number.isFinite(deg)) longitude = formatDecimal(deg, 6);
  }

  let altitude = "";
  const altVal = gps[piexif.GPSIFD.GPSAltitude];
  const altRef = gps[piexif.GPSIFD.GPSAltitudeRef];
  if (isRational(altVal)) {
    const meters = altVal[0] / altVal[1];
    const signed = altRef === 1 ? -meters : meters;
    altitude = formatDecimal(signed, 2);
  }

  const rawDate =
    readStringTag(exif[piexif.ExifIFD.DateTimeOriginal]) ||
    readStringTag(zeroth[piexif.ImageIFD.DateTime]);

  const isoVal = exif[piexif.ExifIFD.ISOSpeedRatings];
  const isoStr =
    typeof isoVal === "number"
      ? String(isoVal)
      : Array.isArray(isoVal) && typeof isoVal[0] === "number"
        ? String(isoVal[0])
        : "";

  const formData: ExifFormData = {
    make: readStringTag(zeroth[piexif.ImageIFD.Make]),
    model: readStringTag(zeroth[piexif.ImageIFD.Model]),
    lensModel: readStringTag(exif[piexif.ExifIFD.LensModel]),
    software: readStringTag(zeroth[piexif.ImageIFD.Software]),
    dateTimeOriginal: exifDateToInputValue(rawDate),
    focalLength: rationalToDecimalString(exif[piexif.ExifIFD.FocalLength], 2),
    fNumber: rationalToDecimalString(exif[piexif.ExifIFD.FNumber], 2),
    exposureTime: formatExposureTime(exif[piexif.ExifIFD.ExposureTime]),
    iso: isoStr,
    latitude,
    longitude,
    altitude,
    artist: readStringTag(zeroth[piexif.ImageIFD.Artist]),
    copyright: readStringTag(zeroth[piexif.ImageIFD.Copyright]),
    imageDescription: readStringTag(zeroth[piexif.ImageIFD.ImageDescription]),
  };

  const rawEntries: RawExifEntry[] = [];
  const ifdNames = ["0th", "Exif", "GPS"] as const;
  for (const ifdName of ifdNames) {
    const section = exifObj[ifdName];
    if (!section) continue;
    for (const [tagKey, val] of Object.entries(section)) {
      const tagNum = Number(tagKey);
      const tagName = piexif.TAGS[ifdName]?.[tagNum]?.name ?? `Tag ${tagKey}`;
      rawEntries.push({
        ifd: ifdName,
        tag: tagName,
        value: formatRawValue(val),
      });
    }
  }

  return {
    formData,
    rawEntries,
    tagCount: rawEntries.length,
    exifObj,
  };
}

function setOrDelete(
  ifd: Record<number, unknown>,
  tag: number,
  value: unknown | null
) {
  if (value === null || value === undefined || value === "") {
    delete ifd[tag];
  } else {
    ifd[tag] = value;
  }
}

export function applyExifToDataUrl(
  originalDataUrl: string,
  formData: ExifFormData,
  baseExifObj?: ExifDict
): { dataUrl: string; verifiedTagCount: number; rawEntries: RawExifEntry[] } {
  const exifObj: ExifDict = {
    "0th": { ...(baseExifObj?.["0th"] ?? {}) },
    Exif: { ...(baseExifObj?.Exif ?? {}) },
    GPS: { ...(baseExifObj?.GPS ?? {}) },
    Interop: { ...(baseExifObj?.Interop ?? {}) },
    "1st": { ...(baseExifObj?.["1st"] ?? {}) },
    thumbnail: baseExifObj?.thumbnail ?? null,
  };

  const zeroth = exifObj["0th"]!;
  const exif = exifObj.Exif!;
  const gps = exifObj.GPS!;

  setOrDelete(zeroth, piexif.ImageIFD.Make, sanitizeAscii(formData.make));
  setOrDelete(zeroth, piexif.ImageIFD.Model, sanitizeAscii(formData.model));
  setOrDelete(exif, piexif.ExifIFD.LensModel, sanitizeAscii(formData.lensModel));
  setOrDelete(zeroth, piexif.ImageIFD.Software, sanitizeAscii(formData.software));

  const exifDate = inputValueToExifDate(formData.dateTimeOriginal);
  setOrDelete(exif, piexif.ExifIFD.DateTimeOriginal, exifDate);
  setOrDelete(exif, piexif.ExifIFD.DateTimeDigitized, exifDate);
  setOrDelete(zeroth, piexif.ImageIFD.DateTime, exifDate);

  setOrDelete(
    exif,
    piexif.ExifIFD.FocalLength,
    parsePositiveRational(formData.focalLength, 100)
  );
  setOrDelete(
    exif,
    piexif.ExifIFD.FNumber,
    parsePositiveRational(formData.fNumber, 100)
  );
  setOrDelete(
    exif,
    piexif.ExifIFD.ExposureTime,
    parseExposureTime(formData.exposureTime)
  );

  const isoNum = Number(formData.iso.trim());
  setOrDelete(
    exif,
    piexif.ExifIFD.ISOSpeedRatings,
    formData.iso.trim() && Number.isInteger(isoNum) && isoNum > 0 && isoNum <= 65535
      ? isoNum
      : null
  );

  const latNum = Number(formData.latitude.trim());
  if (
    formData.latitude.trim() !== "" &&
    Number.isFinite(latNum) &&
    latNum >= -90 &&
    latNum <= 90
  ) {
    gps[piexif.GPSIFD.GPSLatitudeRef] = latNum < 0 ? "S" : "N";
    gps[piexif.GPSIFD.GPSLatitude] = piexif.GPSHelper.degToDmsRational(
      Math.abs(latNum)
    );
  } else {
    delete gps[piexif.GPSIFD.GPSLatitudeRef];
    delete gps[piexif.GPSIFD.GPSLatitude];
  }

  const lonNum = Number(formData.longitude.trim());
  if (
    formData.longitude.trim() !== "" &&
    Number.isFinite(lonNum) &&
    lonNum >= -180 &&
    lonNum <= 180
  ) {
    gps[piexif.GPSIFD.GPSLongitudeRef] = lonNum < 0 ? "W" : "E";
    gps[piexif.GPSIFD.GPSLongitude] = piexif.GPSHelper.degToDmsRational(
      Math.abs(lonNum)
    );
  } else {
    delete gps[piexif.GPSIFD.GPSLongitudeRef];
    delete gps[piexif.GPSIFD.GPSLongitude];
  }

  const altNum = Number(formData.altitude.trim());
  if (formData.altitude.trim() !== "" && Number.isFinite(altNum)) {
    gps[piexif.GPSIFD.GPSAltitudeRef] = altNum < 0 ? 1 : 0;
    gps[piexif.GPSIFD.GPSAltitude] = [Math.round(Math.abs(altNum) * 100), 100];
  } else {
    delete gps[piexif.GPSIFD.GPSAltitudeRef];
    delete gps[piexif.GPSIFD.GPSAltitude];
  }

  setOrDelete(zeroth, piexif.ImageIFD.Artist, sanitizeAscii(formData.artist));
  setOrDelete(zeroth, piexif.ImageIFD.Copyright, sanitizeAscii(formData.copyright));
  setOrDelete(
    zeroth,
    piexif.ImageIFD.ImageDescription,
    sanitizeAscii(formData.imageDescription)
  );

  let exifBytes: string;
  try {
    exifBytes = piexif.dump(exifObj);
  } catch {
    // Fallback if original thumbnail or malformed Interop/1st IFD caused dump to fail
    exifObj.thumbnail = null;
    exifObj["1st"] = {};
    exifObj.Interop = {};
    exifBytes = piexif.dump(exifObj);
  }

  const outputDataUrl = piexif.insert(exifBytes, originalDataUrl);
  const verified = readExifFromDataUrl(outputDataUrl);

  return {
    dataUrl: outputDataUrl,
    verifiedTagCount: verified.tagCount,
    rawEntries: verified.rawEntries,
  };
}

export function stripExifFromDataUrl(dataUrl: string): string {
  return piexif.remove(dataUrl);
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(",");
  const mimeMatch = header.match(/data:([^;]+);/);
  const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
