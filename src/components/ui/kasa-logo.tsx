import * as React from 'react';
import Svg, { Circle, Line } from 'react-native-svg';
import { THEME } from '@/lib/theme';

interface KasaLogoMarkProps {
  size?: number;
  monochrome?: boolean;
  showDot?: boolean;
}

/**
 * Exact 1:1 vector twin of assets/icon.png & assets/splash-icon.png (100x100 viewBox).
 * Guarantees zero visual jump when handing off from native OS splash to AnimatedSplash.
 */
export const KasaLogoMark = React.memo(function KasaLogoMark({
  size = 48,
  monochrome = false,
  showDot = true,
}: KasaLogoMarkProps) {
  const strokeColor = monochrome ? '#FFFFFF' : THEME.foreground;
  const dotColor = monochrome ? '#FFFFFF' : THEME.income;

  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" fill="none">
      {/* Vertical stem */}
      <Line
        x1={24}
        y1={22}
        x2={24}
        y2={78}
        stroke={strokeColor}
        strokeWidth={11.5}
        strokeLinecap="round"
      />
      {/* Upper arm */}
      <Line
        x1={26}
        y1={51}
        x2={58}
        y2={22}
        stroke={strokeColor}
        strokeWidth={11.5}
        strokeLinecap="round"
      />
      {/* Lower leg */}
      <Line
        x1={37}
        y1={45}
        x2={60}
        y2={78}
        stroke={strokeColor}
        strokeWidth={11.5}
        strokeLinecap="round"
      />
      {/* Signature sage precision dot */}
      {showDot ? <Circle cx={77} cy={74} r={6.6} fill={dotColor} /> : null}
    </Svg>
  );
});
