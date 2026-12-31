import React from "react";
import { assetDefinitions } from "../../shared/assets.mjs";

export default function ProductSketch({ type = "belt", assetId, compact = false }) {
  const asset = assetDefinitions.find((entry) => entry.id === (assetId ?? "studio." + type));
  if (!asset) return <span>暂无设备预览</span>;
  return (
    <svg
      className={`product-sketch ${compact ? "product-sketch-compact" : ""}`}
      viewBox="0 0 240 150"
      role="img"
      aria-label={asset.name + "三维预览"}
    >
      <image
        width="240"
        height="150"
        href={`${import.meta.env.BASE_URL}studio-assets/${asset.id}.webp`}
      />
    </svg>
  );
}
