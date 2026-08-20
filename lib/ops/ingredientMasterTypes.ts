/** Row from Uveraa_Ingredient_Master_List.xlsx — keyed by Internal SKU Code. */
export interface IngredientMasterEntry {
    skuCode: string;
    internalSkuName: string;
    userDisplayName: string;
    subText: string;
    color: string;
    type: string;
    ingredients: string;
}
