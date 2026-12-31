import React, { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';

// Culorile și fonturile vin din theme.js; componentele de bază din kit.js.
import { C, CG, F, sentence, ss } from './theme';
import * as K from './kit';
export { C, CG, F, sentence, ss };

// Umbră discretă (pe iOS din shadow*, pe Android din elevation). Culoarea e păstrată în semnătură pentru ecranele vechi.
export function glow(color, strength = 12) {
  return K.shadow(strength);
}

// Curba de mișcare „premium”: pornește repede, se așază lin
export const PREMIUM = Easing.bezier(0.16, 1, 0.3, 1);

// Apare cu fade și alunecare de jos în sus. delay în ms, pentru apariții eșalonate.
export function FadeIn({ children, delay = 0, style }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 560, delay, easing: PREMIUM, useNativeDriver: true }).start();
  }, []);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

export const NeonButton = (props) => <K.Button {...props} />;
export const Card = (props) => <K.Card {...props} />;
export const Chip = (props) => <K.Chip {...props} />;
export const Input = (props) => <K.Input {...props} />;
export const Title = ({ children }) => <K.Title>{children}</K.Title>;
export const Section = ({ children }) => <K.Section>{children}</K.Section>;
export const text = K.text;
export const SlideTabs = (props) => <K.SlideTabs {...props} />;
export const PageHead = ({ kicker, title }) => <K.PageHead kicker={kicker} title={title} />;
export const Stat = ({ value, label }) => <K.Stat value={value} label={label} />;
