export type PosModifierOption = { id: string; name: string; price: number };

export type PosModifierGroup = {
  id: string;
  name: string;
  isRequired: boolean;
  minSelect: number;
  maxSelect: number;
  options: PosModifierOption[];
};

export type PosVariant = { id: string; name: string; price: number };

export type PosProduct = {
  id: string;
  name: string;
  categoryId: string | null;
  categoryName: string | null;
  basePrice: number;
  variants: PosVariant[];
  groups: PosModifierGroup[];
};

export type PosCategory = { id: string; name: string };

export type PosCharges = { taxRate: number; serviceRate: number };
