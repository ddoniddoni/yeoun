import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  HSL_BANDS, HSL_BAND_NAMES, HSL_CENTERS, HSL_CHANNELS, HSL_CHANNEL_NAMES, NO_GRADE, SPLIT_HUES, hasHsl,
  type ColorGradeControls, type HslAdjustment, type HslBand, type HslChannel,
} from '../domain/filters/colorGrade';
import { EffectAmount } from './EffectAmount';
import { createThemedStyles, useCameraTheme } from './ThemeProvider';

type GradeProps = {
  settings: ColorGradeControls; disabled: boolean; accent: string; wash: string;
  onGrade(patch: Partial<ColorGradeControls>): void;
};
const bandColor = (band: HslBand) => `hsl(${HSL_CENTERS[band]}, 70%, 52%)`;
const hueColor = (turns: number) => `hsl(${Math.round(turns * 360)}, 62%, 56%)`;
const HSL_RESET: Partial<ColorGradeControls> = Object.fromEntries(HSL_BANDS.flatMap(band =>
  HSL_CHANNELS.map(channel => [`${band}${channel}`, 0])));

export function Segments<T extends string>({ label, options, value, disabled, accent, wash, onChange }: {
  label: string; options: readonly (readonly [T, string])[]; value: T; disabled: boolean; accent: string; wash: string; onChange(value: T): void;
}) {
  const styles = useStyles();
  return <View accessibilityRole="tablist" accessibilityLabel={label} style={styles.segments}>
    {options.map(([key, name]) => <Pressable key={key} accessibilityRole="tab" accessibilityLabel={name}
      accessibilityState={{ selected: value === key, disabled }} disabled={disabled} onPress={() => onChange(key)}
      style={({ pressed }) => [styles.segment, value === key && { backgroundColor: wash, borderColor: accent }, pressed && styles.pressed, disabled && styles.disabled]}>
      <Text maxFontSizeMultiplier={1.4} style={[styles.segmentText, value === key && { color: accent }]}>{name}</Text>
    </Pressable>)}
  </View>;
}

function ResetLink({ label, disabled, onPress }: { label: string; disabled: boolean; onPress(): void }) {
  const theme = useCameraTheme();
  const styles = useStyles();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.reset, pressed && styles.pressed, disabled && styles.disabled]}>
    <Text style={[styles.resetText, { color: theme.secondary }]}>{label}</Text>
  </Pressable>;
}

/** Six colour bands, each with hue, saturation and brightness, like the HSL panels of photo editors. */
export function HslEditor({ settings, disabled, accent, wash, onGrade }: GradeProps) {
  const theme = useCameraTheme();
  const styles = useStyles();
  const [band, setBand] = useState<HslBand>('orange');
  const [channel, setChannel] = useState<HslChannel>('Saturation');
  const key: HslAdjustment = `${band}${channel}`;
  const adjusted = (item: HslBand) => HSL_CHANNELS.some(part => settings[`${item}${part}`] !== 0);
  return <View style={styles.editor}>
    <View accessibilityRole="radiogroup" accessibilityLabel="조절할 색" style={styles.swatches}>
      {HSL_BANDS.map(item => <Pressable key={item} accessibilityRole="radio"
        accessibilityLabel={`${HSL_BAND_NAMES[item]}${adjusted(item) ? ', 조절됨' : ''}`}
        accessibilityState={{ checked: band === item, disabled }} disabled={disabled} onPress={() => setBand(item)}
        style={({ pressed }) => [styles.swatchTarget, pressed && styles.pressed, disabled && styles.disabled]}>
        <View style={[styles.swatchRing, band === item && { borderColor: theme.text }]}>
          <View style={[styles.swatch, { backgroundColor: bandColor(item) }]} />
        </View>
        <View style={[styles.mark, adjusted(item) && { backgroundColor: accent }]} />
      </Pressable>)}
    </View>
    <Segments<HslChannel> label="색의 속성" options={HSL_CHANNELS.map(part => [part, HSL_CHANNEL_NAMES[part]] as const)} value={channel}
      disabled={disabled} accent={accent} wash={wash} onChange={setChannel} />
    <EffectAmount label={`${HSL_BAND_NAMES[band]} ${HSL_CHANNEL_NAMES[channel]}`} value={settings[key]} signed
      disabled={disabled} accent={accent} onChange={value => onGrade({ [key]: value })} />
    {hasHsl(settings) ? <ResetLink label="HSL 모두 초기화" disabled={disabled} onPress={() => onGrade(HSL_RESET)} /> : null}
  </View>;
}

type ToneRange = 'shadow' | 'highlight' | 'balance';
const RANGES: readonly (readonly [ToneRange, string])[] = [['shadow', '그림자'], ['highlight', '하이라이트'], ['balance', '균형']];
/** First pick of a colour starts at a gentle 30 so the tint is visible without overpowering the look. */
const FIRST_TINT = 0.3;

/** Separate tints for shadows and highlights, with a balance that moves where they meet. */
export function SplitToneEditor({ settings, disabled, accent, wash, onGrade }: GradeProps) {
  const theme = useCameraTheme();
  const styles = useStyles();
  const [range, setRange] = useState<ToneRange>('shadow');
  const name = RANGES.find(([key]) => key === range)![1];
  const tone = range === 'balance' ? undefined : { hue: `${range}Hue` as const, tint: `${range}Tint` as const };
  return <View style={styles.editor}>
    <Segments<ToneRange> label="스플릿 톤 영역" options={RANGES} value={range} disabled={disabled} accent={accent} wash={wash} onChange={setRange} />
    {tone ? <>
      <View accessibilityRole="radiogroup" accessibilityLabel={`${name} 색`} style={styles.swatches}>
        <Pressable accessibilityRole="radio" accessibilityLabel="색 없음" accessibilityState={{ checked: settings[tone.tint] === 0, disabled }}
          disabled={disabled} onPress={() => onGrade({ [tone.tint]: 0 })}
          style={({ pressed }) => [styles.swatchTarget, pressed && styles.pressed, disabled && styles.disabled]}>
          <View style={[styles.swatchRing, settings[tone.tint] === 0 && { borderColor: theme.text }]}>
            <View style={[styles.swatch, styles.none]}><View style={[styles.slash, { backgroundColor: theme.secondary }]} /></View>
          </View>
        </Pressable>
        {SPLIT_HUES.map(item => {
          const checked = settings[tone.tint] > 0 && Math.abs(settings[tone.hue] - item.hue) < 0.005;
          return <Pressable key={item.name} accessibilityRole="radio" accessibilityLabel={item.name}
            accessibilityState={{ checked, disabled }} disabled={disabled}
            onPress={() => onGrade({ [tone.hue]: item.hue, [tone.tint]: settings[tone.tint] > 0 ? settings[tone.tint] : FIRST_TINT })}
            style={({ pressed }) => [styles.swatchTarget, pressed && styles.pressed, disabled && styles.disabled]}>
            <View style={[styles.swatchRing, checked && { borderColor: theme.text }]}>
              <View style={[styles.swatch, { backgroundColor: hueColor(item.hue) }]} />
            </View>
          </Pressable>;
        })}
      </View>
      <EffectAmount label={`${name} 색 농도`} value={settings[tone.tint]} disabled={disabled} accent={accent}
        onChange={value => onGrade({ [tone.tint]: value })} />
    </> : <>
      <EffectAmount label="균형" value={settings.splitBalance} signed disabled={disabled} accent={accent}
        onChange={value => onGrade({ splitBalance: value })} />
      <Text style={styles.note}>+ 쪽은 하이라이트 색이, − 쪽은 그림자 색이 더 넓게 퍼져요</Text>
    </>}
    {settings.shadowTint > 0 || settings.highlightTint > 0 || settings.splitBalance !== 0
      ? <ResetLink label="스플릿 톤 초기화" disabled={disabled} onPress={() => onGrade({
        shadowHue: NO_GRADE.shadowHue, shadowTint: 0, highlightHue: NO_GRADE.highlightHue, highlightTint: 0, splitBalance: 0,
      })} /> : null}
  </View>;
}

const useStyles = createThemedStyles(theme => StyleSheet.create({
  editor: { gap: 12 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 4 },
  swatchTarget: { minWidth: 36, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 4 },
  swatchRing: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 26, height: 26, borderRadius: 13 },
  none: { borderWidth: 1, borderColor: theme.line, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  slash: { width: 30, height: 1.5, transform: [{ rotate: '-45deg' }] },
  mark: { width: 4, height: 4, borderRadius: 2 },
  segments: { flexDirection: 'row', gap: 8 },
  segment: { flex: 1, minHeight: 44, borderRadius: theme.controlRadius, borderWidth: 1, borderColor: theme.line,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  segmentText: { color: theme.secondary, fontSize: 13, fontWeight: '500' },
  note: { color: theme.secondary, fontSize: 12, lineHeight: 18 },
  reset: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  resetText: { fontSize: 13, textDecorationLine: 'underline' },
  pressed: { opacity: 0.65 }, disabled: { opacity: 0.4 },
}));
