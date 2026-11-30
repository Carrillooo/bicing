// ─────────────────────────────────────────────────────────────
// RIDE STUDIO — central configuration.
// Change brand, palette, commerce rules and asset paths here only.
// ─────────────────────────────────────────────────────────────
export const BRAND = {
  name: 'RIDE STUDIO',
  slogan: 'TWO WORLDS. ONE PASSION.',
  claim: 'Tu vehículo. Tus reglas.',
  currency: 'EUR',
  locale: 'es-ES',
  demoNotice: 'Prototipo de demostración — productos, precios, stock y compatibilidades ficticios.',
};

export const PALETTE = {
  carbon: '#080808',
  graphite: '#141414',
  metal: '#252525',
  titanium: '#B8BEC5',
  white: '#FFFFFF',
  accentBike: '#C8FF2E',
  accentMoto: '#FF3B1F',
};

export const COMMERCE = {
  freeShippingThreshold: 99,
  shippingMethods: [
    { id: 'standard', label: 'Estándar (3–5 días)', price: 4.95 },
    { id: 'express', label: 'Express (24–48 h)', price: 9.95 },
    { id: 'pickup', label: 'Recogida en punto RIDE (demo)', price: 0 },
  ],
  // Promo codes are demo-only and validated locally.
  promoCodes: {
    RIDE10: { type: 'percent', value: 10, label: '10 % de descuento (demo)' },
    DEMO20: { type: 'percent', value: 20, min: 150, label: '20 % en pedidos desde 150 € (demo)' },
    ENVIOGRATIS: { type: 'shipping', label: 'Envío gratuito (demo)' },
  },
  taxRate: 0.21, // IVA incluido en precios — sólo informativo
};

// Asset locations. Drop real files in these folders and they are picked up.
export const ASSETS = {
  // Optional HDRI. While null, the procedural studio environment (RoomEnvironment) is used.
  // Set to 'assets/environments/studio.hdr' once you download one (e.g. Poly Haven, CC0).
  hdri: null,
  meshoptDecoder: true,
};

export const PREFS_DEFAULT = {
  skipIntro: false,
  reducedMotion: null, // null = follow OS setting
  sound: false,
  quality: 'auto', // auto | high | low
};

export const STORAGE_KEY = 'ridestudio:v1';
