import "./globals.css";
import { Baloo_2, Nunito } from "next/font/google";
import GameNav from "./GameNav";
import Stage from "./ui/Stage";
import MotionProvider from "./ui/MotionProvider";
import { ServiceWorker } from "./OfflineSupport";
import ScriptRetry from "./ScriptRetry";

// Rounded, friendly faces: Baloo 2 for titles and buttons (readable from
// across the room), Nunito for everything else.
const display = Baloo_2({
  subsets: ["latin", "latin-ext"],
  weight: ["600", "700", "800"],
  variable: "--font-baloo",
});
const body = Nunito({ subsets: ["latin", "latin-ext"], variable: "--font-nunito" });

export const metadata = {
  title: "Trivia",
  description: "Juegos de preguntas y respuestas",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // The build this page belongs to: a page left open since before a deploy
    // must not save its old list of files with the new pages (public/sw.js).
    <html lang="es" data-version={process.env.BUILD_VERSION} className={`${display.variable} ${body.variable}`}>
      <head>
        <ScriptRetry />
        <meta charSet="utf-8" />
        <title>{metadata.title}</title>
        <meta name="description" content={metadata.description} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#fff8ee" />
        <link rel="icon" href="/favicon.ico" />
        <meta name="robots" content="noindex" />
      </head>

      <body className="font-sans">
        <ServiceWorker />
        <Stage />
        <MotionProvider>
          <GameNav />
          {children}
        </MotionProvider>
      </body>
    </html>
  );
}
