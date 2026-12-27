/**
 * The app's text box: React Native's TextInput, plus one thing: it marks its own touches (onTouchStart → markBoxTouch),
 * so a tap, double tap, long press or drag inside ANY text box never closes the keyboard (see closeOnTap in keyboard.tsx).
 * Every text box in the app uses this one (a test checks that no page uses React Native's TextInput directly).
 * It looks and behaves exactly like TextInput: same props, same ref (focus, blur, clear).
 */
import React, { forwardRef } from 'react';
import { TextInput as RNTextInput, TextInputProps } from 'react-native';
import { markBoxTouch } from './keyboard';

export const TextInput = forwardRef<RNTextInput, TextInputProps>(function TextBox(props, ref) {
  const own = props.onTouchStart;
  return (
    <RNTextInput
      {...props}
      ref={ref}
      onTouchStart={(e) => {
        markBoxTouch(e);
        own?.(e);
      }}
    />
  );
});
export type TextInput = RNTextInput;
