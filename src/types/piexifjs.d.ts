declare module "piexifjs" {
  export type Rational = [number, number];
  export type GpsCoordinate = [Rational, Rational, Rational];

  export interface ExifIfd {
    [tag: number]: string | number | number[] | Rational | GpsCoordinate | undefined;
  }

  export interface ExifDict {
    "0th"?: ExifIfd;
    Exif?: ExifIfd;
    GPS?: ExifIfd;
    Interop?: ExifIfd;
    "1st"?: ExifIfd;
    thumbnail?: string | null;
  }

  export const ImageIFD: Record<string, number>;
  export const ExifIFD: Record<string, number>;
  export const GPSIFD: Record<string, number>;
  export const InteropIFD: Record<string, number>;
  export const TAGS: Record<string, Record<number, { name: string; type: string }>>;

  export const GPSHelper: {
    degToDmsRational(degFloat: number): GpsCoordinate;
    dmsRationalToDeg(dmsArray: GpsCoordinate, ref?: string): number;
  };

  export function load(dataUrl: string): ExifDict;
  export function dump(exifObj: ExifDict): string;
  export function insert(exifBytes: string, jpegDataUrl: string): string;
  export function remove(jpegDataUrl: string): string;
}
