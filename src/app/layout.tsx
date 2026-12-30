import type { Metadata } from "next";
import { Comfortaa, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const comfortaa = Comfortaa({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const ibmPlexMono = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "exif.edit — Edit Photo EXIF Metadata",
  description:
    "Upload a photo, edit or strip its EXIF metadata right in your browser, and download with EXIF preserved.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${comfortaa.variable} ${ibmPlexMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#FAF7F2] text-[#1E1B2E] font-mono selection:bg-[#FF8A65]/30">
        {children}
      </body>
    </html>
  );
}
