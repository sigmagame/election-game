import type { Metadata } from "next";
import "./globals.css";
import { Inter, Poppins } from "next/font/google";
import { cn } from "@/lib/utils";
import { TooltipProvider } from "@/components/ui/tooltip";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-poppins",
});

export const metadata: Metadata = {
  title: "Indian Election Simulator",
  description:
    "Build your political party, form alliances and simulate Indian elections.",
};

// Applies the saved theme before first paint so the page does not flash.
const themeScript = `try{var t=localStorage.getItem("election-game-theme");if(t==="dark")document.documentElement.classList.add("dark")}catch(e){}`;

// Picks the layout once per device: "tablet" for touch screens up to 1400px wide
// (iPad, Android tablets), "desktop" otherwise. Override for testing with ?device=tablet
// or ?device=desktop (remembered); ?device=auto clears it.
const deviceScript = `(function(){var d=document.documentElement;function pick(){try{var q=new URLSearchParams(location.search).get("device");if(q==="auto")localStorage.removeItem("election-game-device");else if(q==="tablet"||q==="desktop")localStorage.setItem("election-game-device",q);var o=localStorage.getItem("election-game-device");if(o==="tablet"||o==="desktop")return o}catch(e){}var touch=matchMedia("(pointer: coarse)").matches||(navigator.maxTouchPoints>1&&/Mac/.test(navigator.platform));var w=Math.max(screen.width,screen.height);return touch&&w<=1400?"tablet":"desktop"}d.setAttribute("data-device",pick())})()`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("font-sans", inter.variable, poppins.variable)}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: deviceScript }} />
      </head>
      <body suppressHydrationWarning>
        <TooltipProvider>{children}</TooltipProvider>
      </body>
    </html>
  );
}
