import type { ImageSourcePropType } from 'react-native';

export type Category = 'Tops' | 'Bottoms' | 'Shoes' | 'Outerwear' | 'Accessories';

export type Garment = {
  id: string;
  name: string;
  category: Category;
  color: string;
  swatch: string;
  image: ImageSourcePropType;
};

export const garments: Garment[] = [
  { id: 'tee', name: 'Essential cotton tee', category: 'Tops', color: 'Ivory', swatch: '#e8dfcd', image: require('../../assets/wardrobe/tee.jpg') },
  { id: 'trousers', name: 'Tailored trousers', category: 'Bottoms', color: 'Olive', swatch: '#52543e', image: require('../../assets/wardrobe/trousers.jpg') },
  { id: 'sneakers', name: 'Everyday sneakers', category: 'Shoes', color: 'White', swatch: '#f6f3ee', image: require('../../assets/wardrobe/sneakers.jpg') },
  { id: 'shirt', name: 'Linen button-up', category: 'Tops', color: 'Sand', swatch: '#b9aa8f', image: require('../../assets/wardrobe/linen-shirt.jpg') },
  { id: 'loafers', name: 'Leather loafers', category: 'Shoes', color: 'Black', swatch: '#292924', image: require('../../assets/wardrobe/loafers.jpg') },
];

export const outfitCover = require('../../assets/wardrobe/everyday-outfit.jpg');

export type Outfit = { id: string; name: string; style: string; occasion: string; items: string[]; description: string };

export const outfits: Outfit[] = [
  { id: 'everyday', name: 'The everyday edit', style: 'Casual', occasion: 'Everyday', items: ['tee', 'trousers', 'sneakers'], description: 'Soft neutrals with a touch of olive for an effortless, balanced look.' },
  { id: 'smart', name: 'Quiet sophistication', style: 'Smart casual', occasion: 'Dinner', items: ['shirt', 'trousers', 'loafers'], description: 'Textured linen and tailored olive trousers pair with polished leather.' },
  { id: 'weekend', name: 'Weekend in neutral', style: 'Minimalist', occasion: 'Weekend', items: ['shirt', 'trousers', 'sneakers'], description: 'Relaxed linen, clean sneakers and a subtle earthy palette.' },
];

export const styles = ['Casual', 'Smart casual', 'Minimalist', 'Streetwear', 'Formal'];
export const occasions = ['Everyday', 'Dinner', 'Weekend', 'Work', 'Event'];
