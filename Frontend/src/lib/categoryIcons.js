import {
  BookOpen, Briefcase, Building2, Car, Code, CreditCard, Film, Gift, Heart, Home,
  ShoppingBag, TrendingUp, Utensils, Wallet, Zap,
} from 'lucide-react';

/**
 * Icons a category can have (categories.icon stores the name).
 * A fixed list on purpose: `import * as Icons from 'lucide-react'`
 * put every icon (about 1.2 MB) into the first download of the app.
 * To offer a new icon, add it here.
 */
export const CATEGORY_ICONS = {
  BookOpen, Briefcase, Building2, Car, Code, CreditCard, Film, Gift, Heart, Home,
  ShoppingBag, TrendingUp, Utensils, Wallet, Zap,
};

export function categoryIcon(name) {
  return CATEGORY_ICONS[name] || CreditCard;
}
