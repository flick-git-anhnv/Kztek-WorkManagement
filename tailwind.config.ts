import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      spacing: {
        "7.5": "1.875rem",
        "8.5": "2.125rem",
        "9.5": "2.375rem",
      },
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        surface: "var(--surface)",
        "surface-2": "var(--surface-2)",
        "surface-3": "var(--surface-3)",
        line: "var(--border)",
        "line-strong": "var(--border-strong)",
        muted: {
          DEFAULT: "var(--muted)",
          light: "var(--muted-light)",
        },
        accent: {
          DEFAULT: "var(--accent)",
          hover: "var(--accent-hover)",
          subtle: "var(--accent-subtle)",
          blue: "#3B82F6",
          purple: "#8B5CF6",
          emerald: "#10B981",
        },
        // Bảng màu thương hiệu KZTEK (Import / Danh sách / sửa hàng loạt)
        kz: {
          orange: "#F05922", // dùng khi cần độ mờ (accent là var() nên border-accent/60 không sinh CSS)
          navy: "#251C53",
          "navy-2": "#4A3F8C",
          lavender: "#B8B3D6",
          peach: "#FFAA80",
          gray: "#CBCBCB",
          // Đổi theo theme qua CSS variable (không dùng được modifier độ mờ /10)
          ink: "var(--kz-ink)",
          warn: "var(--kz-warn-ink)",
        },
      },
      fontFamily: {
        sans: ["var(--font-geist-sans)", "system-ui", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "Consolas", "monospace"],
      },
    },
  },
  plugins: [],
};

export default config;
