"use client";

import Image from "next/image";
import { useState } from "react";
import styles from "./shop-logo.module.css";

export function ShopLogo({ name, variant = "full" }: {
  name: string;
  variant?: "full" | "horizontal" | "compact";
}) {
  const [loaded, setLoaded] = useState(false);
  if (variant === "compact") {
    return <Image src="/images/milk-jar.svg" alt={name} width={54} height={54} unoptimized />;
  }
  return (
    <span className={styles.wordmark} data-variant={variant} role="img" aria-label={name}>
      {!loaded && <span className={styles.fallback}>{name}</span>}
      <Image src="/images/cai-tiem-sua.png" alt="" width={1565} height={1005}
        unoptimized loading="eager" fetchPriority="high"
        style={{ opacity: loaded ? 1 : 0 }}
        onLoad={() => setLoaded(true)} onError={() => setLoaded(false)} />
    </span>
  );
}

export function MilkWave() {
  return (
    <svg viewBox="0 0 240 112" fill="none" aria-hidden="true">
      <path d="M0 61Q29 45 63 53C109 64 129 79 181 59Q213 46 240 49V112H0Z" fill="var(--vanilla)" />
      <path d="M0 70Q29 54 63 62C109 73 129 88 181 68Q213 55 240 58V112H0Z" fill="white" />
      <path d="M0 73Q29 57 63 65C109 76 129 91 181 71Q213 58 240 61V112H0Z" fill="currentColor" />
      <path d="M145 51C147 43 153 23 164 23C170 23 173 30 167 36C160 42 155 42 145 51ZM133 58C122 56 113 56 112 50C111 44 118 42 124 46Q131 50 133 58Z" fill="currentColor" />
      <path d="M154 36Q157 29 162 28M118 48Q121 48 123 50" stroke="white" strokeWidth="2.3" strokeLinecap="round" />
    </svg>
  );
}
