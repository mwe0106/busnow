/**
 * The app's only Text/TextInput. Fixes maxFontSizeMultiplier in one place (03 §2-5: system font
 * scaling up to 200 %) and applies typography tokens. Never pass allowFontScaling={false}.
 */
import type { Ref } from 'react';
import { type HostInstance, Text, TextInput, type TextInputProps, type TextProps } from 'react-native';

import { type ColorName, Typography, type TypographyVariant, usePalette } from '@/constants/theme';

export const MAX_FONT_SCALE = 2;

type AppTextProps = TextProps & {
  variant?: TypographyVariant;
  color?: ColorName;
  /** Numbers that change every 15 s keep a fixed width (03 §2-5). */
  tabular?: boolean;
  /** React 19 passes `ref` as a prop; forwarded to Text (e.g. to move screen-reader focus). */
  ref?: Ref<HostInstance>;
};

export function AppText({ variant = 'bodyLarge', color = 'text', tabular, style, ...rest }: AppTextProps) {
  const palette = usePalette();
  return (
    <Text
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      lineBreakStrategyIOS="hangul-word"
      {...rest}
      style={[
        Typography[variant],
        { color: palette[color] },
        tabular ? { fontVariant: ['tabular-nums'] } : null,
        style,
      ]}
    />
  );
}

export function AppTextInput(props: TextInputProps) {
  return <TextInput maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} />;
}
