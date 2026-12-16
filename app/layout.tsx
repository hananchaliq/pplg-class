import type { Metadata, Viewport } from "next";
import {
  Newsreader,
  Plus_Jakarta_Sans,
  JetBrains_Mono,
  Caveat,
} from "next/font/google";
import "./globals.css";
import { VisualTierProvider } from "@/lib/visual-tier";
import { ThemeProvider } from "@/lib/theme";
import { SadAudioProvider } from "@/lib/sad-audio";
import { PageFlipAudioProvider } from "@/lib/page-flip-audio";
import { LoadingProvider } from "@/lib/loading-context";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { VanishingPageTransition } from "@/components/layout/vanishing-page-transition";
import { ReadingProgressBar } from "@/components/layout/editorial-chrome";
import { MotionRootProvider } from "@/components/ui/motion-primitives";
import { EditorialToastProvider } from "@/components/ui/editorial-toast";

const newsreader = Newsreader({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-display-serif",
  display: "swap",
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-body-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-tech-mono",
  display: "swap",
});

const caveat = Caveat({
  subsets: ["latin"],
  variable: "--font-note-hand",
  display: "swap",
});

export const metadata: Metadata = {
  title: "XII PPLG 1 — Album Kenangan MAKN Ende (2024–2027)",
  description:
    "Arsip kelulusan digital, ruang 3D interaktif, buku kenangan, papan cita-cita, dan etalase karya kelas XII PPLG 1 MAKN Ende.",
  keywords: [
    "XII PPLG 1",
    "MAKN Ende",
    "Album Kenangan",
    "Yearbook 3D",
    "PPLG",
    "Flores",
    "NTT",
  ],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F7F8F6" },
    { media: "(prefers-color-scheme: dark)", color: "#0E1417" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const themeInitScript = `
    (function(){
      try {
        var t = localStorage.getItem('xii_pplg1_theme');
        var isDark = t === 'dark' || (!t && window.matchMedia('(prefers-color-scheme: dark)').matches);
        if (isDark) {
          document.documentElement.classList.add('dark');
          document.documentElement.style.colorScheme = 'dark';
        } else {
          document.documentElement.style.colorScheme = 'light';
        }
      } catch(e) {}
    })();
  `;

  return (
    <html
      lang="id"
      suppressHydrationWarning
      className={`${newsreader.variable} ${plusJakartaSans.variable} ${jetbrainsMono.variable} ${caveat.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen bg-background font-sans text-foreground antialiased selection:bg-primary/20 selection:text-foreground">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-primary-foreground focus:shadow-lg"
        >
          Langsung ke konten utama
        </a>
        <MotionRootProvider>
          <ThemeProvider>
            <VisualTierProvider>
              <SadAudioProvider>
                <PageFlipAudioProvider>
                  <LoadingProvider>
                    <EditorialToastProvider>
                      <ReadingProgressBar />
                      <div className="relative flex min-h-screen flex-col">
                        <Navbar />
                        <main id="main-content" className="relative flex-1">
                          <VanishingPageTransition>
                            {children}
                          </VanishingPageTransition>
                        </main>
                        <Footer />
                      </div>
                    </EditorialToastProvider>
                  </LoadingProvider>
                </PageFlipAudioProvider>
              </SadAudioProvider>
            </VisualTierProvider>
          </ThemeProvider>
        </MotionRootProvider>
      </body>
    </html>
  );
}
