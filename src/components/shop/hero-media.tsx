"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

interface HeroMediaProps {
  desktopMedia: string;
  mobileMedia: string;
  isDesktopVideo: boolean;
  isMobileVideo: boolean;
}

/**
 * Renders ONLY the media matching the active viewport (mobile < 1024px OR desktop >= 1024px),
 * preventing desktop browsers from downloading hidden mobile videos (and vice versa).
 * Keeps /hero-mobile.png as poster & default image so the visual never changes.
 */
export function HeroMedia({
  desktopMedia,
  mobileMedia,
  isDesktopVideo,
  isMobileVideo,
}: HeroMediaProps) {
  const [viewport, setViewport] = useState<"unknown" | "mobile" | "desktop">("unknown");

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setViewport(mq.matches ? "desktop" : "mobile");
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  if (viewport === "unknown") {
    return (
      <Image
        src={!isDesktopVideo ? desktopMedia : "/hero-mobile.png"}
        alt="EL HUYAM"
        fill
        priority
        className="object-cover opacity-100"
        sizes="100vw"
      />
    );
  }

  const activeMedia = viewport === "desktop" ? desktopMedia : mobileMedia;
  const activeIsVideo = viewport === "desktop" ? isDesktopVideo : isMobileVideo;

  if (activeIsVideo) {
    return (
      <video
        key={activeMedia}
        autoPlay
        loop
        muted
        playsInline
        preload="metadata"
        poster="/hero-mobile.png"
        className="w-full h-full object-cover opacity-100"
      >
        <source src={activeMedia} type="video/mp4" />
        <source src={activeMedia} type="video/quicktime" />
      </video>
    );
  }

  return (
    <Image
      src={activeMedia}
      alt={viewport === "desktop" ? "EL HUYAM Desktop" : "EL HUYAM Mobile"}
      fill
      priority
      className="object-cover opacity-100"
      sizes="100vw"
    />
  );
}
