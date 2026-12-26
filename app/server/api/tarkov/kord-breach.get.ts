import { defineEventHandler } from 'h3';
import archive from '@/server/utils/kordBreach.json';
// Frozen pvp-season/season + season_en, 69e232a764dfe95549003f0f, 2026-12-26.
export default defineEventHandler(() => archive);
