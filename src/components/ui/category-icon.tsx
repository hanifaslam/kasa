import * as React from 'react';
import {
  Utensils,
  Coffee,
  Car,
  ShoppingBag,
  Receipt,
  Gamepad2,
  HeartPulse,
  GraduationCap,
  Home,
  Gift,
  Briefcase,
  TrendingUp,
  Laptop,
  Wallet,
  Building2,
  Smartphone,
  ArrowLeftRight,
  CircleDot,
  Sparkles,
  PiggyBank,
  type LucideIcon,
} from 'lucide-react-native';

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  utensils: Utensils,
  coffee: Coffee,
  car: Car,
  'shopping-bag': ShoppingBag,
  receipt: Receipt,
  'gamepad-2': Gamepad2,
  'heart-pulse': HeartPulse,
  'graduation-cap': GraduationCap,
  home: Home,
  gift: Gift,
  briefcase: Briefcase,
  'trending-up': TrendingUp,
  laptop: Laptop,
  wallet: Wallet,
  'building-2': Building2,
  smartphone: Smartphone,
  'arrow-left-right': ArrowLeftRight,
  sparkles: Sparkles,
  'piggy-bank': PiggyBank,
  'circle-dot': CircleDot,
};

export const ICON_OPTIONS = Object.keys(CATEGORY_ICONS);

export function CategoryIcon({
  name,
  size = 18,
  color = '#F5F5F5',
}: {
  name?: string | null;
  size?: number;
  color?: string;
}) {
  const Icon = (name && CATEGORY_ICONS[name]) || CircleDot;
  return <Icon size={size} color={color} strokeWidth={1.8} />;
}
