// Public URLs. SITE_URL is the Vercel production origin; keep it in sync with
// the live demo link in README.md and the canonical/OG tags built by Vite.
export const SITE_URL = 'https://wayfinder-haptic-playground.vercel.app';

export const DEPLOY = {
  host: 'vercel',
  base: '/',
} as const;

export const LINKS = {
  github: 'https://github.com/kevinnguyen-design/wayfinder-haptic-playground',
  linkedin: 'https://www.linkedin.com/in/kevinnguyen-design',
} as const;

export const COPY = {
  title: 'Wayfinder',
  promise: 'Directions you feel, not see.',
  subtitle:
    'A thesis concept, made playable: screen-free pedestrian navigation split across two insoles and an armband.',
  description:
    'Directions you feel, not see. A haptic navigation thesis concept, made playable.',
  ogAlt: 'Wayfinder hero: a route stage, a three-channel body diagram, and a haptic cue readout.',
  author: 'Kevin',
} as const;
