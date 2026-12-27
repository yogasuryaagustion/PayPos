export type AvailabilityProduct = {
  id: string;
  name: string;
  categoryName: string | null;
  isActive: boolean;
  /** Names of out-of-stock recipe ingredients; set automatically. */
  stockIssue?: string | null;
};
