import { desdeV1, type TemplateConfig } from '../rules/config'

/** Punto de partida de una plantilla personalizada: sencilla, para editar en el asistente. */
export const personalizada: TemplateConfig = desdeV1({
  version: 1,
  levels: { min: 1, max: 20 },
  xp: { mode: 'linear', perLevel: 1000 },
  primaryStats: [
    { key: 'fuerza', name: 'Fuerza', abbr: 'FUE' },
    { key: 'destreza', name: 'Destreza', abbr: 'DES' },
    { key: 'constitucion', name: 'Constitución', abbr: 'CON' },
    { key: 'inteligencia', name: 'Inteligencia', abbr: 'INT' },
    { key: 'sabiduria', name: 'Sabiduría', abbr: 'SAB' },
    { key: 'carisma', name: 'Carisma', abbr: 'CAR' },
  ],
  pointsTotal: 60,
  creationRange: { min: 1, max: 20 },
  modifier: { preset: 'dnd' },
  proficiency: {
    mode: 'by_choice',
    byLevel: [
      { from: 1, to: 4, bonus: 2 },
      { from: 5, to: 8, bonus: 3 },
      { from: 9, to: 12, bonus: 4 },
      { from: 13, to: 16, bonus: 5 },
      { from: 17, to: 20, bonus: 6 },
    ],
  },
  secondaryStats: { enabled: false },
  armorClass: [{ key: 'defensa', name: 'Defensa', base: 10, stats: ['destreza'], addProficiency: false }],
  resources: [{ key: 'vida', name: 'Vida', base: 10, spentLabel: 'Daño sufrido', color: 'vida' }],
  tiers: [
    { key: 'comun', name: 'Común', color: '#b3aaa3' },
    { key: 'raro', name: 'Raro', color: '#98c9f6' },
    { key: 'epico', name: 'Épico', color: '#c9b2f5' },
    { key: 'legendario', name: 'Legendario', color: '#f0cb7e' },
  ],
  equipmentSlots: [
    { key: 'cabeza', name: 'Cabeza', icon: 'casco', allowsModifiers: true },
    { key: 'torso', name: 'Torso', icon: 'pechera', allowsModifiers: true },
    { key: 'arma_principal', name: 'Arma principal', icon: 'arma', allowsModifiers: true },
    { key: 'arma_secundaria', name: 'Arma secundaria', icon: 'daga', allowsModifiers: true },
    { key: 'manos', name: 'Manos', icon: 'mano', allowsModifiers: true },
    { key: 'pies', name: 'Pies', icon: 'botas', allowsModifiers: true },
    { key: 'cuello', name: 'Cuello', icon: 'amuleto', allowsModifiers: true },
    { key: 'anillo', name: 'Anillo', icon: 'anillo', allowsModifiers: true },
  ],
  secondarySkills: { mode: 'free' },
  modules: {
    chest: true,
    missions: true,
    weaknesses: true,
    business: { enabled: false },
    skillImprovement: { enabled: false },
  },
  weightUnit: 'kg',
})
