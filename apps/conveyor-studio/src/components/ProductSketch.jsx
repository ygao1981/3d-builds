import React, { useId } from "react";

/** 程序化产品示意图；设备比例和精确外观由三维工作区表达。 */
export default function ProductSketch({ type = "belt", compact = false }) {
  const id = useId().replace(/:/g, "");
  const leg = (x, y) => (
    <g key={`${x}-${y}`}>
      <path d={`M${x} ${y}v25l-5 3v-25`} fill="#7991a8" />
      <path d={`M${x - 5} ${y + 28}l10 3 7-4-11-3z`} fill="#b4c4d0" />
    </g>
  );
  const isCurve = type === "curve";
  const isBranch = type === "merge" || type === "diverter";
  return (
    <svg
      className={`product-sketch ${compact ? "product-sketch-compact" : ""}`}
      viewBox="0 0 240 150"
      role="img"
      aria-label="设备结构示意图"
    >
      <defs>
        <linearGradient id={`${id}-body`} x1="0" x2="0.85" y1="0" y2="1">
          <stop stopColor="#7e94aa" />
          <stop offset="1" stopColor="#536b84" />
        </linearGradient>
        <linearGradient id={`${id}-belt`} x1="0" x2="1" y1="0" y2="1">
          <stop stopColor="#384b5c" />
          <stop offset="1" stopColor="#1c2d3d" />
        </linearGradient>
      </defs>
      <ellipse cx="122" cy="126" rx="90" ry="12" fill="#d6dee6" opacity=".45" />
      <g transform={isCurve ? "translate(12 -3)" : ""}>
        {leg(60, 82)}
        {leg(170, 83)}
        {leg(110, 105)}
        {isCurve ? (
          <>
            <path
              d="M45 69Q83 35 120 44L183 78 153 99 113 78Q99 68 79 88Z"
              fill={`url(#${id}-body)`}
            />
            <path
              d="M45 69v13l34 19v-13zM79 88v13q20-22 34-10l40 21v-13l-40-21q-14-12-34 10M153 99v13l30-21v-13z"
              fill="#657e98"
            />
            <path
              d="M54 69q29-25 62-18l54 29-19 12-34-18q-22-14-40 6z"
              fill={`url(#${id}-belt)`}
            />
            <path
              d="M76 66l12-4 7 8m29-5 9 5-3 7"
              fill="none"
              stroke="#f8fbff"
              strokeWidth="2"
              opacity=".7"
            />
          </>
        ) : (
          <>
            <path d="M31 71l100-41 82 44-101 42z" fill={`url(#${id}-body)`} />
            <path d="M31 71v13l81 45v-13z" fill="#a2b1c0" />
            <path d="M112 116v13l101-42v-13z" fill="#607b95" />
            <path d="M43 70l88-33 68 37-87 35z" fill={`url(#${id}-belt)`} />
            {(type === "roller" || type === "buffer") &&
              Array.from({ length: 12 }, (_, i) => (
                <path
                  key={i}
                  d={`M${47 + i * 7.25} ${70 - i * 2.73}l65 36`}
                  stroke={i % 2 ? "#bbc8d3" : "#8fa6b9"}
                  strokeWidth="4"
                />
              ))}
            {type !== "roller" && type !== "buffer" && (
              <>
                <path
                  d="M87 71l15-5-1 7M134 80l15-5-1 7"
                  fill="none"
                  stroke="#b7c7d5"
                  strokeWidth="2"
                />
                <path
                  d="M52 79l82-32M72 90l82-32M92 101l82-32"
                  stroke="#52697d"
                  opacity=".5"
                  strokeWidth="1"
                />
              </>
            )}
            {isBranch && (
              <>
                <path
                  d="M119 41l36-18 58 31-31 16z"
                  fill={`url(#${id}-body)`}
                />
                <path d="M182 70v12l31-15v-13z" fill="#6c859d" />
                <path d="M130 42l25-12 48 25-22 9z" fill={`url(#${id}-belt)`} />
                <path
                  d="M156 44l14 7-8 2"
                  fill="none"
                  stroke="#d8e2ea"
                  strokeWidth="2"
                />
              </>
            )}
            {type === "scanner" && (
              <>
                <path
                  d="M78 87V37l31-13 51 27v50l-10 4V56l-41-22-21 8v49z"
                  fill="#0e6acc"
                />
                <path d="M88 91V42l21-8v49" fill="#277fdb" />
                <path
                  d="M104 48l37 20v24l-37-20z"
                  fill="#5fd3f7"
                  opacity=".17"
                />
                <path d="M105 60l36 20" stroke="#ef6b55" strokeWidth="2" />
              </>
            )}
            {type === "lift" && (
              <>
                <path
                  d="M49 69V23l12-5 8 5v47M162 83V35l12-5 8 5v47"
                  fill="#7391ab"
                />
                <path
                  d="M48 23l100-35 35 47-13 5-28-38-81 28z"
                  fill="#98aebf"
                />
                <path
                  d="M85 71v-22m-7 7 7-7 7 7"
                  stroke="#f0a331"
                  fill="none"
                  strokeWidth="3"
                />
              </>
            )}
            {type === "buffer" && (
              <>
                <path d="M111 69l21-8 18 10v18l-21 8-18-10z" fill="#ba8b58" />
                <path d="M111 69l18 10 21-8-18-10z" fill="#d8b282" />
                <path d="M129 79v18l21-8v-18z" fill="#cba371" />
              </>
            )}
          </>
        )}
      </g>
    </svg>
  );
}
