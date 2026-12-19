import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: 180,
          height: 180,
          borderRadius: 40,
          background: "linear-gradient(135deg, #c73b82 0%, #9b2d65 100%)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            color: "#fff",
            fontSize: 64,
            fontWeight: 900,
            lineHeight: 1,
            fontFamily: "sans-serif",
          }}
        >
          GO
        </div>
        <div
          style={{
            color: "rgba(255,255,255,0.7)",
            fontSize: 18,
            fontWeight: 700,
            letterSpacing: "0px",
            fontFamily: "sans-serif",
          }}
        >
          AprovaIA
        </div>
      </div>
    ),
    { ...size }
  );
}
