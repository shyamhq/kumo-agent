import Svg, { G, Path, Rect } from "react-native-svg";
import { withUnistyles } from "react-native-unistyles";
import { KUMO_MARK_PATH } from "@/components/icons/kumo-logo";
import type { Theme } from "@/styles/theme";

function ComputerMark({ colors }: { colors: Theme["colors"] }) {
  return (
    <Svg width={232} height={156} viewBox="0 0 232 156" fill="none" accessible={false}>
      <G stroke={colors.foregroundMuted} strokeWidth={1.5} strokeLinecap="round" opacity={0.42}>
        <Path d="M15 129h202M34 137h21m118 0h17M42 53v6m-3-3h6m142 30v6m-3-3h6M76 10h3m75 1h2" />
        <Path d="M24 90h14m157-33h12M24 97h6m172-33h10" strokeDasharray="1 5" />
      </G>
      <G stroke={colors.accentBright} strokeWidth={1.8} strokeLinejoin="round">
        <Path d="M48 19q0 9 8 9-8 0-8 9 0-9-8-9 8 0 8-9ZM184 24q0 7 6 7-6 0-6 7 0-7-6-7 6 0 6-7Z" />
        <Path d="M31 69v8m-4-4h8m162 29v8m-4-4h8" />
      </G>
      <G stroke={colors.foregroundMuted} strokeWidth={1.6} strokeLinejoin="round">
        <Rect x={72} y={89} width={88} height={26} rx={5} fill={colors.surface3} />
        <Rect x={68} y={22} width={104} height={84} rx={11} fill={colors.surface3} />
        <Rect x={60} y={22} width={104} height={84} rx={11} fill={colors.surface2} />
        <Rect x={69} y={31} width={86} height={56} rx={6} fill={colors.surface0} />
        <Path d="M61 114h110l10 10v5H51v-5Z" fill={colors.surface2} />
        <Path d="M51 124h130m-95-27h18" />
        <Path d="M64 117h104m-108 4h112" strokeDasharray="6 3" />
      </G>
      <Path
        d={KUMO_MARK_PATH}
        fill={colors.accentBright}
        fillRule="evenodd"
        transform="translate(82 29) scale(.058)"
      />
      <Rect x={71} y={94} width={7} height={5} rx={2} fill={colors.accentBright} />
      <Path d="M126 97h26" stroke={colors.foregroundMuted} strokeWidth={3} strokeLinecap="round" />
    </Svg>
  );
}

export const WelcomeComputer = withUnistyles(ComputerMark, (theme) => ({ colors: theme.colors }));
